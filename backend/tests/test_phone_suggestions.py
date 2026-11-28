""" "Know their number? Add it" (B38): stored, then applied by the admin."""

import uuid

from sqlalchemy import select

from app.models import PhoneSuggestion
from tests.conftest import ADMIN_HEADERS, make_category, make_provider


def listing_without_phone(db, name="Pharmacie Hamra"):
    category = make_category(db, "pharmacy")
    provider = make_provider(db, category, name, status="unverified", claimed=False, source="osm")
    provider.phone = None
    db.commit()
    return provider


def suggest(client, provider_id, **body):
    return client.post(f"/api/v1/providers/{provider_id}/phone-suggestions", json=body)


def test_suggestion_is_stored_and_admin_applies_it(client, db):
    listing = listing_without_phone(db)
    response = suggest(client, listing.id, phone="+9611345678", note="It's on their sign.")
    assert response.status_code == 201, response.text

    queue = client.get("/api/v1/admin/phone-suggestions", headers=ADMIN_HEADERS).json()
    assert queue["total"] == 1
    item = queue["items"][0]
    assert item["phone"] == "+9611345678"
    assert item["note"] == "It's on their sign."
    assert item["provider"]["name"] == "Pharmacie Hamra"

    applied = client.post(
        f"/api/v1/admin/phone-suggestions/{item['id']}/apply", headers=ADMIN_HEADERS
    )
    assert applied.status_code == 200, applied.text
    assert applied.json()["phone"] == "+9611345678"
    assert applied.json()["status"] == "unverified"  # the status does not change
    db.expire_all()
    assert listing.phone == "+9611345678"
    assert db.scalar(select(PhoneSuggestion)) is None

    # The public profile shows the number now.
    public = client.get(f"/api/v1/providers/{listing.id}").json()
    assert public["phone"] == "+9611345678"


def test_apply_can_correct_the_number_and_clears_the_listings_queue(client, db):
    listing = listing_without_phone(db)
    suggest(client, listing.id, phone="+9611345678")
    suggest(client, listing.id, phone="+96170999888")
    items = client.get("/api/v1/admin/phone-suggestions", headers=ADMIN_HEADERS).json()["items"]
    applied = client.post(
        f"/api/v1/admin/phone-suggestions/{items[0]['id']}/apply",
        json={"phone": "+9611345679"},
        headers=ADMIN_HEADERS,
    )
    assert applied.json()["phone"] == "+9611345679"
    assert db.scalars(select(PhoneSuggestion)).all() == []


def test_no_suggestion_for_a_listing_that_has_a_phone_or_an_owner(client, db):
    category = make_category(db, "bakery")
    with_phone = make_provider(db, category, "Has phone", claimed=False, status="unverified")
    owned = make_provider(db, category, "Owned")
    owned.phone = None
    owned.source = "osm"
    db.commit()
    assert suggest(client, with_phone.id, phone="+9611345678").status_code == 409
    assert suggest(client, owned.id, phone="+9611345678").status_code == 409
    assert suggest(client, uuid.uuid4(), phone="+9611345678").status_code == 404


def test_rejected_listing_is_404(client, db):
    listing = listing_without_phone(db)
    listing.status = "rejected"
    db.commit()
    assert suggest(client, listing.id, phone="+9611345678").status_code == 404


def test_phone_must_be_international(client, db):
    listing = listing_without_phone(db)
    assert suggest(client, listing.id, phone="03 123456").status_code == 422
    assert suggest(client, listing.id).status_code == 422


def test_apply_is_409_when_the_listing_got_a_phone_meanwhile(client, db):
    listing = listing_without_phone(db)
    suggest(client, listing.id, phone="+9611345678")
    listing.phone = "+96103000000"
    db.commit()
    item = client.get("/api/v1/admin/phone-suggestions", headers=ADMIN_HEADERS).json()["items"][0]
    response = client.post(
        f"/api/v1/admin/phone-suggestions/{item['id']}/apply", headers=ADMIN_HEADERS
    )
    assert response.status_code == 409
    db.expire_all()
    assert listing.phone == "+96103000000"


def test_admin_deletes_a_suggestion(client, db):
    listing = listing_without_phone(db)
    suggest(client, listing.id, phone="+9611345678")
    item = client.get("/api/v1/admin/phone-suggestions", headers=ADMIN_HEADERS).json()["items"][0]
    url = f"/api/v1/admin/phone-suggestions/{item['id']}"
    assert client.delete(url).status_code == 401
    assert client.delete(url, headers=ADMIN_HEADERS).status_code == 204
    assert client.delete(url, headers=ADMIN_HEADERS).status_code == 404


def test_phone_suggestions_are_rate_limited(client, db):
    listing = listing_without_phone(db)
    for _ in range(10):
        assert suggest(client, listing.id, phone="+9611345678").status_code == 201
    assert suggest(client, listing.id, phone="+9611345678").status_code == 429
