"""Street capture, claim codes, "Know their number?" and area coverage.

- providers.source may be 'capture': a listing made on the street (B37).
- claims.method: how an approved claim was proven ('code', 'call', 'proof').
- claim_codes: one-time codes printed on a claim poster (only a hash kept).
- phone_suggestions: "Know their number? Add it" for listings without one (B38).
- capture_users: who may use street capture (checked by the API and by the
  Storage rules of the street-captures bucket).
- street_captures: one row per captured shop.
- search_log: which categories people search for, per area (B39).

Every new table gets Row Level Security, like all others (see 0012).

Revision ID: 0020
Revises: 0019
"""

from alembic import op

revision = "0020"
down_revision = "0019"
branch_labels = None
depends_on = None

NEW_TABLES = [
    "claim_codes",
    "phone_suggestions",
    "capture_users",
    "street_captures",
    "search_log",
]


def upgrade() -> None:
    # A CHECK constraint cannot be edited in place: drop it and add the new one.
    op.execute("ALTER TABLE providers DROP CONSTRAINT IF EXISTS providers_source_check")
    op.execute(
        "ALTER TABLE providers ADD CONSTRAINT providers_source_check "
        "CHECK (source IN ('owner', 'suggestion', 'osm', 'capture'))"
    )

    op.execute(
        "ALTER TABLE claims ADD COLUMN method TEXT CHECK (method IN ('code', 'call', 'proof'))"
    )

    op.execute(
        """
        CREATE TABLE claim_codes (
            id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            provider_id  UUID NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
            code_hash    TEXT NOT NULL UNIQUE,
            created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
            expires_at   TIMESTAMPTZ NOT NULL,
            used_at      TIMESTAMPTZ,
            claim_id     UUID REFERENCES claims(id) ON DELETE SET NULL
        )
        """
    )
    op.execute("CREATE INDEX claim_codes_provider_idx ON claim_codes (provider_id)")

    op.execute(
        """
        CREATE TABLE phone_suggestions (
            id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            provider_id  UUID NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
            phone        TEXT NOT NULL,
            note         TEXT CHECK (char_length(note) <= 200),
            created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
        )
        """
    )
    op.execute("CREATE INDEX phone_suggestions_provider_idx ON phone_suggestions (provider_id)")

    op.execute(
        """
        CREATE TABLE capture_users (
            user_id     UUID PRIMARY KEY,
            note        TEXT CHECK (char_length(note) <= 100),
            created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
        )
        """
    )

    op.execute(
        """
        CREATE TABLE street_captures (
            id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            provider_id  UUID NOT NULL REFERENCES providers(id) ON DELETE CASCADE,
            user_id      UUID NOT NULL,
            photo_url    TEXT,
            outcome      TEXT NOT NULL
                         CHECK (outcome IN ('created', 'phone_added', 'already_listed')),
            created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
        )
        """
    )
    op.execute("CREATE INDEX street_captures_created_idx ON street_captures (created_at)")
    op.execute("CREATE INDEX street_captures_user_idx ON street_captures (user_id)")

    op.execute(
        """
        CREATE TABLE search_log (
            id           BIGSERIAL PRIMARY KEY,
            created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
            category_id  INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
            place_id     INTEGER REFERENCES places(id) ON DELETE SET NULL
        )
        """
    )
    op.execute("CREATE INDEX search_log_place_created_idx ON search_log (place_id, created_at)")

    for table in NEW_TABLES:
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")

    # On Supabase the tables belong to haddak_api, but the Storage rule for
    # the street-captures bucket runs a function owned by `postgres`
    # (supabase/storage_setup.sql) that must read capture_users. Only the
    # owner can hand out that right, so it is done here. Local databases
    # have no separate `postgres` role, so nothing happens there.
    op.execute(
        """
        DO $$
        BEGIN
          IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'postgres')
             AND current_user <> 'postgres' THEN
            GRANT SELECT ON capture_users TO postgres;
          END IF;
        END
        $$
        """
    )


def downgrade() -> None:
    for table in reversed(NEW_TABLES):
        op.execute(f"DROP TABLE {table}")
    op.execute("ALTER TABLE claims DROP COLUMN method")
    op.execute("ALTER TABLE providers DROP CONSTRAINT providers_source_check")
    # Listings made on the street stay (they are real shops with a phone).
    # Before 0020 the closest kind is 'suggestion': added by someone who is
    # not the owner. Without this the old CHECK below refuses those rows.
    op.execute("UPDATE providers SET source = 'suggestion' WHERE source = 'capture'")
    op.execute(
        "ALTER TABLE providers ADD CONSTRAINT providers_source_check "
        "CHECK (source IN ('owner', 'suggestion', 'osm'))"
    )
