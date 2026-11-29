"""Red-team fixes for text search, the fair-price line and paging (review R2).

Each test was written to fail first against the code it fixes."""

import uuid
from decimal import Decimal

import pytest
from sqlalchemy import event

from app.db import engine
from app.models import Provider
from app.services.price_import import (
    ImportProblem,
    is_local_database_url,
    load_estimates,
    load_jobs,
    read_csv,
)
from app.services.prices import region_at, usual_price
from tests.conftest import (
    CENTER_LAT,
    CENTER_LNG,
    auth_headers,
    make_category,
    make_provider,
    search,
    valid_provider_body,
)
from tests.test_fair_price import (
    AS_OF,
    ESTIMATES_FILE,
    JOBS_FILE,
    REGIONS,
    TODAY,
    add_estimate,
    add_survey,
    estimate_row,
    job_row,
    make_job,
)

SEARCH = "/api/v1/providers/search"
USUAL = "/api/v1/prices/usual"
NEAR = {"lat": CENTER_LAT, "lng": CENTER_LNG}


@pytest.fixture
def plumbers(db):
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
    make_provider(db, category, name="Dr. Sami")
    return category, job


# ---------- B40: a q with nothing to search for ----------

# Each of these used to pass the 2-character rule but leave nothing to search
# for; the first two even matched every provider nearby.
EMPTY_AFTER_CLEANUP = ["  ", "ـــ", "ـ ـ", "!!", "..", "🔧🔧", "​​", " a", "aـ"]


@pytest.mark.parametrize("q", EMPTY_AFTER_CLEANUP)
def test_a_q_with_nothing_to_search_is_refused(client, plumbers, q):
    response = client.get(SEARCH, params={**NEAR, "radius_m": 500, "q": q})
    assert response.status_code == 422, response.text
    assert response.json()["detail"].startswith("q: ")


@pytest.mark.parametrize("q", EMPTY_AFTER_CLEANUP)
def test_the_usual_price_refuses_the_same_q(client, plumbers, q):
    assert client.get(USUAL, params={**NEAR, "q": q}).status_code == 422


@pytest.mark.parametrize("q", ["a\x00b", "\x00\x00", "a\nb", "ab\tc"])
def test_control_characters_in_q_are_refused_not_a_crash(client, plumbers, q):
    # A NUL byte used to reach the database driver and answer 500.
    assert client.get(SEARCH, params={**NEAR, "radius_m": 500, "q": q}).status_code == 422
    assert client.get(USUAL, params={**NEAR, "q": q}).status_code == 422


@pytest.mark.parametrize("q", ["ab", "Ali", "علي", "C++", "5A", "ـعلي", "Արամ"])
def test_real_words_still_search(client, plumbers, q):
    response = client.get(SEARCH, params={**NEAR, "radius_m": 500, "q": q})
    assert response.status_code == 200, response.text


# ---------- regex-looking input never breaks the job lookup ----------


@pytest.mark.parametrize(
    "q",
    [r"\m", "a\\", "[a", "a]", "(?i)", "a***=", "a{1,1000}", r"\M\m", "$$a", "^^a", "a|b",
     "(((a", "***:x", "[[:alpha:]]", r"\x00", "sink\\", "%sink", "_ink", "a" * 60],
)  # fmt: skip
def test_regex_characters_in_q_are_plain_text(client, plumbers, q):
    response = client.get(USUAL, params={**NEAR, "q": q})
    assert response.status_code == 200, response.text
    assert response.json() is None


def test_an_arabic_word_of_the_job_name_finds_the_job(client, plumbers):
    # Whole words in Arabic too (the old \m...\M regex depended on the
    # database's locale: under COLLATE "C" an Arabic word never matched).
    found = client.get(USUAL, params={**NEAR, "q": "مجلى"}).json()
    assert found["job"]["slug"] == "plumber.unblock-sink"
    # Arabic letter forms do not matter (normalize_name on both sides).
    assert client.get(USUAL, params={**NEAR, "q": "مغسله"}).json() is not None
    # Part of a word is not a word.
    assert client.get(USUAL, params={**NEAR, "q": "مجل"}).json() is None


def test_a_job_name_with_punctuation_still_matches_its_words(client, db):
    category = make_category(db, "printing")
    job = make_job(db, category, "bw-a4", name_en="Black and white copy, A4, one page")
    add_estimate(db, job, region="mount-lebanon")
    assert client.get(USUAL, params={**NEAR, "q": "copy"}).json()["job"]["slug"] == job.slug
    assert client.get(USUAL, params={**NEAR, "q": "a4 one"}).json() is None  # not side by side
    assert client.get(USUAL, params={**NEAR, "q": "a4, one"}).json()["job"]["slug"] == job.slug


# ---------- the usual price is worked out once per search, not per page ----------


class QueryCounter:
    def __init__(self):
        self.count = 0

    def __call__(self, *args, **kwargs):
        self.count += 1


@pytest.fixture
def count_queries():
    counter = QueryCounter()
    event.listen(engine, "before_cursor_execute", counter)
    yield counter
    event.remove(engine, "before_cursor_execute", counter)


def test_next_pages_do_not_work_out_the_usual_price_again(client, db, plumbers, count_queries):
    category, _job = plumbers
    for index in range(25):
        make_provider(db, category, name=f"Plumber {index}", distance_m=10 + index)

    first = search(client, category_id=category.id, limit=20)
    assert first["usual_price"] is not None

    count_queries.count = 0
    second = search(client, category_id=category.id, limit=20, offset=20)
    # The app already has the line from the first page (docs/API.md).
    assert second["usual_price"] is None
    second_page_queries = count_queries.count

    count_queries.count = 0
    search(client, category_id=category.id, limit=20)
    # The first page pays for the line (job, region, survey, estimate) once.
    assert second_page_queries < count_queries.count


# ---------- the region of a point ----------


@pytest.mark.parametrize(
    "point",
    [(48.85, 2.35), (34.9, 33.6), (32.8, 34.99), (33.51, 36.29), (0, 0)],
    ids=["paris", "cyprus", "haifa", "damascus", "null-island"],
)
def test_a_point_far_from_lebanon_has_no_region(db, point):
    assert region_at(db, *point) is None


@pytest.mark.parametrize(
    ("point", "region"),
    [((34.343, 36.474), "bekaa"), ((33.118, 35.139), "south"), ((34.57, 36.28), "north"),
     ((33.9, 35.25), "beirut")],
    ids=["qaa", "naqoura", "qoubaiyat", "sea-off-beirut"],
)  # fmt: skip
def test_border_towns_and_the_coast_keep_their_region(db, point, region):
    assert region_at(db, *point) == region


def test_far_away_search_shows_no_usual_price(client, plumbers):
    category, _ = plumbers
    paris = client.get(USUAL, params={"lat": 48.85, "lng": 2.35, "category_id": category.id})
    assert paris.status_code == 200 and paris.json() is None


# ---------- survey numbers: float noise must not change the rounding ----------


@pytest.mark.parametrize(
    ("amounts", "field", "shown"),
    [
        # The 75th percentile is exactly $0.225 (rounds up to $0.25), but
        # percentile_cont (double precision) gives 0.22499999999999998.
        ([0, 0, 0, 0, 0.30, 0.50], "high", 0.25),
        # The 25th percentile is exactly $0.125 (rounds up to $0.15); it used
        # to be cut to 2 decimals first ("0.12"), which rounds to $0.10.
        ([0, 0, 0.50, 0.50, 0.50, 0.50], "low", 0.15),
    ],
)
def test_survey_quartiles_on_a_rounding_tie_round_up(db, plumbers, amounts, field, shown):
    _category, job = plumbers
    add_survey(db, job, amounts, region="mount-lebanon")
    usual = usual_price(db, job, "mount-lebanon", TODAY)
    assert usual.source == "survey"
    assert getattr(usual, field) == shown
    assert usual.low <= usual.typical <= usual.high


# ---------- the owner's price note ----------


def owner_with_profile(client, db):
    category = make_category(db, "mechanic")
    user = uuid.uuid4()
    created = client.post(
        "/api/v1/me/provider", json=valid_provider_body(category.id), headers=auth_headers(user)
    )
    assert created.status_code == 201
    return user, created.json()["id"]


@pytest.mark.parametrize(
    ("sent", "stored"),
    [
        ("Original parts\nand a warranty", "Original parts and a warranty"),  # one line
        ("  tabs\t\tand   spaces  ", "tabs and spaces"),
        ("‮ytnarraw‬ 6 months", "ytnarraw 6 months"),  # no bidi override
        ("⁧شامل⁩ القطع", "شامل القطع"),  # no bidi isolate either
        ("<b>Parts</b> & labour", "<b>Parts</b> & labour"),  # plain text, never rendered as HTML
        ("Warranty ‏6‏ months", "Warranty ‏6‏ months"),  # RLM kept
    ],
)
def test_price_note_is_one_clean_line(client, db, sent, stored):
    user, provider_id = owner_with_profile(client, db)
    edited = client.patch(
        "/api/v1/me/provider", json={"price_note": sent}, headers=auth_headers(user)
    )
    assert edited.status_code == 200, edited.text
    assert edited.json()["price_note"] == stored
    assert client.get(f"/api/v1/providers/{provider_id}").json()["price_note"] == stored


@pytest.mark.parametrize("sent", ["a\x00b", "bell\x07"])
def test_price_note_with_control_characters_is_refused(client, db, sent):
    user, _ = owner_with_profile(client, db)
    edited = client.patch(
        "/api/v1/me/provider", json={"price_note": sent}, headers=auth_headers(user)
    )
    # NUL used to answer 500.
    assert edited.status_code == 422, edited.text


def test_price_note_of_only_invisible_marks_is_cleared(client, db):
    user, _ = owner_with_profile(client, db)
    client.patch("/api/v1/me/provider", json={"price_note": "Parts"}, headers=auth_headers(user))
    edited = client.patch(
        "/api/v1/me/provider", json={"price_note": "‮‬"}, headers=auth_headers(user)
    )
    assert edited.status_code == 200 and edited.json()["price_note"] is None


def test_price_note_length_counts_after_clean_up(client, db):
    user, _ = owner_with_profile(client, db)
    # 140 letters wrapped in a bidi override: fine once the override is gone.
    note = "‮" + "x" * 140 + "‬"
    edited = client.patch(
        "/api/v1/me/provider", json={"price_note": note}, headers=auth_headers(user)
    )
    assert edited.status_code == 200 and edited.json()["price_note"] == "x" * 140


def test_price_note_on_create_is_cleaned_too(client, db):
    category = make_category(db, "mechanic")
    created = client.post(
        "/api/v1/me/provider",
        json=valid_provider_body(category.id, price_note="Parts\r\nincluded"),
        headers=auth_headers(uuid.uuid4()),
    )
    assert created.status_code == 201 and created.json()["price_note"] == "Parts included"


def test_editing_the_price_note_keeps_the_badge(client, db):
    # docs/API.md: "Changing it keeps the badge" (prices are not what the
    # badge vouches for).
    user, provider_id = owner_with_profile(client, db)
    provider = db.get(Provider, uuid.UUID(provider_id))
    provider.status = "verified"
    db.commit()
    client.patch(
        "/api/v1/me/provider", json={"price_note": "New words"}, headers=auth_headers(user)
    )
    db.refresh(provider)
    assert provider.status == "verified"


def test_nobody_else_can_set_a_price_note(client, db):
    # The only way to write it is PATCH /me/provider, which edits the
    # caller's own listing; a listing without an owner (OSM) has no caller.
    category = make_category(db, "mechanic")
    osm = make_provider(db, category, name="OSM shop", claimed=False, source="osm")
    stranger = uuid.uuid4()
    response = client.patch(
        "/api/v1/me/provider", json={"price_note": "Cheapest!"}, headers=auth_headers(stranger)
    )
    assert response.status_code == 404
    db.refresh(osm)
    assert osm.price_note is None


# ---------- NUL bytes anywhere answer 422, not 500 ----------


def test_a_nul_byte_in_any_text_is_a_422_not_a_crash(client, db):
    category = make_category(db, "mechanic")
    created = client.post(
        "/api/v1/me/provider",
        json=valid_provider_body(category.id, description="Fast\x00 repairs"),
        headers=auth_headers(uuid.uuid4()),
    )
    assert created.status_code == 422, created.text
    assist = client.post(
        "/api/v1/assist", json={"understood": {"q": "a\x00b"}, "lat": CENTER_LAT, "lng": CENTER_LNG}
    )
    assert assist.status_code == 422, assist.text


# ---------- the import's safety checks ----------


@pytest.mark.parametrize(
    "url",
    [
        # The host in the address looks local, but libpq's own host or
        # hostaddr parameter decides where it really connects.
        "postgresql+psycopg://u:p@localhost/postgres?host=db.abc.supabase.co",
        "postgresql+psycopg://u:p@localhost/postgres?hostaddr=52.1.2.3",
        "postgresql+psycopg://u:p@localhost/postgres?HOST=db.abc.supabase.co",
        "postgresql+psycopg://u:p@localhost/postgres?service=production",
        "postgresql+psycopg://u:p@localhost,db.abc.supabase.co/postgres",
        "postgresql+psycopg://u:p@127.0.0.1.nip.io/postgres",
        "postgresql+psycopg://u:p@localhost.evil.com/postgres",
        "postgresql+psycopg://u:p@[::ffff:7f00:1]/postgres",
        "postgresql+psycopg://u:p@/postgres",
        "postgresql+psycopg://u:p@/postgres?host=/var/run/postgresql",
        "not a url",
    ],
)
def test_unapproved_import_refuses_addresses_that_only_look_local(url):
    assert is_local_database_url(url) is False


@pytest.mark.parametrize(
    "url",
    [
        "postgresql+psycopg://haddak:haddak@localhost:5434/haddak",
        "postgresql+psycopg://haddak:haddak@LOCALHOST/haddak",
        "postgresql+psycopg://haddak:haddak@[::1]:5434/haddak",
        "postgresql+psycopg://haddak:haddak@db:5432/haddak?sslmode=disable",
    ],
)
def test_unapproved_import_still_works_locally(url):
    assert is_local_database_url(url) is True


def test_import_refuses_an_estimate_outside_the_jobs_sanity_range(db):
    make_category(db, "plumber")
    load_jobs(db, [job_row("plumber.visit")])  # sanity range $1-100
    rows = [
        estimate_row("plumber.visit", region, "yes" if region == "beirut" else "", high="900")
        for region in REGIONS
    ]
    with pytest.raises(ImportProblem, match="sanity range"):
        load_estimates(db, rows, AS_OF)


def test_every_estimate_row_is_inside_its_jobs_sanity_range():
    jobs = {job["slug"]: job for job in read_csv(JOBS_FILE)}
    outside = []
    for row in read_csv(ESTIMATES_FILE):
        job = jobs[row["job_slug"]]
        if not job["min_amount"]:
            continue  # official prices have no sanity range
        low, high = Decimal(row["low"]), Decimal(row["high"])
        if low < Decimal(job["min_amount"]) or high > Decimal(job["max_amount"]):
            outside.append((row["job_slug"], row["region"]))
    assert outside == []
