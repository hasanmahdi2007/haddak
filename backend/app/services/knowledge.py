"""The index Jarak searches (knowledge_chunks) and the search over it.

docs/RAG.md sections 3.3 (the table), 4 (keeping it current) and 5.2 (search).

Three jobs:
  1. reindex_provider(): rewrite one business's rows from what it published
     (menu, description, prices, offer, stories). Called in the same
     transaction as every write that changes one of those texts.
  2. embed_pending(): make the meaning vectors of rows still waiting for one
     (menu items only). Called right after the commit, and by
     scripts/reindex_knowledge.py for retries.
  3. find_item_matches(): the hybrid search: keywords + spelling (trigram) +
     meaning (vectors), merged by reciprocal rank fusion.

The index is only a copy: nothing here is the single record of anything.
"""

import logging
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime
from decimal import Decimal

from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.models import PUBLIC_STATUSES, Banner, KnowledgeChunk, Offering, Provider, Story
from app.services.embeddings import (
    MAX_BATCH,
    EmbeddingUnavailable,
    embed_texts,
    embeddings_configured,
    vector_literal,
)
from app.services.opening_hours import beirut_day_and_time
from app.services.search import OPEN_NOW_SQL

logger = logging.getLogger("haddak.knowledge")

# What a card shows for a long text (a description that matched).
CARD_TEXT_CHARS = 120


# ---------- 1. keeping the index current ----------


@dataclass(frozen=True)
class WantedChunk:
    """One row the index should have for a business."""

    source: str
    offering_id: uuid.UUID | None
    story_id: uuid.UUID | None
    text: str
    body: str
    price_amount: Decimal | None = None
    price_unit: str | None = None
    price_currency: str = "USD"
    expires_at: datetime | None = None

    @property
    def key(self) -> tuple:
        """What identifies "the same row" between two re-indexings."""
        return (self.source, self.offering_id, self.story_id)

    @property
    def gets_vector(self) -> bool:
        # Founder default (RAG.md 13.2): only menu items and services are
        # searched by meaning; the rest by keywords and spelling only.
        return self.source == "offering"


def offering_body(offering: Offering) -> str:
    """What is searched for a menu item: its name, section and description
    ("Taouk · Chicken sandwiches · garlic, pickles")."""
    parts = [offering.name, offering.section, offering.description]
    return " · ".join(part for part in parts if part)


def wanted_chunks(db: Session, provider: Provider, now: datetime) -> list[WantedChunk]:
    """Every row the index should hold for this business right now."""
    wanted: list[WantedChunk] = []

    offerings = db.scalars(
        select(Offering)
        .where(Offering.provider_id == provider.id)
        .order_by(Offering.sort_order, Offering.id)
    )
    for offering in offerings:
        wanted.append(
            WantedChunk(
                source="offering",
                offering_id=offering.id,
                story_id=None,
                text=offering.name,
                body=offering_body(offering),
                price_amount=offering.price_amount,
                price_unit=offering.price_unit,
                price_currency=offering.price_currency,
            )
        )

    for source, value in (
        ("description", provider.description),
        ("price_text", provider.price_text),
        ("price_note", provider.price_note),
    ):
        if value and value.strip():
            wanted.append(
                WantedChunk(
                    source=source,
                    offering_id=None,
                    story_id=None,
                    text=value.strip()[:CARD_TEXT_CHARS],
                    body=value.strip(),
                )
            )

    banner = db.get(Banner, provider.id)
    if banner is not None and banner.expires_at > now:
        body = f"{banner.title} · {banner.text}" if banner.text else banner.title
        wanted.append(
            WantedChunk(
                source="banner",
                offering_id=None,
                story_id=None,
                text=banner.title,
                body=body,
                expires_at=banner.expires_at,
            )
        )

    stories = db.scalars(
        select(Story).where(Story.provider_id == provider.id, Story.expires_at > now)
    )
    for story in stories:
        wanted.append(
            WantedChunk(
                source="story",
                offering_id=None,
                story_id=story.id,
                text=story.text[:CARD_TEXT_CHARS],
                body=story.text,
                expires_at=story.expires_at,
            )
        )
    return wanted


def reindex_provider(db: Session, provider_id: uuid.UUID, now: datetime | None = None) -> None:
    """Make the business's index rows match what it published. The caller commits.

    A row whose searched text (`body`) did not change keeps its meaning
    vector, so editing one menu item re-embeds that item only. A row whose
    text changed loses its vector and waits for a new one (`pending`).
    """
    now = now or datetime.now(UTC)
    provider = db.get(Provider, provider_id)
    if provider is None:
        return
    wanted = {chunk.key: chunk for chunk in wanted_chunks(db, provider, now)}
    existing = list(
        db.scalars(select(KnowledgeChunk).where(KnowledgeChunk.provider_id == provider_id))
    )

    for row in existing:
        key = (row.source, row.offering_id, row.story_id)
        chunk = wanted.pop(key, None)
        if chunk is None:
            db.delete(row)
            continue
        if row.body != chunk.body:
            row.body = chunk.body
            # The old vector described the old text: drop it.
            db.execute(
                text("UPDATE knowledge_chunks SET embedding = NULL WHERE id = :id"), {"id": row.id}
            )
            row.embedding_status = "pending" if chunk.gets_vector else "none"
        row.text = chunk.text
        row.price_amount = chunk.price_amount
        row.price_unit = chunk.price_unit
        row.price_currency = chunk.price_currency
        row.expires_at = chunk.expires_at

    for chunk in wanted.values():
        db.add(
            KnowledgeChunk(
                provider_id=provider_id,
                source=chunk.source,
                offering_id=chunk.offering_id,
                story_id=chunk.story_id,
                text=chunk.text,
                body=chunk.body,
                price_amount=chunk.price_amount,
                price_unit=chunk.price_unit,
                price_currency=chunk.price_currency,
                expires_at=chunk.expires_at,
                embedding_status="pending" if chunk.gets_vector else "none",
            )
        )
    db.flush()


# ---------- 2. meaning vectors ----------

# Only writes the vector if the row still has the text it was made from:
# an owner may have edited the item while the request was on its way.
SAVE_VECTOR_SQL = text(
    """
    UPDATE knowledge_chunks
    SET embedding = CAST(:vector AS halfvec), embedding_status = 'ready'
    WHERE id = :id AND body = :body AND embedding_status = 'pending'
    """
)


def embed_pending(db: Session, provider_id: uuid.UUID | None = None, limit: int = MAX_BATCH) -> int:
    """Make vectors for up to `limit` rows waiting for one (one business's,
    or anyone's). Commits. Returns how many were saved; 0 when vectors are
    switched off or the request failed (the rows simply stay `pending`)."""
    if not embeddings_configured():
        return 0
    query = select(KnowledgeChunk.id, KnowledgeChunk.body).where(
        KnowledgeChunk.embedding_status == "pending"
    )
    if provider_id is not None:
        query = query.where(KnowledgeChunk.provider_id == provider_id)
    rows = db.execute(query.order_by(KnowledgeChunk.id).limit(min(limit, MAX_BATCH))).all()
    if not rows:
        return 0
    try:
        vectors = embed_texts([body for _, body in rows])
    except EmbeddingUnavailable as error:
        logger.warning("could not make vectors for %d rows: %s", len(rows), error)
        return 0
    for (chunk_id, body), vector in zip(rows, vectors, strict=True):
        db.execute(
            SAVE_VECTOR_SQL, {"vector": vector_literal(vector), "id": chunk_id, "body": body}
        )
    db.commit()
    return len(rows)


def embed_after_commit(db: Session, provider_id: uuid.UUID) -> None:
    """Called by the routers right after an owner's save is committed. Never
    fails the request: on any error the rows stay `pending` for the script."""
    try:
        embed_pending(db, provider_id)
    except Exception:  # a vector is an extra; the save already succeeded
        db.rollback()
        logger.exception("making vectors after a save failed; rows stay pending")


# ---------- 3. the hybrid search ----------

# Reciprocal rank fusion (RAG.md 5.2): each row scores 1 / (RRF_K + its
# position) in every list it is in, and the scores are added. 60 is the
# usual constant: it keeps one list's first place from outweighing the rest.
RRF_K = 60
# Each list contributes at most this many rows.
PER_LIST = 60
# Spelling: word_similarity() between the item words and the best-matching
# part of the text (pg_trgm, 0 to 1). Chosen on the eval (2026-12-01): at 0.5
# "chicken tenders" also found "chicken shawarma" and "tyre change" found
# "oil change"; at 0.6 every answer was clean and typos like "shawerma",
# "capuccino" and "croisant" were still found; 0.7 lost "fatoush".
TRIGRAM_MIN = 0.6
# Meaning: cosine similarity between vectors (1 = same meaning). Tuned on the
# eval (scripts/eval_retrieval.py, 2026-12-01). Two levels:
#   VECTOR_MIN: a row this close adds to the score of a row the keywords or
#     the spelling also found.
#   VECTOR_ALONE_MIN: a row found ONLY by meaning must be this close. At 0.4
#     alone, "shrimp" found a fish restaurant and "sushi" found bakeries.
VECTOR_MIN = 0.4
VECTOR_ALONE_MIN = 0.5


@dataclass
class ChunkMatch:
    chunk_id: int
    provider_id: uuid.UUID
    source: str
    offering_id: uuid.UUID | None
    text: str
    price_amount: Decimal | None
    price_unit: str | None
    price_currency: str
    score: float
    # Found by the words themselves (keywords or spelling), not only by meaning.
    text_match: bool = True


def find_item_matches(
    db: Session,
    *,
    terms: list[str],
    query_vector: list[float] | None,
    lat: float,
    lng: float,
    radius_m: int,
    category_ids: list[int] | None,
    open_now: bool,
    now: datetime,
    min_rating: float | None,
    limit: int = 200,
    use_keywords: bool = True,
    use_trigram: bool = True,
) -> list[ChunkMatch]:
    """Index rows about the item (`terms`: its English and Arabic words) at
    public businesses inside the circle, best first.

    category_ids must already include the children of groups. The business's
    status, place, category, hours and rating are read from `providers`
    (joined), never copied into the index. Stories and offers count only for
    verified businesses, the only ones whose posts are shown.
    use_keywords and use_trigram exist for the eval, to compare the parts.
    """
    terms = [term.strip() for term in terms if term and term.strip()]
    if not terms:
        return []

    params: dict = {
        "lat": lat,
        "lng": lng,
        "radius": radius_m,
        "now": now,
        "statuses": list(PUBLIC_STATUSES),
        "k": RRF_K,
        "per_list": PER_LIST,
        "trgm_min": TRIGRAM_MIN,
        "vec_min": VECTOR_MIN,
        "vec_alone_min": VECTOR_ALONE_MIN,
        "limit": limit,
    }
    extra = []
    if category_ids is not None:
        extra.append("AND providers.category_id = ANY(:category_ids)")
        params["category_ids"] = category_ids
    if open_now:
        # Same rule as the normal search (search.py): open by the hours, or
        # marked "Available now".
        open_day, open_time = beirut_day_and_time(now)
        extra.append(f"AND ({OPEN_NOW_SQL} OR providers.available_until > :now)")
        params["open_day"], params["open_time"] = open_day, open_time
    if min_rating is not None:
        extra.append("AND providers.avg_rating >= :min_rating AND providers.review_count >= 1")
        params["min_rating"] = min_rating

    tsqueries, word_sims = [], []
    for position, term in enumerate(terms):
        params[f"t{position}"] = term
        tsqueries.append(f"plainto_tsquery('simple', normalize_name(:t{position}))")
        word_sims.append(f"word_similarity(normalize_name(:t{position}), base.search_text)")

    # A list that is switched off simply finds nothing ("WHERE false").
    keyword_on = "true" if use_keywords else "false"
    trigram_on = "true" if use_trigram else "false"
    if query_vector is not None:
        params["vector"] = vector_literal(query_vector)
        vector_list = """
        SELECT id, sim, row_number() OVER (ORDER BY sim DESC, id) AS r
        FROM (
            SELECT base.id, 1 - (base.embedding <=> CAST(:vector AS halfvec)) AS sim
            FROM base WHERE base.embedding IS NOT NULL
        ) scored
        WHERE sim >= :vec_min
        """
    else:
        vector_list = "SELECT NULL::bigint AS id, NULL::float AS sim, NULL::bigint AS r WHERE false"

    sql = f"""
    WITH base AS (
        SELECT k.id, k.provider_id, k.source, k.offering_id, k.text,
               k.price_amount, k.price_unit, k.price_currency,
               k.search_text, k.tsv, k.embedding
        FROM knowledge_chunks k
        JOIN providers ON providers.id = k.provider_id
        WHERE providers.status = ANY(:statuses)
          AND ST_DWithin(providers.location,
                         ST_SetSRID(ST_MakePoint(:lng, :lat), 4326)::geography, :radius)
          AND (k.expires_at IS NULL OR k.expires_at > :now)
          AND (k.source NOT IN ('banner', 'story') OR providers.status = 'verified')
          {" ".join(extra)}
    ),
    keyword_list AS (
        SELECT base.id, row_number() OVER (ORDER BY ts_rank_cd(base.tsv, q) DESC, base.id) AS r
        FROM base, (SELECT {" || ".join(tsqueries)}) AS query(q)
        WHERE {keyword_on} AND base.tsv @@ q
    ),
    trigram_list AS (
        SELECT id, row_number() OVER (ORDER BY sim DESC, id) AS r
        FROM (SELECT base.id, greatest({", ".join(word_sims)}) AS sim FROM base) scored
        WHERE {trigram_on} AND sim >= :trgm_min
    ),
    vector_list AS ({vector_list})
    SELECT base.id, base.provider_id, base.source, base.offering_id, base.text,
           base.price_amount, base.price_unit, base.price_currency,
           COALESCE(1.0 / (:k + kw.r), 0)
             + COALESCE(1.0 / (:k + tg.r), 0)
             + COALESCE(1.0 / (:k + vc.r), 0) AS score,
           (kw.id IS NOT NULL OR tg.id IS NOT NULL) AS text_match
    FROM base
    LEFT JOIN keyword_list kw ON kw.id = base.id AND kw.r <= :per_list
    LEFT JOIN trigram_list tg ON tg.id = base.id AND tg.r <= :per_list
    LEFT JOIN vector_list vc ON vc.id = base.id AND vc.r <= :per_list
    WHERE kw.id IS NOT NULL
       OR tg.id IS NOT NULL
       OR (vc.id IS NOT NULL AND vc.sim >= :vec_alone_min)
    ORDER BY score DESC, base.id
    LIMIT :limit
    """
    rows = db.execute(text(sql), params).all()
    return [
        ChunkMatch(
            chunk_id=row.id,
            provider_id=row.provider_id,
            source=row.source,
            offering_id=row.offering_id,
            text=row.text,
            price_amount=row.price_amount,
            price_unit=row.price_unit,
            price_currency=row.price_currency,
            score=float(row.score),
            text_match=row.text_match,
        )
        for row in rows
    ]
