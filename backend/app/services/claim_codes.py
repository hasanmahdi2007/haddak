"""One-time claim codes for claim posters (docs/LAUNCH_PLAYBOOK.md F1, level 1).

The founder (or a captain) is standing in the shop and hands the owner a
poster with a code. Scanning or typing it and signing in makes the owner the
listing's owner at once, because only someone standing in the shop has it.

Rules: single use, tied to one listing, valid 60 days. Like a password, only
a SHA-256 hash of the code is stored, so the code is shown once (to whoever
made the poster) and a copy of the database hands out no claims.
"""

import hashlib
import secrets
import uuid
from datetime import UTC, datetime, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import ClaimCode

CODE_LIFETIME = timedelta(days=60)

# Letters and digits that cannot be mixed up when read off paper or a screen:
# no 0/O, no 1/I/L. 31 characters, 8 of them: about 40 bits, far beyond what
# 5 claim attempts an hour can guess.
ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"
CODE_LENGTH = 8


def normalize_code(code: str) -> str:
    """'k7m2-xq4p', 'K7M2 XQ4P' and 'K7M2XQ4P' are the same code."""
    return "".join(ch for ch in code.upper() if ch.isalnum())


def hash_code(code: str) -> str:
    return hashlib.sha256(normalize_code(code).encode("ascii", "ignore")).hexdigest()


def new_code_text() -> str:
    # `secrets`, not `random`: these codes must not be predictable.
    raw = "".join(secrets.choice(ALPHABET) for _ in range(CODE_LENGTH))
    return raw[:4] + "-" + raw[4:]


def create_claim_code(db: Session, provider_id: uuid.UUID) -> tuple[str, datetime]:
    """Store a new code for the listing (does not commit). Returns (code, expires_at).

    The code itself is returned only here; the database keeps its hash.
    """
    code = new_code_text()
    expires_at = datetime.now(UTC) + CODE_LIFETIME
    db.add(ClaimCode(provider_id=provider_id, code_hash=hash_code(code), expires_at=expires_at))
    return code, expires_at


def find_usable_code(db: Session, provider_id: uuid.UUID, code: str) -> ClaimCode | None:
    """The unused, unexpired code row for THIS listing, locked, or None.

    A code of another listing gives None too: the caller answers the same
    422 either way, so the reply tells a guesser nothing.
    """
    return db.scalar(
        select(ClaimCode)
        .where(
            ClaimCode.code_hash == hash_code(code),
            ClaimCode.provider_id == provider_id,
            ClaimCode.used_at.is_(None),
            ClaimCode.expires_at > datetime.now(UTC),
        )
        # Locked until the claim commits: two people with the same code at
        # the same moment cannot both use it.
        .with_for_update()
    )
