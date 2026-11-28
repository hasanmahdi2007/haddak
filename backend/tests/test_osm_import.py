"""OpenStreetMap import: tag mapping, phones, hours (no network), and the upsert."""

import importlib.util
import sys
import uuid
from pathlib import Path

import pytest
from sqlalchemy import select

from app.models import Category, Claim, Follow, Provider, Review
from app.services.osm_import import (
    LEBANON_AREA_ID,
    LEBANON_REGIONS,
    TAG_RULES,
    build_query,
    category_slug,
    element_to_listing,
    nearest_place_name,
    normalize_phone,
    overpass_error,
    parse_opening_hours,
    parse_overpass,
)
from tests.conftest import make_category, make_provider

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "scripts"))
from seed import CATEGORIES  # noqa: E402  (the category tree, as in the migrations)

KNOWN = {
    "pharmacy",
    "doctors",
    "dentist",
    "dermatologist",
    "mechanic",
    "hair-salon",
    "barber",
    "phone-repair",
    "laptop-repair",
    "tech-repair",
    "electrician",
    "candy-shop",
}

# A trimmed real-looking Overpass answer.
SAMPLE = {
    "elements": [
        {
            "type": "node",
            "id": 1,
            "lat": 33.89,
            "lon": 35.48,
            "tags": {
                "amenity": "pharmacy",
                "name": "Pharmacie Hamra",
                "phone": "01 345 678",
                "opening_hours": "Mo-Sa 08:00-22:00; Su off",
                "addr:suburb": "Hamra",
            },
        },
        {
            "type": "way",
            "id": 2,
            "center": {"lat": 33.88, "lon": 35.51},
            "tags": {
                "amenity": "clinic",
                "name": "Skin Clinic",
                "healthcare:speciality": "dermatology",
            },
        },
        {
            "type": "node",
            "id": 3,
            "lat": 33.87,
            "lon": 35.50,
            "tags": {"shop": "bakery", "name": "Furn"},
        },  # no category
        {
            "type": "node",
            "id": 4,
            "lat": 33.87,
            "lon": 35.50,
            "tags": {"amenity": "pharmacy"},
        },  # no name
        {
            "type": "node",
            "id": 5,
            "lat": 33.86,
            "lon": 35.52,
            "tags": {
                "craft": "car_repair",
                "name": "Garage Abou Ali",
                "contact:whatsapp": "+961 70 123 456",
            },
        },
        {
            "type": "node",
            "id": 6,
            "lat": 33.86,
            "lon": 35.52,
            "tags": {"shop": "hairdresser", "hairdresser": "barber", "name": "Salon Rami"},
        },
        {
            "type": "node",
            "id": 1,
            "lat": 33.89,
            "lon": 35.48,  # duplicate
            "tags": {"amenity": "pharmacy", "name": "Pharmacie Hamra"},
        },
    ]
}


def test_parse_overpass_maps_tags_and_skips_the_rest():
    listings = {x.osm_ref: x for x in parse_overpass(SAMPLE, KNOWN)}

    assert set(listings) == {"node/1", "way/2", "node/5", "node/6"}
    pharmacy = listings["node/1"]
    assert pharmacy.category_slug == "pharmacy"
    assert pharmacy.phone == "+9611345678"
    assert pharmacy.area_name == "Hamra"
    assert pharmacy.opening_hours == {
        day: [["08:00", "22:00"]] for day in ("mon", "tue", "wed", "thu", "fri", "sat")
    }
    clinic = listings["way/2"]
    assert (clinic.category_slug, clinic.lat, clinic.lng) == ("dermatologist", 33.88, 35.51)
    assert clinic.phone is None and clinic.area_name is None
    garage = listings["node/5"]
    assert garage.category_slug == "mechanic"
    assert (garage.phone, garage.whatsapp) == ("+96170123456", None)  # WhatsApp only = phone
    assert listings["node/6"].category_slug == "barber"


def test_unknown_slugs_are_never_used():
    tags = {"amenity": "clinic", "healthcare:speciality": "dermatology"}
    assert category_slug(tags, {"doctors"}) == "doctors"  # child missing: the parent
    assert category_slug(tags, {"pharmacy"}) is None
    assert category_slug({"shop": "hardware"}, KNOWN) is None


def test_element_without_position_is_skipped():
    element = {"type": "way", "id": 9, "tags": {"amenity": "pharmacy", "name": "X"}}
    assert element_to_listing(element, KNOWN) is None


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        ("+961 1 234 567", "+9611234567"),
        ("01/234567", "+9611234567"),
        ("03-123456", "+9613123456"),
        ("00961 70 123 456", "+96170123456"),
        ("70123456", "+96170123456"),
        ("+961 03 123 456", "+9613123456"),
        ("961 71 123 456", "+96171123456"),
        ("+961 1 234 567; +961 3 123 456", "+9611234567"),
        ("+33 1 23 45 67 89", "+33123456789"),
        ("123", None),
        ("+961 12", None),
        ("", None),
        (None, None),
    ],
)
def test_normalize_phone(raw, expected):
    assert normalize_phone(raw) == expected


@pytest.mark.parametrize(
    ("raw", "expected"),
    [
        (
            "24/7",
            {d: [["00:00", "23:59"]] for d in ("mon", "tue", "wed", "thu", "fri", "sat", "sun")},
        ),
        (
            "Mo-Fr 08:00-13:00, 15:00-19:00; Sa 09:00-12:00",
            {
                **{
                    d: [["08:00", "13:00"], ["15:00", "19:00"]]
                    for d in ("mon", "tue", "wed", "thu", "fri")
                },
                "sat": [["09:00", "12:00"]],
            },
        ),
        (
            "08:00-20:00",
            {d: [["08:00", "20:00"]] for d in ("mon", "tue", "wed", "thu", "fri", "sat", "sun")},
        ),
        ("Mo,We 9:00-24:00", {"mon": [["09:00", "23:59"]], "wed": [["09:00", "23:59"]]}),
        (
            "Mo-Sa 08:00-20:00; Th off",
            {d: [["08:00", "20:00"]] for d in ("mon", "tue", "wed", "fri", "sat")},
        ),
        # Too complex or overnight: left out, never guessed.
        ("Mo-Fr 18:00-02:00", None),
        ("Mo-Sa 08:00-20:00; PH off", None),
        ("Mo-Fr 08:00-12:00 open", None),
        ("sunrise-sunset", None),
        ("Su off", None),
        (None, None),
    ],
)
def test_parse_opening_hours(raw, expected):
    assert parse_opening_hours(raw) == expected


def test_build_query_is_one_bounded_query_for_named_places():
    query = build_query((33.8, 35.45, 33.93, 35.6), timeout_s=180)
    assert query.startswith("[out:json][timeout:180];")
    assert '["amenity"="pharmacy"]["name"](area.lb)(33.8,35.45,33.93,35.6);' in query
    assert query.endswith("out center tags;")


def test_the_query_is_clipped_to_lebanon():
    """A box around Lebanon also holds Damascus: every line must also be
    inside Lebanon's boundary area."""
    query = build_query((33.05, 35.10, 34.70, 36.65))
    assert f"area({LEBANON_AREA_ID})->.lb;" in query
    rule_lines = [line for line in query.splitlines() if line.strip().startswith("nwr")]
    assert len(rule_lines) == len(TAG_RULES)
    assert all("(area.lb)" in line for line in rule_lines)


def test_the_four_regions_cover_the_whole_country_box():
    # Sample points on a grid over 33.05-34.70 N, 35.10-36.65 E: each is in a region.
    for i in range(34):
        lat = 33.05 + i * 0.05
        for j in range(32):
            lng = 35.10 + j * 0.05
            assert any(
                s <= lat <= n and w <= lng <= e for s, w, n, e in LEBANON_REGIONS.values()
            ), (lat, lng)


def test_an_overpass_runtime_error_is_noticed():
    assert overpass_error({"elements": []}) is None
    assert overpass_error({"remark": 'runtime error: Query timed out in "query"'})
    assert overpass_error({"remark": "runtime error: Query ran out of memory"})


def test_nearest_place_name():
    places = [("Hamra", 33.896, 35.482), ("Achrafieh", 33.887, 35.52)]
    assert nearest_place_name(33.89, 35.515, places) == "Achrafieh"
    assert nearest_place_name(33.89, 35.515, []) is None


# ---------- saving (the script's upsert) ----------


def load_script():
    path = Path(__file__).resolve().parent.parent / "scripts" / "import_osm.py"
    spec = importlib.util.spec_from_file_location("import_osm", path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_save_listings_inserts_then_updates_and_leaves_claimed_alone(db):
    script = load_script()
    ids = {
        slug: make_category(db, slug).id
        for slug in ("pharmacy", "dermatologist", "mechanic", "barber")
    }
    listings = parse_overpass(SAMPLE, set(ids))

    outcome = script.save_listings(db, listings, ids)
    db.commit()

    assert outcome["inserted"] == 4
    rows = {p.osm_ref: p for p in db.scalars(select(Provider))}
    pharmacy = rows["node/1"]
    assert (pharmacy.source, pharmacy.status, pharmacy.owner_user_id) == ("osm", "unverified", None)
    assert pharmacy.photos == []
    assert rows["way/2"].phone is None
    assert rows["way/2"].area_name  # nearest place from the places table

    # The founder rejects one, an owner claims another; then the import runs again.
    pharmacy.status = "rejected"
    rows["node/5"].owner_user_id = uuid.uuid4()
    rows["node/5"].name = "Owner's own name"
    db.commit()
    outcome = script.save_listings(db, parse_overpass(SAMPLE, set(ids)), ids)
    db.commit()

    assert (outcome["inserted"], outcome["updated"], outcome["skipped_claimed"]) == (0, 3, 1)
    db.expire_all()
    assert db.get(Provider, pharmacy.id).status == "rejected"
    assert db.get(Provider, rows["node/5"].id).name == "Owner's own name"


# ---------- category tree v2 (migration 0017) ----------

# Every slug of the tree, as on a migrated database.
ALL_SLUGS = {
    *KNOWN,
    "optician",
    "medical-lab",
    "hospital",
    "locksmith",
    "movers",
    "tyres",
    "car-parts",
    "driving-school",
    "fuel-station",
    "nursery",
    "restaurant",
    "shawarma-manakish",
    "fast-food",
    "cafe",
    "bakery",
    "kids-clothes",
    "clothes",
    "hardware",
    "vet",
    "lawyer",
    "accountant",
    "real-estate",
    "phone-shop",
    "computer-shop",
    "electronics-shop",
    "ngo",
    "food-bank",
}


@pytest.mark.parametrize(
    "tags, expected",
    [
        ({"shop": "optician"}, "optician"),
        ({"healthcare": "laboratory"}, "medical-lab"),
        ({"amenity": "hospital", "healthcare": "hospital"}, "hospital"),
        ({"craft": "key_cutter"}, "locksmith"),
        ({"office": "moving_company"}, "movers"),
        ({"shop": "tyres"}, "tyres"),
        ({"shop": "car_parts"}, "car-parts"),
        ({"amenity": "driving_school"}, "driving-school"),
        ({"amenity": "fuel"}, "fuel-station"),
        ({"amenity": "childcare"}, "nursery"),
        ({"amenity": "restaurant", "cuisine": "lebanese"}, "restaurant"),
        ({"amenity": "cafe"}, "cafe"),
        ({"shop": "bakery"}, "bakery"),
        ({"shop": "doityourself"}, "hardware"),
        ({"amenity": "veterinary"}, "vet"),
        ({"office": "lawyer"}, "lawyer"),
        ({"office": "tax_advisor"}, "accountant"),
        ({"office": "estate_agent"}, "real-estate"),
        ({"office": "association"}, "ngo"),
        ({"amenity": "food_bank"}, "food-bank"),
    ],
)
def test_new_tags_map_to_the_new_categories(tags, expected):
    assert category_slug(tags, ALL_SLUGS) == expected


@pytest.mark.parametrize(
    "cuisine, expected",
    [
        ("shawarma", "shawarma-manakish"),
        ("Lebanese", "shawarma-manakish"),
        ("burger;falafel", "shawarma-manakish"),  # several values, one is enough
        ("manaeesh", "shawarma-manakish"),
        ("arab", "shawarma-manakish"),
        ("burger", "fast-food"),
        ("pizza;burger", "fast-food"),
        (None, "fast-food"),
    ],
)
def test_fast_food_with_a_lebanese_cuisine_is_shawarma_and_manakish(cuisine, expected):
    tags = {"amenity": "fast_food"}
    if cuisine is not None:
        tags["cuisine"] = cuisine
    assert category_slug(tags, ALL_SLUGS) == expected
    # Without the refined category in the database, it stays fast food.
    assert category_slug(tags, ALL_SLUGS - {"shawarma-manakish"}) == "fast-food"


@pytest.mark.parametrize(
    "clothes, expected",
    [
        ("children", "kids-clothes"),
        ("babies;children", "kids-clothes"),
        ("women;children", "kids-clothes"),
        ("women", "clothes"),
        (None, "clothes"),
    ],
)
def test_clothes_for_children_are_kids_clothes(clothes, expected):
    tags = {"shop": "clothes"}
    if clothes is not None:
        tags["clothes"] = clothes
    assert category_slug(tags, ALL_SLUGS) == expected


def test_a_social_facility_is_a_food_bank_only_when_it_says_so():
    food_bank = {"amenity": "social_facility", "social_facility": "food_bank"}
    care_home = {"amenity": "social_facility", "social_facility": "nursing_home"}
    assert category_slug(food_bank, ALL_SLUGS) == "food-bank"
    assert category_slug(care_home, ALL_SLUGS) is None


def test_phone_computer_and_electronics_shops_are_shops_not_repairs():
    assert category_slug({"shop": "mobile_phone"}, ALL_SLUGS) == "phone-shop"
    assert category_slug({"shop": "computer"}, ALL_SLUGS) == "computer-shop"
    assert category_slug({"shop": "electronics"}, ALL_SLUGS) == "electronics-shop"
    # A repairer's own tag still means repair.
    assert category_slug({"craft": "electronics_repair"}, ALL_SLUGS) == "tech-repair"


def test_the_query_asks_for_the_new_keys_and_values():
    query = build_query((33.8, 35.45, 33.93, 35.6))
    for line in (
        '["office"="lawyer"]',
        '["amenity"="fast_food"]',
        '["shop"="clothes"]',
        '["social_facility"="food_bank"]',
        '["healthcare"="laboratory"]',
    ):
        assert line + '["name"](area.lb)(33.8,35.45,33.93,35.6);' in query


def test_every_rule_points_at_a_category_of_the_tree():
    slugs = {slug for slug, *_ in CATEGORIES}
    slugs |= {child[0] for *_, children in CATEGORIES for child in children}
    assert {slug for _, _, slug in TAG_RULES} <= slugs


def test_a_remapped_listing_moves_on_the_next_import_unless_claimed(db):
    """shop=mobile_phone listings imported before tree v2 sat in phone-repair;
    the next import moves the unclaimed ones to phone-shop."""
    script = load_script()
    ids = {slug: make_category(db, slug).id for slug in ("phone-repair", "phone-shop")}
    shops = {
        "elements": [
            {
                "type": "node",
                "id": n,
                "lat": 33.86,
                "lon": 35.52,
                "tags": {"shop": "mobile_phone", "name": f"Phone shop {n}"},
            }
            for n in (1, 2)
        ]
    }
    script.save_listings(db, parse_overpass(shops, set(ids)), ids)
    db.commit()
    rows = {p.osm_ref: p for p in db.scalars(select(Provider))}
    # As the old import left them.
    for provider in rows.values():
        provider.category_id = ids["phone-repair"]
    rows["node/2"].owner_user_id = uuid.uuid4()  # claimed
    db.commit()

    script.save_listings(db, parse_overpass(shops, set(ids)), ids)
    db.commit()
    db.expire_all()

    assert db.get(Provider, rows["node/1"].id).category_id == ids["phone-shop"]
    assert db.get(Provider, rows["node/2"].id).category_id == ids["phone-repair"]


# ---------- whole-country runs: prune what OpenStreetMap no longer returns ----------


def test_prune_deletes_only_unused_unclaimed_osm_listings_the_run_did_not_return(db):
    script = load_script()
    ids = {slug: make_category(db, slug).id for slug in ("pharmacy", "dermatologist", "mechanic")}
    script.save_listings(db, parse_overpass(SAMPLE, set(ids)), ids)
    db.commit()
    pharmacy_category = db.get(Category, ids["pharmacy"])
    stale_refs = iter(range(900, 999))

    def stale(name: str, **kwargs) -> Provider:
        """An OSM listing this run did not return (e.g. a shop in Damascus)."""
        provider = make_provider(db, pharmacy_category, name, source="osm", **kwargs)
        provider.osm_ref = f"node/{next(stale_refs)}"
        db.commit()
        return provider

    gone = stale("Gone", claimed=False, status="unverified")
    with_claim = stale("With claim", claimed=False, status="unverified")
    with_review = stale("With review", claimed=False, status="unverified")
    with_follow = stale("With follow", claimed=False, status="unverified")
    rejected = stale("Rejected", claimed=False, status="rejected")
    claimed = stale("Claimed", claimed=True, status="verified")
    owner_row = make_provider(db, pharmacy_category, "Owner's own", source="owner")
    db.add(Claim(provider_id=with_claim.id, user_id=uuid.uuid4()))
    db.add(Review(provider_id=with_review.id, user_id=uuid.uuid4(), author_name="R", rating=5))
    db.add(Follow(provider_id=with_follow.id, user_id=uuid.uuid4()))
    db.commit()

    listings = parse_overpass(SAMPLE, set(ids))
    outcome = script.prune_missing(db, {listing.osm_ref for listing in listings})
    db.commit()
    db.expire_all()

    assert (outcome["pruned"], outcome["kept_in_use"]) == (1, 3)
    assert db.get(Provider, gone.id) is None
    for kept in (with_claim, with_review, with_follow, rejected, claimed, owner_row):
        assert db.get(Provider, kept.id) is not None
    # Everything the run returned is still there.
    refs = set(db.scalars(select(Provider.osm_ref).where(Provider.osm_ref.is_not(None))))
    assert {listing.osm_ref for listing in listings} <= refs


def test_missing_hours_are_stored_as_sql_null(db):
    script = load_script()
    ids = {slug: make_category(db, slug).id for slug in ("pharmacy", "dermatologist")}
    script.save_listings(db, parse_overpass(SAMPLE, set(ids)), ids)
    db.commit()
    with_hours = db.scalars(
        select(Provider.osm_ref).where(Provider.opening_hours.is_not(None))
    ).all()
    # Only the pharmacy has hours; the clinic's are SQL NULL, not JSON 'null'.
    assert with_hours == ["node/1"]


# ---------- review r3 (2026-11-28): people's work survives a re-run and a prune ----------


@pytest.mark.parametrize(
    "raw, expected",
    [
        # Arabic-Indic digits, as typed on an Arabic keyboard.
        ("٠٣ ١٢٣ ٤٥٦", "+9613123456"),
        ("+٩٦١ ٧٠ ١٢٣ ٤٥٦", "+96170123456"),
        # An extension or a name after the number is not part of it.
        ("03 123 456 ext. 2", "+9613123456"),
        ("01 345678 (Ahmad)", "+9611345678"),
        ("tel:+961 3 123456", "+9613123456"),
        # A label in front still works, as before.
        ("Tel: 01 234567", "+9611234567"),
        ("Phone: +961 3 123456", "+9613123456"),
        ("هاتف: ٠١ ٢٣٤٥٦٧", "+9611234567"),
        # Invisible direction marks copied with the number.
        ("\u200e+961 70 123 456\u200f", "+96170123456"),
        ("\u202e03123456", "+9613123456"),
    ],
)
def test_normalize_phone_reads_arabic_digits_and_drops_extras(raw, expected):
    assert normalize_phone(raw) == expected


def test_a_stored_phone_is_ascii_digits_only():
    # Python's \d also matches ٠-٩; such a number would break wa.me and tel: links.
    for raw in ["٠٣ ١٢٣ ٤٥٦", "+961٣١٢٣٤٥٦", "۰۳۱۲۳۴۵۶"]:
        phone = normalize_phone(raw)
        assert phone is None or phone.isascii(), (raw, phone)


def osm_listing_without_phone(db, script):
    """Import SAMPLE once and return the clinic (way/2), which has no number in OSM."""
    ids = {slug: make_category(db, slug).id for slug in ("pharmacy", "dermatologist", "mechanic")}
    script.save_listings(db, parse_overpass(SAMPLE, set(ids)), ids)
    db.commit()
    clinic = db.scalar(select(Provider).where(Provider.osm_ref == "way/2"))
    assert clinic.phone is None
    return ids, clinic


def test_a_rerun_keeps_a_phone_a_person_added(db):
    """Street capture (or an applied "Know their number?") put a number on an
    OSM listing that had none. OSM still has none: the next import must not
    wipe it."""
    script = load_script()
    ids, clinic = osm_listing_without_phone(db, script)
    clinic.phone = "+96170999888"
    db.commit()

    script.save_listings(db, parse_overpass(SAMPLE, set(ids)), ids)
    db.commit()
    db.expire_all()

    assert db.get(Provider, clinic.id).phone == "+96170999888"


def test_a_rerun_is_idempotent(db):
    script = load_script()
    ids = {slug: make_category(db, slug).id for slug in ("pharmacy", "dermatologist", "mechanic")}

    def snapshot():
        db.expire_all()
        return sorted(
            (p.osm_ref, p.name, p.slug, p.phone, p.whatsapp, p.area_name, p.opening_hours, p.status)
            for p in db.scalars(select(Provider))
        )

    script.save_listings(db, parse_overpass(SAMPLE, set(ids)), ids)
    db.commit()
    first = snapshot()
    outcome = script.save_listings(db, parse_overpass(SAMPLE, set(ids)), ids)
    db.commit()

    assert outcome["inserted"] == 0
    assert snapshot() == first


def test_prune_keeps_listings_people_worked_on(db):
    """A verified or pending listing, or one with a street capture, a poster
    claim code, a hire check or a phone suggestion, is never pruned."""
    from datetime import UTC, datetime, timedelta

    from app.models import ClaimCode, HireCheck, PhoneSuggestion, StreetCapture

    script = load_script()
    ids = {slug: make_category(db, slug).id for slug in ("pharmacy", "dermatologist", "mechanic")}
    script.save_listings(db, parse_overpass(SAMPLE, set(ids)), ids)
    db.commit()
    pharmacy_category = db.get(Category, ids["pharmacy"])
    stale_refs = iter(range(900, 999))

    def stale(name: str, status: str = "unverified") -> Provider:
        provider = make_provider(
            db, pharmacy_category, name, source="osm", claimed=False, status=status
        )
        provider.osm_ref = f"node/{next(stale_refs)}"
        db.commit()
        return provider

    gone = stale("Gone")
    verified = stale("Verified by the founder", status="verified")
    pending = stale("Pending", status="pending")
    captured = stale("Captured on the street")
    with_poster = stale("Poster printed")
    with_hire_check = stale("Someone called them")
    with_phone_tip = stale("Phone suggested")
    db.add(StreetCapture(provider_id=captured.id, user_id=uuid.uuid4(), outcome="phone_added"))
    db.add(
        ClaimCode(
            provider_id=with_poster.id,
            code_hash=uuid.uuid4().hex,
            expires_at=datetime.now(UTC) + timedelta(days=30),
        )
    )
    db.add(HireCheck(provider_id=with_hire_check.id, user_id=uuid.uuid4(), contact_type="call"))
    db.add(PhoneSuggestion(provider_id=with_phone_tip.id, phone="+96170123456"))
    db.commit()

    listings = parse_overpass(SAMPLE, set(ids))
    outcome = script.prune_missing(db, {listing.osm_ref for listing in listings})
    db.commit()
    db.expire_all()

    assert db.get(Provider, gone.id) is None
    for kept in (verified, pending, captured, with_poster, with_hire_check, with_phone_tip):
        assert db.get(Provider, kept.id) is not None, kept.name
    assert (outcome["pruned"], outcome["kept_in_use"]) == (1, 4)


def test_a_quietly_empty_region_stops_a_whole_country_run(monkeypatch):
    """An empty answer with no error remark must not become a "whole country"
    answer: --prune would then delete every listing of that region."""
    script = load_script()
    answers = iter([SAMPLE, {"elements": []}, SAMPLE, SAMPLE])
    monkeypatch.setattr(script, "fetch_overpass", lambda query, url: next(answers))
    monkeypatch.setattr(script.time, "sleep", lambda seconds: None)

    with pytest.raises(SystemExit):
        script.fetch_lebanon()
