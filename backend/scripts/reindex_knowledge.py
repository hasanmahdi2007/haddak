"""Rebuild Jarak's index (knowledge_chunks) and make missing meaning vectors.

    python scripts/reindex_knowledge.py                 # every business, then the vectors
    python scripts/reindex_knowledge.py --embed-pending # only retry the waiting vectors

The index is a copy of what businesses published (docs/RAG.md section 3), so
running this is always safe: a row whose text did not change keeps its
vector, and nothing else is touched. Use it after an OpenStreetMap import,
after a deploy that changed what is indexed, or when vectors were off.

Making vectors needs OPENAI_API_KEY and EMBEDDING_MODEL. About $0.02 per
million tokens: 30,000 menu items cost about 1 cent.
"""

import argparse
import sys
from pathlib import Path

# Allow `python scripts/reindex_knowledge.py` to import the `app` package.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from sqlalchemy import select  # noqa: E402

from app.db import SessionLocal  # noqa: E402
from app.models import Provider  # noqa: E402
from app.services.embeddings import embeddings_configured  # noqa: E402
from app.services.knowledge import embed_pending, reindex_provider  # noqa: E402

COMMIT_EVERY = 200


def reindex_all() -> int:
    with SessionLocal() as db:
        ids = list(db.scalars(select(Provider.id).order_by(Provider.id)))
        for done, provider_id in enumerate(ids, start=1):
            reindex_provider(db, provider_id)
            if done % COMMIT_EVERY == 0:
                db.commit()
                print(f"  {done} / {len(ids)} businesses")
        db.commit()
    return len(ids)


def embed_all_pending() -> int:
    total = 0
    with SessionLocal() as db:
        while True:
            saved = embed_pending(db)
            if saved == 0:
                break
            total += saved
            print(f"  {total} vectors made")
    return total


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    parser.add_argument("--embed-pending", action="store_true", help="only make missing vectors")
    args = parser.parse_args()

    if not args.embed_pending:
        print("Rebuilding the index...")
        print(f"Done: {reindex_all()} businesses.")
    if embeddings_configured():
        print("Making missing vectors...")
        print(f"Done: {embed_all_pending()} vectors.")
    else:
        print("Vectors are off (no OPENAI_API_KEY or EMBEDDING_MODEL): keyword search only.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
