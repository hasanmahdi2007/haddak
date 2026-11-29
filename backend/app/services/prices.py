"""Fair price, phase 1: "what people usually pay" for a job in a region.

The rules are in docs/FAIR_PRICE.md (3.1, 3.2) and "Fair price" in
docs/SCHEMA.md. In short:

- Sources, in this order, never mixed into one number:
    1. customers (5+ answers)  - phase 2, not built yet
    2. the Haddak survey (5+ businesses in the job's window, usually 6 months)
    3. an approved Haddak estimate
    4. nothing (None)
- The number always describes an area, never one business. There is no
  "expensive" or "above usual" anywhere in this file, on purpose.
"""

import re
from dataclasses import dataclass
from datetime import date, timedelta
from decimal import ROUND_HALF_UP, Decimal

from sqlalchemy import Float, func, or_, select, type_coerce
from sqlalchemy.orm import Session

from app.models import Place, PriceEstimate, PriceJob, PriceSurvey
from app.schemas import UsualPrice, UsualPriceJob
from app.services.geo import point_for_query
from app.services.search import (
    categories_with_children_ids,
    category_children,
    normalized_search_text,
    text_search_category_ids,
)

REGIONS = ("beirut", "mount-lebanon", "north", "south", "bekaa")

# FAIR_PRICE.md 3.2: a survey range needs answers from at least 5 businesses.
MIN_SURVEY_BUSINESSES = 5

# Kinds that get no usual price in phase 1: official prices (set by the
# state, they get their own card later) and the hospital (sensitive wording).
KINDS_WITH_USUAL_PRICE = ("survey", "quote")

# A search text must be at least this long to be matched against job names,
# so a short provider name ("Ali") does not pick a job by accident.
MIN_JOB_MATCH_LENGTH = 3


# ---------- rounding (FAIR_PRICE.md 3.2) ----------

WHOLE = Decimal("1")
HALF = Decimal("0.5")
FIVE_CENTS = Decimal("0.05")


def round_price(value: Decimal | float) -> Decimal:
    """Whole dollars from $10 up, to $0.50 from $1 to $10, to $0.05 under $1.

    Halves round up ($12.50 -> $13), the way people round prices. Rounding to
    a step: divide by the step, round to a whole number, multiply back.
    """
    amount = Decimal(str(value))
    if amount >= 10:
        step = WHOLE
    elif amount >= 1:
        step = HALF
    else:
        step = FIVE_CENTS
    return (amount / step).quantize(WHOLE, rounding=ROUND_HALF_UP) * step


# ---------- region of a point (FAIR_PRICE.md section 4) ----------


# Every point of Lebanon is within about 19 km of a place (Naqoura, Qaa and
# Qoubaiyat are the farthest). A point farther than this from every place is
# not in Lebanon (Paris, Cyprus, Damascus) and gets no region, so no number.
MAX_REGION_DISTANCE_M = 30_000


def region_at(db: Session, lat: float, lng: float) -> str | None:
    """The region of the nearest place to this point, or None when no place
    is within MAX_REGION_DISTANCE_M.

    The places table has about 100 rows, so measuring the distance to each
    one is cheap; no spatial index is needed.
    """
    point = point_for_query(lat, lng)
    query = (
        select(Place.region)
        .where(func.ST_DWithin(Place.location, point, MAX_REGION_DISTANCE_M))
        .order_by(func.ST_Distance(Place.location, point))
        .limit(1)
    )
    return db.scalar(query)


# ---------- which job a search is about ----------


def main_job(db: Session, category_id: int) -> PriceJob | None:
    """The category's main job, or None (groups and some categories have none)."""
    query = select(PriceJob).where(
        PriceJob.category_id == category_id,
        PriceJob.is_main,
        PriceJob.active,
        PriceJob.kind.in_(KINDS_WITH_USUAL_PRICE),
    )
    return db.scalar(query)


def has_whole_words(name: str | None, words: str) -> bool:
    """True when `words` appears in `name` with no letter or digit glued to
    either side. Python's \\w knows every alphabet, Arabic included; the
    Postgres \\m...\\M regex used before depended on the database's locale
    (under COLLATE "C" an Arabic word never matched). re.escape makes every
    character of the search text literal."""
    if not name:
        return False
    return re.search(r"(?<!\w)" + re.escape(words) + r"(?!\w)", name) is not None


def job_named_in(db: Session, normalized_q: str, category_ids: list[int] | None) -> PriceJob | None:
    """An active job whose English or Arabic name contains the search text as
    whole words ("sink" finds "Unblock a kitchen or bathroom sink", but "ali"
    does not find "wheel alignment"). Main jobs first, then the list order.

    category_ids None means any category. The database finds the jobs whose
    normalised name CONTAINS the text (plain LIKE, with % and _ escaped);
    Python then keeps the first one where it is whole words.
    """
    if len(normalized_q) < MIN_JOB_MATCH_LENGTH:
        return None
    name_en = func.normalize_name(PriceJob.name_en)
    name_ar = func.normalize_name(PriceJob.name_ar)
    query = select(PriceJob, name_en, name_ar).where(
        PriceJob.active,
        PriceJob.kind.in_(KINDS_WITH_USUAL_PRICE),
        or_(
            name_en.contains(normalized_q, autoescape=True),
            name_ar.contains(normalized_q, autoescape=True),
        ),
    )
    if category_ids is not None:
        query = query.where(PriceJob.category_id.in_(category_ids))
    query = query.order_by(PriceJob.is_main.desc(), PriceJob.sort_order, PriceJob.id)
    for job, normalized_en, normalized_ar in db.execute(query):
        if has_whole_words(normalized_en, normalized_q) or has_whole_words(
            normalized_ar, normalized_q
        ):
            return job
    return None


def leaf_categories(db: Session, category_ids: list[int]) -> list[int]:
    """Only the categories without children (groups have no jobs)."""
    children = category_children(db)
    return [category_id for category_id in category_ids if not children.get(category_id)]


def job_for_search(db: Session, category_id: int | None, q: str | None) -> PriceJob | None:
    """The job a search is about (SCHEMA.md, "Fair price"):

    1. a job named in q (inside the searched category, if there is one);
    2. otherwise the main job of the searched category;
    3. otherwise, with q only, the main job of the ONE category q matches.
    """
    normalized_q = normalized_search_text(db, q)
    if category_id is not None:
        if normalized_q is not None:
            job = job_named_in(db, normalized_q, categories_with_children_ids(db, [category_id]))
            if job is not None:
                return job
        return main_job(db, category_id)
    if normalized_q is None:
        return None
    job = job_named_in(db, normalized_q, None)
    if job is not None:
        return job
    # "plumber" matches one category; "doctors" matches a group and all its
    # children, which is too vague for one number.
    matching = leaf_categories(db, text_search_category_ids(db, normalized_q))
    if len(matching) == 1:
        return main_job(db, matching[0])
    return None


def known_category(db: Session, category_id: int) -> bool:
    """True when the category exists. Uses the search's in-memory category
    tree, so a normal search does not read the categories table again."""
    return bool(categories_with_children_ids(db, [category_id]))


def active_job(db: Session, slug: str) -> PriceJob | None:
    return db.scalar(select(PriceJob).where(PriceJob.slug == slug, PriceJob.active))


# ---------- the number ----------


@dataclass
class SurveySummary:
    typical: Decimal
    low: Decimal
    high: Decimal
    businesses: int
    first_date: date
    last_date: date


PERCENTILE_PLACES = Decimal("0.0001")


def exact_percentile(value: float) -> Decimal:
    """percentile_cont works in floating point, so a quartile that is exactly
    $0.225 can arrive as 0.22499999999999998 and round down to $0.20 instead
    of up to $0.25. Amounts have 2 decimals and the percentiles here fall on
    quarters between two answers, so the true value has at most 4 decimals:
    rounding to 4 decimals gives it back exactly."""
    return Decimal(str(value)).quantize(PERCENTILE_PLACES)


def survey_summary(db: Session, job: PriceJob, region: str, today: date) -> SurveySummary | None:
    """Median and middle range of the survey answers, or None below 5 businesses.

    percentile_cont(0.5) is the median: one joke answer cannot move it the
    way it would move an average. 0.25 and 0.75 give the range half of all
    answers fall in.
    """
    since = today - timedelta(days=job.window_days)
    # type_coerce(..., Float) changes nothing in the SQL. It tells SQLAlchemy
    # the result is a plain float: typed as the NUMERIC(12,2) column, the
    # result was cut to 2 decimals ("%.2f") before our own rounding.
    amount = type_coerce(PriceSurvey.amount_usd, Float)
    query = select(
        func.percentile_cont(0.5).within_group(amount),
        func.percentile_cont(0.25).within_group(amount),
        func.percentile_cont(0.75).within_group(amount),
        # Different businesses, ignoring case and Arabic letter forms.
        func.count(func.distinct(func.normalize_name(PriceSurvey.business_name))),
        func.min(PriceSurvey.surveyed_on),
        func.max(PriceSurvey.surveyed_on),
    ).where(
        PriceSurvey.price_job_id == job.id,
        PriceSurvey.region == region,
        PriceSurvey.surveyed_on >= since,
        PriceSurvey.surveyed_on <= today,
    )
    median, q1, q3, businesses, first, last = db.execute(query).one()
    if businesses < MIN_SURVEY_BUSINESSES:
        return None
    return SurveySummary(
        typical=exact_percentile(median),
        low=exact_percentile(q1),
        high=exact_percentile(q3),
        businesses=businesses,
        first_date=first,
        last_date=last,
    )


def job_out(job: PriceJob) -> UsualPriceJob:
    return UsualPriceJob(
        slug=job.slug,
        category_id=job.category_id,
        name_en=job.name_en,
        name_ar=job.name_ar,
        unit=job.unit,
        includes=job.includes,
    )


def usual_price(db: Session, job: PriceJob, region: str, today: date) -> UsualPrice | None:
    """The usual price of one job in one region, or None when there is no number."""
    if job.kind not in KINDS_WITH_USUAL_PRICE:
        return None

    # 1. Customers' answers: phase 2 (price_reports is not built yet).

    # 2. The Haddak survey.
    survey = survey_summary(db, job, region, today)
    if survey is not None:
        return UsualPrice(
            job=job_out(job),
            region=region,
            source="survey",
            typical=float(round_price(survey.typical)),
            low=float(round_price(survey.low)),
            high=float(round_price(survey.high)),
            count=survey.businesses,
            as_of=None,
            first_date=survey.first_date,
            last_date=survey.last_date,
        )

    # 3. An approved Haddak estimate (only approved rows are ever imported).
    estimate = db.get(PriceEstimate, (job.id, region))
    if estimate is not None:
        return UsualPrice(
            job=job_out(job),
            region=region,
            source="estimate",
            typical=float(round_price(estimate.typical)),
            low=float(round_price(estimate.low)),
            high=float(round_price(estimate.high)),
            count=None,
            as_of=estimate.as_of,
            first_date=None,
            last_date=None,
        )

    # 4. Nothing to show.
    return None


def usual_price_for_search(
    db: Session, *, lat: float, lng: float, category_id: int | None, q: str | None, today: date
) -> UsualPrice | None:
    """The line at the top of search results, or None."""
    if category_id is None and not (q and q.strip()):
        return None  # "everyone nearby" is about no job in particular
    if category_id is not None and not known_category(db, category_id):
        return None
    job = job_for_search(db, category_id, q)
    if job is None:
        return None
    region = region_at(db, lat, lng)
    if region is None:
        return None
    return usual_price(db, job, region, today)
