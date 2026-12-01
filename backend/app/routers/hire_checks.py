"""Hire checks ("Did you hire them?"): my pending questions, answering one,
and the quick questions after "Yes" (docs/RAG.md section 10).

The checks themselves are created in routers/providers.py, when a signed-in
user taps WhatsApp or Call. The rules live in services/hire_checks.py.
"""

import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import get_current_user_id
from app.db import get_db
from app.models import HireCheck, HireFeedback, Offering, Provider
from app.rate_limit import limit_writes
from app.schemas import HireAnswerIn, HireCheckList, HireCheckOut, HireFeedbackIn
from app.services.hire_checks import pending_checks
from app.services.offerings import menu_chips
from app.services.provider_views import to_summaries

router = APIRouter(tags=["hire checks"])


@router.get("/me/hire-checks/pending", response_model=HireCheckList)
def list_my_pending_checks(
    db: Session = Depends(get_db),
    user_id: uuid.UUID = Depends(get_current_user_id),
):
    """Up to 3 unanswered checks, made 12 hours to 14 days ago, newest first."""
    checks = pending_checks(db, user_id)
    if not checks:
        return HireCheckList(items=[])

    # Load all the providers in one query, then build their summaries together.
    provider_ids = [check.provider_id for check in checks]
    providers = {p.id: p for p in db.scalars(select(Provider).where(Provider.id.in_(provider_ids)))}
    summaries = to_summaries(db, [(providers[pid], None) for pid in provider_ids])
    # The menu chips for "What did you get?", for all of them in one query.
    menus = menu_chips(db, provider_ids)

    items = [
        HireCheckOut(
            id=check.id,
            contact_type=check.contact_type,
            contacted_at=check.contacted_at,
            provider=summary,
            menu=menus.get(check.provider_id, []),
        )
        for check, summary in zip(checks, summaries, strict=True)
    ]
    return HireCheckList(items=items)


@router.post("/me/hire-checks/{check_id}", status_code=204, dependencies=[Depends(limit_writes)])
def answer_check(
    check_id: uuid.UUID,
    body: HireAnswerIn,
    db: Session = Depends(get_db),
    user_id: uuid.UUID = Depends(get_current_user_id),
):
    """Answer "Did you hire them?" once: hired, not_yet or no_answer."""
    # FOR UPDATE: two answers sent at the same moment take turns, so the
    # second one sees the first and gets 409 instead of overwriting it.
    check = db.scalar(select(HireCheck).where(HireCheck.id == check_id).with_for_update())

    # Someone else's check answers 404, exactly like a missing one, so ids
    # of other people's checks cannot be discovered.
    if check is None or check.user_id != user_id:
        raise HTTPException(status_code=404, detail="Hire check not found")
    if check.answer is not None:
        raise HTTPException(status_code=409, detail="This hire check was already answered")

    check.answer = body.answer
    check.answered_at = datetime.now(UTC)
    db.commit()
    return Response(status_code=204)


@router.put(
    "/me/hire-checks/{check_id}/feedback",
    status_code=204,
    dependencies=[Depends(limit_writes)],
)
def put_hire_feedback(
    check_id: uuid.UUID,
    body: HireFeedbackIn,
    db: Session = Depends(get_db),
    user_id: uuid.UUID = Depends(get_current_user_id),
):
    """The quick questions after "Yes, I hired them": what they got, what they
    paid, stars for that item. Sending again replaces the earlier answer."""
    check = db.scalar(select(HireCheck).where(HireCheck.id == check_id).with_for_update())
    if check is None or check.user_id != user_id:
        raise HTTPException(status_code=404, detail="Hire check not found")
    if check.answer != "hired":
        raise HTTPException(status_code=409, detail='Answer "hired" before these questions')
    if body.offering_id is not None:
        offering = db.get(Offering, body.offering_id)
        if offering is None or offering.provider_id != check.provider_id:
            raise HTTPException(status_code=422, detail="That item is not on this business's menu")

    feedback = db.get(HireFeedback, check.id)
    if feedback is None:
        feedback = HireFeedback(
            hire_check_id=check.id, user_id=user_id, provider_id=check.provider_id
        )
        db.add(feedback)
    feedback.offering_id = body.offering_id
    feedback.price_amount = body.price_amount
    feedback.price_currency = body.price_currency
    feedback.rating = body.rating
    # A replaced answer counts as the newest (the stars use each customer's newest).
    feedback.created_at = datetime.now(UTC)
    db.commit()
    return Response(status_code=204)
