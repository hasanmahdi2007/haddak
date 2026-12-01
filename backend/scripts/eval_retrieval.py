"""The retrieval exam (docs/RAG.md section 8): how well does Jarak find items?

    python scripts/eval_retrieval.py            # keyword parts only: free
    python scripts/eval_retrieval.py --vectors  # also meaning vectors (needs OPENAI_API_KEY;
                                                # about 300 short texts, well under 1 cent)

It works in its OWN database, haddak_eval (created and migrated here, on the
same server as DATABASE_URL), filled with the invented businesses and menus
of evals/retrieval_menus.json. The real database is never touched.

Each line of evals/retrieval_questions.jsonl is one question as the
understanding call would hand it over (item words in English and Arabic,
filters) with its right answers:
  expect       the businesses that should be found (any order)
  exclude      businesses that must NOT appear (their price breaks the limit,
               their rating is too low, other category)
  expect_none  nothing on any menu fits: nothing may be found

The exam runs the real search (knowledge.find_item_matches, then the same
"one per business, over-the-limit never shown" rule as the app) in several
modes, so the parts can be compared:
  keyword  Postgres full-text only     trigram  spelling only
  text     keyword + trigram           vector   meaning only (--vectors)
  hybrid   all three (--vectors), what the app uses with vectors on
Scores per mode:
  hit@4    an expected business is among the first 4 (what the app shows first)
  recall@8 share of the expected businesses among the first 8
  MRR      1 / position of the first expected business, averaged
  clean    no excluded business appears, and "nothing" questions find nothing
"""

import argparse
import json
import os
import subprocess
import sys
from collections import defaultdict
from datetime import UTC, datetime
from decimal import Decimal
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from sqlalchemy import create_engine, select, text  # noqa: E402
from sqlalchemy.engine import make_url  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from app.config import settings  # noqa: E402

EVAL_DB = "haddak_eval"
MENUS = BACKEND_DIR / "evals" / "retrieval_menus.json"
QUESTIONS = BACKEND_DIR / "evals" / "retrieval_questions.jsonl"
# The eval centre (Haret Hreik, like the tests).
CENTER = (33.8547, 35.5097)


def eval_url() -> str:
    url = make_url(settings.database_url).set(database=EVAL_DB)
    return url.render_as_string(hide_password=False)


def create_and_migrate() -> None:
    url = make_url(eval_url())
    maintenance = create_engine(url.set(database="postgres"), isolation_level="AUTOCOMMIT")
    with maintenance.connect() as connection:
        exists = connection.scalar(
            text("SELECT 1 FROM pg_database WHERE datname = :name"), {"name": EVAL_DB}
        )
        if not exists:
            connection.execute(text(f'CREATE DATABASE "{EVAL_DB}"'))
    maintenance.dispose()
    # alembic/env.py reads DATABASE_URL, so the migration runs in its own
    # process pointed at the eval database (never the real one).
    environment = {**os.environ, "DATABASE_URL": eval_url()}
    subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "head"],
        cwd=BACKEND_DIR,
        env=environment,
        check=True,
        capture_output=True,
    )


def load_menus(db: Session) -> dict[str, object]:
    """Empty the businesses, load the test ones, index them. Returns name -> id."""
    from app.models import Category, Offering, Provider
    from app.services.geo import point_for_storage, project_point
    from app.services.knowledge import reindex_provider

    db.execute(text("TRUNCATE providers RESTART IDENTITY CASCADE"))
    slugs = {c.slug: c.id for c in db.scalars(select(Category))}
    ids = {}
    data = json.loads(MENUS.read_text(encoding="utf-8"))
    for position, business in enumerate(data["businesses"]):
        lat, lng = project_point(db, *CENTER, business["m"], (position * 47) % 360)
        provider = Provider(
            slug=f"eval{position}",
            name=business["name"],
            category_id=slugs[business["category"]],
            phone="+96170000000",
            location=point_for_storage(lat, lng),
            area_name="Eval",
            status="verified",
            avg_rating=business["rating"],
            review_count=business["reviews"],
            description="",
        )
        db.add(provider)
        db.flush()
        for order, entry in enumerate(business["menu"]):
            name, price, section = entry[0], entry[1], entry[2] if len(entry) > 2 else None
            unit = entry[3] if len(entry) > 3 else "item"
            db.add(
                Offering(
                    provider_id=provider.id,
                    kind="item",
                    name=name,
                    section=section,
                    price_amount=Decimal(str(price)) if price is not None else None,
                    price_unit=unit if price is not None else None,
                    sort_order=order,
                )
            )
        db.flush()
        reindex_provider(db, provider.id)
        ids[business["name"]] = provider.id
    db.commit()
    return ids


def ranked_names(db, question, names_by_id, *, vector, keywords, trigram) -> list[str]:
    from app.schemas import Understood
    from app.services.assist.items import pick_per_business
    from app.services.knowledge import find_item_matches
    from app.services.search import categories_with_children_ids

    category_ids = None
    if question.get("category_slugs"):
        from app.models import Category

        wanted = list(
            db.scalars(select(Category.id).where(Category.slug.in_(question["category_slugs"])))
        )
        category_ids = categories_with_children_ids(db, wanted)
    understood = Understood(
        category_slugs=question.get("category_slugs") or [],
        q=None,
        place=None,
        radius_m=question.get("radius_m", 5000),
        max_price=question.get("max_price"),
        price_unit=question.get("price_unit"),
        price_currency="USD",
        open_now=False,
        sort=question.get("sort", "best"),
        intent="item",
        item_en=question["item_en"],
        item_ar=question.get("item_ar"),
        min_rating=question.get("min_rating"),
    )
    matches = find_item_matches(
        db,
        terms=[w for w in (question["item_en"], question.get("item_ar")) if w],
        query_vector=vector,
        lat=CENTER[0],
        lng=CENTER[1],
        radius_m=understood.radius_m,
        category_ids=category_ids,
        open_now=False,
        now=datetime.now(UTC),
        min_rating=understood.min_rating,
        use_keywords=keywords,
        use_trigram=trigram,
    )
    picks = pick_per_business(matches, understood)
    # The app's own order for the first tiers: listed, then unpriced, by match score.
    picks.sort(key=lambda pick: (pick.tier, -pick.score))
    return [names_by_id[pick.provider_id] for pick in picks]


def score(questions, results) -> dict:
    hits = recall = rr = clean = 0.0
    scored = 0
    for question, names in zip(questions, results, strict=True):
        excluded = set(question.get("exclude", []))
        if question.get("expect_none"):
            clean += 1 if not names else 0
            continue
        scored += 1
        expected = set(question["expect"])
        first8 = names[:8]
        hits += 1 if expected & set(names[:4]) else 0
        recall += len(expected & set(first8)) / len(expected)
        position = next((i for i, n in enumerate(names, start=1) if n in expected), None)
        rr += 1 / position if position else 0
        clean += 0 if excluded & set(names) else 1
    total = len(questions)
    return {
        "hit@4": hits / scored,
        "recall@8": recall / scored,
        "MRR": rr / scored,
        "clean": clean / total,
    }


def main() -> None:
    sys.stdout.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--vectors", action="store_true", help="also test meaning vectors")
    parser.add_argument("--show-misses", action="store_true", help="list the questions missed")
    args = parser.parse_args()

    create_and_migrate()
    engine = create_engine(eval_url())

    from app.services.embeddings import embed_query, embeddings_configured
    from app.services.knowledge import embed_pending

    if args.vectors and not embeddings_configured():
        print("--vectors needs OPENAI_API_KEY and EMBEDDING_MODEL.")
        sys.exit(1)

    questions = [json.loads(line) for line in QUESTIONS.open(encoding="utf-8") if line.strip()]
    with Session(engine) as db:
        ids = load_menus(db)
        names_by_id = {provider_id: name for name, provider_id in ids.items()}
        vectors = {}
        if args.vectors:
            while embed_pending(db):
                pass
            for question in questions:
                words = " / ".join(w for w in (question["item_en"], question.get("item_ar")) if w)
                vectors[question["id"]] = embed_query(words)

        modes = {
            "keyword": dict(keywords=True, trigram=False, use_vector=False),
            "trigram": dict(keywords=False, trigram=True, use_vector=False),
            "text": dict(keywords=True, trigram=True, use_vector=False),
        }
        if args.vectors:
            modes["vector"] = dict(keywords=False, trigram=False, use_vector=True)
            modes["hybrid"] = dict(keywords=True, trigram=True, use_vector=True)

        print(f"{len(questions)} questions, {len(ids)} test businesses\n")
        print(f"{'mode':<9} {'hit@4':>7} {'recall@8':>9} {'MRR':>6} {'clean':>7}")
        misses = defaultdict(list)
        for mode, options in modes.items():
            results = []
            for question in questions:
                vector = vectors.get(question["id"]) if options["use_vector"] else None
                names = ranked_names(
                    db,
                    question,
                    names_by_id,
                    vector=vector,
                    keywords=options["keywords"],
                    trigram=options["trigram"],
                )
                results.append(names)
                expected = set(question.get("expect", []))
                wrong = set(question.get("exclude", [])) & set(names)
                missed = expected and not expected & set(names[:4])
                if missed or wrong or (question.get("expect_none") and names):
                    misses[mode].append((question, names[:6]))
            s = score(questions, results)
            print(
                f"{mode:<9} {s['hit@4']:>7.0%} {s['recall@8']:>9.0%} "
                f"{s['MRR']:>6.2f} {s['clean']:>7.0%}"
            )
        if args.show_misses:
            for mode, rows in misses.items():
                print(f"\n--- {mode}: {len(rows)} missed or unclean")
                for question, names in rows:
                    print(f"  #{question['id']} {question['item_en']!r} -> {names}")
    engine.dispose()


if __name__ == "__main__":
    main()
