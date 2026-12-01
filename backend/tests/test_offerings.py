"""Menus and services, Jarak's index and the quick questions after a hire
(docs/RAG.md, docs/API.md "Menu and services", docs/SCHEMA.md migration 0022).

The embedding API is never called: tests that need vectors use FakeEmbeddings.
"""

import uuid
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

import pytest
from sqlalchemy import func, select, text

from app.config import settings
from app.models import HireCheck, KnowledgeChunk, Offering, Story
from app.services.embeddings import DIMENSIONS
from app.services.knowledge import reindex_provider
from tests.conftest import auth_headers, make_category, make_provider
from tests.test_fair_price import make_job

MENU_URL = "/api/v1/me/provider/offerings"


# ---------- a fake embedding API ----------


class FakeEmbeddings:
    """Returns a vector per text: 1.0 on the dimension of the first concept
    word found in it, so "cake" and "sweet" texts are alike and others not."""

    CONCEPTS = (("cake", "sweet", "knefeh", "dessert"), ("chicken", "taouk", "djej"))

    def __init__(self):
        self.calls: list[list[str]] = []
        self.error: Exception | None = None

    def vector(self, text_: str) -> list[float]:
        vector = [0.0] * DIMENSIONS
        lowered = text_.lower()
        for dimension, words in enumerate(self.CONCEPTS):
            if any(word in lowered for word in words):
                vector[dimension] = 1.0
                return vector
        vector[DIMENSIONS - 1] = 1.0  # "something else"
        return vector

    def create(self, *, model, input, dimensions, timeout):  # noqa: A002 (the SDK's name)
        self.calls.append(list(input))
        if self.error is not None:
            raise self.error
        data = [SimpleNamespace(index=i, embedding=self.vector(t)) for i, t in enumerate(input)]
        return SimpleNamespace(data=data)


@pytest.fixture
def fake_embeddings(monkeypatch) -> FakeEmbeddings:
    fake = FakeEmbeddings()
    monkeypatch.setattr(settings, "openai_api_key", "test-key-not-real")
    monkeypatch.setattr(settings, "embedding_model", "text-embedding-3-small")
    monkeypatch.setattr(
        "app.services.embeddings.get_embedding_client", lambda: SimpleNamespace(embeddings=fake)
    )
    return fake


# ---------- helpers ----------


def owner_with_provider(db, slug="fast-food", **fields):
    category = make_category(db, slug)
    owner = uuid.uuid4()
    provider = make_provider(db, category, "Malak Taouk", owner_user_id=owner, **fields)
    return owner, provider, category


def put_menu(client, owner, items, expected=200):
    response = client.put(MENU_URL, json={"items": items}, headers=auth_headers(owner))
    assert response.status_code == expected, response.text
    return response.json()


def chunks(db, provider_id) -> list[KnowledgeChunk]:
    db.expire_all()
    return list(
        db.scalars(
            select(KnowledgeChunk)
            .where(KnowledgeChunk.provider_id == provider_id)
            .order_by(KnowledgeChunk.id)
        )
    )


def has_vector(db, chunk_id) -> bool:
    return db.scalar(
        text("SELECT embedding IS NOT NULL FROM knowledge_chunks WHERE id = :id"), {"id": chunk_id}
    )


TAOUK = {"name": "Taouk sandwich", "section": "Sandwiches", "price_amount": 4, "price_unit": "item"}
FRIES = {"name": "Fries", "price_amount": 2, "price_unit": "item"}


# ---------- the owner's menu ----------


def test_put_then_get_keeps_the_order_and_shows_on_the_profile(client, db):
    owner, provider, _ = owner_with_provider(db)

    saved = put_menu(client, owner, [TAOUK, FRIES, {"name": "Garlic sauce"}])

    assert [item["name"] for item in saved["items"]] == ["Taouk sandwich", "Fries", "Garlic sauce"]
    assert saved["items"][0]["section"] == "Sandwiches"
    assert saved["items"][0]["price_amount"] == 4
    assert saved["items"][2]["price_amount"] is None  # listed without a price
    assert saved["items"][0]["rating"] is None and saved["items"][0]["rating_count"] == 0
    got = client.get(MENU_URL, headers=auth_headers(owner)).json()
    assert got == saved
    profile = client.get(f"/api/v1/providers/{provider.id}").json()
    assert [item["name"] for item in profile["offerings"]] == [
        "Taouk sandwich",
        "Fries",
        "Garlic sauce",
    ]


def test_put_updates_in_place_by_id_adds_new_and_deletes_the_rest(client, db):
    owner, _, _ = owner_with_provider(db)
    first = put_menu(client, owner, [TAOUK, FRIES])["items"]
    taouk_id = first[0]["id"]

    second = put_menu(
        client, owner, [{"name": "Shawarma"}, {**TAOUK, "id": taouk_id, "price_amount": 5}]
    )["items"]

    assert [item["name"] for item in second] == ["Shawarma", "Taouk sandwich"]
    assert second[1]["id"] == taouk_id  # the same offering, updated
    assert second[1]["price_amount"] == 5
    assert db.scalar(select(func.count()).select_from(Offering)) == 2  # fries deleted


def test_unknown_or_repeated_ids_are_refused_and_nothing_changes(client, db):
    owner, _, _ = owner_with_provider(db)
    saved = put_menu(client, owner, [TAOUK])["items"]
    other_owner, _, _ = owner_with_provider(db, slug="bakery")
    other_item = put_menu(client, other_owner, [FRIES])["items"][0]

    put_menu(client, owner, [{**FRIES, "id": other_item["id"]}], expected=422)
    put_menu(client, owner, [{**TAOUK, "id": saved[0]["id"]}] * 2, expected=422)

    assert [
        i["name"] for i in client.get(MENU_URL, headers=auth_headers(owner)).json()["items"]
    ] == ["Taouk sandwich"]


@pytest.mark.parametrize(
    "item",
    [
        {"name": ""},
        {"name": "x" * 81},
        {"name": "Taouk", "section": "s" * 41},
        {"name": "Taouk", "price_amount": 4},  # amount without a unit
        {"name": "Taouk", "price_unit": "item"},  # unit without an amount
        {"name": "Taouk", "price_amount": 0, "price_unit": "item"},
        {"name": "Taouk", "kind": "dish"},
        {"name": "Taouk", "price_currency": "EUR", "price_amount": 4, "price_unit": "item"},
    ],
)
def test_bad_items_are_422(client, db, item):
    owner, _, _ = owner_with_provider(db)
    put_menu(client, owner, [item], expected=422)


def test_at_most_200_items(client, db):
    owner, _, _ = owner_with_provider(db)
    put_menu(client, owner, [{"name": f"Item {n}"} for n in range(200)])
    put_menu(client, owner, [{"name": f"Item {n}"} for n in range(201)], expected=422)


def test_texts_are_one_line_and_empty_ones_become_null(client, db):
    owner, _, _ = owner_with_provider(db)
    saved = put_menu(
        client, owner, [{"name": "  Taouk\n sandwich ", "section": "", "description": "  "}]
    )
    assert saved["items"][0] == {
        **saved["items"][0],
        "name": "Taouk sandwich",
        "section": None,
        "description": None,
    }


def test_menu_needs_a_profile_and_a_login(client, db):
    assert client.get(MENU_URL).status_code == 401
    assert client.get(MENU_URL, headers=auth_headers(uuid.uuid4())).status_code == 404
    put_menu(client, uuid.uuid4(), [TAOUK], expected=404)


def test_an_item_is_linked_to_the_fair_price_job_it_names(client, db):
    owner, _, category = owner_with_provider(db, slug="shawarma-manakish")
    job = make_job(db, category, "chicken-shawarma", name_en="Chicken shawarma sandwich, regular")
    make_job(db, category, "manousheh-zaatar", name_en="Manousheh zaatar")

    put_menu(client, owner, [{"name": "Chicken shawarma sandwich"}, {"name": "Lemonade"}])

    linked = dict(db.execute(select(Offering.name, Offering.price_job_id)).all())
    assert linked == {"Chicken shawarma sandwich": job.id, "Lemonade": None}


# ---------- the index ----------


def test_saving_a_menu_indexes_each_item_and_the_profile_texts(client, db):
    owner, provider, _ = owner_with_provider(db)
    provider.description = "Lebanese grill and sandwiches"
    provider.price_text = "Sandwiches from $3"
    db.commit()

    put_menu(client, owner, [TAOUK, FRIES])

    rows = {(row.source, row.text): row for row in chunks(db, provider.id)}
    assert set(rows) == {
        ("offering", "Taouk sandwich"),
        ("offering", "Fries"),
        ("description", "Lebanese grill and sandwiches"),
        ("price_text", "Sandwiches from $3"),
    }
    taouk = rows[("offering", "Taouk sandwich")]
    assert taouk.body == "Taouk sandwich · Sandwiches"
    assert float(taouk.price_amount) == 4
    # No embedding key in tests: menu items wait for a vector; the rest never get one.
    assert taouk.embedding_status == "pending"
    assert rows[("description", "Lebanese grill and sandwiches")].embedding_status == "none"


def test_vectors_are_made_after_the_save_and_kept_for_unchanged_items(client, db, fake_embeddings):
    owner, provider, _ = owner_with_provider(db)

    saved = put_menu(client, owner, [TAOUK, FRIES])["items"]
    first = {row.text: row for row in chunks(db, provider.id)}
    assert all(row.embedding_status == "ready" for row in first.values())
    assert sorted(fake_embeddings.calls[0]) == ["Fries", "Taouk sandwich · Sandwiches"]

    # Change only the fries' name: only that item is embedded again.
    put_menu(
        client,
        owner,
        [{**TAOUK, "id": saved[0]["id"]}, {**FRIES, "id": saved[1]["id"], "name": "Curly fries"}],
    )

    assert fake_embeddings.calls[1] == ["Curly fries"]
    second = {row.text: row for row in chunks(db, provider.id)}
    assert second["Taouk sandwich"].id == first["Taouk sandwich"].id
    assert has_vector(db, second["Curly fries"].id)


def test_a_failed_embedding_request_never_fails_the_save(client, db, fake_embeddings):
    owner, provider, _ = owner_with_provider(db)
    fake_embeddings.error = RuntimeError("boom")

    put_menu(client, owner, [TAOUK])

    assert [row.embedding_status for row in chunks(db, provider.id)] == ["pending"]


def test_profile_edits_reindex_the_description(client, db):
    owner, provider, _ = owner_with_provider(db)
    response = client.patch(
        "/api/v1/me/provider",
        json={"description": "Best taouk in Dahieh", "price_note": "Garlic sauce included"},
        headers=auth_headers(owner),
    )
    assert response.status_code == 200, response.text
    assert {(row.source, row.body) for row in chunks(db, provider.id)} == {
        ("description", "Best taouk in Dahieh"),
        ("price_note", "Garlic sauce included"),
    }


def test_stories_and_offers_are_indexed_until_they_end(client, db):
    owner, provider, _ = owner_with_provider(db)

    story = client.post(
        "/api/v1/me/provider/stories",
        json={"text": "Fresh knefeh today"},
        headers=auth_headers(owner),
    )
    assert story.status_code == 201, story.text
    banner = client.put(
        "/api/v1/me/provider/banner",
        json={"title": "2 taouk for $7", "text": "Weekends only", "days": 3},
        headers=auth_headers(owner),
    )
    assert banner.status_code == 200, banner.text

    rows = {row.source: row for row in chunks(db, provider.id)}
    assert rows["story"].body == "Fresh knefeh today" and rows["story"].expires_at is not None
    assert rows["banner"].body == "2 taouk for $7 · Weekends only"

    # Deleting the story removes its row (ON DELETE CASCADE); removing the banner reindexes.
    client.delete(f"/api/v1/me/provider/stories/{story.json()['id']}", headers=auth_headers(owner))
    client.delete("/api/v1/me/provider/banner", headers=auth_headers(owner))
    assert chunks(db, provider.id) == []


def test_reindex_drops_expired_stories(db):
    category = make_category(db, "bakery")
    provider = make_provider(db, category, "Furn")
    now = datetime.now(UTC)
    db.add(
        Story(
            provider_id=provider.id, text="Old", created_at=now, expires_at=now - timedelta(hours=1)
        )
    )
    db.add(
        Story(
            provider_id=provider.id, text="New", created_at=now, expires_at=now + timedelta(hours=1)
        )
    )
    db.commit()

    reindex_provider(db, provider.id)
    db.commit()

    assert [row.body for row in chunks(db, provider.id)] == ["New"]


def test_deleting_the_business_deletes_its_menu_and_index(client, db):
    owner, provider, _ = owner_with_provider(db)
    put_menu(client, owner, [TAOUK])

    assert client.delete("/api/v1/me", headers=auth_headers(owner)).status_code == 204

    db.expire_all()
    assert db.scalar(select(func.count()).select_from(Offering)) == 0
    assert db.scalar(select(func.count()).select_from(KnowledgeChunk)) == 0


# ---------- the quick questions after a hire ----------


def hired_check(db, provider, user_id, answer="hired"):
    check = HireCheck(
        provider_id=provider.id,
        user_id=user_id,
        contact_type="call",
        contacted_at=datetime.now(UTC) - timedelta(days=1),
        answer=answer,
        answered_at=datetime.now(UTC),
    )
    db.add(check)
    db.commit()
    return check


def feedback(client, check, user_id, body, expected=204):
    response = client.put(
        f"/api/v1/me/hire-checks/{check.id}/feedback", json=body, headers=auth_headers(user_id)
    )
    assert response.status_code == expected, response.text


def test_pending_checks_carry_the_menu_chips(client, db):
    owner, provider, _ = owner_with_provider(db)
    put_menu(client, owner, [TAOUK, FRIES])
    customer = uuid.uuid4()
    db.add(
        HireCheck(
            provider_id=provider.id,
            user_id=customer,
            contact_type="call",
            contacted_at=datetime.now(UTC) - timedelta(days=1),
        )
    )
    db.commit()

    items = client.get("/api/v1/me/hire-checks/pending", headers=auth_headers(customer)).json()[
        "items"
    ]

    assert [chip["name"] for chip in items[0]["menu"]] == ["Taouk sandwich", "Fries"]
    assert items[0]["menu"][0]["price_amount"] == 4


def test_stars_show_from_three_customers_each_counted_once(client, db):
    owner, provider, _ = owner_with_provider(db)
    taouk_id = put_menu(client, owner, [TAOUK])["items"][0]["id"]

    customers = [uuid.uuid4() for _ in range(3)]
    for customer, stars in zip(customers[:2], (5, 4), strict=True):
        feedback(
            client,
            hired_check(db, provider, customer),
            customer,
            {"offering_id": taouk_id, "rating": stars},
        )
    item = client.get(f"/api/v1/providers/{provider.id}").json()["offerings"][0]
    assert item["rating"] is None and item["rating_count"] == 0  # only 2 customers

    # The first customer answers again for a new hire: only their newest counts.
    feedback(
        client,
        hired_check(db, provider, customers[0]),
        customers[0],
        {"offering_id": taouk_id, "rating": 3},
    )
    feedback(
        client,
        hired_check(db, provider, customers[2]),
        customers[2],
        {"offering_id": taouk_id, "rating": 5},
    )

    item = client.get(f"/api/v1/providers/{provider.id}").json()["offerings"][0]
    assert item["rating_count"] == 3
    assert item["rating"] == 4.0  # (3 + 4 + 5) / 3


def test_feedback_rules(client, db):
    owner, provider, _ = owner_with_provider(db)
    put_menu(client, owner, [TAOUK])
    other_owner, _, _ = owner_with_provider(db, slug="bakery")
    foreign_item = put_menu(client, other_owner, [FRIES])["items"][0]["id"]
    customer = uuid.uuid4()
    check = hired_check(db, provider, customer)

    feedback(client, check, customer, {}, expected=422)  # nothing answered
    feedback(client, check, customer, {"rating": 6}, expected=422)
    feedback(client, check, customer, {"offering_id": foreign_item}, expected=422)
    feedback(client, check, uuid.uuid4(), {"rating": 5}, expected=404)  # not my check
    not_hired = hired_check(db, provider, customer, answer="not_yet")
    feedback(client, not_hired, customer, {"rating": 5}, expected=409)

    feedback(client, check, customer, {"price_amount": 9.5})  # the price alone is fine
    feedback(client, check, customer, {"price_amount": 10, "price_currency": "USD", "rating": 4})
    row = db.execute(text("SELECT price_amount, rating FROM hire_feedback")).one()
    assert (float(row.price_amount), row.rating) == (10.0, 4)  # replaced, not added
