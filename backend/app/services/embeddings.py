"""Meaning vectors ("embeddings") for Jarak's search (docs/RAG.md 7.2).

An embedding is a list of numbers that stands for what a text means: texts
with similar meanings get similar lists, so "something sweet for a birthday"
lands near "chocolate cake" even with no word in common. We ask OpenAI's
text-embedding-3-small for 512 numbers per text (it can shorten its vectors;
512 keeps the index small) and store them in knowledge_chunks.embedding.

Two uses:
  - embed_texts(): many menu items at once, after an owner saves a menu.
  - embed_query(): the item words of one question ("chicken / دجاج").
Both raise EmbeddingUnavailable on any failure; the callers then simply go
on without vectors (keyword search still works).

Tests never reach the network: conftest.py replaces get_embedding_client().
"""

import functools
import logging

import httpx2
import openai

from app.config import settings

logger = logging.getLogger("haddak.embeddings")

DIMENSIONS = 512
# OpenAI accepts up to 2048 texts per request; a menu has at most 200.
MAX_BATCH = 200
# Seconds. A menu save can wait a little; a question cannot.
BATCH_TIMEOUT_SECONDS = 15.0
QUERY_TIMEOUT_SECONDS = 3.0
CONNECT_TIMEOUT_SECONDS = 2.0


class EmbeddingUnavailable(Exception):
    """No vector could be made (no key, network, API error)."""


def embeddings_configured() -> bool:
    return bool(settings.embedding_model.strip() and settings.openai_api_key.strip())


@functools.cache
def get_embedding_client() -> openai.OpenAI:
    """Made once per process and shared, like the assistant's clients."""
    return openai.OpenAI(
        api_key=settings.openai_api_key,
        timeout=httpx2.Timeout(BATCH_TIMEOUT_SECONDS, connect=CONNECT_TIMEOUT_SECONDS),
        max_retries=0,
    )


def _embed(texts: list[str], timeout: float) -> list[list[float]]:
    if not embeddings_configured():
        raise EmbeddingUnavailable("no embedding model or key")
    if not texts:
        return []
    try:
        response = get_embedding_client().embeddings.create(
            model=settings.embedding_model.strip(),
            input=texts,
            dimensions=DIMENSIONS,
            timeout=timeout,
        )
    except openai.APIStatusError as error:
        raise EmbeddingUnavailable(f"API error {error.status_code}") from error
    except openai.APIConnectionError as error:  # includes timeouts
        raise EmbeddingUnavailable("could not reach the API") from error
    # The API answers in the order of the input; sort by index to be sure.
    vectors = [item.embedding for item in sorted(response.data, key=lambda item: item.index)]
    if len(vectors) != len(texts) or any(len(v) != DIMENSIONS for v in vectors):
        raise EmbeddingUnavailable("unexpected answer size")
    return vectors


def embed_texts(texts: list[str]) -> list[list[float]]:
    """Vectors for up to MAX_BATCH texts, in the same order."""
    if len(texts) > MAX_BATCH:
        raise ValueError(f"at most {MAX_BATCH} texts per request")
    return _embed(texts, BATCH_TIMEOUT_SECONDS)


def embed_query(text: str) -> list[float]:
    """The vector of one question's item words."""
    return _embed([text], QUERY_TIMEOUT_SECONDS)[0]


def vector_literal(vector: list[float]) -> str:
    """pgvector's text form, "[0.1,0.2,...]", for CAST(:v AS halfvec)."""
    return "[" + ",".join(f"{value:.6f}" for value in vector) + "]"
