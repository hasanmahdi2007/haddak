"""Import shops and practices from OpenStreetMap as unverified, unclaimed listings.

    python scripts/import_osm.py --dry-run              # counts per category, writes nothing
    python scripts/import_osm.py                        # Greater Beirut, into DATABASE_URL
    python scripts/import_osm.py --bbox 33.80,35.45,34.00,35.70 --limit 500
    python scripts/import_osm.py --lebanon --save-file lb.json --dry-run   # whole country
    python scripts/import_osm.py --lebanon --from-file lb.json --prune     # ... then write

One Overpass request per box, one at a time (be polite: it is a free public
service). Every query is clipped to Lebanon's boundary. Running it again
updates the same rows (matched by osm_ref) instead of adding them twice.
Listings someone has claimed are never touched, and a listing's status is
never changed (a listing the founder rejected stays rejected).
--prune (whole country only) deletes OSM listings the run did not return.

Licence: the data is ODbL. The app shows "Data © OpenStreetMap contributors"
on these profiles; if our database is ever shared, this part stays ODbL.
The mapping rules live in app/services/osm_import.py.
"""

import argparse
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from collections import Counter
from pathlib import Path

# Allow `python scripts/import_osm.py` to import the `app` package.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sqlalchemy import delete, exists, insert, literal_column, null, or_, select, update  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.db import SessionLocal  # noqa: E402
from app.models import (  # noqa: E402
    Category,
    Claim,
    ClaimCode,
    Follow,
    HireCheck,
    PhoneSuggestion,
    Place,
    Provider,
    Review,
    StreetCapture,
)
from app.routers.me import random_slug  # noqa: E402
from app.services.geo import point_for_storage  # noqa: E402
from app.services.osm_import import (  # noqa: E402
    GREATER_BEIRUT_BBOX,
    LEBANON_REGIONS,
    OsmListing,
    build_query,
    nearest_place_name,
    overpass_error,
    parse_overpass,
)

OVERPASS_URL = "https://overpass-api.de/api/interpreter"
# A clear name and nothing personal, as Overpass asks of automated clients.
USER_AGENT = "Haddak-importer/0.1"
QUERY_TIMEOUT_S = 180
FALLBACK_AREA = "Lebanon"  # only if the places table is empty
PAUSE_BETWEEN_REQUESTS_S = 30  # between the boxes of a --lebanon run
BUSY_CODES = {429, 502, 503, 504}
RETRIES = 3
RETRY_WAIT_S = 60
# Written into a --lebanon --save-file, so a later --from-file run knows the
# answer covers the whole country (which is what makes --prune safe).
WHOLE_COUNTRY_MARK = "haddak_whole_lebanon"
# A listing that any of these tables points at is never pruned (see prune_missing).
IN_USE_TABLES = (Claim, ClaimCode, Review, Follow, HireCheck, StreetCapture, PhoneSuggestion)


def parse_bbox(text: str) -> tuple[float, float, float, float]:
    parts = [float(x) for x in text.split(",")]
    if len(parts) != 4:
        raise argparse.ArgumentTypeError("bbox is south,west,north,east")
    return parts[0], parts[1], parts[2], parts[3]


def fetch_overpass(query: str, url: str = OVERPASS_URL) -> dict:
    data = urllib.parse.urlencode({"data": query}).encode()
    request = urllib.request.Request(
        url, data=data, headers={"User-Agent": USER_AGENT}, method="POST"
    )
    for attempt in range(1, RETRIES + 2):
        try:
            # Give the server its full query time plus a margin before giving up.
            with urllib.request.urlopen(request, timeout=QUERY_TIMEOUT_S + 30) as response:
                payload = json.load(response)
            break
        except urllib.error.HTTPError as error:
            # 429 = "too many requests", 502/503/504 = server full or busy:
            # wait a full minute and ask again, a few times at most.
            if error.code not in BUSY_CODES or attempt > RETRIES:
                raise
            print(f"  Overpass busy (HTTP {error.code}), waiting {RETRY_WAIT_S} s ...")
            time.sleep(RETRY_WAIT_S)
    error = overpass_error(payload)
    if error:
        # Partial data: stop before anything is written.
        raise SystemExit(f"Overpass reported an error, nothing written: {error}")
    return payload


def fetch_lebanon(url: str = OVERPASS_URL) -> dict:
    """All four regions, one request after the other, as one answer.

    An element near a region edge can come back twice; parse_overpass keeps
    one copy (same osm_ref)."""
    elements: list = []
    for i, (region, bbox) in enumerate(LEBANON_REGIONS.items()):
        if i > 0:
            time.sleep(PAUSE_BETWEEN_REQUESTS_S)
        print(f"Asking Overpass for {region} {bbox} ...")
        part = fetch_overpass(build_query(bbox, QUERY_TIMEOUT_S), url)
        print(f"  {len(part.get('elements', []))} elements")
        if not part.get("elements"):
            # Every region holds thousands of shops. An empty answer without an
            # error remark means the server failed quietly; marking this as a
            # whole-country run would let --prune delete the whole region.
            raise SystemExit(f"Overpass returned nothing for {region}, nothing written")
        elements.extend(part.get("elements", []))
    return {"elements": elements, WHOLE_COUNTRY_MARK: True}


def save_listings(db: Session, listings: list[OsmListing], category_ids: dict[str, int]) -> Counter:
    """Insert new listings and update unclaimed ones. Returns what happened.

    Everything is read up front and written in one flush at the end: the
    hosted database is far away, so one round trip per listing would turn
    an import of a few thousand shops into a long, fragile run."""
    outcome: Counter = Counter()
    places = [(p.name_en, p.lat, p.lng) for p in db.scalars(select(Place))]
    taken_slugs = set(db.scalars(select(Provider.slug)))

    def unused_slug() -> str:
        while True:
            slug = random_slug()
            if slug not in taken_slugs:
                taken_slugs.add(slug)
                return slug

    refs = [listing.osm_ref for listing in listings]
    existing = {
        p.osm_ref: p for p in db.scalars(select(Provider).where(Provider.osm_ref.in_(refs)))
    }
    new_rows: list[dict] = []

    for listing in listings:
        area = listing.area_name or nearest_place_name(listing.lat, listing.lng, places)
        fields = {
            "name": listing.name,
            "category_id": category_ids[listing.category_slug],
            "phone": listing.phone,
            "whatsapp": listing.whatsapp,
            "location": point_for_storage(listing.lat, listing.lng),
            "area_name": area or FALLBACK_AREA,
            # None is stored as JSON 'null' here; fixed in one UPDATE below.
            "opening_hours": listing.opening_hours or None,
        }
        provider = existing.get(listing.osm_ref)
        if provider is None:
            new_rows.append(
                {
                    "id": uuid.uuid4(),
                    "owner_user_id": None,
                    "source": "osm",
                    "status": "unverified",
                    "osm_ref": listing.osm_ref,
                    "slug": unused_slug(),
                    "photos": [],
                    **fields,
                }
            )
            outcome["inserted"] += 1
        elif provider.owner_user_id is not None:
            # The owner keeps their own edits.
            outcome["skipped_claimed"] += 1
        else:
            if listing.phone is None:
                # OpenStreetMap has no number, but the row may have one that a
                # person added since (street capture, or an applied "Know their
                # number?" suggestion). Never wipe it.
                fields.pop("phone")
                fields.pop("whatsapp")
            for name, value in fields.items():
                setattr(provider, name, value)
            outcome["updated"] += 1
    db.flush()
    # New rows as one INSERT on the table (plain dicts, not Provider objects),
    # which SQLAlchemy sends in batches of many rows. With objects it asks the
    # database for each row's defaults back and sends one row per round trip:
    # thousands of trips to the hosted database. The id is made here (uuid4)
    # so nothing has to come back.
    if new_rows:
        db.execute(insert(Provider.__table__), new_rows)
    # A None in a JSONB column is written as JSON 'null', not SQL NULL. One
    # UPDATE turns those into real NULLs. (Assigning sql null() per row
    # instead would also force one statement per row.)
    db.execute(
        update(Provider)
        .where(
            Provider.source == "osm",
            Provider.owner_user_id.is_(None),
            Provider.opening_hours == literal_column("'null'::jsonb"),
        )
        .values(opening_hours=null())
        .execution_options(synchronize_session=False)
    )
    return outcome


def prune_missing(db: Session, kept_refs: set[str]) -> Counter:
    """Delete OSM listings a whole-country run did not return (outside
    Lebanon, gone from OpenStreetMap, or no longer matching a rule).

    Only unclaimed rows still 'unverified' go: a rejected one keeps the
    founder's decision, a verified or pending one was looked at by a person.
    And only rows nothing points at: deleting a provider also deletes its
    claims, reviews, follows, hire checks, street captures, claim codes (a
    printed poster would stop working) and phone suggestions (ON DELETE
    CASCADE), and those are people's data or work. Such rows are counted
    and kept."""
    outcome: Counter = Counter()
    candidates = db.execute(
        select(Provider.id, Provider.osm_ref).where(
            Provider.source == "osm",
            Provider.owner_user_id.is_(None),
            Provider.status == "unverified",
        )
    ).all()
    stale_ids = [pid for pid, ref in candidates if ref not in kept_refs]
    in_use: set = set()
    if stale_ids:
        in_use = set(
            db.scalars(
                select(Provider.id).where(
                    Provider.id.in_(stale_ids),
                    or_(
                        *(
                            exists().where(table.provider_id == Provider.id)
                            for table in IN_USE_TABLES
                        )
                    ),
                )
            )
        )
    to_delete = [pid for pid in stale_ids if pid not in in_use]
    if to_delete:
        db.execute(delete(Provider).where(Provider.id.in_(to_delete)))
    outcome["pruned"] = len(to_delete)
    outcome["kept_in_use"] = len(in_use)
    return outcome


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument(
        "--bbox",
        type=parse_bbox,
        default=GREATER_BEIRUT_BBOX,
        help="south,west,north,east (default: Greater Beirut)",
    )
    parser.add_argument(
        "--lebanon", action="store_true", help="the whole country, in four requests"
    )
    parser.add_argument(
        "--prune",
        action="store_true",
        help="with --lebanon: delete unclaimed OSM listings this run did not return",
    )
    parser.add_argument(
        "--overpass-url",
        default=OVERPASS_URL,
        help="another public Overpass server, when the main one is full",
    )
    parser.add_argument("--dry-run", action="store_true", help="count only, write nothing")
    parser.add_argument("--limit", type=int, default=None, help="import at most this many")
    parser.add_argument(
        "--from-file", type=Path, default=None, help="read a saved Overpass JSON answer instead"
    )
    parser.add_argument(
        "--save-file", type=Path, default=None, help="also save the Overpass answer here"
    )
    args = parser.parse_args()
    if args.prune and (not args.lebanon or args.limit is not None):
        parser.error("--prune needs a whole-country run: --lebanon and no --limit")

    # Short database visits only: the Overpass request below can take minutes,
    # and holding a transaction open that long is refused in production
    # (idle_in_transaction_session_timeout).
    with SessionLocal() as db:
        category_ids = {slug: cid for cid, slug in db.execute(select(Category.id, Category.slug))}

    if args.from_file:
        payload = json.loads(args.from_file.read_text(encoding="utf-8"))
        if overpass_error(payload):
            raise SystemExit(f"The saved answer holds an error: {overpass_error(payload)}")
        if args.lebanon and not payload.get(WHOLE_COUNTRY_MARK):
            raise SystemExit("--lebanon with --from-file needs a file saved by a --lebanon run")
    else:
        if args.lebanon:
            payload = fetch_lebanon(args.overpass_url)
        else:
            print(f"Asking Overpass for bbox {args.bbox} ...")
            payload = fetch_overpass(build_query(args.bbox, QUERY_TIMEOUT_S), args.overpass_url)
        if args.save_file:
            args.save_file.write_text(json.dumps(payload), encoding="utf-8")

    listings = parse_overpass(payload, set(category_ids))
    print(f"{len(payload.get('elements', []))} OSM elements, {len(listings)} usable listings")
    if args.limit is not None:
        listings = listings[: args.limit]

    per_category = Counter(listing.category_slug for listing in listings)
    for slug, count in sorted(per_category.items(), key=lambda item: (-item[1], item[0])):
        print(f"  {slug:22} {count}")
    print(
        f"  with phone: {sum(1 for x in listings if x.phone)}, "
        f"with hours: {sum(1 for x in listings if x.opening_hours)}, "
        f"with addr area: {sum(1 for x in listings if x.area_name)}"
    )

    if args.dry_run:
        print("Dry run: nothing written.")
        return

    # One transaction: the upsert and the prune are kept or lost together.
    with SessionLocal() as db:
        outcome = save_listings(db, listings, category_ids)
        if args.prune:
            outcome += prune_missing(db, {listing.osm_ref for listing in listings})
        db.commit()
    print(
        f"Done: {outcome['inserted']} inserted, {outcome['updated']} updated, "
        f"{outcome['skipped_claimed']} claimed (left alone)."
    )
    if args.prune:
        print(
            f"Pruned {outcome['pruned']} listings not returned by OpenStreetMap; "
            f"kept {outcome['kept_in_use']} that have a claim, review or follow."
        )


if __name__ == "__main__":
    main()
