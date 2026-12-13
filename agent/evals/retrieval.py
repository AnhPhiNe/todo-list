"""Offline Vietnamese task retrieval evaluation.

From agent/, run `python -m evals.retrieval` on the synthetic development cases.
`--inputs` exports the texts for an embedding run performed separately. Supply its output with `--vectors` as JSON:
{"model": "embedding model/version", "documents": {"task id": [0.0, ...]}, "queries": {"case id": [0.0, ...]}}.
The vector file must cover every exported ID. This command makes no network calls.
"""

from __future__ import annotations

import argparse
import json
from dataclasses import dataclass, field, replace
from pathlib import Path

from app.retrieval import SearchDocument, SearchMode, rank_documents, unit_vector

DOCUMENTS = (
    SearchDocument("budget", "Gửi dự toán cho chị Lan", ("bản tiền nhà Lan",), metadata={"label": "work", "status": "inbox"}),
    SearchDocument("invoice", "Gửi hóa đơn cho chị Lan", metadata={"label": "work", "status": "done"}),
    SearchDocument("renew", "Gia hạn hộ chiếu", ("giấy đi nước ngoài",), metadata={"label": "personal"}),
    SearchDocument("slides", "Chuẩn bị slide thuyết trình", text="Bản trình bày cho buổi giới thiệu sản phẩm"),
    SearchDocument("tax", "Kê khai thuế quý 3", metadata={"label": "work"}),
    SearchDocument("gym-monday", "Tập gym", metadata={"date": "2026-12-14"}),
    SearchDocument("gym-wednesday", "Tập gym", metadata={"date": "2026-12-16"}),
    SearchDocument("dental", "Tái khám chỉnh nha", metadata={"label": "personal"}),
    SearchDocument("vision", "Đo lại thị lực", metadata={"label": "personal"}),
    SearchDocument("electricity", "Thanh toán hóa đơn điện"),
    SearchDocument("water", "Nộp tiền nước"),
    SearchDocument("review", "Kiểm tra bản dịch hợp đồng"),
)


@dataclass(frozen=True)
class Case:
    id: str
    query: str
    relevant: tuple[str, ...] = ()
    filters: dict[str, str] = field(default_factory=dict)
    clarify: bool = False


CASES = (
    Case("accent-folding", "gui DU TOAN cho chi Lan!!!", ("budget",)),
    Case("partial-title", "bản dịch hợp đồng", ("review",)),
    Case("typo", "chỉhn nha", ("dental",), clarify=True),
    Case("single-word-typo", "thuêt", ("tax",), clarify=True),
    Case("saved-alias", "giấy đi nước ngoài", ("renew",)),
    Case("personal-alias", "bản tiền nhà Lan", ("budget",)),
    Case("context-phrase", "giới thiệu sản phẩm", ("slides",), clarify=True),
    Case("ambiguous-duplicate", "tập gym", ("gym-monday", "gym-wednesday"), clarify=True),
    Case("date-scoped", "tập gym", ("gym-wednesday",), {"date": "2026-12-16"}),
    Case("status-scoped", "gửi cho chị Lan", ("budget",), {"status": "inbox"}),
    Case("ambiguous-partial", "hóa đơn", ("invoice", "electricity"), clarify=True),
    Case("wrong-quarter", "kê khai thuế quý 4", clarify=True),
    Case("out-of-scope-alias", "giấy đi nước ngoài", filters={"label": "work"}, clarify=True),
    Case("absent-task", "đặt vé xe buýt", clarify=True),
    Case("paraphrase", "đi kiểm tra mắt", ("vision",), clarify=True),
)


def embedding_inputs() -> dict[str, dict[str, str]]:
    return {
        "documents": {doc.id: "\n".join(part for part in (doc.title, doc.text) if part) for doc in DOCUMENTS},
        "queries": {case.id: case.query for case in CASES},
    }


def load_vectors(path: Path) -> tuple[str, dict[str, tuple[float, ...]], dict[str, tuple[float, ...]]]:
    data = json.loads(path.read_text(encoding="utf-8-sig"))
    if not isinstance(data, dict) or not isinstance(data.get("model"), str) or not data["model"].strip():
        raise ValueError("Vector file needs a model name and vectors for the exported documents and queries.")
    vector_sets: dict[str, dict[str, tuple[float, ...]]] = {}
    dimensions = set()
    for kind, inputs in embedding_inputs().items():
        raw = data.get(kind)
        if not isinstance(raw, dict) or raw.keys() != inputs.keys():
            raise ValueError(f"Vector file must contain exactly the exported {kind} IDs.")
        vectors = {}
        for id_, vector in raw.items():
            unit = unit_vector(vector) if isinstance(vector, list) else None
            if unit is None:
                raise ValueError(f"Invalid vector for {kind}/{id_}.")
            dimensions.add(len(unit))
            vectors[id_] = unit
        vector_sets[kind] = vectors
    if len(dimensions) != 1:
        raise ValueError("All document and query vectors must have the same dimension.")
    return data["model"], vector_sets["documents"], vector_sets["queries"]


def evaluate(k: int, vector_file: Path | None = None) -> dict:
    modes: dict[str, SearchMode] = {"keyword": "keyword", "fuzzy": "fuzzy", "hybrid_text": "hybrid"}
    model = None
    embedded_documents: tuple[SearchDocument, ...] = ()
    query_vectors: dict[str, tuple[float, ...]] = {}
    if vector_file:
        model, document_vectors, query_vectors = load_vectors(vector_file)
        embedded_documents = tuple(replace(doc, embedding=document_vectors[doc.id]) for doc in DOCUMENTS)
        modes["hybrid_vectors"] = "hybrid"

    metrics = {}
    paired_cases: dict[str, dict] = {case.id: {"relevant": case.relevant, "expected_clarification": case.clarify} for case in CASES}
    answerable = sum(bool(case.relevant) for case in CASES)
    for variant, mode in modes.items():
        recall = reciprocal_rank = 0.0
        correct_clarification = empty_cases_with_hits = 0
        use_vectors = variant == "hybrid_vectors"
        for case in CASES:
            result = rank_documents(
                case.query,
                embedded_documents if use_vectors else DOCUMENTS,
                filters=case.filters,
                query_embedding=query_vectors.get(case.id) if use_vectors else None,
                limit=len(DOCUMENTS),
                mode=mode,
            )
            ranked = [hit.id for hit in result.hits]
            first_rank = next((rank for rank, id_ in enumerate(ranked, 1) if id_ in case.relevant), None)
            if case.relevant:
                recall += len(set(ranked[:k]).intersection(case.relevant)) / len(case.relevant)
                reciprocal_rank += 1 / first_rank if first_rank is not None else 0.0
            else:
                empty_cases_with_hits += bool(ranked)
            correct_clarification += result.needs_clarification == case.clarify
            paired_cases[case.id][variant] = {
                "top_ids": ranked[:k],
                "first_relevant_rank": first_rank,
                "needs_clarification": result.needs_clarification,
            }
        metrics[variant] = {
            f"recall@{k}": recall / answerable,
            "mrr": reciprocal_rank / answerable,
            "correct_clarification": correct_clarification,
            "unanswerable_with_hits": empty_cases_with_hits,
        }
    return {
        "dataset": "synthetic Vietnamese task retrieval development cases",
        "document_count": len(DOCUMENTS),
        "query_count": len(CASES),
        "queries_with_relevant_documents": answerable,
        "embedding_model": model,
        "metrics": metrics,
        "paired_cases": paired_cases,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("-k", type=int, default=3, help="cutoff for Recall@k and displayed results")
    source = parser.add_mutually_exclusive_group()
    source.add_argument("--vectors", type=Path, help="optional precomputed vectors")
    source.add_argument("--inputs", action="store_true", help="export the corpus and queries for embedding")
    args = parser.parse_args()
    if args.k < 1:
        parser.error("k must be positive")
    try:
        report = embedding_inputs() if args.inputs else evaluate(args.k, args.vectors)
    except (OSError, ValueError) as error:
        parser.error(str(error))
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
