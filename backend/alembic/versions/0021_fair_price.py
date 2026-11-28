"""Fair price, phase 1: price jobs, Haddak estimates, survey, regions, price notes.

See docs/FAIR_PRICE.md (founder decisions 3.0) and "Fair price" in docs/SCHEMA.md.

1. price_jobs: the jobs people pay for (section 5 of FAIR_PRICE.md). The rows
   are loaded by scripts/import_price_estimates.py from
   backend/data/price_jobs.csv, not here: the list will grow and change, and
   the import updates it in place.
2. price_estimates: the approved desk estimates, one row per job and region.
3. price_survey: the founder's survey (its import script comes later).
4. places.region: the five fair-price regions, filled from the district
   (FAIR_PRICE.md section 4), then NOT NULL so a new place must bring one.
5. providers.price_note: the owner's optional price description.

Every new table gets Row Level Security, like all the others (see 0012).

Revision ID: 0021
Revises: 0020
"""

from alembic import op
from sqlalchemy import text

revision = "0021"
down_revision = "0020"
branch_labels = None
depends_on = None

REGIONS = "('beirut', 'mount-lebanon', 'north', 'south', 'bekaa')"

# FAIR_PRICE.md section 4: Lebanon's governorates, with Nabatieh joined to the
# South and Baalbek-Hermel joined to the Bekaa. Spelled exactly as migration
# 0006 spells the districts ("Matn", not "Metn"). Koura, Minieh-Danniyeh and
# West Bekaa have no place yet; they are here so a later place finds them.
DISTRICT_REGIONS = {
    "Beirut": "beirut",
    "Baabda": "mount-lebanon",
    "Matn": "mount-lebanon",
    "Keserwan": "mount-lebanon",
    "Jbeil": "mount-lebanon",
    "Aley": "mount-lebanon",
    "Chouf": "mount-lebanon",
    "Tripoli": "north",
    "Akkar": "north",
    "Zgharta": "north",
    "Bcharre": "north",
    "Batroun": "north",
    "Koura": "north",
    "Minieh-Danniyeh": "north",
    "Saida": "south",
    "Jezzine": "south",
    "Tyre": "south",
    "Nabatieh": "south",
    "Marjayoun": "south",
    "Hasbaya": "south",
    "Bint Jbeil": "south",
    "Zahle": "bekaa",
    "West Bekaa": "bekaa",
    "Rashaya": "bekaa",
    "Baalbek": "bekaa",
    "Hermel": "bekaa",
}

UNITS = (
    "('visit', 'job', 'hour', 'item', 'month', 'day', 'kg', 'litre', 'm2', "
    "'metre', 'km', 'kwh', 'person', 'percent')"
)


def upgrade() -> None:
    op.execute(
        f"""
        CREATE TABLE price_jobs (
            id           SERIAL PRIMARY KEY,
            slug         TEXT NOT NULL UNIQUE,
            category_id  INTEGER NOT NULL REFERENCES categories(id),
            name_en      TEXT NOT NULL,
            name_ar      TEXT,
            unit         TEXT NOT NULL CHECK (unit IN {UNITS}),
            includes     TEXT NOT NULL DEFAULT 'all' CHECK (includes IN ('all', 'labour')),
            min_amount   NUMERIC(12,2) CHECK (min_amount >= 0),
            max_amount   NUMERIC(12,2),
            kind         TEXT NOT NULL DEFAULT 'survey'
                         CHECK (kind IN ('survey', 'official', 'quote', 'sensitive')),
            is_main      BOOLEAN NOT NULL DEFAULT FALSE,
            window_days  INTEGER NOT NULL DEFAULT 182,
            active       BOOLEAN NOT NULL DEFAULT TRUE,
            sort_order   INTEGER NOT NULL DEFAULT 0,
            CONSTRAINT price_jobs_range CHECK ((min_amount IS NULL) = (max_amount IS NULL)
                                               AND (max_amount IS NULL OR max_amount > min_amount))
        )
        """
    )
    op.execute("CREATE INDEX price_jobs_category_idx ON price_jobs (category_id)")
    # At most one main job per category (a partial unique index).
    op.execute(
        "CREATE UNIQUE INDEX price_jobs_one_main_idx ON price_jobs (category_id) WHERE is_main"
    )

    op.execute(
        f"""
        CREATE TABLE price_estimates (
            price_job_id  INTEGER NOT NULL REFERENCES price_jobs(id) ON DELETE CASCADE,
            region        TEXT NOT NULL CHECK (region IN {REGIONS}),
            low           NUMERIC(12,2) NOT NULL CHECK (low >= 0),
            typical       NUMERIC(12,2) NOT NULL,
            high          NUMERIC(12,2) NOT NULL,
            as_of         DATE NOT NULL,
            PRIMARY KEY (price_job_id, region),
            CONSTRAINT price_estimates_order CHECK (low <= typical AND typical <= high)
        )
        """
    )

    op.execute(
        f"""
        CREATE TABLE price_survey (
            id             BIGSERIAL PRIMARY KEY,
            price_job_id   INTEGER NOT NULL REFERENCES price_jobs(id) ON DELETE CASCADE,
            region         TEXT NOT NULL CHECK (region IN {REGIONS}),
            area           TEXT NOT NULL,
            business_name  TEXT NOT NULL,
            provider_id    UUID REFERENCES providers(id) ON DELETE SET NULL,
            source         TEXT NOT NULL
                           CHECK (source IN ('instagram', 'whatsapp', 'phone', 'visit', 'website')),
            source_link    TEXT,
            amount         NUMERIC(14,2) NOT NULL CHECK (amount >= 0),
            currency       TEXT NOT NULL CHECK (currency IN ('USD', 'LBP')),
            amount_usd     NUMERIC(12,2) NOT NULL CHECK (amount_usd >= 0),
            surveyed_on    DATE NOT NULL,
            notes          TEXT,
            imported_at    TIMESTAMPTZ NOT NULL DEFAULT now()
        )
        """
    )
    op.execute(
        "CREATE INDEX price_survey_job_region_date_idx "
        "ON price_survey (price_job_id, region, surveyed_on)"
    )

    # Closed to Supabase's Data API like every other table (see 0012).
    for table in ("price_jobs", "price_estimates", "price_survey"):
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")

    # Regions on places: add the column, fill it from the district, then
    # require it. SET NOT NULL fails here if a district is missing from the
    # table above, which is exactly what we want to notice.
    op.execute(f"ALTER TABLE places ADD COLUMN region TEXT CHECK (region IN {REGIONS})")
    connection = op.get_bind()
    for district, region in DISTRICT_REGIONS.items():
        connection.execute(
            text("UPDATE places SET region = :region WHERE district = :district"),
            {"region": region, "district": district},
        )
    op.execute("ALTER TABLE places ALTER COLUMN region SET NOT NULL")

    op.execute(
        "ALTER TABLE providers ADD COLUMN price_note TEXT CHECK (char_length(price_note) <= 140)"
    )


def downgrade() -> None:
    op.execute("ALTER TABLE providers DROP COLUMN price_note")
    op.execute("ALTER TABLE places DROP COLUMN region")
    op.execute("DROP TABLE price_survey")
    op.execute("DROP TABLE price_estimates")
    op.execute("DROP TABLE price_jobs")
