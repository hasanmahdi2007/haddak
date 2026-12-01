"""Menus and services: saving an owner's list, reading it with customers' stars.

docs/RAG.md section 3.1, docs/API.md "Menu and services".
"""

import uuid

from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.models import Offering, PriceJob, Provider
from app.schemas import MenuChip, OfferingIn, OfferingOut
from app.services.knowledge import reindex_provider

# An item's stars are shown from this many different customers (RAG.md 13.3).
MIN_RATINGS_SHOWN = 3
# "What did you get?" shows at most this many chips.
MENU_CHIPS = 12
# How alike an item's name and a fair-price job's name must be (pg_trgm's
# similarity, 0 to 1) to link them, e.g. "Chicken shawarma" and "Chicken
# shawarma sandwich, regular".
JOB_SIMILARITY = 0.45
# Only these jobs have area prices to show (services/prices.py).
JOB_KINDS = ("survey", "quote")


class UnknownOfferingId(ValueError):
    """An `id` in the list that is not one of this business's offerings."""


def matching_job_id(db: Session, category_id: int, name: str) -> int | None:
    """The active fair-price job of this category most like the item's name,
    or None when none is alike enough."""
    normalized = func.normalize_name(name)
    score = func.greatest(
        func.similarity(func.normalize_name(PriceJob.name_en), normalized),
        func.coalesce(func.similarity(func.normalize_name(PriceJob.name_ar), normalized), 0),
    )
    query = (
        select(PriceJob.id)
        .where(
            PriceJob.category_id == category_id,
            PriceJob.active,
            PriceJob.kind.in_(JOB_KINDS),
            score >= JOB_SIMILARITY,
        )
        .order_by(score.desc(), PriceJob.id)
        .limit(1)
    )
    return db.scalar(query)


def replace_offerings(db: Session, provider: Provider, items: list[OfferingIn]) -> None:
    """Make the business's menu exactly `items`, in that order.

    Items with the id of an existing offering are updated in place (their
    stars stay); items without id are added; offerings left out are deleted.
    Raises UnknownOfferingId for an id that is not this business's (or one
    sent twice). Re-indexes the business in the same transaction; the caller
    commits.
    """
    existing = {
        offering.id: offering
        for offering in db.scalars(select(Offering).where(Offering.provider_id == provider.id))
    }
    sent_ids = [item.id for item in items if item.id is not None]
    if len(sent_ids) != len(set(sent_ids)) or any(i not in existing for i in sent_ids):
        raise UnknownOfferingId("an offering id is not on this menu")

    kept = set(sent_ids)
    for offering_id, offering in existing.items():
        if offering_id not in kept:
            db.delete(offering)

    for position, item in enumerate(items):
        offering = existing.get(item.id) if item.id is not None else None
        if offering is None:
            offering = Offering(provider_id=provider.id)
            db.add(offering)
        offering.kind = item.kind
        offering.section = item.section
        offering.name = item.name
        offering.description = item.description
        offering.price_amount = item.price_amount
        offering.price_unit = item.price_unit
        offering.price_currency = item.price_currency
        offering.sort_order = position
        offering.price_job_id = matching_job_id(db, provider.category_id, item.name)

    db.flush()  # new offerings get their ids before the index refers to them
    reindex_provider(db, provider.id)


# Each customer's newest rated answer for each offering, then the average.
RATINGS_SQL = text(
    """
    SELECT offering_id, avg(rating)::float, count(*)
    FROM (
        SELECT DISTINCT ON (offering_id, user_id) offering_id, rating
        FROM hire_feedback
        WHERE offering_id = ANY(:ids) AND rating IS NOT NULL
        ORDER BY offering_id, user_id, created_at DESC
    ) newest
    GROUP BY offering_id
    """
)


def ratings_for(db: Session, offering_ids: list[uuid.UUID]) -> dict[uuid.UUID, tuple[float, int]]:
    """{offering id: (average stars, customers)}, only from MIN_RATINGS_SHOWN up."""
    if not offering_ids:
        return {}
    rows = db.execute(RATINGS_SQL, {"ids": offering_ids})
    return {
        offering_id: (round(average, 1), count)
        for offering_id, average, count in rows
        if count >= MIN_RATINGS_SHOWN
    }


def offerings_out(db: Session, provider_id: uuid.UUID) -> list[OfferingOut]:
    """The business's menu in the owner's order, with stars where shown."""
    offerings = list(
        db.scalars(
            select(Offering)
            .where(Offering.provider_id == provider_id)
            .order_by(Offering.sort_order, Offering.created_at)
        )
    )
    stars = ratings_for(db, [offering.id for offering in offerings])
    result = []
    for offering in offerings:
        rating, count = stars.get(offering.id, (None, 0))
        result.append(
            OfferingOut(
                id=offering.id,
                kind=offering.kind,
                section=offering.section,
                name=offering.name,
                description=offering.description,
                price_amount=float(offering.price_amount) if offering.price_amount else None,
                price_unit=offering.price_unit,
                price_currency=offering.price_currency,
                rating=rating,
                rating_count=count,
            )
        )
    return result


def menu_chips(db: Session, provider_ids: list[uuid.UUID]) -> dict[uuid.UUID, list[MenuChip]]:
    """Up to MENU_CHIPS menu entries per business, in the owner's order."""
    if not provider_ids:
        return {}
    # row_number() numbers each business's offerings 1, 2, 3...; keep the first 12.
    position = (
        func.row_number()
        .over(partition_by=Offering.provider_id, order_by=(Offering.sort_order, Offering.id))
        .label("position")
    )
    numbered = select(Offering, position).where(Offering.provider_id.in_(provider_ids)).subquery()
    rows = db.execute(
        select(
            numbered.c.provider_id,
            numbered.c.id,
            numbered.c.name,
            numbered.c.price_amount,
            numbered.c.price_unit,
            numbered.c.price_currency,
        )
        .where(numbered.c.position <= MENU_CHIPS)
        .order_by(numbered.c.provider_id, numbered.c.position)
    )
    chips: dict[uuid.UUID, list[MenuChip]] = {}
    for provider_id, offering_id, name, amount, unit, currency in rows:
        chips.setdefault(provider_id, []).append(
            MenuChip(
                id=offering_id,
                name=name,
                price_amount=float(amount) if amount else None,
                price_unit=unit,
                price_currency=currency,
            )
        )
    return chips
