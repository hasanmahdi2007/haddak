r"""Phone numbers and opening hours accept only the digits 0-9 (review r3, 2026-11-28).

Python's and pydantic's "\d" also match Arabic-Indic digits (٠-٩). A phone
stored as "+٩٦١٧٠١٢٣٤٥٦" passed the old check, and the app builds its
WhatsApp and Call links by keeping only 0-9, so the link went to "+".
"""

import uuid

import pytest

from tests.conftest import auth_headers, make_category, valid_provider_body

ARABIC_DIGIT_PHONES = ["+٩٦١٧٠١٢٣٤٥٦", "+961٧٠١٢٣٤٥٦", "+۹۶۱۷۰۱۲۳۴۵۶"]


@pytest.mark.parametrize("phone", ARABIC_DIGIT_PHONES)
def test_a_suggestion_phone_with_arabic_digits_is_422(client, phone):
    response = client.post("/api/v1/suggestions", json={"name": "Abou Ali", "phone": phone})
    assert response.status_code == 422, response.text


@pytest.mark.parametrize("phone", ARABIC_DIGIT_PHONES)
def test_a_profile_phone_with_arabic_digits_is_422(client, db, phone):
    category = make_category(db, "plumber")
    response = client.post(
        "/api/v1/me/provider",
        json=valid_provider_body(category.id, phone=phone),
        headers=auth_headers(uuid.uuid4()),
    )
    assert response.status_code == 422, response.text


def test_a_normal_phone_still_passes(client):
    response = client.post(
        "/api/v1/suggestions", json={"name": "Abou Ali", "phone": "+96170123456"}
    )
    assert response.status_code == 201, response.text


def test_opening_hours_with_arabic_digits_are_422(client, db):
    category = make_category(db, "plumber")
    response = client.post(
        "/api/v1/me/provider",
        json=valid_provider_body(category.id, opening_hours={"mon": [["0٩:00", "1٧:00"]]}),
        headers=auth_headers(uuid.uuid4()),
    )
    assert response.status_code == 422, response.text
