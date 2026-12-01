"""Menus, services and what Jarak knows (docs/RAG.md, "Menus, services and
what Jarak knows" in docs/SCHEMA.md).

1. pgvector: the `vector` extension, for the meaning vectors (halfvec needs
   pgvector 0.7 or newer). On Supabase the founder enables it once, like
   postgis (supabase/role_setup.sql); IF NOT EXISTS then does nothing.
2. offerings: the menu items and services a business publishes.
3. hire_feedback: the quick questions after "Yes, I hired them".
4. knowledge_chunks: the index Jarak searches, rebuilt from the tables above
   (and from descriptions, prices, banners and stories) by
   app/services/knowledge.py. search_text and tsv are GENERATED columns:
   Postgres computes them from `body` on every write, so they can never
   disagree with it. normalize_name() is IMMUTABLE (migration 0006), which a
   generated column requires.
5. assist_log.source also allows 'rerank' (the call that orders the best 8).

Every new table gets Row Level Security, like all the others (see 0012).

Revision ID: 0022
Revises: 0021
"""

from alembic import op

revision = "0022"
down_revision = "0021"
branch_labels = None
depends_on = None

PRICE_UNITS = "('hour', 'visit', 'job', 'item', 'month')"
CURRENCIES = "('USD', 'LBP')"


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS vector")

    op.execute(
        f"""
        CREATE TABLE offerings (
            id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
            provider_id    UUID NOT NULL REFERENCES providers (id) ON DELETE CASCADE,
            kind           TEXT NOT NULL CHECK (kind IN ('item', 'service')),
            section        TEXT CHECK (char_length(section) BETWEEN 1 AND 40),
            name           TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
            description    TEXT CHECK (char_length(description) BETWEEN 1 AND 200),
            price_amount   NUMERIC(12, 2) CHECK (price_amount > 0),
            price_unit     TEXT CHECK (price_unit IN {PRICE_UNITS}),
            price_currency TEXT NOT NULL DEFAULT 'USD' CHECK (price_currency IN {CURRENCIES}),
            price_job_id   INTEGER REFERENCES price_jobs (id) ON DELETE SET NULL,
            sort_order     SMALLINT NOT NULL DEFAULT 0,
            created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
            updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
            -- Amount and unit together, or neither (like providers).
            CONSTRAINT offerings_price_pair CHECK ((price_amount IS NULL) = (price_unit IS NULL))
        )
        """
    )
    op.execute("CREATE INDEX offerings_provider_order_idx ON offerings (provider_id, sort_order)")

    op.execute(
        f"""
        CREATE TABLE hire_feedback (
            hire_check_id  UUID PRIMARY KEY REFERENCES hire_checks (id) ON DELETE CASCADE,
            user_id        UUID NOT NULL,
            provider_id    UUID NOT NULL REFERENCES providers (id) ON DELETE CASCADE,
            offering_id    UUID REFERENCES offerings (id) ON DELETE SET NULL,
            price_amount   NUMERIC(12, 2) CHECK (price_amount > 0),
            price_currency TEXT NOT NULL DEFAULT 'USD' CHECK (price_currency IN {CURRENCIES}),
            rating         SMALLINT CHECK (rating BETWEEN 1 AND 5),
            created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
        )
        """
    )
    # Stars per item: "each customer's newest answer for this offering".
    op.execute(
        "CREATE INDEX hire_feedback_offering_idx "
        "ON hire_feedback (offering_id, user_id, created_at)"
    )

    op.execute(
        f"""
        CREATE TABLE knowledge_chunks (
            id               BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            provider_id      UUID NOT NULL REFERENCES providers (id) ON DELETE CASCADE,
            source           TEXT NOT NULL CHECK (source IN
                                 ('offering', 'description', 'price_text', 'price_note',
                                  'banner', 'story')),
            offering_id      UUID REFERENCES offerings (id) ON DELETE CASCADE,
            story_id         UUID REFERENCES stories (id) ON DELETE CASCADE,
            text             TEXT NOT NULL,
            body             TEXT NOT NULL,
            search_text      TEXT GENERATED ALWAYS AS (normalize_name(body)) STORED,
            tsv              TSVECTOR GENERATED ALWAYS AS
                                 (to_tsvector('simple'::regconfig, normalize_name(body))) STORED,
            price_amount     NUMERIC(12, 2),
            price_unit       TEXT CHECK (price_unit IN {PRICE_UNITS}),
            price_currency   TEXT NOT NULL DEFAULT 'USD' CHECK (price_currency IN {CURRENCIES}),
            expires_at       TIMESTAMPTZ,
            embedding        HALFVEC(512),
            embedding_status TEXT NOT NULL DEFAULT 'none'
                                 CHECK (embedding_status IN ('pending', 'ready', 'failed', 'none')),
            updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
        )
        """
    )
    op.execute("CREATE INDEX knowledge_chunks_provider_idx ON knowledge_chunks (provider_id)")
    op.execute("CREATE INDEX knowledge_chunks_tsv_idx ON knowledge_chunks USING gin (tsv)")
    op.execute(
        "CREATE INDEX knowledge_chunks_trgm_idx ON knowledge_chunks "
        "USING gin (search_text gin_trgm_ops)"
    )
    op.execute(
        "CREATE INDEX knowledge_chunks_embedding_idx ON knowledge_chunks "
        "USING hnsw (embedding halfvec_cosine_ops)"
    )
    # The retry script looks for these.
    op.execute(
        "CREATE INDEX knowledge_chunks_pending_idx ON knowledge_chunks (provider_id) "
        "WHERE embedding_status = 'pending'"
    )

    for table in ("offerings", "hire_feedback", "knowledge_chunks"):
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")

    op.execute("ALTER TABLE assist_log DROP CONSTRAINT assist_log_source_check")
    op.execute(
        "ALTER TABLE assist_log ADD CONSTRAINT assist_log_source_check "
        "CHECK (source IN ('ai', 'cache', 'direct', 'rerank'))"
    )


def downgrade() -> None:
    op.execute("DELETE FROM assist_log WHERE source = 'rerank'")
    op.execute("ALTER TABLE assist_log DROP CONSTRAINT assist_log_source_check")
    op.execute(
        "ALTER TABLE assist_log ADD CONSTRAINT assist_log_source_check "
        "CHECK (source IN ('ai', 'cache', 'direct'))"
    )
    op.execute("DROP TABLE knowledge_chunks")
    op.execute("DROP TABLE hire_feedback")
    op.execute("DROP TABLE offerings")
    # The vector extension stays: other databases on the server may use it.
