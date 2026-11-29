"""Loading price jobs and Haddak estimates from the CSV files.

Used by scripts/import_price_estimates.py (the command) and by the tests.
Rules (docs/SCHEMA.md, "Fair price"):

- Jobs come from backend/data/price_jobs.csv. Each is inserted or updated by
  its slug; a job no longer in the file is switched off (active = false),
  never deleted, so its data stays.
- Estimates come from docs/price-survey/price_estimates_YYYY-MM.csv. Only
  jobs whose BEIRUT row has approved = yes are loaded (the founder approves
  one row per job; the regional rows follow it). After a run the table
  holds exactly those jobs' rows: a job that lost its approval is removed.
- Running the import twice gives the same result (no duplicates).
"""

import csv
import re
from collections import Counter
from datetime import date
from decimal import Decimal, InvalidOperation
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from sqlalchemy import delete, select, tuple_, update
from sqlalchemy.orm import Session

from app.models import Category, PriceEstimate, PriceJob

REGIONS = ("beirut", "mount-lebanon", "north", "south", "bekaa")
UNITS = {
    "visit", "job", "hour", "item", "month", "day", "kg",
    "litre", "m2", "metre", "km", "kwh", "person", "percent",
}  # fmt: skip
KINDS = {"survey", "official", "quote", "sensitive"}

# Hosts that can only be the developer's own machine (or the docker-compose
# service called `db`). --include-unapproved is refused anywhere else.
LOCAL_HOSTS = {"localhost", "127.0.0.1", "::1", "db"}


class ImportProblem(ValueError):
    """Something in the files is wrong; nothing is written."""


def read_csv(path: Path) -> list[dict[str, str]]:
    # utf-8-sig also accepts a file saved by Excel (which adds a BOM).
    with path.open(encoding="utf-8-sig", newline="") as handle:
        return list(csv.DictReader(handle))


# Connection settings in the query string that tell the database driver
# (libpq) to connect somewhere else than the host before the "/". SQLAlchemy
# passes the query string on, so "postgresql://u@localhost/db?host=prod"
# really connects to prod.
HOST_OVERRIDES = {"host", "hostaddr", "service"}


def is_local_database_url(database_url: str) -> bool:
    parts = urlsplit(database_url)
    host = parts.hostname or ""
    if host.lower() not in LOCAL_HOSTS:
        return False
    settings_in_query = {name.lower() for name in parse_qs(parts.query, keep_blank_values=True)}
    return not (settings_in_query & HOST_OVERRIDES)


def as_of_from_filename(path: Path) -> date:
    """price_estimates_2026-11.csv -> 2026-11-01 (the label says "Nov 2026")."""
    match = re.search(r"(\d{4})-(\d{2})", path.name)
    if match is None:
        raise ImportProblem(f"No YYYY-MM in the file name {path.name}; pass --as-of")
    return date(int(match.group(1)), int(match.group(2)), 1)


def amount(text: str, what: str) -> Decimal | None:
    """A number from the sheet, or None for an empty cell."""
    text = (text or "").strip()
    if not text:
        return None
    try:
        return Decimal(text)
    except InvalidOperation:
        raise ImportProblem(f"{what}: {text!r} is not a number") from None


# ---------- jobs ----------


def load_jobs(db: Session, rows: list[dict[str, str]]) -> Counter:
    """Insert or update every job of the jobs file. Returns what happened."""
    outcome: Counter = Counter()
    category_ids = dict(db.execute(select(Category.slug, Category.id)).all())

    # Check the whole file before writing anything.
    unknown = sorted({row["category_slug"] for row in rows} - set(category_ids))
    if unknown:
        raise ImportProblem(f"Job categories that do not exist: {', '.join(unknown)}")
    for row in rows:
        slug = row["slug"]
        if not slug.startswith(row["category_slug"] + "."):
            raise ImportProblem(f"{slug}: the slug must start with its category")
        if row["unit"] not in UNITS or row["kind"] not in KINDS:
            raise ImportProblem(f"{slug}: unknown unit or kind")
        if row["includes"] not in ("all", "labour"):
            raise ImportProblem(f"{slug}: includes must be all or labour")
    main_per_category = Counter(row["category_slug"] for row in rows if row["is_main"] == "yes")
    doubled = sorted(slug for slug, count in main_per_category.items() if count > 1)
    if doubled:
        raise ImportProblem(f"More than one main job in: {', '.join(doubled)}")

    existing = {job.slug: job for job in db.scalars(select(PriceJob))}
    # Clear every main flag first, so moving "main" from one job to another
    # in the same category never has two main jobs at once (the database
    # allows only one per category).
    db.execute(update(PriceJob).values(is_main=False))

    for row in rows:
        fields = {
            "category_id": category_ids[row["category_slug"]],
            "name_en": row["name_en"].strip(),
            "name_ar": row["name_ar"].strip() or None,
            "unit": row["unit"],
            "includes": row["includes"],
            "min_amount": amount(row["min_amount"], row["slug"]),
            "max_amount": amount(row["max_amount"], row["slug"]),
            "kind": row["kind"],
            "is_main": row["is_main"] == "yes",
            "sort_order": int(row["sort_order"] or 0),
            "active": True,
        }
        job = existing.pop(row["slug"], None)
        if job is None:
            db.add(PriceJob(slug=row["slug"], **fields))
            outcome["jobs_inserted"] += 1
        else:
            for name, value in fields.items():
                setattr(job, name, value)
            outcome["jobs_updated"] += 1

    # Jobs left over are no longer in the file: retired, not deleted.
    for job in existing.values():
        job.active = False
        outcome["jobs_retired"] += 1
    db.flush()
    return outcome


# ---------- estimates ----------


def approved_job_slugs(rows: list[dict[str, str]]) -> set[str]:
    """Jobs whose Beirut row the founder marked approved = yes."""
    return {
        row["job_slug"]
        for row in rows
        if row["region"] == "beirut" and row.get("approved", "").strip().lower() == "yes"
    }


def load_estimates(
    db: Session, rows: list[dict[str, str]], as_of: date, *, include_unapproved: bool = False
) -> Counter:
    """Make price_estimates hold the approved jobs' rows of this sheet.

    include_unapproved loads every row (local development only; the script
    checks the database address before calling this).
    """
    outcome: Counter = Counter()
    if include_unapproved:
        wanted_slugs = {row["job_slug"] for row in rows}
    else:
        wanted_slugs = approved_job_slugs(rows)
    jobs = {job.slug: job for job in db.scalars(select(PriceJob))}

    # Check every row we will load before writing anything.
    values: dict[tuple[int, str], dict] = {}
    for row in rows:
        slug, region = row["job_slug"], row["region"]
        if slug not in wanted_slugs:
            continue
        job = jobs.get(slug)
        if job is None:
            raise ImportProblem(f"{slug}: not in the jobs file")
        if region not in REGIONS:
            raise ImportProblem(f"{slug}: unknown region {region!r}")
        low = amount(row["low"], slug)
        typical = amount(row["typical"], slug)
        high = amount(row["high"], slug)
        if low is None or typical is None or high is None or not (0 <= low <= typical <= high):
            raise ImportProblem(f"{slug} {region}: needs 0 <= low <= typical <= high")
        # The job's sanity range catches typos (an extra zero); official
        # prices have no range.
        if job.min_amount is not None and not (job.min_amount <= low and high <= job.max_amount):
            raise ImportProblem(
                f"{slug} {region}: {low}-{high} is outside the job's sanity range "
                f"{job.min_amount}-{job.max_amount}"
            )
        if (job.id, region) in values:
            raise ImportProblem(f"{slug} {region}: the sheet has this row twice")
        values[(job.id, region)] = {"low": low, "typical": typical, "high": high}

    existing = {
        (estimate.price_job_id, estimate.region): estimate
        for estimate in db.scalars(select(PriceEstimate))
    }
    for key, numbers in values.items():
        estimate = existing.get(key)
        if estimate is None:
            db.add(PriceEstimate(price_job_id=key[0], region=key[1], as_of=as_of, **numbers))
            outcome["estimates_inserted"] += 1
        else:
            for name, value in {**numbers, "as_of": as_of}.items():
                setattr(estimate, name, value)
            outcome["estimates_updated"] += 1

    # Rows not in this load (approval withdrawn, job gone): removed.
    stale = [key for key in existing if key not in values]
    if stale:
        db.execute(
            delete(PriceEstimate).where(
                tuple_(PriceEstimate.price_job_id, PriceEstimate.region).in_(stale)
            )
        )
        outcome["estimates_removed"] += len(stale)
    outcome["approved_jobs"] = len(approved_job_slugs(rows))
    db.flush()
    return outcome
