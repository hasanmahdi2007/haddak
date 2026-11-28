""" "Know their number? Add it" (B38, docs/LAUNCH_PLAYBOOK.md F2.5).

A listing without a phone (most OpenStreetMap imports) shows this line in
the app. Anyone may send a number; it waits in the founder's queue (the
"Phones" tab of the admin page) until he applies or deletes it. Anonymous,
like suggestions: no user id and no IP is stored.
"""

import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Response
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.auth import require_admin
from app.db import get_db
from app.models import PhoneSuggestion, Provider
from app.rate_limit import limit_phone_suggestions
from app.routers.providers import MAX_OFFSET, get_public_provider
from app.schemas import (
    OwnProvider,
    PhoneSuggestionApply,
    PhoneSuggestionCreated,
    PhoneSuggestionIn,
    PhoneSuggestionList,
)
from app.services.provider_views import to_own

# At most this many different numbers wait for the founder per listing.
MAX_WAITING_PER_LISTING = 5

router = APIRouter(tags=["phone-suggestions"])
admin_router = APIRouter(prefix="/admin", tags=["admin"], dependencies=[Depends(require_admin)])


def needs_a_phone(provider: Provider) -> bool:
    """Only listings nobody owns and that have no number at all. An owner
    adds their own number; we never put a stranger's number on their profile."""
    return provider.owner_user_id is None and provider.phone is None and provider.whatsapp is None


@router.post(
    "/providers/{provider_id}/phone-suggestions",
    response_model=PhoneSuggestionCreated,
    status_code=201,
    dependencies=[Depends(limit_phone_suggestions)],
)
def suggest_phone(provider_id: uuid.UUID, body: PhoneSuggestionIn, db: Session = Depends(get_db)):
    provider = get_public_provider(db, provider_id)
    if not needs_a_phone(provider):
        raise HTTPException(status_code=409, detail="This listing already has a number or an owner")
    # Locked until we commit, so two requests at the same moment cannot both
    # pass the checks below (like `synchronized` on this one listing).
    db.execute(select(Provider.id).where(Provider.id == provider.id).with_for_update())
    waiting = list(
        db.scalars(select(PhoneSuggestion).where(PhoneSuggestion.provider_id == provider.id))
    )
    # The same number again (a double tap, or a second person): nothing new
    # for the founder to check, so the waiting one is the answer.
    for earlier in waiting:
        if earlier.phone == body.phone:
            earlier_id = earlier.id
            db.rollback()  # releases the lock; nothing was changed
            return PhoneSuggestionCreated(id=earlier_id)
    # The caller's own limit is per hour; this one stops a script (or many
    # addresses) filling the founder's queue for one listing.
    if len(waiting) >= MAX_WAITING_PER_LISTING:
        db.rollback()
        raise HTTPException(
            status_code=409, detail="This listing already has numbers waiting for a check"
        )
    suggestion = PhoneSuggestion(provider_id=provider.id, phone=body.phone, note=body.note)
    db.add(suggestion)
    db.commit()
    return PhoneSuggestionCreated(id=suggestion.id)


# ---------- Admin ----------


@admin_router.get("/phone-suggestions", response_model=PhoneSuggestionList)
def list_phone_suggestions(
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0, le=MAX_OFFSET),
    db: Session = Depends(get_db),
):
    """Newest first, each with the listing it is for."""
    query = (
        select(PhoneSuggestion)
        .order_by(PhoneSuggestion.created_at.desc(), PhoneSuggestion.id)
        .limit(limit)
        .offset(offset)
    )
    items = list(db.scalars(query))
    total = db.scalar(select(func.count()).select_from(PhoneSuggestion))
    return {"items": items, "total": total or 0}


@admin_router.post("/phone-suggestions/{suggestion_id}/apply", response_model=OwnProvider)
def apply_phone_suggestion(
    suggestion_id: uuid.UUID,
    body: PhoneSuggestionApply | None = None,
    db: Session = Depends(get_db),
):
    """Put the number on the listing and clear that listing's queue, in one transaction."""
    suggestion = db.get(PhoneSuggestion, suggestion_id)
    if suggestion is None:
        raise HTTPException(status_code=404, detail="Phone suggestion not found")
    # Locked: an owner claiming the listing at this moment waits for us.
    provider = db.scalar(
        select(Provider).where(Provider.id == suggestion.provider_id).with_for_update(of=Provider)
    )
    if not needs_a_phone(provider):
        raise HTTPException(status_code=409, detail="This listing has a number or an owner by now")

    provider.phone = body.phone if body and body.phone else suggestion.phone
    # Every number sent for this listing is dealt with now.
    db.execute(delete(PhoneSuggestion).where(PhoneSuggestion.provider_id == provider.id))
    db.commit()
    db.refresh(provider)
    return to_own(db, provider)


@admin_router.delete("/phone-suggestions/{suggestion_id}", status_code=204)
def delete_phone_suggestion(suggestion_id: uuid.UUID, db: Session = Depends(get_db)):
    suggestion = db.get(PhoneSuggestion, suggestion_id)
    if suggestion is None:
        raise HTTPException(status_code=404, detail="Phone suggestion not found")
    db.delete(suggestion)
    db.commit()
    return Response(status_code=204)
