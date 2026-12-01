"""Answering an item question: "a high-rated fast food place with chicken
under $12" (docs/RAG.md section 5, docs/API.md POST /assist).

  1. Find:   businesses nearby whose menu, offer or story matches the item
             (knowledge.find_item_matches: keywords + spelling + meaning).
  2. Fill:   up to 8 places. First the businesses whose own price for the
             item fits the limit ("listed"), then those that list the item
             without a price, then same-category businesses that match every
             other filter but do not list it. A business whose price for the
             item is over the limit is never shown.
  3. Order:  one cheap AI call (rerank.py) orders the best 8, listed first.
             After 8, and on any problem, our own order.
  4. Show:   up to 20 results; the app shows 4, then "Show more".
Nothing found at all: the caller runs the normal search instead.
"""

import logging
import uuid
from dataclasses import dataclass
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import Category, Provider
from app.schemas import ItemMatchOut, ProviderSearchResult, Understood
from app.services import provider_views
from app.services.assist.rerank import KEEP, MAX_CANDIDATES, Candidate, best_order, money
from app.services.embeddings import EmbeddingUnavailable, embed_query, embeddings_configured
from app.services.geo import point_for_query
from app.services.knowledge import ChunkMatch, find_item_matches
from app.services.search import (
    PRIOR_RATING,
    PRIOR_REVIEW_COUNT,
    categories_with_children_ids,
    search_providers,
)

logger = logging.getLogger("haddak.assist")

RADIUS_CHOICES = (500, 1000, 5000, 20000)
# How many places the answer fills before "price not listed" ones may join.
TARGET = KEEP
# The longest answer (the app shows 4, then 4 more per "Show more").
RESULT_LIMIT = 20
# Same-category businesses considered as filler.
FILLER_LIMIT = 40

# The tiers, in the order they are shown.
LISTED = 0  # its own price for the item fits
UNPRICED_ITEM = 1  # lists the item, no price
# Found only by meaning ("Zaatar manousheh" for "shawarma") while other places
# list the item by name: shown after those. When nothing matches by name at
# all ("dessert"), meaning matches are LISTED or UNPRICED_ITEM like the rest.
RELATED = 2
NOT_LISTED = 3  # same category, does not list the item

# Sources whose text may be shown on a card next to the business. A
# description or a price text that matched is not a "menu item".
CARD_SOURCES = ("offering", "banner", "story")


@dataclass
class Pick:
    """One business in the answer, with the reason it is there."""

    provider_id: uuid.UUID
    tier: int
    chunk: ChunkMatch | None  # the matching index row; None for NOT_LISTED
    score: float


def price_fits(chunk: ChunkMatch, understood: Understood) -> bool | None:
    """True: the chunk's price fits the limit. False: it is over the limit.
    None: no comparable price (no price, other currency or other unit)."""
    if chunk.price_amount is None:
        return None
    if understood.max_price is None:
        return True  # any published price "fits" when there is no limit
    if chunk.price_currency != understood.price_currency:
        return None
    if understood.price_unit and chunk.price_unit and chunk.price_unit != understood.price_unit:
        return None
    return chunk.price_amount <= Decimal(str(understood.max_price))


def pick_per_business(matches: list[ChunkMatch], understood: Understood) -> list[Pick]:
    """One Pick per business from its matching rows (best score first), or
    nothing when its only priced match is over the limit.

    A business's rows found by the words themselves are preferred over rows
    found only by meaning: "cheapest shawarma" must pick the shawarma, not a
    cheaper manousheh that only means something close."""
    by_business: dict[uuid.UUID, list[ChunkMatch]] = {}
    for match in matches:
        by_business.setdefault(match.provider_id, []).append(match)
    any_text_match = any(match.text_match for match in matches)

    picks = []
    for provider_id, all_rows in by_business.items():
        text_rows = [row for row in all_rows if row.text_match]
        rows = text_rows or all_rows
        meaning_only = not text_rows
        fitting = [row for row in rows if price_fits(row, understood) is True]
        over = [row for row in rows if price_fits(row, understood) is False]
        best_score = max(row.score for row in rows)
        if fitting:
            # "Cheapest first" shows the cheapest fitting item; otherwise the
            # best-matching one (rows are already best score first).
            if understood.sort == "price":
                chosen = min(fitting, key=lambda row: (row.price_amount, -row.score))
            else:
                chosen = fitting[0]
            tier = RELATED if meaning_only and any_text_match else LISTED
            picks.append(Pick(provider_id, tier, chosen, best_score))
        elif over:
            continue  # we know it does not fit: never shown (RAG.md 5.3)
        else:
            # Prefer a menu item over a description or story mention.
            items = [row for row in rows if row.source == "offering"]
            tier = RELATED if meaning_only and any_text_match else UNPRICED_ITEM
            picks.append(Pick(provider_id, tier, (items or rows)[0], best_score))
    return picks


def weighted_rating(provider: Provider) -> float:
    """The same weighted rating as the normal search (search.py)."""
    count = provider.review_count
    return (count * float(provider.avg_rating) + PRIOR_REVIEW_COUNT * PRIOR_RATING) / (
        count + PRIOR_REVIEW_COUNT
    )


def own_order(
    picks: list[Pick], providers: dict[uuid.UUID, tuple[Provider, float]], sort: str
) -> list[Pick]:
    """Haddak's own order: tier first, then the search's sort."""

    def key(pick: Pick):
        provider, distance = providers[pick.provider_id]
        unverified = provider.status != "verified"
        if sort == "price":
            price = pick.chunk.price_amount if pick.chunk and pick.chunk.price_amount else None
            return (pick.tier, price is None, price or 0, unverified, -weighted_rating(provider))
        if sort == "distance":
            return (pick.tier, unverified, distance)
        # "best": how well the item matched, then the normal ranking.
        return (pick.tier, -round(pick.score, 4), unverified, -weighted_rating(provider), distance)

    return sorted(picks, key=key)


def load_providers(
    db: Session, provider_ids: list[uuid.UUID], lat: float, lng: float
) -> dict[uuid.UUID, tuple[Provider, float]]:
    """{id: (provider, distance in metres)} in one query."""
    if not provider_ids:
        return {}
    distance = func.ST_Distance(Provider.location, point_for_query(lat, lng))
    rows = db.execute(select(Provider, distance).where(Provider.id.in_(provider_ids)))
    return {provider.id: (provider, meters) for provider, meters in rows}


def query_vector(understood: Understood) -> list[float] | None:
    """The meaning vector of the item words, or None (vectors off or failed)."""
    if not embeddings_configured():
        return None
    words = " / ".join(w for w in (understood.item_en, understood.item_ar) if w)
    try:
        return embed_query(words)
    except EmbeddingUnavailable as error:
        logger.warning("item search without vectors: %s", error)
        return None


@dataclass
class ItemAnswer:
    understood: Understood  # radius_m is the one finally searched
    results: ProviderSearchResult
    matches: list[ItemMatchOut]
    widened: bool


def answer_item(
    db: Session,
    understood: Understood,
    categories: list[Category],
    lat: float,
    lng: float,
    *,
    allow_ai_order: bool,
) -> ItemAnswer | None:
    """The item answer, or None when no business nearby lists the item (the
    caller then runs the normal search). lat/lng: the phone; a place in
    `understood` moves the centre there."""
    if understood.place is not None:
        lat, lng = understood.place.lat, understood.place.lng
    slug_to_id = {category.slug: category.id for category in categories}
    wanted = [slug_to_id[s] for s in understood.category_slugs if s in slug_to_id]
    category_ids = categories_with_children_ids(db, wanted) if wanted else None
    now = provider_views.current_time()
    terms = [w for w in (understood.item_en, understood.item_ar) if w]
    vector = query_vector(understood)

    # 1. Find, widening the circle like the normal search when nothing matches.
    radius = understood.radius_m
    widened = False
    while True:
        matches = find_item_matches(
            db,
            terms=terms,
            query_vector=vector,
            lat=lat,
            lng=lng,
            radius_m=radius,
            category_ids=category_ids,
            open_now=understood.open_now,
            now=now,
            min_rating=understood.min_rating,
        )
        picks = pick_per_business(matches, understood)
        bigger = [choice for choice in RADIUS_CHOICES if choice > radius]
        if picks or not bigger:
            break
        radius = bigger[0]
        widened = True
    if not picks:
        return None

    # 2. Fill: "price not listed" businesses of the same categories.
    excluded = {match.provider_id for match in matches}  # matched (picked or over the limit)
    if len(picks) < TARGET and category_ids:
        rows, _total = search_providers(
            db,
            lat=lat,
            lng=lng,
            radius_m=radius,
            today=provider_views.current_date(),
            category_ids=wanted,
            include_unverified=True,
            open_now=understood.open_now,
            now=now,
            min_rating=understood.min_rating,
            limit=FILLER_LIMIT,
        )
        for provider, _distance in rows:
            if provider.id not in excluded:
                picks.append(Pick(provider.id, NOT_LISTED, None, 0.0))

    providers = load_providers(db, [pick.provider_id for pick in picks], lat, lng)
    picks = [pick for pick in picks if pick.provider_id in providers]
    ordered = own_order(picks, providers, understood.sort)

    # 3. Order the first 8 with the AI (only listed and unpriced-item tiers
    # compete with each other; tiers stay in order whatever the AI says).
    if allow_ai_order:
        candidates = ordered[:MAX_CANDIDATES]
        positions = best_order(db, understood, [to_candidate(p, providers) for p in candidates])
        if positions:
            top = [candidates[i] for i in positions]
            top += [pick for pick in candidates if pick not in top]
            top = sorted(top[:TARGET], key=lambda pick: pick.tier)  # stable: keeps AI order
            ordered = top + [pick for pick in ordered if pick not in top]

    ordered = ordered[:RESULT_LIMIT]
    rows = [providers[pick.provider_id] for pick in ordered]
    final = understood.model_copy(update={"radius_m": radius})
    return ItemAnswer(
        understood=final,
        results=ProviderSearchResult(
            items=provider_views.to_summaries(db, rows), total=len(ordered)
        ),
        matches=[to_match_out(pick, understood) for pick in ordered],
        widened=widened,
    )


def to_candidate(pick: Pick, providers: dict[uuid.UUID, tuple[Provider, float]]) -> Candidate:
    provider, distance = providers[pick.provider_id]
    chunk = pick.chunk
    # Only a menu item's name goes to the AI, never free text (RAG.md 5.4).
    item = chunk.text if chunk is not None and chunk.source == "offering" else None
    price = None
    if chunk is not None and chunk.price_amount is not None:
        price = money(float(chunk.price_amount), chunk.price_currency, chunk.price_unit)
    return Candidate(
        business=provider.name,
        item=item,
        price=price,
        rating=float(provider.avg_rating),
        review_count=provider.review_count,
        distance_m=distance,
        verified=provider.status == "verified",
        listed=pick.tier == LISTED
        or (pick.tier == RELATED and chunk is not None and chunk.price_amount is not None),
    )


def to_match_out(pick: Pick, understood: Understood) -> ItemMatchOut:
    chunk = pick.chunk
    if chunk is None:
        return ItemMatchOut(
            provider_id=pick.provider_id,
            offering_id=None,
            text=None,
            price_amount=None,
            price_unit=None,
            price_currency=understood.price_currency,
            listed=False,
        )
    show_text = chunk.source in CARD_SOURCES
    # A RELATED pick shows its own price when it fits, like a listed one.
    listed = pick.tier == LISTED or (pick.tier == RELATED and price_fits(chunk, understood) is True)
    return ItemMatchOut(
        provider_id=pick.provider_id,
        offering_id=chunk.offering_id,
        text=chunk.text if show_text else None,
        price_amount=float(chunk.price_amount) if listed and chunk.price_amount else None,
        price_unit=chunk.price_unit if listed else None,
        price_currency=chunk.price_currency,
        listed=listed,
    )
