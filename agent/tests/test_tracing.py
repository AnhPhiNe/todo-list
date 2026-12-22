"""Vết LangSmith: mỗi lượt có tên, thẻ và siêu dữ liệu để lọc, không có định danh người dùng; kết quả duyệt gắn vào vết."""

from typing import TypedDict
from uuid import uuid4

from langchain_core.callbacks import BaseCallbackHandler
from langgraph.graph import END, START, StateGraph
from langsmith import tracing_context
from langsmith.utils import tracing_is_enabled

from app import tracing
from app.config import Settings
from app.prompts import PROMPT_VERSION


def test_the_va_sieu_du_lieu_khong_co_dinh_danh():
    cfg = tracing.trace_config(Settings(openai_model="gpt-6-luna", openai_reasoning_effort="high"), "thread-abc", "nhip-turn")
    assert cfg["configurable"] == {"thread_id": "thread-abc"}
    assert cfg["run_name"] == "nhip-turn" and "run_id" not in cfg
    assert f"prompt-{PROMPT_VERSION}" in cfg["tags"]
    assert cfg["metadata"] == {
        "prompt_version": PROMPT_VERSION,
        "model": "gpt-6-luna",
        "reasoning_effort": "high",
        "deployment": "local",
        "thread_id": "thread-abc",
    }
    flat = repr(cfg).lower()
    assert "user_id" not in flat and "email" not in flat and "bearer" not in flat


class _S(TypedDict):
    n: int


class _Roots(BaseCallbackHandler):
    def __init__(self):
        self.roots = []

    def on_chain_start(self, serialized, inputs, *, run_id, parent_run_id=None, **kw):
        if parent_run_id is None:
            self.roots.append(run_id)


def test_run_id_la_ma_vet_goc_cua_luot():
    g = StateGraph(_S)
    g.add_node("x", lambda s: {"n": s["n"] + 1})
    g.add_edge(START, "x")
    g.add_edge("x", END)
    run_id, seen = uuid4(), _Roots()
    cfg = tracing.trace_config(Settings(), "t1", "nhip-turn", run_id) | {"callbacks": [seen]}
    g.compile().invoke({"n": 0}, cfg)
    assert seen.roots == [run_id]


class _Client:
    def __init__(self):
        self.calls = []

    def create_feedback(self, run_id, **kw):
        self.calls.append((run_id, kw))


def test_ket_qua_duyet_gan_vao_vet_khong_keo_dai_han_giu():
    rid, client = uuid4(), _Client()
    tracing.record_decision(rid, 2, 3, 1, client=client)
    assert [(c[1]["key"], round(c[1]["score"], 2), c[1]["comment"]) for c in client.calls] == [
        ("nhan_de_xuat", 0.67, "2/3"),
        ("ap_duoc", 0.33, "1/3"),
    ]
    assert all(c[0] == rid and c[1]["extend_trace_retention"] is False for c in client.calls)
    tracing.record_decision(rid, 0, 0, None, client=client)  # không có đề xuất thì không gắn gì
    assert len(client.calls) == 2


def test_tat_vet_khong_goi_langsmith(monkeypatch):
    monkeypatch.setenv("LANGSMITH_TRACING", "false")
    monkeypatch.delenv("LANGCHAIN_TRACING_V2", raising=False)
    tracing.record_decision(uuid4(), 1, 1, 1)  # không lỗi, không tạo Client


def test_buoc_duyet_tat_vet():
    with tracing_context(enabled=False):
        assert not tracing_is_enabled()
