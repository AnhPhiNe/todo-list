"""Rank search candidates from a caller-provided, scoped corpus.

Offline experiment only (evals/retrieval.py). The runtime agent does not import this: get_tasks returns a compact candidate
list and the model chooses the task.
"""

from __future__ import annotations

import math
import re
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass, field
from difflib import SequenceMatcher
from typing import Literal

from app.timeparse import fold

SearchMode = Literal["keyword", "fuzzy", "hybrid"]
MatchSource = Literal["exact", "alias", "keyword", "fuzzy", "semantic"]


@dataclass(frozen=True)
class SearchDocument:
    id: str
    title: str
    aliases: tuple[str, ...] = ()
    text: str = ""
    metadata: Mapping[str, str] = field(default_factory=dict)
    embedding: Sequence[float] | None = None


@dataclass(frozen=True)
class SearchHit:
    id: str
    score: float
    matched_on: MatchSource


@dataclass(frozen=True)
class SearchResult:
    hits: tuple[SearchHit, ...]
    needs_clarification: bool
    total: int = 0
    margin: float = 0.0


_STOP = {"viec", "cai", "cua", "voi", "cho", "va", "la", "nhe", "nha", "di", "the", "ma", "o", "vao", "trong"}
_WORD = re.compile(r"[^\W_]+")
_NUMBER = re.compile(r"[0-9]+")
_KEYWORD_MIN = 0.5
_FUZZY_MIN = 0.79
_COSINE_MIN = 0.72
_IDENTITY_SCORE = 0.82
_IDENTITY_MARGIN = 0.09


def _normalize(text: str) -> str:
    return " ".join(_WORD.findall(fold(text)))


def unit_vector(vector: Sequence[float] | None) -> tuple[float, ...] | None:
    """Normalize a finite numeric vector, treating an unusable vector as absent."""
    if not vector or any(type(value) not in (int, float) for value in vector):
        return None
    try:
        length = math.hypot(*vector)
    except OverflowError:
        return None
    if not length or not math.isfinite(length):
        return None
    return tuple(value / length for value in vector)


def _keyword(tokens: tuple[str, ...], title: str) -> float:
    if not title:
        return 0.0
    words = title.split()
    coverage = sum(
        1.0 if token in words else 0.7 if len(token) >= 3 and any(word.startswith(token) for word in words) else 0.0 for token in tokens
    ) / len(tokens)
    if f" {' '.join(tokens)} " in f" {title} ":
        return 0.9
    return 0.84 * coverage


def _fuzzy(query: str, title: str) -> float:
    # Compare title fragments of the same length as the query so typos in a partial name survive.
    words = title.split()
    width = min(len(query.split()), len(words))
    if not width or len(query) < 4:
        return 0.0
    return max(
        SequenceMatcher(None, query, " ".join(words[start : start + width]), autojunk=False).ratio()
        for start in range(len(words) - width + 1)
    )


def _cosine(query_vector: tuple[float, ...] | None, embedding: Sequence[float] | None) -> float:
    if query_vector is None or embedding is None or len(query_vector) != len(embedding):
        return 0.0
    vector = unit_vector(embedding)
    return min(1.0, math.fsum(a * b for a, b in zip(query_vector, vector, strict=True))) if vector is not None else 0.0


def _rerank(document_id: str, title_keyword: float, context_keyword: float, fuzzy: float, cosine: float) -> SearchHit | None:
    # Each signal can nominate a candidate. Give title coverage preference over weak corroboration from context.
    evidence: tuple[tuple[float, MatchSource], ...] = (
        (title_keyword if title_keyword >= _KEYWORD_MIN else 0.0, "keyword"),
        (0.82 * context_keyword if context_keyword >= _KEYWORD_MIN else 0.0, "keyword"),
        (0.87 * fuzzy if fuzzy >= _FUZZY_MIN else 0.0, "fuzzy"),
        (0.88 * cosine if cosine >= _COSINE_MIN else 0.0, "semantic"),
    )
    score, source = max(evidence, key=lambda item: item[0])
    if not score:
        return None
    if title_keyword >= _KEYWORD_MIN and cosine >= _COSINE_MIN:
        score += 0.05 * min(title_keyword, cosine)
    return SearchHit(document_id, score, source)


def rank_documents(
    query: str,
    documents: Iterable[SearchDocument],
    *,
    filters: Mapping[str, str] | None = None,
    query_embedding: Sequence[float] | None = None,
    limit: int = 5,
    mode: SearchMode = "hybrid",
    normalize_terms: Callable[[str], str] | None = None,
) -> SearchResult:
    """Return ranked candidates and a heuristic clarification signal, with exact metadata filters applied first."""
    query_key = _normalize(query)
    if not query_key or limit < 1:
        return SearchResult((), True)
    query_terms = (_normalize(normalize_terms(query)) or query_key) if normalize_terms else query_key
    terms = tuple(dict.fromkeys(query_terms.split()))
    tokens = tuple(token for token in terms if token not in _STOP) or terms
    numbers = set(_NUMBER.findall(query_key))
    query_vector = unit_vector(query_embedding) if mode == "hybrid" else None
    required = tuple(filters.items()) if filters else ()

    hits: list[SearchHit] = []
    for document in documents:
        if any(document.metadata.get(key) != value for key, value in required):
            continue
        title_key = _normalize(document.title)
        if title_key == query_key:
            hits.append(SearchHit(document.id, 1.0, "exact"))
            continue
        if mode == "hybrid" and any(_normalize(alias) == query_key for alias in document.aliases):
            hits.append(SearchHit(document.id, 1.0, "alias"))
            continue
        if numbers and not numbers.issubset(_NUMBER.findall(title_key)):
            continue
        title_terms = (_normalize(normalize_terms(document.title)) or title_key) if normalize_terms else title_key
        context_terms = ""
        if mode == "hybrid" and document.text:
            context_terms = _normalize(normalize_terms(document.text) if normalize_terms else document.text)
        hit = _rerank(
            document.id,
            _keyword(tokens, title_terms),
            _keyword(tokens, context_terms),
            _fuzzy(query_terms, title_terms) if mode != "keyword" else 0.0,
            _cosine(query_vector, document.embedding),
        )
        if hit is not None:
            hits.append(hit)

    if not hits:
        return SearchResult((), True)
    hits.sort(key=lambda hit: -hit.score)
    best = hits[0]
    margin = best.score - (hits[1].score if len(hits) > 1 else 0.0)
    decisive = best.matched_on in ("exact", "alias", "keyword") and best.score >= _IDENTITY_SCORE
    return SearchResult(tuple(hits[:limit]), not decisive or margin < _IDENTITY_MARGIN, len(hits), margin)
