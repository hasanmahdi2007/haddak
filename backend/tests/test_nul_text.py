"""U+0000 in any text is the caller's mistake: 422, never a 500 (review r3, 2026-11-28).

Postgres text cannot hold U+0000, and JSON ("\u0000") or a URL ("%00")
carries it to any field. Each such request used to be a 500 plus an error
report, so anyone could flood the error tracker.
"""

import uuid

import pytest
from fastapi.testclient import TestClient

from app.main import app
from tests.conftest import auth_headers, make_category, make_provider, valid_provider_body


@pytest.fixture
def raw_client():
    # Like a real server: a crash becomes the 500 answer instead of a test error.
    return TestClient(app, raise_server_exceptions=False)


def test_nul_in_json_text_is_422(raw_client, db):
    category = make_category(db, "plumber")
    provider = make_provider(db, category, claimed=False, source="osm")

    requests = [
        ("post", "/api/v1/suggestions", {"name": "Abou\u0000Ali"}, None),
        (
            "post",
            f"/api/v1/providers/{provider.id}/reports",
            {"reason": "other", "note": "x\u0000"},
            None,
        ),
        (
            "post",
            "/api/v1/me/provider",
            valid_provider_body(category.id, name="Ali\u0000"),
            auth_headers(uuid.uuid4()),
        ),
        (
            "put",
            f"/api/v1/providers/{provider.id}/reviews/mine",
            {"rating": 5, "comment": "good\u0000", "author_name": "Rima"},
            auth_headers(uuid.uuid4()),
        ),
    ]
    for method, url, body, headers in requests:
        response = getattr(raw_client, method)(url, json=body, headers=headers)
        assert response.status_code == 422, (url, response.status_code, response.text)
        assert response.json() == {"detail": "Text may not contain the character U+0000."}


def test_nul_in_the_path_is_422(raw_client):
    response = raw_client.get("/api/v1/providers/by-slug/ab%00cd")
    assert response.status_code == 422, response.text


def test_nul_text_is_not_reported_as_an_error(raw_client, caplog):
    with caplog.at_level("WARNING", logger="haddak.errors"):
        raw_client.post("/api/v1/suggestions", json={"name": "Abou\u0000Ali"})
    assert [record.levelname for record in caplog.records] == ["WARNING"]
