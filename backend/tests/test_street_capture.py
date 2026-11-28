"""Street capture (B37) and one-time claim codes.

Rules: docs/API.md, "Street capture" and "POST /providers/{id}/claim".
"""

import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import select

from app.models import CaptureUser, ClaimCode, Provider, StreetCapture
from app.services.capture_matching import name_score
from app.services.claim_codes import hash_code
from tests.conftest import (
    ADMIN_HEADERS,
    CENTER_LAT,
    CENTER_LNG,
    auth_headers,
    make_category,
    make_provider,
)

CAPTURE_URL = "/api/v1/capture"


def allow_capture(db, user_id: uuid.UUID) -> None:
    db.add(CaptureUser(user_id=user_id, note="Founder"))
    db.commit()


def capture_body(category_id: int, **overrides) -> dict:
    body = {
        "name": "Abou Ali Bakery",
        "phone": "+9611345678",
        "category_id": category_id,
        "lat": CENTER_LAT,
        "lng": CENTER_LNG,
        "photo_url": "https://example.com/storage/sign.jpg",
    }
    body.update(overrides)
    return body


def osm_listing(db, category, name: str, *, distance_m: float = 0, phone: str | None = None):
    provider = make_provider(
        db, category, name, distance_m=distance_m, status="unverified", claimed=False, source="osm"
    )
    provider.phone = phone
    db.commit()
    return provider


def capture(client, user_id, body):
    return client.post(CAPTURE_URL, json=body, headers=auth_headers(user_id))


# ---------- who may capture ----------


def test_capture_needs_a_login(client, db):
    category = make_category(db, "bakery")
    assert client.post(CAPTURE_URL, json=capture_body(category.id)).status_code == 401


def test_capture_is_403_for_users_not_on_the_list(client, db):
    category = make_category(db, "bakery")
    response = capture(client, uuid.uuid4(), capture_body(category.id))
    assert response.status_code == 403
    assert db.scalar(select(Provider)) is None


def test_the_admin_key_does_not_open_capture(client, db):
    category = make_category(db, "bakery")
    response = client.post(CAPTURE_URL, json=capture_body(category.id), headers=ADMIN_HEADERS)
    assert response.status_code == 401


def test_access_says_whether_capture_is_allowed(client, db):
    user_id = uuid.uuid4()
    url = "/api/v1/capture/access"
    assert client.get(url, headers=auth_headers(user_id)).json() == {
        "allowed": False,
        "user_id": str(user_id),
    }
    allow_capture(db, user_id)
    assert client.get(url, headers=auth_headers(user_id)).json()["allowed"] is True


def test_admin_adds_and_removes_capture_users(client, db):
    user_id = uuid.uuid4()
    url = f"/api/v1/admin/capture-users/{user_id}"
    assert client.put(url, json={"note": "Captain Hamra"}).status_code == 401
    response = client.put(url, json={"note": "Captain Hamra"}, headers=ADMIN_HEADERS)
    assert response.status_code == 200
    assert response.json()["note"] == "Captain Hamra"
    listed = client.get("/api/v1/admin/capture-users", headers=ADMIN_HEADERS).json()["items"]
    assert [item["user_id"] for item in listed] == [str(user_id)]

    category = make_category(db, "bakery")
    assert capture(client, user_id, capture_body(category.id)).status_code == 201

    assert client.delete(url, headers=ADMIN_HEADERS).status_code == 204
    assert client.delete(url, headers=ADMIN_HEADERS).status_code == 204  # again: still 204
    # Taken off the list: refused at once.
    response = capture(client, user_id, capture_body(category.id, name="Other Shop"))
    assert response.status_code == 403


# ---------- new listing or phone added ----------


def test_new_shop_becomes_an_unverified_unclaimed_listing_with_a_claim_code(client, db):
    user_id = uuid.uuid4()
    allow_capture(db, user_id)
    category = make_category(db, "bakery")

    response = capture(client, user_id, capture_body(category.id, area_name="Haret Hreik"))
    assert response.status_code == 201, response.text
    body = response.json()
    assert body["outcome"] == "created"
    listing = body["provider"]
    assert listing["source"] == "capture"
    assert listing["status"] == "unverified"
    assert listing["claimed"] is False
    assert listing["phone"] == "+9611345678"
    assert listing["area_name"] == "Haret Hreik"
    assert listing["data_source"] is None

    code = body["claim_code"]
    assert len(code) == 9 and code[4] == "-"
    assert not set(code.replace("-", "")) & set("01OIL")
    # Only the hash is stored, never the code itself.
    stored = db.scalar(select(ClaimCode))
    assert stored.code_hash == hash_code(code)
    assert code not in stored.code_hash
    expires = datetime.fromisoformat(body["claim_code_expires_at"])
    assert timedelta(days=59) < expires - datetime.now(UTC) <= timedelta(days=60)

    record = db.scalar(select(StreetCapture))
    assert record.user_id == user_id
    assert record.outcome == "created"
    assert record.photo_url == "https://example.com/storage/sign.jpg"

    # It shows in search, with its phone.
    found = client.get(
        "/api/v1/providers/search",
        params={
            "lat": CENTER_LAT,
            "lng": CENTER_LNG,
            "radius_m": 500,
            "include_unverified": True,
        },
    ).json()
    assert [item["name"] for item in found["items"]] == ["Abou Ali Bakery"]


def test_area_comes_from_the_nearest_place_when_not_sent(client, db):
    user_id = uuid.uuid4()
    allow_capture(db, user_id)
    category = make_category(db, "pharmacy")
    # Hamra's centre in the places table (migration 0006).
    body = capture_body(category.id, name="Pharmacie X", lat=33.8960, lng=35.4820)
    response = capture(client, user_id, body)
    assert response.json()["provider"]["area_name"] == "Hamra"


def test_nearby_osm_listing_with_the_same_name_gets_the_phone_not_a_duplicate(client, db):
    user_id = uuid.uuid4()
    allow_capture(db, user_id)
    category = make_category(db, "bakery")
    existing = osm_listing(db, category, "ABOU ALI BAKERY", distance_m=40)

    response = capture(client, user_id, capture_body(category.id))
    assert response.status_code == 201
    body = response.json()
    assert body["outcome"] == "phone_added"
    assert body["provider"]["id"] == str(existing.id)
    assert body["provider"]["source"] == "osm"  # the attribution stays
    assert body["claim_code"]

    db.expire_all()
    assert db.scalars(select(Provider)).all() == [existing]
    assert existing.phone == "+9611345678"


def test_arabic_name_on_the_map_matches_the_latin_sign(client, db):
    user_id = uuid.uuid4()
    allow_capture(db, user_id)
    category = make_category(db, "bakery")
    existing = osm_listing(db, category, "فرن الحمرا", distance_m=30)

    body = capture_body(category.id, name="Fern Al Hamra")
    response = capture(client, user_id, body)
    assert response.json()["outcome"] == "phone_added"
    assert response.json()["provider"]["id"] == str(existing.id)


def test_same_name_far_away_is_a_new_listing(client, db):
    user_id = uuid.uuid4()
    allow_capture(db, user_id)
    category = make_category(db, "bakery")
    osm_listing(db, category, "Abou Ali Bakery", distance_m=300)

    response = capture(client, user_id, capture_body(category.id))
    assert response.json()["outcome"] == "created"
    assert len(db.scalars(select(Provider)).all()) == 2


def test_listing_that_has_a_phone_is_not_changed(client, db):
    user_id = uuid.uuid4()
    allow_capture(db, user_id)
    category = make_category(db, "bakery")
    existing = osm_listing(db, category, "Abou Ali Bakery", distance_m=10, phone="+96103111222")

    body = capture(client, user_id, capture_body(category.id)).json()
    assert body["outcome"] == "already_listed"
    db.expire_all()
    assert existing.phone == "+96103111222"
    assert len(db.scalars(select(Provider)).all()) == 1


def test_owned_listing_is_not_changed_and_gets_no_claim_code(client, db):
    user_id = uuid.uuid4()
    allow_capture(db, user_id)
    category = make_category(db, "bakery")
    make_provider(db, category, "Abou Ali Bakery", distance_m=10)  # claimed

    body = capture(client, user_id, capture_body(category.id)).json()
    assert body["outcome"] == "already_listed"
    assert body["claim_code"] is None
    assert db.scalar(select(ClaimCode)) is None


def test_rejected_listing_is_not_a_match(client, db):
    user_id = uuid.uuid4()
    allow_capture(db, user_id)
    category = make_category(db, "bakery")
    rejected = osm_listing(db, category, "Abou Ali Bakery", distance_m=10)
    rejected.status = "rejected"
    db.commit()

    assert capture(client, user_id, capture_body(category.id)).json()["outcome"] == "created"


def test_walking_a_street_gives_phones_and_no_duplicates(client, db):
    """The B37 check: a few shops, some already on the map, one captured twice."""
    user_id = uuid.uuid4()
    allow_capture(db, user_id)
    category = make_category(db, "shops")
    osm_listing(db, category, "Pharmacie Mazloum", distance_m=0)
    osm_listing(db, category, "أبو علي", distance_m=60, phone=None)

    shops = [
        ("Pharmacie Mazloum s.a.l", 0, "+9611111111"),
        ("Abou Ali", 60, "+9612222222"),
        ("Snack Rami", 120, "+9613333333"),
        ("Snack Rami", 120, "+9613333333"),  # the same shop tapped twice
    ]
    for name, metres_north, phone in shops:
        lat = CENTER_LAT + metres_north / 111_000
        response = capture(
            client, user_id, capture_body(category.id, name=name, phone=phone, lat=lat)
        )
        assert response.status_code == 201, response.text

    providers = db.scalars(select(Provider).order_by(Provider.name)).all()
    assert len(providers) == 3
    assert all(provider.phone for provider in providers)


def test_capture_validates_its_fields(client, db):
    user_id = uuid.uuid4()
    allow_capture(db, user_id)
    category = make_category(db, "bakery")
    assert capture(client, user_id, capture_body(category.id, phone="70123456")).status_code == 422
    assert capture(client, user_id, capture_body(category.id, name="")).status_code == 422
    assert capture(client, user_id, capture_body(9999)).status_code == 400
    assert (
        capture(
            client, user_id, capture_body(category.id, photo_url="http://x.com/a.jpg")
        ).status_code
        == 422
    )


def test_capture_without_a_photo_still_saves_the_shop(client, db):
    user_id = uuid.uuid4()
    allow_capture(db, user_id)
    category = make_category(db, "bakery")
    response = capture(client, user_id, capture_body(category.id, photo_url=None))
    assert response.status_code == 201


def test_capture_is_rate_limited(client, db):
    user_id = uuid.uuid4()
    allow_capture(db, user_id)
    category = make_category(db, "bakery")
    for index in range(30):
        body = capture_body(category.id, name=f"Shop {index}", lat=CENTER_LAT + index * 0.01)
        assert capture(client, user_id, body).status_code == 201
    assert capture(client, user_id, capture_body(category.id)).status_code == 429


def test_admin_lists_captures(client, db):
    user_id = uuid.uuid4()
    allow_capture(db, user_id)
    category = make_category(db, "bakery")
    capture(client, user_id, capture_body(category.id))
    response = client.get("/api/v1/admin/captures", headers=ADMIN_HEADERS)
    assert response.status_code == 200
    body = response.json()
    assert body["total"] == 1
    assert body["items"][0]["outcome"] == "created"
    assert body["items"][0]["provider"]["name"] == "Abou Ali Bakery"


# ---------- name matching ----------


def test_name_matching_rules():
    assert name_score("Pharmacie Hamra", "pharmacie hamra SAL") > 0
    assert name_score("Abou Ali", "أبو علي") > 0
    assert name_score("Al Hamra", "الحمرا") > 0
    assert name_score("Hassan", "حسن") > 0
    assert name_score("Snack Abou Ali", "Snack Abu Ali") > 0
    # Another shop that only shares a word is not a match.
    assert name_score("Hamra", "Hamra Pharmacy") == 0
    assert name_score("Ali Tech", "Rami Tech") == 0
    # Different words in two languages: not matched (a duplicate the founder removes).
    assert name_score("Pharmacy", "صيدلية") == 0


# ---------- claim codes ----------


def captured_listing_and_code(client, db):
    capturer = uuid.uuid4()
    allow_capture(db, capturer)
    category = make_category(db, "bakery")
    body = capture(client, capturer, capture_body(category.id)).json()
    return body["provider"]["id"], body["claim_code"]


def claim(client, provider_id, user_id, **body):
    return client.post(
        f"/api/v1/providers/{provider_id}/claim", json=body, headers=auth_headers(user_id)
    )


def test_claim_code_approves_the_claim_at_once(client, db):
    provider_id, code = captured_listing_and_code(client, db)
    owner = uuid.uuid4()
    # Lower case and without the dash works too.
    response = claim(client, provider_id, owner, claim_code=code.lower().replace("-", ""))
    assert response.status_code == 201, response.text
    assert response.json()["status"] == "approved"
    assert response.json()["method"] == "code"

    mine = client.get("/api/v1/me/provider", headers=auth_headers(owner))
    assert mine.status_code == 200
    assert mine.json()["id"] == provider_id
    # Claimed is not verified.
    assert mine.json()["status"] == "unverified"
    stored = db.scalar(select(ClaimCode))
    assert stored.used_at is not None
    assert str(stored.claim_id) == response.json()["id"]


def test_claim_code_is_single_use(client, db):
    provider_id, code = captured_listing_and_code(client, db)
    assert claim(client, provider_id, uuid.uuid4(), claim_code=code).status_code == 201
    # The listing is owned now: 409 before the code is even looked at.
    assert claim(client, provider_id, uuid.uuid4(), claim_code=code).status_code == 409


def test_used_code_is_refused_even_if_the_listing_is_free_again(client, db):
    provider_id, code = captured_listing_and_code(client, db)
    assert claim(client, provider_id, uuid.uuid4(), claim_code=code).status_code == 201
    provider = db.get(Provider, uuid.UUID(provider_id))
    provider.owner_user_id = None  # as after an admin revoke
    db.commit()
    response = claim(client, provider_id, uuid.uuid4(), claim_code=code)
    assert response.status_code == 422


def test_expired_claim_code_is_refused(client, db):
    provider_id, code = captured_listing_and_code(client, db)
    stored = db.scalar(select(ClaimCode))
    stored.expires_at = datetime.now(UTC) - timedelta(minutes=1)
    db.commit()
    response = claim(client, provider_id, uuid.uuid4(), claim_code=code)
    assert response.status_code == 422
    assert response.json()["detail"] == "This claim code is not valid for this listing"


def test_claim_code_of_another_listing_is_refused(client, db):
    provider_id, code = captured_listing_and_code(client, db)
    other = make_provider(
        db, db.get(Provider, uuid.UUID(provider_id)).category, "Other", claimed=False
    )
    response = claim(client, other.id, uuid.uuid4(), claim_code=code)
    assert response.status_code == 422
    # Nothing was stored and the code still works on its own listing.
    assert claim(client, provider_id, uuid.uuid4(), claim_code=code).status_code == 201


def test_wrong_claim_code_stores_nothing(client, db):
    provider_id, _ = captured_listing_and_code(client, db)
    response = claim(client, provider_id, uuid.uuid4(), claim_code="AAAA-BBBB")
    assert response.status_code == 422
    listed = client.get("/api/v1/admin/claims", headers=ADMIN_HEADERS).json()
    assert listed["total"] == 0


def test_claim_code_turns_down_other_pending_claims_and_uses_my_pending_one(client, db):
    provider_id, code = captured_listing_and_code(client, db)
    someone, owner = uuid.uuid4(), uuid.uuid4()
    assert claim(client, provider_id, someone, message="Mine!").status_code == 201
    first = claim(client, provider_id, owner, message="I run it").json()
    approved = claim(client, provider_id, owner, claim_code=code).json()
    assert approved["id"] == first["id"]  # my earlier claim is the one approved
    assert approved["status"] == "approved"
    rejected = client.get("/api/v1/admin/claims?status=rejected", headers=ADMIN_HEADERS).json()
    assert [item["user_id"] for item in rejected["items"]] == [str(someone)]


def test_user_with_a_profile_cannot_use_a_code(client, db):
    provider_id, code = captured_listing_and_code(client, db)
    category = db.get(Provider, uuid.UUID(provider_id)).category
    owner_of_other = uuid.uuid4()
    make_provider(db, category, "My shop", owner_user_id=owner_of_other, distance_m=500)
    assert claim(client, provider_id, owner_of_other, claim_code=code).status_code == 409
    assert db.scalar(select(ClaimCode)).used_at is None


def test_admin_approve_leaves_method_empty(client, db):
    category = make_category(db, "bakery")
    listing = make_provider(db, category, "Unowned", claimed=False)
    sent = claim(client, listing.id, uuid.uuid4()).json()
    approved = client.post(f"/api/v1/admin/claims/{sent['id']}/approve", headers=ADMIN_HEADERS)
    assert approved.json()["status"] == "approved"
    assert approved.json()["method"] is None


def test_account_deletion_removes_capture_records_but_keeps_the_listings(client, db):
    user_id = uuid.uuid4()
    allow_capture(db, user_id)
    category = make_category(db, "bakery")
    capture(client, user_id, capture_body(category.id))
    assert client.delete("/api/v1/me", headers=auth_headers(user_id)).status_code == 204
    db.expire_all()
    assert db.scalar(select(StreetCapture)) is None
    assert db.get(CaptureUser, user_id) is None
    assert len(db.scalars(select(Provider)).all()) == 1
