"""Fair price: GET /prices/usual (docs/API.md, docs/FAIR_PRICE.md phase 1)."""

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.db import get_db
from app.rate_limit import limit_reads
from app.schemas import MAX_INT32, PriceRegion, UsualPrice
from app.services.prices import (
    active_job,
    job_for_search,
    known_category,
    region_at,
    usual_price,
)
from app.services.provider_views import current_date
from app.services.search import search_text_problem

router = APIRouter(tags=["prices"])


@router.get(
    "/prices/usual",
    # `UsualPrice | None`: the answer is JSON null when there is no number yet.
    response_model=UsualPrice | None,
    dependencies=[Depends(limit_reads)],
)
def get_usual_price(
    # Which job: a job slug, or a category / search text as in the search line.
    job: str | None = Query(default=None, min_length=3, max_length=80),
    category_id: int | None = Query(default=None, ge=1, le=MAX_INT32),
    q: str | None = Query(default=None, min_length=2, max_length=60),
    # Where: a region, or a point (the region of the nearest place).
    region: PriceRegion | None = None,
    lat: float | None = Query(default=None, ge=-90, le=90),
    lng: float | None = Query(default=None, ge=-180, le=180),
    db: Session = Depends(get_db),
):
    if job is None and category_id is None and q is None:
        raise HTTPException(status_code=422, detail="Send job, category_id or q")
    if region is None and (lat is None or lng is None):
        raise HTTPException(status_code=422, detail="Send region, or lat and lng")
    # Same rule as the search box (B40): q needs a letter or a digit.
    q_problem = search_text_problem(q) if q is not None else None
    if q_problem is not None:
        raise HTTPException(status_code=422, detail=f"q: {q_problem}")

    if job is not None:
        price_job = active_job(db, job)
        if price_job is None:
            raise HTTPException(status_code=404, detail="Unknown job")
    else:
        if category_id is not None and not known_category(db, category_id):
            return None
        price_job = job_for_search(db, category_id, q)
        if price_job is None:
            return None

    if region is None:
        region = region_at(db, lat, lng)
        if region is None:
            return None
    return usual_price(db, price_job, region, current_date())
