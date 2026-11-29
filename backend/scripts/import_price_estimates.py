"""Load the price jobs and the APPROVED Haddak estimates into the database.

    python scripts/import_price_estimates.py --dry-run            # check and count only
    python scripts/import_price_estimates.py                      # into DATABASE_URL
    python scripts/import_price_estimates.py --include-unapproved # local database only: every row

What it reads (paths relative to the repository):
  backend/data/price_jobs.csv                      the jobs (docs/FAIR_PRICE.md section 5)
  docs/price-survey/price_estimates_2026-11.csv    the desk estimates

Only jobs whose Beirut row has approved = yes are loaded; their regional rows
follow. "Haddak estimate, Nov 2026" in the app comes from the YYYY-MM in the
file name (or --as-of). Running it again updates the same rows; nothing is
added twice. The rules live in app/services/price_import.py.
"""

import argparse
import os
import sys
from datetime import date
from pathlib import Path

# Allow `python scripts/import_price_estimates.py` to import the `app` package.
BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from app.config import settings  # noqa: E402
from app.db import SessionLocal  # noqa: E402
from app.services.price_import import (  # noqa: E402
    ImportProblem,
    as_of_from_filename,
    is_local_database_url,
    load_estimates,
    load_jobs,
    read_csv,
)

REPO_DIR = BACKEND_DIR.parent
DEFAULT_JOBS = BACKEND_DIR / "data" / "price_jobs.csv"
DEFAULT_ESTIMATES = REPO_DIR / "docs" / "price-survey" / "price_estimates_2026-11.csv"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--jobs", type=Path, default=DEFAULT_JOBS)
    parser.add_argument("--estimates", type=Path, default=DEFAULT_ESTIMATES)
    parser.add_argument(
        "--as-of", type=date.fromisoformat, help="YYYY-MM-DD; default from the file name"
    )
    parser.add_argument(
        "--include-unapproved",
        action="store_true",
        help="load every estimate, approved or not (refused unless the database is local)",
    )
    parser.add_argument("--dry-run", action="store_true", help="check and count, then roll back")
    args = parser.parse_args()

    # Unapproved numbers must never reach users. The database address is the
    # one thing that tells a laptop from the hosted database, so check it.
    # PGHOSTADDR and PGSERVICE in the environment can send libpq elsewhere
    # even when the address says localhost.
    redirected = any(os.environ.get(name) for name in ("PGHOSTADDR", "PGSERVICE"))
    if args.include_unapproved and (redirected or not is_local_database_url(settings.database_url)):
        print("Refused: --include-unapproved only works on a local database (localhost).")
        return 2

    try:
        as_of = args.as_of or as_of_from_filename(args.estimates)
        job_rows = read_csv(args.jobs)
        estimate_rows = read_csv(args.estimates)
        with SessionLocal() as db:
            outcome = load_jobs(db, job_rows)
            outcome.update(
                load_estimates(db, estimate_rows, as_of, include_unapproved=args.include_unapproved)
            )
            if args.dry_run:
                db.rollback()
            else:
                db.commit()
    except ImportProblem as problem:
        print(f"Nothing imported: {problem}")
        return 1

    for name, count in sorted(outcome.items()):
        print(f"{name}: {count}")
    print("Dry run: nothing written." if args.dry_run else f"Done (as of {as_of}).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
