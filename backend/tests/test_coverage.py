"""Area coverage (B39): numbers checked against a hand count for one area (Hamra)."""

from sqlalchemy import select

from app.models import Place, SearchLog
from app.services.geo import project_point
from tests.conftest import ADMIN_HEADERS, make_category, make_provider

# Hamra's centre and size in the places table (migration 0006): 1 km circle.
HAMRA = (33.8960, 35.4820)


def near_hamra(db, metres: float, bearing: float = 0) -> tuple[float, float]:
    return project_point(db, HAMRA[0], HAMRA[1], metres, bearing)


def search_in_hamra(client, category_id, **params):
    query = {"lat": HAMRA[0], "lng": HAMRA[1], "radius_m": 1000, **params}
    if category_id is not None:
        query["category_id"] = category_id
    assert client.get("/api/v1/providers/search", params=query).status_code == 200


def coverage(client, **params):
    response = client.get("/api/v1/admin/coverage", params=params, headers=ADMIN_HEADERS)
    assert response.status_code == 200, response.text
    return response.json()


def test_category_searches_are_logged_once_per_search_with_the_area(client, db):
    pharmacy = make_category(db, "pharmacy")
    search_in_hamra(client, pharmacy.id)
    search_in_hamra(client, pharmacy.id, offset=20)  # the next page: not again
    search_in_hamra(client, pharmacy.id, limit=100)  # the map's request: not again
    search_in_hamra(client, None)  # no category: nothing to count

    rows = db.scalars(select(SearchLog)).all()
    assert len(rows) == 1
    hamra_id = db.scalar(select(Place.id).where(Place.slug == "hamra"))
    assert rows[0].category_id == pharmacy.id
    assert rows[0].place_id == hamra_id


def test_coverage_matches_a_hand_count_for_hamra(client, db):
    pharmacy = make_category(db, "pharmacy")
    home = make_category(db, "home-repair")
    plumber = make_category(db, "plumber", parent=home)
    bakery = make_category(db, "bakery")

    # Searches in Hamra: pharmacy 3, home repair 2, bakery 1.
    for _ in range(3):
        search_in_hamra(client, pharmacy.id)
    for _ in range(2):
        search_in_hamra(client, home.id)
    search_in_hamra(client, bakery.id)

    # Pharmacies: 3 count (two near, one at 900 m); not the one at 1.2 km,
    # not the one without a phone, not the rejected one.
    make_provider(db, pharmacy, "P1", lat_lng=near_hamra(db, 100))
    make_provider(db, pharmacy, "P2", lat_lng=near_hamra(db, 400, 90), status="unverified")
    make_provider(db, pharmacy, "P3", lat_lng=near_hamra(db, 900, 180), status="pending")
    make_provider(db, pharmacy, "Far", lat_lng=near_hamra(db, 1200))
    no_phone = make_provider(
        db, pharmacy, "No phone", lat_lng=near_hamra(db, 50), claimed=False, source="osm"
    )
    no_phone.phone = None
    db.commit()
    make_provider(db, pharmacy, "Rejected", lat_lng=near_hamra(db, 60), status="rejected")
    # Home repair: one plumber (a child category counts, like search).
    make_provider(db, plumber, "Plumber", lat_lng=near_hamra(db, 300))
    # Bakery: none.

    body = coverage(client)
    assert body["days"] == 90 and body["radius_m"] == 1000 and body["target"] == 3
    assert [area["place"]["slug"] for area in body["areas"]] == ["hamra"]
    hamra = body["areas"][0]
    assert hamra["searches"] == 6
    counted = [
        (row["category"]["slug"], row["searches"], row["listings_with_phone"], row["full"])
        for row in hamra["categories"]
    ]
    assert counted == [
        ("pharmacy", 3, 3, True),
        ("home-repair", 2, 1, False),
        ("bakery", 1, 0, False),
    ]
    assert hamra["categories_full"] == 1
    assert hamra["full"] is False


def test_only_the_20_most_searched_categories(client, db):
    categories = [make_category(db, f"cat-{index:02d}") for index in range(22)]
    hamra_id = db.scalar(select(Place.id).where(Place.slug == "hamra"))
    # Written directly (22 + 21 + ... searches would hit the search rate limit):
    # cat-00 searched 22 times ... cat-21 once.
    for index, category in enumerate(categories):
        for _ in range(22 - index):
            db.add(SearchLog(category_id=category.id, place_id=hamra_id))
    db.commit()
    rows = coverage(client, place="hamra")["areas"][0]["categories"]
    assert len(rows) == 20
    assert rows[0]["category"]["slug"] == "cat-00"
    assert rows[-1]["category"]["slug"] == "cat-19"


def test_one_area_by_slug_even_without_searches(client, db):
    body = coverage(client, place="hamra")
    assert len(body["areas"]) == 1
    area = body["areas"][0]
    assert area["searches"] == 0 and area["categories"] == [] and area["full"] is False
    response = client.get(
        "/api/v1/admin/coverage", params={"place": "atlantis"}, headers=ADMIN_HEADERS
    )
    assert response.status_code == 404


def test_area_is_full_when_every_top_category_has_three(client, db):
    pharmacy = make_category(db, "pharmacy")
    search_in_hamra(client, pharmacy.id)
    for metres in (100, 200, 300):
        make_provider(db, pharmacy, f"P{metres}", lat_lng=near_hamra(db, metres))
    area = coverage(client)["areas"][0]
    assert area["full"] is True and area["categories_full"] == 1


def test_the_assistant_counts_its_categories(client, db):
    pharmacy = make_category(db, "pharmacy")
    # Exactly a category name: answered without the AI, and counted.
    response = client.post(
        "/api/v1/assist", json={"text": "Pharmacy", "lat": HAMRA[0], "lng": HAMRA[1]}
    )
    assert response.status_code == 200
    assert response.json()["kind"] == "results"
    rows = db.scalars(select(SearchLog)).all()
    assert [row.category_id for row in rows] == [pharmacy.id]


def test_coverage_needs_the_admin_key(client, db):
    assert client.get("/api/v1/admin/coverage").status_code == 401
