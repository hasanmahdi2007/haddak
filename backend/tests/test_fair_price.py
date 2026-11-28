"""Fair price, phase 1 (docs/FAIR_PRICE.md 3.0-3.2, "Fair price" in docs/SCHEMA.md):
rounding, regions, the order of sources, the approved-only import, the search
line and the owner's price description."""

import importlib.util
import uuid
from datetime import date, timedelta
from decimal import Decimal
from pathlib import Path

import pytest
from sqlalchemy import select, text

from app.models import PriceEstimate, PriceJob, PriceSurvey
from app.services.price_import import (
    ImportProblem,
    approved_job_slugs,
    as_of_from_filename,
    is_local_database_url,
    load_estimates,
    load_jobs,
    read_csv,
)
from app.services.prices import region_at, round_price, usual_price
from tests.conftest import (
    auth_headers,
    make_category,
    make_provider,
    search,
    valid_provider_body,
)

BACKEND_DIR = Path(__file__).resolve().parent.parent
JOBS_FILE = BACKEND_DIR / "data" / "price_jobs.csv"
ESTIMATES_FILE = BACKEND_DIR.parent / "docs" / "price-survey" / "price_estimates_2026-11.csv"
MIGRATION = BACKEND_DIR / "alembic" / "versions" / "0020_fair_price.py"

TODAY = date(2026, 11, 28)
AS_OF = date(2026, 11, 1)
REGIONS = ("beirut", "mount-lebanon", "north", "south", "bekaa")

# Centres of three places from migration 0006.
BEIRUT = (33.8938, 35.5018)
TRIPOLI = (34.4367, 35.8497)
ZAHLE = (33.8497, 35.9042)
TYRE = (33.2705, 35.2038)


def make_job(db, category, slug: str, *, is_main=False, kind="survey", name_en=None, **fields):
    job = PriceJob(
        slug=f"{category.slug}.{slug}",
        category_id=category.id,
        name_en=name_en or slug.replace("-", " ").capitalize(),
        name_ar=fields.pop("name_ar", None),
        unit=fields.pop("unit", "job"),
        includes="all",
        min_amount=Decimal("1"),
        max_amount=Decimal("500"),
        kind=kind,
        is_main=is_main,
        **fields,
    )
    db.add(job)
    db.commit()
    return job


def add_estimate(db, job, region="beirut", low="15", typical="20", high="30"):
    db.add(
        PriceEstimate(
            price_job_id=job.id,
            region=region,
            low=Decimal(low),
            typical=Decimal(typical),
            high=Decimal(high),
            as_of=AS_OF,
        )
    )
    db.commit()


def add_survey(db, job, amounts, *, region="beirut", days_ago=10, names=None):
    for index, amount in enumerate(amounts):
        db.add(
            PriceSurvey(
                price_job_id=job.id,
                region=region,
                area="Hamra",
                business_name=(names or [f"Business {i}" for i in range(len(amounts))])[index],
                source="whatsapp",
                amount=Decimal(str(amount)),
                currency="USD",
                amount_usd=Decimal(str(amount)),
                surveyed_on=TODAY - timedelta(days=days_ago),
            )
        )
    db.commit()


# ---------- rounding ----------


@pytest.mark.parametrize(
    ("value", "shown"),
    [
        ("23.33", "23"),
        ("12.5", "13"),  # halves round up
        ("10", "10"),
        ("9.74", "9.5"),
        ("9.76", "10"),
        ("9.33", "9.5"),
        ("1.24", "1"),
        ("1.25", "1.5"),
        ("0.33", "0.35"),
        ("0.22", "0.2"),
    ],
)
def test_rounding_follows_the_display_rules(value, shown):
    assert round_price(Decimal(value)) == Decimal(shown)


# ---------- regions ----------


def load_fair_price_migration():
    spec = importlib.util.spec_from_file_location("fair_price_migration", MIGRATION)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_every_district_has_a_region(db):
    mapping = load_fair_price_migration().DISTRICT_REGIONS
    assert len(mapping) == 26  # all of Lebanon's districts (FAIR_PRICE.md section 4)
    assert set(mapping.values()) == set(REGIONS)
    districts = set(db.scalars(text("SELECT DISTINCT district FROM places")))
    assert districts <= set(mapping), f"districts with no region: {districts - set(mapping)}"
    assert db.scalar(text("SELECT count(*) FROM places WHERE region IS NULL")) == 0


@pytest.mark.parametrize(
    ("point", "region"),
    [(BEIRUT, "beirut"), (TRIPOLI, "north"), (ZAHLE, "bekaa"), (TYRE, "south")],
)
def test_region_of_a_point_is_the_nearest_places_region(db, point, region):
    assert region_at(db, *point) == region


def test_haret_hreik_counts_as_mount_lebanon(db):
    # The known weak spot of section 4: Dahieh is in Baabda district.
    assert region_at(db, 33.8547, 35.5097) == "mount-lebanon"


# ---------- order of sources ----------


def test_estimate_is_shown_when_there_is_no_survey(db):
    job = make_job(db, make_category(db, "plumber"), "unblock-sink")
    add_estimate(db, job, low="9.33", typical="14", high="23.33")

    price = usual_price(db, job, "beirut", TODAY)

    assert price.source == "estimate"
    assert (price.low, price.typical, price.high) == (9.5, 14, 23)
    assert price.as_of == AS_OF and price.count is None


def test_survey_with_five_businesses_replaces_the_estimate(db):
    job = make_job(db, make_category(db, "plumber"), "unblock-sink")
    add_estimate(db, job)
    add_survey(db, job, [10, 20, 30, 40, 50])

    price = usual_price(db, job, "beirut", TODAY)

    assert price.source == "survey"
    # Median 30, middle half from the 25th (20) to the 75th (40) percentile.
    assert (price.low, price.typical, price.high) == (20, 30, 40)
    assert price.count == 5 and price.as_of is None
    assert price.first_date == price.last_date == TODAY - timedelta(days=10)


def test_four_businesses_are_not_enough_for_the_survey(db):
    job = make_job(db, make_category(db, "plumber"), "unblock-sink")
    add_estimate(db, job)
    add_survey(db, job, [10, 20, 30, 40])
    assert usual_price(db, job, "beirut", TODAY).source == "estimate"


def test_the_same_business_twice_counts_once(db):
    job = make_job(db, make_category(db, "plumber"), "unblock-sink")
    names = ["Abou Ali", "abou ali", "B", "C", "D"]
    add_survey(db, job, [10, 20, 30, 40, 50], names=names)
    assert usual_price(db, job, "beirut", TODAY) is None


def test_survey_answers_older_than_the_window_are_not_used(db):
    job = make_job(db, make_category(db, "plumber"), "unblock-sink")
    add_survey(db, job, [10, 20, 30, 40, 50], days_ago=200)
    assert usual_price(db, job, "beirut", TODAY) is None


def test_one_joke_answer_cannot_move_the_median(db):
    job = make_job(db, make_category(db, "plumber"), "unblock-sink")
    add_survey(db, job, [20, 25, 30, 25, 99_999_999])
    assert usual_price(db, job, "beirut", TODAY).typical == 25


def test_no_data_gives_nothing_and_regions_do_not_mix(db):
    job = make_job(db, make_category(db, "plumber"), "unblock-sink")
    add_estimate(db, job, region="north")
    assert usual_price(db, job, "beirut", TODAY) is None
    assert usual_price(db, job, "north", TODAY).source == "estimate"


def test_official_and_sensitive_jobs_get_no_usual_price_yet(db):
    category = make_category(db, "fuel-station")
    official = make_job(db, category, "diesel-20l", kind="official")
    sensitive = make_job(db, make_category(db, "hospital"), "er-visit", kind="sensitive")
    add_estimate(db, official)
    add_estimate(db, sensitive)
    assert usual_price(db, official, "beirut", TODAY) is None
    assert usual_price(db, sensitive, "beirut", TODAY) is None


# ---------- import: approved rows only ----------


def estimate_row(slug, region, approved="", low="10", typical="15", high="20"):
    return {
        "job_slug": slug,
        "region": region,
        "low": low,
        "typical": typical,
        "high": high,
        "approved": approved,
    }


def sheet(slug, approved):
    """One job's five rows; only the Beirut row carries the approval."""
    return [
        estimate_row(slug, region, approved if region == "beirut" else "") for region in REGIONS
    ]


def job_row(slug, *, is_main="", category=None):
    return {
        "slug": slug,
        "category_slug": category or slug.split(".")[0],
        "name_en": slug,
        "name_ar": "",
        "unit": "job",
        "includes": "all",
        "min_amount": "1",
        "max_amount": "100",
        "kind": "survey",
        "is_main": is_main,
        "sort_order": "1",
    }


def estimate_keys(db):
    rows = db.execute(
        select(PriceJob.slug, PriceEstimate.region).join(
            PriceJob, PriceJob.id == PriceEstimate.price_job_id
        )
    ).all()
    return sorted(rows)


def test_import_loads_only_jobs_whose_beirut_row_is_approved(db):
    make_category(db, "plumber")
    load_jobs(db, [job_row("plumber.unblock-sink"), job_row("plumber.visit-fee")])
    rows = sheet("plumber.unblock-sink", "yes") + sheet("plumber.visit-fee", "")

    load_estimates(db, rows, AS_OF)
    db.commit()

    assert estimate_keys(db) == sorted(("plumber.unblock-sink", region) for region in REGIONS)


def test_import_twice_changes_nothing_and_withdrawn_approval_removes_rows(db):
    make_category(db, "plumber")
    load_jobs(db, [job_row("plumber.unblock-sink")])
    rows = sheet("plumber.unblock-sink", "Yes")
    load_estimates(db, rows, AS_OF)
    outcome = load_estimates(db, rows, AS_OF)
    db.commit()
    assert outcome["estimates_inserted"] == 0 and outcome["estimates_updated"] == 5
    assert len(estimate_keys(db)) == 5

    load_estimates(db, sheet("plumber.unblock-sink", ""), AS_OF)
    db.commit()
    assert estimate_keys(db) == []


def test_include_unapproved_loads_everything(db):
    make_category(db, "plumber")
    load_jobs(db, [job_row("plumber.unblock-sink")])
    load_estimates(db, sheet("plumber.unblock-sink", ""), AS_OF, include_unapproved=True)
    assert len(estimate_keys(db)) == 5


def test_import_refuses_bad_numbers(db):
    make_category(db, "plumber")
    load_jobs(db, [job_row("plumber.unblock-sink")])
    rows = [estimate_row("plumber.unblock-sink", "beirut", "yes", low="30", typical="20")]
    with pytest.raises(ImportProblem):
        load_estimates(db, rows, AS_OF)


def test_jobs_import_refuses_unknown_categories(db):
    with pytest.raises(ImportProblem, match="nowhere"):
        load_jobs(db, [job_row("nowhere.job")])


def test_jobs_import_updates_moves_main_and_retires(db):
    make_category(db, "plumber")
    load_jobs(db, [job_row("plumber.a", is_main="yes"), job_row("plumber.b")])
    db.commit()
    outcome = load_jobs(db, [job_row("plumber.b", is_main="yes")])
    db.commit()

    jobs = {job.slug: job for job in db.scalars(select(PriceJob))}
    assert outcome["jobs_updated"] == 1 and outcome["jobs_retired"] == 1
    assert jobs["plumber.b"].is_main and not jobs["plumber.a"].is_main
    assert not jobs["plumber.a"].active  # kept, not deleted


@pytest.mark.parametrize(
    ("url", "local"),
    [
        ("postgresql+psycopg://haddak:haddak@localhost:5434/haddak", True),
        ("postgresql+psycopg://haddak:haddak@127.0.0.1/haddak", True),
        ("postgresql+psycopg://haddak:haddak@db:5432/haddak", True),
        ("postgresql+psycopg://u:p@aws-0-ap-northeast-2.pooler.supabase.com:6543/postgres", False),
        ("postgresql+psycopg://u:p@localhost.evil.example/postgres", False),
    ],
)
def test_unapproved_import_only_on_a_local_database(url, local):
    assert is_local_database_url(url) is local


def test_as_of_comes_from_the_file_name():
    assert as_of_from_filename(ESTIMATES_FILE) == date(2026, 11, 1)


# ---------- the real files ----------


def test_jobs_file_matches_the_estimates_and_the_category_tree(migrated_database):
    jobs = read_csv(JOBS_FILE)
    estimates = read_csv(ESTIMATES_FILE)
    category_slugs = {row[0] for row in migrated_database}
    parent_slugs = {row[4] for row in migrated_database if row[4]}

    job_slugs = [job["slug"] for job in jobs]
    assert len(job_slugs) == len(set(job_slugs)) == 342
    # Every job prefix is a real category, and never a group row.
    no_category = sorted({job["category_slug"] for job in jobs} - category_slugs)
    assert no_category == []
    assert {job["category_slug"] for job in jobs}.isdisjoint(parent_slugs)
    # The sheet has exactly these jobs, each in all five regions.
    assert {(row["job_slug"], row["region"]) for row in estimates} == {
        (slug, region) for slug in job_slugs for region in REGIONS
    }
    # At most one main job per category, and every main job has an Arabic name.
    mains = [job for job in jobs if job["is_main"] == "yes"]
    assert len({job["category_slug"] for job in mains}) == len(mains)
    assert all(job["name_ar"] for job in mains)
    # Nothing is approved by Claude: approval is the founder's job.
    assert isinstance(approved_job_slugs(estimates), set)


# ---------- search line and GET /prices/usual ----------


@pytest.fixture
def plumbing(db):
    """A plumber category with a main job and an estimate in Mount Lebanon
    (the test centre, Haret Hreik, is in Baabda)."""
    category = make_category(db, "plumber")
    job = make_job(
        db,
        category,
        "unblock-sink",
        is_main=True,
        name_en="Unblock a kitchen or bathroom sink",
        name_ar="تسليك مجلى أو مغسلة",
    )
    add_estimate(db, job, region="mount-lebanon", low="14", typical="19", high="28")
    make_provider(db, category, name="Abou Ali")
    return category, job


def test_search_shows_the_main_jobs_usual_price(client, plumbing):
    category, _job = plumbing
    body = search(client, category_id=category.id)

    usual = body["usual_price"]
    assert usual["job"]["slug"] == "plumber.unblock-sink"
    assert usual["region"] == "mount-lebanon"
    assert usual["source"] == "estimate"
    assert (usual["typical"], usual["low"], usual["high"]) == (19, 14, 28)
    assert usual["as_of"] == "2026-11-01"
    # Never a judgement of a business: the cards carry no price label.
    assert "usual_price" not in body["items"][0]


def test_search_usual_price_is_null_without_data(client, db):
    category = make_category(db, "electrician")
    make_job(db, category, "install-socket", is_main=True)
    assert search(client, category_id=category.id)["usual_price"] is None


def test_everyone_search_has_no_usual_price(client, plumbing):
    assert search(client)["usual_price"] is None


def test_search_text_naming_a_job_finds_it(client, db, plumbing):
    category, _ = plumbing
    other = make_job(db, category, "fix-leaking-pipe", name_en="Fix a visible leaking pipe")
    add_estimate(db, other, region="mount-lebanon", low="20", typical="30", high="50")

    assert (
        search(client, q="leaking pipe")["usual_price"]["job"]["slug"] == "plumber.fix-leaking-pipe"
    )
    # A category name finds the category's main job.
    assert search(client, q="plumber")["usual_price"]["job"]["slug"] == "plumber.unblock-sink"
    # Words must match whole: "pip" is not "pipe".
    assert search(client, q="pip")["usual_price"] is None


def test_search_for_a_group_is_too_vague(client, db):
    group = make_category(db, "home-repair")
    for slug in ("plumber", "electrician"):
        child = make_category(db, slug, parent=group)
        job = make_job(db, child, "visit", is_main=True)
        add_estimate(db, job, region="mount-lebanon")
    assert search(client, q="home repair")["usual_price"] is None
    assert search(client, category_id=group.id)["usual_price"] is None


def test_usual_price_endpoint(client, plumbing):
    category, _ = plumbing
    by_job = client.get(
        "/api/v1/prices/usual", params={"job": "plumber.unblock-sink", "region": "mount-lebanon"}
    )
    assert by_job.status_code == 200 and by_job.json()["typical"] == 19

    by_point = client.get(
        "/api/v1/prices/usual",
        params={"category_id": category.id, "lat": 33.8547, "lng": 35.5097},
    )
    assert by_point.json()["region"] == "mount-lebanon"

    # No number for Beirut yet: null, not an error.
    none = client.get(
        "/api/v1/prices/usual", params={"job": "plumber.unblock-sink", "region": "beirut"}
    )
    assert none.status_code == 200 and none.json() is None


def test_usual_price_endpoint_errors(client, plumbing):
    unknown = client.get("/api/v1/prices/usual", params={"job": "plumber.nope", "region": "beirut"})
    assert unknown.status_code == 404
    assert client.get("/api/v1/prices/usual", params={"region": "beirut"}).status_code == 422
    no_place = client.get("/api/v1/prices/usual", params={"job": "plumber.unblock-sink"})
    assert no_place.status_code == 422
    bad_region = client.get(
        "/api/v1/prices/usual", params={"job": "plumber.unblock-sink", "region": "paris"}
    )
    assert bad_region.status_code == 422


# ---------- the owner's price description ----------


def test_owner_sets_shows_and_clears_the_price_note(client, db):
    category = make_category(db, "mechanic")
    user = uuid.uuid4()
    created = client.post(
        "/api/v1/me/provider",
        json=valid_provider_body(category.id, price_note="Original parts, 6-month warranty"),
        headers=auth_headers(user),
    )
    assert created.status_code == 201
    assert created.json()["price_note"] == "Original parts, 6-month warranty"

    note = "x" * 140
    edited = client.patch(
        "/api/v1/me/provider", json={"price_note": note}, headers=auth_headers(user)
    )
    assert edited.status_code == 200
    public = client.get(f"/api/v1/providers/{created.json()['id']}").json()
    assert public["price_note"] == note

    cleared = client.patch(
        "/api/v1/me/provider", json={"price_note": "  "}, headers=auth_headers(user)
    )
    assert cleared.json()["price_note"] is None


def test_price_note_is_at_most_140_characters(client, db):
    category = make_category(db, "mechanic")
    user = uuid.uuid4()
    client.post(
        "/api/v1/me/provider", json=valid_provider_body(category.id), headers=auth_headers(user)
    )
    too_long = client.patch(
        "/api/v1/me/provider", json={"price_note": "x" * 141}, headers=auth_headers(user)
    )
    assert too_long.status_code == 422
