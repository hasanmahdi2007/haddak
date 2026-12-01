"""Endpoints for the logged-in user's own provider profile."""

import secrets
import uuid
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import get_current_user_id
from app.db import get_db
from app.models import Category, ContactEvent, Provider
from app.rate_limit import limit_writes
from app.schemas import (
    AvailableIn,
    OfferingList,
    OfferingsPut,
    OwnProvider,
    ProviderCreate,
    ProviderStats,
    ProviderUpdate,
)
from app.services import provider_views
from app.services.account_deletion import delete_account
from app.services.contact_stats import current_month_start
from app.services.geo import point_for_storage
from app.services.hire_checks import confirmed_hires
from app.services.knowledge import embed_after_commit, reindex_provider
from app.services.offerings import UnknownOfferingId, offerings_out, replace_offerings
from app.services.provider_views import to_own

router = APIRouter(tags=["me"])

# Share codes use letters and digits that are hard to mix up when read aloud
# or typed from a poster (no 0/o, 1/l/i).
SLUG_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"
SLUG_LENGTH = 6


def random_slug() -> str:
    """A random share code (not yet checked against the database)."""
    return "".join(secrets.choice(SLUG_ALPHABET) for _ in range(SLUG_LENGTH))


def generate_slug(db: Session) -> str:
    """A random share code that no other provider uses yet."""
    while True:
        slug = random_slug()
        already_used = db.scalar(select(Provider.id).where(Provider.slug == slug))
        if already_used is None:
            return slug


# A new random share code is tried this many times if the first one was
# taken by someone else in the same instant (very rare).
SLUG_ATTEMPTS = 3
# Names Postgres gives the UNIQUE rules on providers (see docs/SCHEMA.md).
SLUG_UNIQUE = "providers_slug_key"
OWNER_UNIQUE = "providers_owner_user_id_key"

# Changing one of these on a verified profile sends it back to 'pending'
# (docs/API.md, PATCH /me/provider).
FIELDS_THE_BADGE_VOUCHES_FOR = ("name", "category_id", "phone", "whatsapp")


def violated_constraint(error: IntegrityError) -> str | None:
    """The name of the database rule an INSERT/UPDATE broke, if Postgres says."""
    diag = getattr(error.orig, "diag", None)
    return getattr(diag, "constraint_name", None)


def find_my_provider(db: Session, user_id: uuid.UUID) -> Provider | None:
    return db.scalar(select(Provider).where(Provider.owner_user_id == user_id))


def find_my_provider_for_update(db: Session, user_id: uuid.UUID) -> Provider:
    """My provider, with its row locked until this request commits (404 if none).

    The lock makes my edit and an admin decision on the same profile take
    turns, so neither silently overwrites the other (e.g. me removing my
    proof while the founder approves it).
    """
    provider = db.scalar(
        select(Provider).where(Provider.owner_user_id == user_id).with_for_update(of=Provider)
    )
    if provider is None:
        raise HTTPException(status_code=404, detail="You do not have a provider profile yet")
    return provider


def get_my_provider_or_404(db: Session, user_id: uuid.UUID) -> Provider:
    provider = find_my_provider(db, user_id)
    if provider is None:
        raise HTTPException(status_code=404, detail="You do not have a provider profile yet")
    return provider


def require_category(db: Session, category_id: int) -> None:
    if db.get(Category, category_id) is None:
        raise HTTPException(status_code=400, detail="Unknown category_id")


def require_price_pair(provider: Provider) -> None:
    """After an update: price_amount and price_unit are both set or both empty.

    Checked on the provider (not only on the body) because a PATCH may send
    one of them while the other is already stored. The database has the same
    rule; checking here gives a readable 422 instead of a server error.
    """
    if (provider.price_amount is None) != (provider.price_unit is None):
        raise HTTPException(
            status_code=422, detail="price_amount and price_unit must be set together"
        )


@router.get("/me/provider", response_model=OwnProvider)
def get_my_provider(
    db: Session = Depends(get_db), user_id: uuid.UUID = Depends(get_current_user_id)
):
    return to_own(db, get_my_provider_or_404(db, user_id))


@router.post(
    "/me/provider",
    response_model=OwnProvider,
    status_code=201,
    dependencies=[Depends(limit_writes)],
)
def create_my_provider(
    body: ProviderCreate,
    db: Session = Depends(get_db),
    user_id: uuid.UUID = Depends(get_current_user_id),
):
    already_exists = HTTPException(status_code=409, detail="You already have a provider profile")
    if find_my_provider(db, user_id) is not None:
        raise already_exists
    require_category(db, body.category_id)

    # founding_member and featured_until are not set here: only the admin
    # changes those. The status is not taken from the body either: a profile
    # that comes with proof waits for the founder ('pending'), one without
    # proof is 'unverified'. Both are listed publicly, without the badge.
    fields = dict(
        owner_user_id=user_id,
        source="owner",
        status="pending" if body.verification_doc_url else "unverified",
        name=body.name,
        category_id=body.category_id,
        description=body.description,
        price_text=body.price_text,
        phone=body.phone,
        whatsapp=body.whatsapp,
        location=point_for_storage(body.lat, body.lng),
        area_name=body.area_name,
        photos=body.photos,
        verification_doc_url=body.verification_doc_url,
        show_contact_count=body.show_contact_count,
        opening_hours=body.opening_hours,
        sponsor_hook=body.sponsor_hook,
        price_amount=body.price_amount,
        price_unit=body.price_unit,
        price_currency=body.price_currency,
        price_note=body.price_note,
    )
    for attempt in range(1, SLUG_ATTEMPTS + 1):
        provider = Provider(slug=generate_slug(db), **fields)
        db.add(provider)
        try:
            db.commit()
            break
        except IntegrityError as error:
            db.rollback()
            broken_rule = violated_constraint(error)
            if broken_rule == SLUG_UNIQUE and attempt < SLUG_ATTEMPTS:
                continue  # someone took the same share code in the same instant
            if broken_rule == OWNER_UNIQUE:
                # Two create requests arrived at the same moment; the
                # database's UNIQUE (owner_user_id) rule stopped this one.
                raise already_exists from error
            raise
    db.refresh(provider)
    # Jarak's index (docs/RAG.md): the description and prices are searchable.
    reindex_provider(db, provider.id)
    db.commit()
    return to_own(db, provider)


@router.patch("/me/provider", response_model=OwnProvider, dependencies=[Depends(limit_writes)])
def update_my_provider(
    body: ProviderUpdate,
    db: Session = Depends(get_db),
    user_id: uuid.UUID = Depends(get_current_user_id),
):
    provider = find_my_provider_for_update(db, user_id)

    # Only the fields the app actually sent; everything else stays as it is.
    changes = body.model_dump(exclude_unset=True)

    if "category_id" in changes:
        require_category(db, changes["category_id"])

    # lat and lng live together in one `location` column. If only one of
    # them was sent, keep the other from the current location.
    if "lat" in changes or "lng" in changes:
        new_lat = changes.pop("lat", provider.lat)
        new_lng = changes.pop("lng", provider.lng)
        provider.location = point_for_storage(new_lat, new_lng)

    # A verified badge vouches for this name, this trade and these numbers.
    # If the owner changes any of them, the founder checks again: the
    # profile goes back to 'pending' (badge hidden) until re-verified.
    # Location, photos, description, hours and prices keep the badge.
    if provider.status == "verified" and any(
        field_name in changes and changes[field_name] != getattr(provider, field_name)
        for field_name in FIELDS_THE_BADGE_VOUCHES_FOR
    ):
        provider.status = "pending"

    # Proof and status. Only these two moves are possible here; a rejected
    # profile stays rejected.
    if "verification_doc_url" in changes:
        new_proof = changes["verification_doc_url"]
        if provider.status == "unverified" and new_proof:
            # New proof goes to the founder's queue. Re-sending the URL that
            # is already stored (e.g. a proof the founder declined) does not.
            if new_proof != provider.verification_doc_url:
                provider.status = "pending"
        elif provider.status == "pending" and not new_proof:
            # Proof removed: nothing is left for the founder to check.
            provider.status = "unverified"

    for field_name, value in changes.items():
        setattr(provider, field_name, value)
    require_price_pair(provider)
    # The description and prices are in Jarak's index (docs/RAG.md): same
    # transaction, so the index never disagrees with the profile.
    db.flush()
    reindex_provider(db, provider.id)

    db.commit()
    db.refresh(provider)
    return to_own(db, provider)


@router.put(
    "/me/provider/available", response_model=OwnProvider, dependencies=[Depends(limit_writes)]
)
def set_available_now(
    body: AvailableIn,
    db: Session = Depends(get_db),
    user_id: uuid.UUID = Depends(get_current_user_id),
):
    """Switch on "Available now" for 2, 4 or 8 hours. Sending it again
    restarts the count from now."""
    provider = get_my_provider_or_404(db, user_id)
    # Read the clock through the module so tests can replace it.
    provider.available_until = provider_views.current_time() + timedelta(hours=body.hours)
    db.commit()
    db.refresh(provider)
    return to_own(db, provider)


@router.delete("/me/provider/available", status_code=204, dependencies=[Depends(limit_writes)])
def clear_available_now(
    db: Session = Depends(get_db), user_id: uuid.UUID = Depends(get_current_user_id)
):
    """Switch "Available now" off. 204 also when it was already off."""
    provider = get_my_provider_or_404(db, user_id)
    provider.available_until = None
    db.commit()
    return Response(status_code=204)


@router.get("/me/provider/offerings", response_model=OfferingList)
def get_my_offerings(
    db: Session = Depends(get_db), user_id: uuid.UUID = Depends(get_current_user_id)
):
    """My menu and services, in my order (docs/API.md "Menu and services")."""
    provider = get_my_provider_or_404(db, user_id)
    return OfferingList(items=offerings_out(db, provider.id))


@router.put(
    "/me/provider/offerings", response_model=OfferingList, dependencies=[Depends(limit_writes)]
)
def put_my_offerings(
    body: OfferingsPut,
    db: Session = Depends(get_db),
    user_id: uuid.UUID = Depends(get_current_user_id),
):
    """Replace my whole menu. Items with an id are updated (their stars stay),
    items without one are added, the rest are deleted. Jarak's index is updated
    in the same transaction; the meaning vectors are made right after."""
    provider = find_my_provider_for_update(db, user_id)
    try:
        replace_offerings(db, provider, body.items)
    except UnknownOfferingId as error:
        db.rollback()
        raise HTTPException(status_code=422, detail=str(error)) from error
    db.commit()
    embed_after_commit(db, provider.id)
    return OfferingList(items=offerings_out(db, provider.id))


@router.get("/me/provider/stats", response_model=ProviderStats)
def get_my_stats(db: Session = Depends(get_db), user_id: uuid.UUID = Depends(get_current_user_id)):
    """How many views, WhatsApp taps and call taps my profile got this month,
    and how many confirmed hires it had in the last 90 days."""
    provider = get_my_provider_or_404(db, user_id)

    month_start = current_month_start()

    rows = db.execute(
        select(ContactEvent.type, func.count())
        .where(ContactEvent.provider_id == provider.id, ContactEvent.created_at >= month_start)
        .group_by(ContactEvent.type)
    )
    counts = {event_type: count for event_type, count in rows}

    return ProviderStats(
        month=month_start.strftime("%Y-%m"),
        views=counts.get("view", 0),
        whatsapp=counts.get("whatsapp", 0),
        calls=counts.get("call", 0),
        confirmed_hires=confirmed_hires(db, provider.id),
    )


@router.delete("/me", status_code=204, dependencies=[Depends(limit_writes)])
def delete_my_account(
    db: Session = Depends(get_db), user_id: uuid.UUID = Depends(get_current_user_id)
):
    """Delete my account and everything Haddak keeps about me (see
    app/services/account_deletion.py). Cannot be undone. Answers 204 again if
    called twice: there is simply nothing left to delete."""
    delete_account(db, user_id)
    return Response(status_code=204)
