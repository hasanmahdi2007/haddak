"""Street capture (B37, docs/LAUNCH_PLAYBOOK.md F2.2; contract in docs/API.md).

Walk a street, photograph a sign, the GPS sets the pin, type name, phone and
category: about 30 seconds a shop. A shop already on Haddak nearby gets the
phone instead of a duplicate, and an unclaimed listing gets a one-time claim
code for the poster.

Who may capture: the phone sends the normal sign-in token, and the user id
must be in `capture_users`. The admin key is never used from the app: it
would be readable from the public app or a lost phone, and it opens every
admin route (docs/SYSTEM_DESIGN.md §5). The founder manages the list with
the admin routes at the end of this file.
"""

import math
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth import get_current_user_id, require_admin
from app.db import get_db
from app.models import CaptureUser, Place, Provider, StreetCapture
from app.rate_limit import limit_captures
from app.routers.me import generate_slug, require_category
from app.routers.providers import MAX_OFFSET
from app.schemas import (
    AdminCaptureList,
    CaptureAccess,
    CaptureIn,
    CaptureResult,
    CaptureUserIn,
    CaptureUserList,
    CaptureUserOut,
)
from app.services.capture_matching import find_existing_listing
from app.services.claim_codes import create_claim_code
from app.services.geo import point_for_storage
from app.services.provider_views import to_own

router = APIRouter(tags=["capture"])
admin_router = APIRouter(prefix="/admin", tags=["admin"], dependencies=[Depends(require_admin)])

# Used as the area when no place is known at all (an empty database).
FALLBACK_AREA = "Lebanon"


def is_capture_user(db: Session, user_id: uuid.UUID) -> bool:
    return db.get(CaptureUser, user_id) is not None


def require_capture_user(
    db: Session = Depends(get_db), user_id: uuid.UUID = Depends(get_current_user_id)
) -> uuid.UUID:
    """Dependency: a signed-in user on the capture list (403 otherwise)."""
    if not is_capture_user(db, user_id):
        raise HTTPException(
            status_code=403, detail="Street capture is not enabled for this account"
        )
    return user_id


@router.get("/capture/access", response_model=CaptureAccess)
def capture_access(
    db: Session = Depends(get_db), user_id: uuid.UUID = Depends(get_current_user_id)
):
    """Never 403: the app asks this to decide whether to show the capture screen."""
    return CaptureAccess(allowed=is_capture_user(db, user_id), user_id=user_id)


def nearest_area_name(db: Session, lat: float, lng: float) -> str:
    """The English name of the closest place (the OSM import does the same)."""
    places = db.execute(select(Place.name_en, Place.lat, Place.lng)).all()
    best_name, best_distance = FALLBACK_AREA, math.inf
    for name, place_lat, place_lng in places:
        # A flat-earth distance is enough to pick the nearest of a few dozen towns.
        dx = (place_lng - lng) * math.cos(math.radians(lat))
        dy = place_lat - lat
        if dx * dx + dy * dy < best_distance:
            best_name, best_distance = name, dx * dx + dy * dy
    return best_name


@router.post(
    "/capture",
    response_model=CaptureResult,
    status_code=201,
    # The rate limit runs before the login check, like the other write routes.
    dependencies=[Depends(limit_captures)],
)
def capture_shop(
    body: CaptureIn,
    db: Session = Depends(get_db),
    user_id: uuid.UUID = Depends(require_capture_user),
):
    require_category(db, body.category_id)

    existing_id = find_existing_listing(db, body.name, body.lat, body.lng)
    if existing_id is not None:
        # Locked: an owner claiming it or the admin editing it at the same
        # moment take turns with us.
        provider = db.scalar(
            select(Provider).where(Provider.id == existing_id).with_for_update(of=Provider)
        )
        if provider.phone is None and provider.whatsapp is None and provider.owner_user_id is None:
            # The point of the walk: an OpenStreetMap listing gets its number.
            # Nothing else changes (source stays 'osm' for the attribution).
            provider.phone = body.phone
            outcome = "phone_added"
        else:
            # Already has a number or an owner: never overwrite what is there.
            outcome = "already_listed"
    else:
        provider = Provider(
            owner_user_id=None,
            source="capture",
            status="unverified",
            slug=generate_slug(db),
            name=body.name,
            category_id=body.category_id,
            description="",
            phone=body.phone,
            location=point_for_storage(body.lat, body.lng),
            area_name=body.area_name or nearest_area_name(db, body.lat, body.lng),
        )
        db.add(provider)
        db.flush()  # gives the new listing its id
        outcome = "created"

    code, expires_at = None, None
    if provider.owner_user_id is None:
        code, expires_at = create_claim_code(db, provider.id)

    db.add(
        StreetCapture(
            provider_id=provider.id, user_id=user_id, photo_url=body.photo_url, outcome=outcome
        )
    )
    # One transaction: the listing (or its new phone), the code and the record.
    db.commit()
    db.refresh(provider)
    listing = to_own(db, provider)
    # The capturer may be a student captain, not the owner: an owner's proof
    # (a signed link to their ID or licence) is for the founder only.
    listing.verification_doc_url = None
    return CaptureResult(
        outcome=outcome,
        provider=listing,
        claim_code=code,
        claim_code_expires_at=expires_at,
    )


# ---------- Admin: who may capture, and what was captured ----------


@admin_router.get("/capture-users", response_model=CaptureUserList)
def list_capture_users(db: Session = Depends(get_db)):
    users = db.scalars(select(CaptureUser).order_by(CaptureUser.created_at, CaptureUser.user_id))
    return {"items": list(users)}


@admin_router.put("/capture-users/{user_id}", response_model=CaptureUserOut)
def put_capture_user(
    user_id: uuid.UUID, body: CaptureUserIn | None = None, db: Session = Depends(get_db)
):
    """Add a user id to the list, or change its note."""
    note = body.note if body else None
    user = db.get(CaptureUser, user_id)
    if user is None:
        user = CaptureUser(user_id=user_id, note=note or None)
        db.add(user)
    else:
        user.note = note or None
    db.commit()
    db.refresh(user)
    return user


@admin_router.delete("/capture-users/{user_id}", status_code=204)
def delete_capture_user(user_id: uuid.UUID, db: Session = Depends(get_db)):
    user = db.get(CaptureUser, user_id)
    if user is not None:
        db.delete(user)
        db.commit()
    return Response(status_code=204)


@admin_router.get("/captures", response_model=AdminCaptureList)
def list_captures(
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0, le=MAX_OFFSET),
    db: Session = Depends(get_db),
):
    """The latest captures, newest first, with the listing they went to."""
    query = (
        select(StreetCapture)
        .order_by(StreetCapture.created_at.desc(), StreetCapture.id)
        .limit(limit)
        .offset(offset)
    )
    items = list(db.scalars(query))
    total = db.scalar(select(func.count()).select_from(StreetCapture))
    return {"items": items, "total": total or 0}
