import pytest

from app.retrieval import SearchDocument, rank_documents
from evals.retrieval import CASES, evaluate


def test_exact_title_uses_vietnamese_accents_case_and_punctuation():
    documents = [SearchDocument("other", "Đọc email mới"), SearchDocument("target", "Đọc email, mới!")]
    result = rank_documents("DOC EMAIL MOI", documents, limit=1)

    assert [(hit.id, hit.matched_on) for hit in result.hits] == [("other", "exact")]
    assert result.total == 2
    assert result.needs_clarification
    assert result.margin == 0


def test_scope_filters_before_saved_alias_or_title_match():
    documents = [
        SearchDocument("foreign", "Hộ chiếu", ("giấy bay",), metadata={"scope": "other", "status": "open"}),
        SearchDocument("missing", "Giấy bay", metadata={"status": "open"}),
        SearchDocument("closed", "Giấy bay", metadata={"scope": "mine", "status": "closed"}),
        SearchDocument("open", "Gia hạn hộ chiếu", ("giấy bay",), metadata={"scope": "mine", "status": "open"}),
    ]
    result = rank_documents("giay bay", documents, filters={"scope": "mine", "status": "open"})

    assert [(hit.id, hit.matched_on) for hit in result.hits] == [("open", "alias")]
    assert not result.needs_clarification


def test_fuzzy_recovers_a_typo_but_requests_confirmation():
    documents = [SearchDocument("target", "Soạn bản hợp đồng"), SearchDocument("other", "Thanh toán hóa đơn điện")]
    assert not rank_documents("hơpj đonfg", documents, mode="keyword").hits

    result = rank_documents("hơpj đonfg", documents)

    assert [(hit.id, hit.matched_on) for hit in result.hits] == [("target", "fuzzy")]
    assert result.needs_clarification


def test_domain_term_normalizer_does_not_turn_synonyms_into_exact_identity():
    def terms(value):
        return value.replace("bài trình chiếu", "slide")

    result = rank_documents("bài trình chiếu", [SearchDocument("slides", "Slide")], normalize_terms=terms)

    assert [(hit.id, hit.matched_on) for hit in result.hits] == [("slides", "keyword")]


def test_explicit_numbers_do_not_fall_back_to_nearby_identifiers():
    documents = [SearchDocument("tax", "Kê khai thuế quý 3")]
    result = rank_documents("kê khai thuế quý 4", documents)

    assert not result.hits
    assert result.needs_clarification


def test_optional_vector_path_prefers_cosine_and_keeps_metadata_and_clarification():
    documents = [
        SearchDocument("wrong_scope", "Nộp giấy tờ", metadata={"label": "other"}, embedding=(1.0, 0.0)),
        SearchDocument("wrong_dimension", "Đọc sách", metadata={"label": "mine"}, embedding=(1.0,)),
        SearchDocument("zero", "Dọn bàn", metadata={"label": "mine"}, embedding=(0.0, 0.0)),
        SearchDocument("orthogonal", "Giặt đồ", metadata={"label": "mine"}, embedding=(0.0, 1.0)),
        SearchDocument("target", "Đo thị lực", metadata={"label": "mine"}, embedding=(2.0, 0.0)),
    ]
    kwargs = {"filters": {"label": "mine"}, "query_embedding": (1.0, 0.0)}
    result = rank_documents("kiểm tra mắt", documents, **kwargs)

    assert [(hit.id, hit.matched_on) for hit in result.hits] == [("target", "semantic")]
    assert result.needs_clarification
    assert not rank_documents("kiểm tra mắt", documents, **kwargs, mode="fuzzy").hits


@pytest.mark.parametrize("invalid", [None, (), (0.0, 0.0), (1.0, float("nan")), (True, 0.0)])
def test_missing_vectors_fall_back_to_lexical_document_ranking(invalid):
    documents = [SearchDocument("target", "Báo cáo doanh thu", embedding=(1.0, 0.0))]

    assert rank_documents("báo cáo", documents, query_embedding=invalid) == rank_documents("báo cáo", documents)


def test_evaluation_reports_all_labels_for_each_paired_variant():
    report = evaluate(3)

    assert report["embedding_model"] is None
    assert set(report["paired_cases"]) == {case.id for case in CASES}
    assert set(report["metrics"]) == {"keyword", "fuzzy", "hybrid_text"}
    for arm, scores in report["metrics"].items():
        assert all(arm in labels for labels in report["paired_cases"].values())
        assert 0 <= scores["recall@3"] <= 1
        assert 0 <= scores["mrr"] <= 1
