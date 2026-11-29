"""Database errors never carry the query's values (review r3, 2026-11-28).

SQLAlchemy writes a failed statement's parameters into the error text:
"[parameters: {'lat': 33.85, 'lng': 35.5, 'phone': '+96170123456', ...}]".
That text goes to the server log and, through logger.error, to the error
tracker, which the privacy policy promises never receive positions, phone
numbers or review texts (app/error_tracking.py). The commonest real case is
a search stopped by the statement timeout, with the user's lat/lng in it.
"""

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from app.db import SessionLocal


def test_a_failed_statement_does_not_show_its_parameters():
    with SessionLocal() as db, pytest.raises(DBAPIError) as caught:
        db.execute(text("SET LOCAL statement_timeout = 50"))
        db.execute(
            text("SELECT pg_sleep(1), CAST(:lat AS float), CAST(:phone AS text)"),
            {"lat": 33.123456, "phone": "+96170123456"},
        )
    message = str(caught.value)
    assert "statement timeout" in message  # it is the error we wanted
    assert "96170123456" not in message
    assert "33.123456" not in message
    assert "pg_sleep" in message  # the statement itself is still there, for debugging
