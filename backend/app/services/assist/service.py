"""POST /assist from start to finish. The router only calls the two public
functions at the bottom: assist_from_text() and assist_from_understood().

For a sentence, the checks run in this order (cheapest first):
  1. Exact match: the sentence is exactly a category name or a provider name
     -> search directly, no AI.
  2. Cache: the same sentence was understood before -> reuse that answer.
  3. Before asking the AI: an API key is set, neither the monthly nor today's
     budget is used up, and the caller (person and IP) still has some of
     today's free allowance (quota.py).
  4. Ask the AI, check its answer, remember it, log the cost.
If the AI cannot be asked (step 3 fails) or its request fails, the free
keyword fallback (keywords.py) tries word lists instead. Only when that
finds no category either is the answer kind "unavailable" (HTTP 200), and
the app runs a normal search.
Then, for a search: look up the place, run the normal search (widening the
circle if nothing is found), build the summary, log the request.

Since 2026-12-01 (docs/RAG.md) the answer also says what the person wants
(`intent`): "find" a kind of business (as before), an "item" (answered by
items.py from the businesses' menus) or a "price_check" (the normal search
plus the usual price of the job).
"""

import logging
from dataclasses import dataclass, field
from datetime import date

from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.config import settings
from app.models import PUBLIC_STATUSES, AssistLog, Category, Place, Provider
from app.schemas import (
    AssistIn,
    AssistOut,
    ClarifyOptionOut,
    ClarifyQuestionOut,
    PlaceOption,
    PlaceOut,
    ProviderSearchResult,
    Understood,
    UnderstoodIn,
)
from app.services import provider_views
from app.services.assist import quota
from app.services.assist.ai_client import (
    MAX_CONCURRENT_AI_CALLS,
    AIOption,
    AIResult,
    AIUnavailable,
    Usage,
    ai_configured,
    ai_slot,
    ask_model,
    choose_model,
)
from app.services.assist.budget import (
    cost_usd,
    daily_budget_reached,
    month_start,
    monthly_budget_reached,
)
from app.services.assist.cache import get_cached, save_cached
from app.services.assist.items import answer_item
from app.services.assist.keywords import understand as understand_keywords
from app.services.assist.normalize import normalize_text, text_hash
from app.services.assist.places import find_place, place_by_slug
from app.services.assist.prompt import build_system_prompt
from app.services.assist.quota import Caller, forget_old_days, take_ai_allowance
from app.services.assist.summary import fixed_summary, results_summary
from app.services.coverage import record_search_demand
from app.services.prices import job_named_in, main_job, region_at, usual_price
from app.services.search import (
    categories_with_children_ids,
    category_children,
    normalized_search_text,
    search_providers,
)

logger = logging.getLogger("haddak.assist")

# The app's radius chips. Every radius we search with is one of these.
RADIUS_CHOICES = (500, 1000, 5000, 20000)
DEFAULT_RADIUS_M = 1000
# How many results the assistant shows (the app shows the first few big).
RESULT_LIMIT = 20
MAX_CATEGORIES = 3
MAX_OPTIONS = 4
MAX_DRAFT_CHARS = 500
MAX_QUESTION_CHARS = 200
MAX_LABEL_CHARS = 60
MAX_PLACE_NAME_CHARS = 80
MAX_ITEM_CHARS = 40
INTENTS = ("find", "item", "price_check")


# ---------- checking the AI's answer ----------


def snap_radius(radius_m: int | None) -> int | None:
    """The nearest app chip (500, 1000, 5000, 20000), or None if not given."""
    if radius_m is None:
        return None
    return min(RADIUS_CHOICES, key=lambda choice: abs(choice - radius_m))


def chip_at_least(radius_m: int) -> int:
    """The smallest chip that is at least radius_m (20000 at most)."""
    for choice in RADIUS_CHOICES:
        if choice >= radius_m:
            return choice
    return RADIUS_CHOICES[-1]


def clean_text(value: str | None, min_chars: int, max_chars: int) -> str | None:
    """Trimmed text, or None if it is too short; cut to max_chars."""
    if value is None:
        return None
    value = " ".join(value.split())
    if len(value) < min_chars:
        return None
    return value[:max_chars]


def clean_settings(option: AIOption | AIResult, known_slugs: set[str]) -> dict:
    """The search settings of an AI answer (or of one clarify option), checked.

    - unknown category slugs are dropped (at most 3 kept, no repeats);
    - q is 2 to 60 characters, else None;
    - the radius is snapped to a chip;
    - a price limit needs an amount > 0 AND a unit; otherwise all three
      price fields are dropped. The currency defaults to USD.
    """
    slugs = []
    for slug in option.category_slugs:
        if slug in known_slugs and slug not in slugs:
            slugs.append(slug)
    has_price = option.max_price is not None and option.max_price > 0 and option.price_unit
    # The item fields (2026-12-01). A clarify option has none of them.
    item_en = clean_text(getattr(option, "item_en", None), 1, MAX_ITEM_CHARS)
    item_ar = clean_text(getattr(option, "item_ar", None), 1, MAX_ITEM_CHARS)
    intent = getattr(option, "intent", "find")
    if intent not in INTENTS or not (item_en or item_ar):
        intent = "find"  # an item question needs the item
    min_rating = getattr(option, "min_rating", None)
    if min_rating is not None:
        min_rating = min(max(float(min_rating), 1.0), 5.0)
    quoted = getattr(option, "quoted_amount", None)
    if intent != "price_check" or quoted is None or quoted <= 0:
        quoted = None
    return {
        "category_slugs": slugs[:MAX_CATEGORIES],
        "q": clean_text(option.q, 2, 60),
        "place_name": clean_text(option.place_name, 2, MAX_PLACE_NAME_CHARS),
        "radius_m": snap_radius(option.radius_m),
        "max_price": option.max_price if has_price else None,
        "price_unit": option.price_unit if has_price else None,
        "price_currency": (option.price_currency or "USD") if has_price else None,
        "open_now": option.open_now,
        "sort": option.sort,
        "intent": intent,
        "item_en": item_en if intent != "find" else None,
        "item_ar": item_ar if intent != "find" else None,
        "min_rating": min_rating,
        "quoted_amount": quoted,
        # A price check's amount is what they were quoted, not a limit.
        **(
            {"price_currency": option.price_currency or "USD"}
            if quoted is not None and not has_price
            else {}
        ),
    }


EMPTY_SETTINGS = {
    "category_slugs": [],
    "q": None,
    "place_name": None,
    "radius_m": None,
    "max_price": None,
    "price_unit": None,
    "price_currency": None,
    "open_now": False,
    "sort": "best",
    "intent": "find",
    "item_en": None,
    "item_ar": None,
    "min_rating": None,
    "quoted_amount": None,
}


def clean_ai_result(result: AIResult, known_slugs: set[str]) -> AIResult:
    """Check everything the AI returned and fix or drop what does not fit.

    Returns a new AIResult that the rest of the code can trust. Also used on
    cached answers, so a category deleted since is dropped there too.
    """
    if result.kind in ("emergency", "off_topic"):
        # Passed straight through: no settings, no draft.
        return AIResult(
            kind=result.kind,
            **EMPTY_SETTINGS,
            clarify_question=None,
            clarify_options=[],
            whatsapp_draft=None,
        )

    draft = clean_text(result.whatsapp_draft, 2, MAX_DRAFT_CHARS)
    main = clean_settings(result, known_slugs)

    if result.kind == "clarify":
        question = clean_text(result.clarify_question, 2, MAX_QUESTION_CHARS)
        options = []
        for option in result.clarify_options:
            label = clean_text(option.label, 1, MAX_LABEL_CHARS)
            option_settings = clean_settings(option, known_slugs)
            # An option must search for something.
            if label and (option_settings["category_slugs"] or option_settings["q"]):
                option_fields = {
                    k: v for k, v in option_settings.items() if k in AIOption.model_fields
                }
                options.append(AIOption(label=label, **option_fields))
        options = options[:MAX_OPTIONS]
        if question and len(options) >= 2:
            return AIResult(
                kind="clarify",
                **EMPTY_SETTINGS,
                clarify_question=question,
                clarify_options=options,
                whatsapp_draft=draft,
            )
        # Not a usable question: search with what we have instead. One good
        # option is as good as an answer.
        if len(options) == 1:
            main = clean_settings(options[0], known_slugs)

    return AIResult(
        kind="search", **main, clarify_question=None, clarify_options=[], whatsapp_draft=draft
    )


# ---------- turning settings into a search ----------


def to_place_out(place: Place) -> PlaceOut:
    return PlaceOut(
        slug=place.slug, name_en=place.name_en, name_ar=place.name_ar, lat=place.lat, lng=place.lng
    )


def radius_for(radius_m: int | None, place: Place | None) -> int:
    """The radius to search with. A named place is searched as a whole:
    "in Beirut" covers the city even if the AI said nothing about distance."""
    radius = radius_m or DEFAULT_RADIUS_M
    if place is not None:
        radius = max(radius, chip_at_least(place.radius_m))
    return radius


@dataclass
class PlaceLookup:
    place: Place | None = None
    options: list[Place] = field(default_factory=list)  # same name, other districts
    unknown: str | None = None  # the name we could not find


def look_up_place(db: Session, place_name: str | None) -> PlaceLookup:
    if not place_name:
        return PlaceLookup()
    matches = find_place(db, place_name)
    if len(matches) == 1:
        return PlaceLookup(place=matches[0])
    if len(matches) > 1:
        return PlaceLookup(options=matches)
    return PlaceLookup(unknown=place_name)


def understood_from(settings_: dict, place: Place | None) -> Understood:
    return Understood(
        category_slugs=settings_["category_slugs"],
        q=settings_["q"],
        place=to_place_out(place) if place is not None else None,
        radius_m=radius_for(settings_["radius_m"], place),
        max_price=settings_["max_price"],
        price_unit=settings_["price_unit"],
        price_currency=settings_["price_currency"] or "USD",
        open_now=settings_["open_now"],
        sort=settings_["sort"],
        # A clarify option's settings have no item fields.
        intent=settings_.get("intent", "find"),
        item_en=settings_.get("item_en"),
        item_ar=settings_.get("item_ar"),
        min_rating=settings_.get("min_rating"),
        quoted_amount=settings_.get("quoted_amount"),
    )


@dataclass
class SearchOutcome:
    understood: Understood  # radius_m is the one finally used
    results: ProviderSearchResult
    widened: bool


def run_search(
    db: Session, understood: Understood, categories: list[Category], lat: float, lng: float
) -> SearchOutcome:
    """The normal provider search, centred on the place if there is one.

    Nothing found: the circle grows to the next chip (1 km -> 5 km -> 20 km)
    until something is found or 20 km was tried. Unverified providers are
    included (still ranked after all verified ones): a person asking the
    assistant wants an answer, and the badge stays visible on each card.
    """
    # Nothing to search for (no category fits and no name): searching
    # everything nearby would only show unrelated providers.
    if not understood.category_slugs and not understood.q:
        return SearchOutcome(understood, ProviderSearchResult(items=[], total=0), widened=False)

    if understood.place is not None:
        lat, lng = understood.place.lat, understood.place.lng
    slug_to_id = {category.slug: category.id for category in categories}
    category_ids = [slug_to_id[slug] for slug in understood.category_slugs if slug in slug_to_id]

    radius = understood.radius_m
    widened = False
    while True:
        rows, total = search_providers(
            db,
            lat=lat,
            lng=lng,
            radius_m=radius,
            today=provider_views.current_date(),
            category_ids=category_ids or None,
            name_contains=understood.q,
            include_unverified=True,
            max_price=understood.max_price,
            price_unit=understood.price_unit,
            price_currency=understood.price_currency,
            open_now=understood.open_now,
            now=provider_views.current_time(),
            min_rating=understood.min_rating,
            sort=understood.sort,
            limit=RESULT_LIMIT,
        )
        bigger = [choice for choice in RADIUS_CHOICES if choice > radius]
        if total > 0 or not bigger:
            break
        radius = bigger[0]
        widened = True

    final = understood.model_copy(update={"radius_m": radius})
    results = ProviderSearchResult(items=provider_views.to_summaries(db, rows), total=total)
    # Area coverage (B39): each category the assistant searched, at the
    # search centre (the place, or the phone). Best effort, commits.
    record_search_demand(db, category_ids, lat, lng)
    return SearchOutcome(final, results, widened)


# ---------- building the response ----------


def load_categories(db: Session) -> list[Category]:
    return list(db.scalars(select(Category).order_by(Category.sort_order, Category.id)))


def plain_response(kind: str, lang: str) -> AssistOut:
    """emergency, off_topic or unavailable: a fixed summary and nothing else."""
    return AssistOut(
        kind=kind,
        understood=None,
        summary=fixed_summary(kind, lang),
        results=None,
        widened=False,
        question=None,
        place_options=None,
        place_unknown=None,
        whatsapp_draft=None,
    )


def results_response(
    db: Session,
    understood: Understood,
    categories: list[Category],
    body: AssistIn,
    *,
    lookup: PlaceLookup | None = None,
    whatsapp_draft: str | None = None,
    allow_ai_order: bool = True,
) -> AssistOut:
    """The `results` answer. An item question is answered from the menus
    (items.py) when a business nearby lists the item; otherwise, and for
    every other question, the normal search runs."""
    lookup = lookup or PlaceLookup()
    place_options = None
    if lookup.options:
        place_options = [
            PlaceOption(slug=p.slug, name_en=p.name_en, name_ar=p.name_ar, district=p.district)
            for p in lookup.options
        ]
    response = AssistOut(
        kind="results",
        understood=understood,
        summary="",
        results=None,
        widened=False,
        question=None,
        place_options=place_options,
        place_unknown=lookup.unknown,
        whatsapp_draft=whatsapp_draft,
    )

    if understood.intent == "item":
        item = answer_item(
            db, understood, categories, body.lat, body.lng, allow_ai_order=allow_ai_order
        )
        if item is not None:
            response.understood = item.understood
            response.results = item.results
            response.widened = item.widened
            response.item_found = True
            response.item_matches = item.matches
            response.summary = results_summary(item.understood, categories, body.lang)
            return response
        response.item_found = False  # no menu nearby has it: the normal search

    outcome = run_search(db, understood, categories, body.lat, body.lng)
    response.understood = outcome.understood
    response.results = outcome.results
    response.widened = outcome.widened
    response.summary = results_summary(outcome.understood, categories, body.lang)
    if understood.intent == "price_check":
        response.usual_price = price_for_check(db, outcome.understood, categories, body)
    return response


def price_for_check(
    db: Session, understood: Understood, categories: list[Category], body: AssistIn
):
    """The usual price of the job a price check is about, in the region of
    the search centre (FAIR_PRICE.md 3.4), or None. The job comes from the
    item words among the chosen categories' jobs (whole words, as in GET
    /prices/usual), else the main job of a single chosen category."""
    slug_to_id = {category.slug: category.id for category in categories}
    wanted = [slug_to_id[s] for s in understood.category_slugs if s in slug_to_id]
    search_ids = categories_with_children_ids(db, wanted) if wanted else None
    job = None
    for words in (understood.item_en, understood.item_ar):
        normalized = normalized_search_text(db, words)
        if normalized:
            job = job_named_in(db, normalized, search_ids)
            if job is not None:
                break
    if job is None and len(wanted) == 1 and not category_children(db).get(wanted[0]):
        job = main_job(db, wanted[0])
    if job is None:
        return None
    lat, lng = body.lat, body.lng
    if understood.place is not None:
        lat, lng = understood.place.lat, understood.place.lng
    region = region_at(db, lat, lng)
    if region is None:
        return None
    return usual_price(db, job, region, provider_views.current_date())


def respond_to(
    db: Session, result: AIResult, categories: list[Category], body: AssistIn
) -> AssistOut:
    """Turn a checked AIResult into the response (runs the search if needed)."""
    if result.kind in ("emergency", "off_topic"):
        return plain_response(result.kind, body.lang)

    if result.kind == "clarify":
        options = []
        for option in result.clarify_options:
            option_settings = option.model_dump(exclude={"label"})
            # Each option is a complete search: its place is looked up now,
            # so tapping it needs no second AI request. A place we cannot pin
            # down to one row is left out of that option.
            lookup = look_up_place(db, option_settings["place_name"])
            understood = understood_from(option_settings, lookup.place)
            options.append(ClarifyOptionOut(label=option.label, understood=understood))
        return AssistOut(
            kind="clarify",
            understood=None,
            summary=fixed_summary("clarify", body.lang),
            results=None,
            widened=False,
            question=ClarifyQuestionOut(text=result.clarify_question, options=options),
            place_options=None,
            place_unknown=None,
            whatsapp_draft=result.whatsapp_draft,
        )

    main = result.model_dump(include=set(EMPTY_SETTINGS))
    lookup = look_up_place(db, main["place_name"])
    understood = understood_from(main, lookup.place)
    return results_response(
        db, understood, categories, body, lookup=lookup, whatsapp_draft=result.whatsapp_draft
    )


def direct_match(db: Session, text: str, categories: list[Category]) -> AIResult | None:
    """The sentence is exactly a category name or a provider name: no AI needed."""
    normalized = normalize_text(text)
    for category in categories:
        names = {
            normalize_text(category.name_en),
            normalize_text(category.name_ar),
            normalize_text(category.slug),  # "laptop-repair" -> "laptop repair"
        }
        if normalized in names:
            return search_result(category_slugs=[category.slug])

    name = " ".join(text.split())
    provider_id = db.scalar(
        select(Provider.id)
        .where(func.lower(Provider.name) == name.lower(), Provider.status.in_(PUBLIC_STATUSES))
        .limit(1)
    )
    if provider_id is not None:
        return search_result(q=name[:60])
    return None


def search_result(**settings_) -> AIResult:
    """An AIResult of kind "search" built by our own code (no AI involved)."""
    return AIResult(
        kind="search",
        **{**EMPTY_SETTINGS, **settings_},
        clarify_question=None,
        clarify_options=[],
        whatsapp_draft=None,
    )


def write_log(
    db: Session,
    *,
    source: str,
    response: AssistOut,
    hashed: str,
    normalized: str,
    model: str | None = None,
    usage: Usage | None = None,
) -> None:
    """One assist_log row. The sentence itself is stored only when the search
    found nothing (the founder's "most wanted" list).

    Best effort: the answer is already made, and a user should get it even
    when the row cannot be written (for example a database that Supabase
    switched to read-only because it is over the free plan's size). The
    failure is logged as an error, so it reaches Sentry."""
    usage = usage or Usage()
    found_nothing = response.kind == "results" and response.results.total == 0
    try:
        db.add(
            AssistLog(
                source=source,
                model=model,
                input_tokens=usage.input_tokens,
                output_tokens=usage.output_tokens,
                cache_read_tokens=usage.cache_read_tokens,
                cache_write_tokens=usage.cache_write_tokens,
                cost_usd=cost_usd(model, usage) if model else 0,
                kind=response.kind,
                text_hash=hashed,
                wanted_text=normalized if found_nothing else None,
                place_unknown=response.place_unknown,
            )
        )
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        logger.exception("assistant: could not write assist_log; the answer is sent anyway")


def keyword_fallback(db: Session, body: AssistIn, categories: list[Category]) -> AssistOut:
    """The AI cannot help: understand the sentence with word lists instead.
    Same "results" answer as from the AI (minus the WhatsApp draft), or
    "unavailable" when no category word was found."""
    found = understand_keywords(db, body.text, categories)
    if found is None:
        return plain_response("unavailable", body.lang)
    return respond_to(db, search_result(**found), categories, body)


def answer_without_ai(
    db: Session, body: AssistIn, categories: list[Category], hashed: str, normalized: str
) -> AssistOut:
    """No key, a budget used up or the daily allowance used up. A keyword answer is
    logged like an exact match (source "direct": our own code, no cost), so
    a search that found nothing still reaches the "most wanted" list."""
    response = keyword_fallback(db, body, categories)
    if response.kind != "unavailable":
        write_log(db, source="direct", response=response, hashed=hashed, normalized=normalized)
    return response


# Budgets already reported as reached, e.g. ("daily", date(2026, 11, 25)).
# The first time in a day or month is logged as an ERROR (Sentry emails the
# founder: everyone now gets keyword answers); after that only a warning, so
# one reached budget does not become thousands of error reports.
_reported_budgets: set[tuple[str, date]] = set()


def report_budget_reached(which: str, period: date) -> None:
    if (which, period) in _reported_budgets:
        logger.warning("assistant %s budget reached; using the keyword fallback", which)
        return
    _reported_budgets.add((which, period))
    logger.error(
        "assistant %s budget reached (period starting %s); everyone gets keyword answers"
        " until it resets. Raise ASSIST_%s_BUDGET_USD if this is real use.",
        which,
        period.isoformat(),
        which.upper(),
    )


# ---------- the two entry points ----------


def assist_from_text(db: Session, body: AssistIn, caller: Caller) -> AssistOut:
    text = body.text
    normalized = normalize_text(text)
    hashed = text_hash(normalized)
    categories = load_categories(db)
    known_slugs = {category.slug for category in categories}

    # 1. Exact category or provider name: no AI.
    direct = direct_match(db, text, categories)
    if direct is not None:
        response = respond_to(db, direct, categories, body)
        write_log(db, source="direct", response=response, hashed=hashed, normalized=normalized)
        return response

    # 2. Seen this sentence before.
    cached = get_cached(db, hashed)
    if cached is not None:
        response = respond_to(db, clean_ai_result(cached, known_slugs), categories, body)
        write_log(db, source="cache", response=response, hashed=hashed, normalized=normalized)
        return response

    # 3. May we ask the AI? The allowance is checked last, so it only counts
    #    requests that really go to the AI.
    #    If not, the free keyword fallback answers instead.
    if not ai_configured(choose_model(body.text)):
        return answer_without_ai(db, body, categories, hashed, normalized)
    if monthly_budget_reached(db):
        report_budget_reached("monthly", month_start().date())
        return answer_without_ai(db, body, categories, hashed, normalized)
    if daily_budget_reached(db):
        report_budget_reached("daily", quota.today())
        return answer_without_ai(db, body, categories, hashed, normalized)
    with ai_slot() as allowed:
        if not allowed:
            logger.warning(
                "assistant: %d AI requests already running; using the keyword fallback",
                MAX_CONCURRENT_AI_CALLS,
            )
            return answer_without_ai(db, body, categories, hashed, normalized)
        return answer_with_ai(db, body, caller, categories, hashed, normalized)


def add_usage(a: Usage, b: Usage) -> Usage:
    """Two requests' token counts as one log row (a failed Arabizi request
    plus the main model's answer)."""
    return Usage(
        input_tokens=a.input_tokens + b.input_tokens,
        output_tokens=a.output_tokens + b.output_tokens,
        cache_read_tokens=a.cache_read_tokens + b.cache_read_tokens,
        cache_write_tokens=a.cache_write_tokens + b.cache_write_tokens,
    )


def answer_with_ai(
    db: Session,
    body: AssistIn,
    caller: Caller,
    categories: list[Category],
    hashed: str,
    normalized: str,
) -> AssistOut:
    """Steps 3 (the caller's allowance) and 4 (the AI request) of
    assist_from_text. Runs while holding one of the AI slots."""
    text = body.text
    known_slugs = {category.slug for category in categories}
    try:
        forget_old_days(db)
        allowed = take_ai_allowance(db, caller)
    except SQLAlchemyError:
        # The allowance cannot be counted (e.g. a read-only database): no
        # AI request without counting it, but the keyword answer still works.
        db.rollback()
        logger.exception("assistant: could not count the AI allowance; using keywords")
        allowed = False
    if not allowed:
        return answer_without_ai(db, body, categories, hashed, normalized)

    # 4. Ask the AI.
    # The model depends on the script (Arabizi may get a stronger one). The
    # cache key above does not: the same sentence gives the same answer.
    model = choose_model(text)
    system_prompt = build_system_prompt(categories)
    spent = Usage()  # tokens a failed Arabizi request still charged
    try:
        try:
            reply = ask_model(system_prompt, text, model)
        except AIUnavailable as first:
            # The Arabizi model failed (Gemini answered 503 all day on
            # 2026-12-01): ask the main model once before the keyword answer,
            # which knows no items, prices or menus. AI_ASSISTANT.md.
            if model == settings.assist_model:
                raise
            logger.warning("assistant Arabizi model failed (%s); asking the main model", first)
            spent = first.usage
            model = settings.assist_model
            reply = ask_model(system_prompt, text, model)
            reply.usage = add_usage(spent, reply.usage)
    except AIUnavailable as error:
        error.usage = add_usage(spent, error.usage)
        # The reason never contains the key or the user's text.
        logger.warning("assistant AI request failed: %s", error)
        # One log row for this request: the AI's cost, the fallback's answer.
        response = keyword_fallback(db, body, categories)
        write_log(
            db,
            source="ai",
            response=response,
            hashed=hashed,
            normalized=normalized,
            model=model,
            usage=error.usage,
        )
        return response

    result = clean_ai_result(reply.result, known_slugs)
    try:
        save_cached(db, hashed, result, reply.model)
    except SQLAlchemyError:
        # Remembering the answer is an extra; the user still gets it.
        db.rollback()
        logger.exception("assistant: could not save the answer in assist_cache")
    response = respond_to(db, result, categories, body)
    write_log(
        db,
        source="ai",
        response=response,
        hashed=hashed,
        normalized=normalized,
        model=reply.model,
        usage=reply.usage,
    )
    return response


def assist_from_understood(db: Session, body: AssistIn) -> AssistOut:
    """A clarify option or a place button was tapped: search directly, no AI."""
    sent: UnderstoodIn = body.understood
    categories = load_categories(db)
    known_slugs = {category.slug for category in categories}

    # The app sends only {"slug": ...} for a place (e.g. after tapping one of
    # place_options). A slug we do not know is reported like a place name we
    # could not find: the search runs near the phone and place_unknown says so.
    place = place_by_slug(db, sent.place.slug) if sent.place else None
    lookup = PlaceLookup(place=place)
    if sent.place and place is None:
        lookup = PlaceLookup(unknown=sent.place.slug)
    has_price = sent.max_price is not None and sent.price_unit is not None
    slugs = [slug for slug in dict.fromkeys(sent.category_slugs) if slug in known_slugs]
    understood = Understood(
        category_slugs=slugs[:MAX_CATEGORIES],
        q=clean_text(sent.q, 2, 60),
        place=to_place_out(place) if place is not None else None,
        # A place chosen from place_options widens the circle to its size.
        radius_m=radius_for(snap_radius(sent.radius_m), place),
        max_price=sent.max_price if has_price else None,
        price_unit=sent.price_unit if has_price else None,
        price_currency=sent.price_currency,
        open_now=sent.open_now,
        sort=sent.sort,
        intent=sent.intent if (sent.item_en or sent.item_ar) else "find",
        item_en=clean_text(sent.item_en, 1, MAX_ITEM_CHARS),
        item_ar=clean_text(sent.item_ar, 1, MAX_ITEM_CHARS),
        min_rating=sent.min_rating,
        quoted_amount=sent.quoted_amount if sent.intent == "price_check" else None,
    )
    # This form never calls the AI (API.md): no ordering call either.
    return results_response(db, understood, categories, body, lookup=lookup, allow_ai_order=False)
