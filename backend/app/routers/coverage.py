"""Admin: area coverage (B39). The numbers come from app/services/coverage.py."""

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import require_admin
from app.db import get_db
from app.models import Place
from app.schemas import CoverageOut
from app.services.coverage import area_coverage

router = APIRouter(prefix="/admin", tags=["admin"], dependencies=[Depends(require_admin)])


@router.get("/coverage", response_model=CoverageOut)
def coverage(
    place: str | None = Query(default=None, max_length=100),
    days: int = Query(default=90, ge=1, le=365),
    db: Session = Depends(get_db),
):
    """The busiest areas (or one area by slug) with their most-searched categories."""
    chosen = None
    if place is not None:
        chosen = db.scalar(select(Place).where(Place.slug == place))
        if chosen is None:
            raise HTTPException(status_code=404, detail="Unknown place")
    return area_coverage(db, days, chosen)
