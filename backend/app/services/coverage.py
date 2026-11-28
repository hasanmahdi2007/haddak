"""Area coverage (B39, docs/LAUNCH_PLAYBOOK.md F2): "is this area full yet?"

Two halves:

- record_search_demand(): each category search adds a `search_log` row with
  the area it happened in (no user, no IP, no position).
- area_coverage(): per area, the 20 most-searched categories and how many
  listings with a phone each has within 1 km of the area's centre. An area is
  full when every one of them has at least TARGET_LISTINGS.
"""

import logging
import uuid
from collections.abc import Iterator
from contextlib import contextmanager
from contextvars import ContextVar
from datetime import UTC, datetime, timedelta

from sqlalchemy import select, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.models import PUBLIC_STATUSES, Category, Place
from app.rate_limit import COUNTED_SEARCHES_PER_HOUR, ONE_HOUR, caller_has_room
from app.services.search import category_children

logger = logging.getLogger("haddak.coverage")

TOP_CATEGORIES = 20
TOP_AREAS = 20
RADIUS_M = 1000
TARGET_LISTINGS = 3

# One row per category, with the area found in the same statement: the place
# whose circle (radius_m) holds the search centre, the nearest centre first.
INSERT_SEARCH_SQL = text(
    """
    INSERT INTO search_log (category_id, place_id)
    SELECT category_id, (
        SELECT p.id FROM places p
        WHERE ST_DWithin(p.location, ST_GeogFromText(:point), p.radius_m)
        ORDER BY ST_Distance(p.location, ST_GeogFromText(:point)), p.id
        LIMIT 1
    )
    FROM unnest(CAST(:category_ids AS integer[])) AS category_id
    """
)

# Who is searching right now: (IP, user id or None). The route sets it for
# one request with searches_by(); like a ThreadLocal in Java, so the
# assistant's code in between does not have to pass it along.
_searching_caller: ContextVar[tuple[str, uuid.UUID | None] | None] = ContextVar(
    "searching_caller", default=None
)


@contextmanager
def searches_by(ip: str, user_id: uuid.UUID | None) -> Iterator[None]:
    token = _searching_caller.set((ip, user_id))
    try:
        yield
    finally:
        _searching_caller.reset(token)


def caller_may_be_counted() -> bool:
    """At most COUNTED_SEARCHES_PER_HOUR searches per caller are written.

    Without it one script could add 120 rows a minute (the search limit),
    filling the database and making any area look in demand. Counted in
    memory like the rate limits, so nothing about the caller is stored.
    """
    caller = _searching_caller.get()
    if caller is None:  # not from a route (a script or a test)
        return True
    ip, user_id = caller
    return caller_has_room("counted-searches", ip, user_id, COUNTED_SEARCHES_PER_HOUR, ONE_HOUR)


def record_search_demand(db: Session, category_ids: list[int], lat: float, lng: float) -> None:
    """Remember that these categories were searched here. Commits.

    Best effort, like assist_log: the search answer is already made, and a
    user must get it even when this row cannot be written.
    """
    # An unknown id (a search for it is simply empty) would fail on the
    # foreign key and log an error on every such request: left out. The
    # category tree is already in memory (services/search.py).
    known = category_children(db)
    category_ids = [category_id for category_id in category_ids if category_id in known]
    if not category_ids or not caller_may_be_counted():
        return
    try:
        # A savepoint: if this insert fails, only it is undone, never other
        # work of the same request that is not committed yet (the assistant's
        # allowance, for example).
        with db.begin_nested():
            db.execute(
                INSERT_SEARCH_SQL,
                {"point": f"SRID=4326;POINT({lng} {lat})", "category_ids": list(category_ids)},
            )
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        logger.exception("coverage: could not write search_log; the search answer is sent anyway")


# Searches per area in the window, busiest first.
AREAS_SQL = text(
    """
    SELECT place_id, count(*) AS searches
    FROM search_log
    WHERE created_at >= :since AND place_id IS NOT NULL
    GROUP BY place_id
    ORDER BY searches DESC, place_id
    LIMIT :limit
    """
)

# One area's most searched categories (ties: lower category id first).
TOP_CATEGORIES_SQL = text(
    """
    SELECT category_id, count(*) AS searches
    FROM search_log
    WHERE created_at >= :since AND place_id = :place_id
    GROUP BY category_id
    ORDER BY searches DESC, category_id
    LIMIT :limit
    """
)

# For each category: public listings with a phone (or WhatsApp) in it or in
# one of its children (search does the same), within :radius of the centre.
LISTINGS_WITH_PHONE_SQL = text(
    """
    -- DISTINCT: a listing in the category itself meets one row per child.
    SELECT c.id, count(DISTINCT p.id) AS listings
    FROM categories c
    LEFT JOIN categories child ON child.parent_id = c.id
    LEFT JOIN providers p
      ON (p.category_id = c.id OR p.category_id = child.id)
     AND p.status = ANY(:statuses)
     AND (p.phone IS NOT NULL OR p.whatsapp IS NOT NULL)
     AND ST_DWithin(p.location, (SELECT location FROM places WHERE id = :place_id), :radius)
    WHERE c.id = ANY(:category_ids)
    GROUP BY c.id
    """
)


def one_area(db: Session, place: Place, since: datetime) -> dict:
    top = db.execute(
        TOP_CATEGORIES_SQL, {"since": since, "place_id": place.id, "limit": TOP_CATEGORIES}
    ).all()
    category_ids = [category_id for category_id, _ in top]
    counts: dict[int, int] = {}
    if category_ids:
        counts = dict(
            db.execute(
                LISTINGS_WITH_PHONE_SQL,
                {
                    "statuses": list(PUBLIC_STATUSES),
                    "place_id": place.id,
                    "radius": RADIUS_M,
                    "category_ids": category_ids,
                },
            ).all()
        )
    categories = {
        c.id: c for c in db.scalars(select(Category).where(Category.id.in_(category_ids)))
    }

    rows = []
    for category_id, searches in top:
        listings = counts.get(category_id, 0)
        rows.append(
            {
                "category": categories[category_id],
                "searches": searches,
                "listings_with_phone": listings,
                "full": listings >= TARGET_LISTINGS,
            }
        )
    categories_full = sum(1 for row in rows if row["full"])
    return {
        "place": place,
        "searches": 0,  # filled in by area_coverage()
        "categories_full": categories_full,
        "full": bool(rows) and categories_full == len(rows),
        "categories": rows,
    }


def area_coverage(db: Session, days: int, place: Place | None = None) -> dict:
    since = datetime.now(UTC) - timedelta(days=days)
    if place is not None:
        areas = [(place, area_search_count(db, place.id, since))]
    else:
        busiest = db.execute(AREAS_SQL, {"since": since, "limit": TOP_AREAS}).all()
        place_ids = [place_id for place_id, _ in busiest]
        places = {p.id: p for p in db.scalars(select(Place).where(Place.id.in_(place_ids)))}
        areas = [(places[place_id], searches) for place_id, searches in busiest]

    result = []
    for area_place, searches in areas:
        area = one_area(db, area_place, since)
        area["searches"] = searches  # every search in the area, not only the top 20
        result.append(area)
    return {"days": days, "radius_m": RADIUS_M, "target": TARGET_LISTINGS, "areas": result}


def area_search_count(db: Session, place_id: int, since: datetime) -> int:
    return db.scalar(
        text("SELECT count(*) FROM search_log WHERE place_id = :place_id AND created_at >= :since"),
        {"place_id": place_id, "since": since},
    )
