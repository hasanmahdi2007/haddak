"""Security review (2026-11-28) of street capture, claim codes, phone
suggestions and area coverage (B37-B39). Each test here failed before its
fix, except two guards (the admin key sweep and the claim code race) that
check protections which already held.
"""

import importlib.util
import logging
import re
import threading
import uuid
from pathlib import Path

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from fastapi.testclient import TestClient
from sqlalchemy import func, select, text
from sqlalchemy.orm import Session

from app.db import engine
from app.main import app
from app.models import CaptureUser, Claim, ClaimCode, PhoneSuggestion, Place, Provider, SearchLog
from app.schemas import check_phone
from app.services.claim_codes import create_claim_code
from tests.conftest import (
    ADMIN_HEADERS,
    CENTER_LAT,
    CENTER_LNG,
    auth_headers,
    make_category,
    make_provider,
)

HAMRA = (33.8960, 35.4820)
MIGRATION_0020 = (
    Path(__file__).resolve().parent.parent / "alembic/versions/0020_street_capture_and_coverage.py"
)


# ---------- street capture must not hand out an owner's private proof ----------


def test_capture_of_an_owned_listing_does_not_show_the_owners_proof(client, db):
    """A student captain capturing a shop that is already claimed must not get
    the owner's proof document (a signed link to an ID or licence)."""
    bakery = make_category(db, "bakery")
    owned = make_provider(db, bakery, "Abou Ali Bakery", status="pending")
    assert owned.verification_doc_url  # the owner sent proof
    captain = uuid.uuid4()
    db.add(CaptureUser(user_id=captain, note="Captain"))
    db.commit()

    response = client.post(
        "/api/v1/capture",
        json={
            "name": "Abou Ali Bakery",
            "phone": "+9611345678",
            "category_id": bakery.id,
            "lat": CENTER_LAT,
            "lng": CENTER_LNG,
        },
        headers=auth_headers(captain),
    )
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["outcome"] == "already_listed"
    assert body["provider"]["id"] == str(owned.id)
    assert body["provider"]["verification_doc_url"] is None


# ---------- phone numbers: Western digits only ----------


@pytest.mark.parametrize(
    "phone",
    [
        "+٩٦١٧٠١٢٣٤٥٦",  # Arabic-Indic digits: Python's \d accepts them
        "+۹۶۱۷۰۱۲۳۴۵۶",  # Persian digits
        "+96170123456\n",  # `$` also matches before a final newline
    ],
)
def test_phone_check_accepts_only_western_digits(phone):
    with pytest.raises(ValueError):
        check_phone(phone)


def test_a_zero_after_lebanons_country_code_is_dropped(client, db):
    """ "+961 03 123 456" (the local 0 kept after +961) cannot be dialled;
    the OSM import already drops that 0, the API did not."""
    assert check_phone("+96103123456") == "+9613123456"
    assert check_phone("+96170123456") == "+96170123456"
    listing = no_phone_listing(db)
    response = client.post(
        f"/api/v1/providers/{listing.id}/phone-suggestions", json={"phone": "+96103123456"}
    )
    assert response.status_code == 201
    assert db.scalar(select(PhoneSuggestion.phone)) == "+9613123456"


def test_phone_suggestion_with_arabic_digits_is_refused(client, db):
    """wa.me and tel: links drop such digits, so the listing would get a dead number."""
    bakery = make_category(db, "bakery")
    listing = make_provider(db, bakery, "Bakery", claimed=False, source="osm")
    listing.phone = None
    db.commit()
    response = client.post(
        f"/api/v1/providers/{listing.id}/phone-suggestions", json={"phone": "+٩٦١٧٠١٢٣٤٥٦"}
    )
    assert response.status_code == 422
    assert db.scalar(select(func.count()).select_from(PhoneSuggestion)) == 0


# ---------- phone suggestions: one person cannot flood a listing ----------


def no_phone_listing(db):
    bakery = make_category(db, "bakery")
    listing = make_provider(db, bakery, "Bakery", claimed=False, source="osm")
    listing.phone = None
    db.commit()
    return listing


def test_the_same_number_twice_is_stored_once(client, db):
    listing = no_phone_listing(db)
    url = f"/api/v1/providers/{listing.id}/phone-suggestions"
    first = client.post(url, json={"phone": "+96170123456"})
    second = client.post(url, json={"phone": "+96170123456", "note": "again"})
    assert first.status_code == 201 and second.status_code == 201
    assert first.json()["id"] == second.json()["id"]
    assert db.scalar(select(func.count()).select_from(PhoneSuggestion)) == 1


def test_a_listing_holds_a_few_waiting_numbers_at_most(client, db, clock):
    listing = no_phone_listing(db)
    url = f"/api/v1/providers/{listing.id}/phone-suggestions"
    for index in range(5):
        assert client.post(url, json={"phone": f"+9617012345{index}"}).status_code == 201
    clock.advance(60 * 60)  # a new hour: the caller's own limit is not what stops it
    response = client.post(url, json={"phone": "+96170999999"})
    assert response.status_code == 409
    assert "waiting" in response.json()["detail"]
    assert db.scalar(select(func.count()).select_from(PhoneSuggestion)) == 5


# ---------- search_log: no errors for unknown categories, no flooding ----------


def test_search_with_an_unknown_category_logs_no_error(client, db, caplog):
    """An unknown category_id is an empty result; it must not reach Sentry
    (error level) once per request, which anyone could repeat 120 times a minute."""
    with caplog.at_level(logging.ERROR, logger="haddak.coverage"):
        response = client.get(
            "/api/v1/providers/search",
            params={"lat": HAMRA[0], "lng": HAMRA[1], "radius_m": 1000, "category_id": 999999},
        )
    assert response.status_code == 200
    assert [r for r in caplog.records if r.levelno >= logging.ERROR] == []
    assert db.scalar(select(func.count()).select_from(SearchLog)) == 0


def test_one_caller_counts_a_limited_number_of_searches_an_hour(client, db, clock):
    """Each search wrote a row: 120 a minute from one script fills the
    database (the free plan turns read-only at 500 MB) and skews Coverage."""
    pharmacy = make_category(db, "pharmacy")
    params = {"lat": HAMRA[0], "lng": HAMRA[1], "radius_m": 1000, "category_id": pharmacy.id}
    for _ in range(100):
        assert client.get("/api/v1/providers/search", params=params).status_code == 200
    counted = db.scalar(select(func.count()).select_from(SearchLog))
    assert counted == 30

    clock.advance(60 * 60 + 1)  # an hour later the caller counts again
    assert client.get("/api/v1/providers/search", params=params).status_code == 200
    assert db.scalar(select(func.count()).select_from(SearchLog)) == 31


def test_signed_in_callers_are_counted_each_on_their_own(client, db):
    pharmacy = make_category(db, "pharmacy")
    params = {"lat": HAMRA[0], "lng": HAMRA[1], "radius_m": 1000, "category_id": pharmacy.id}
    for _ in range(35):
        client.get("/api/v1/providers/search", params=params, headers=auth_headers(uuid.uuid4()))
    # 35 different people behind one address: all counted (the IP backstop is 300).
    assert db.scalar(select(func.count()).select_from(SearchLog)) == 35


def test_the_assistant_counts_a_limited_number_of_searches_too(client, db, clock):
    make_category(db, "pharmacy")
    for _ in range(3):
        for _request in range(15):  # under the assistant's 20 a minute
            response = client.post(
                "/api/v1/assist", json={"text": "Pharmacy", "lat": HAMRA[0], "lng": HAMRA[1]}
            )
            assert response.status_code == 200
        clock.advance(61)
    hamra_id = db.scalar(select(Place.id).where(Place.slug == "hamra"))
    rows = db.scalars(select(SearchLog).where(SearchLog.place_id == hamra_id)).all()
    assert len(rows) == 30


# ---------- migration 0020 can be undone with captured listings in it ----------


def load_0020():
    spec = importlib.util.spec_from_file_location("migration_0020", MIGRATION_0020)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_0020_downgrade_works_when_captured_listings_exist(db):
    bakery = make_category(db, "bakery")
    with engine.connect() as connection:
        transaction = connection.begin()
        try:
            # The listing lives only inside this transaction.
            session = Session(bind=connection, join_transaction_mode="create_savepoint")
            make_provider(session, bakery, "Captured", claimed=False, source="capture")
            session.close()

            with Operations.context(MigrationContext.configure(connection)):
                load_0020().downgrade()  # raised a CHECK violation before the fix

            sources = connection.scalars(text("SELECT source FROM providers")).all()
            assert "capture" not in sources
        finally:
            transaction.rollback()


# ---------- every admin route needs the admin key ----------


def admin_operations():
    for path, methods in app.openapi()["paths"].items():
        if path.startswith("/api/v1/admin"):
            for method in methods:
                yield method.upper(), path


def test_every_admin_route_refuses_a_missing_wrong_or_empty_key(client):
    operations = list(admin_operations())
    assert len(operations) > 20  # the sweep really found the routes
    for method, path in operations:
        # Ids do not matter: the key is checked before anything else.
        url = re.sub(r"\{[^}]+\}", str(uuid.uuid4()), path)
        for headers in ({}, {"X-Admin-Key": "wrong"}, {"X-Admin-Key": ""}):
            response = client.request(method, url, headers=headers)
            assert response.status_code == 401, (method, path, headers, response.status_code)
    # And the right key gets through (sanity check of the sweep itself).
    assert client.get("/api/v1/admin/capture-users", headers=ADMIN_HEADERS).status_code == 200


# ---------- one claim code, two people at the same moment ----------


def test_two_people_using_one_code_at_once_give_one_owner(db):
    """Both requests run in parallel threads; the listing's row lock makes
    them take turns, so exactly one becomes the owner."""
    bakery = make_category(db, "bakery")
    listing = make_provider(db, bakery, "Bakery", claimed=False, source="capture")
    code, _ = create_claim_code(db, listing.id)
    db.commit()

    barrier = threading.Barrier(2)
    statuses = []

    def redeem():
        user_client = TestClient(app)
        barrier.wait()
        response = user_client.post(
            f"/api/v1/providers/{listing.id}/claim",
            json={"claim_code": code},
            headers=auth_headers(uuid.uuid4()),
        )
        statuses.append(response.status_code)

    threads = [threading.Thread(target=redeem) for _ in range(2)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=30)

    assert sorted(statuses) == [201, 409]
    db.expire_all()
    assert db.scalar(select(func.count()).select_from(Claim).where(Claim.status == "approved")) == 1
    assert db.get(Provider, listing.id).owner_user_id is not None
    assert db.scalar(select(ClaimCode.used_at)) is not None
