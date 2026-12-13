"""Deliberately wrong model calls, plus recovery through the real graph."""

import pytest
from langchain_core.messages import AIMessage

from app.intent import TurnReview
from app.llm import ScriptedModel
from app.tools import Ctx
from tests.test_v26_ledger import TOMORROW, calls, run, tool_results


def add(message, title="Họp nhóm", duration=30, day=TOMORROW, number=1):
    fields = dict(date=day, start="09:00", duration=duration)
    request = dict(id="a", action="add_task", quote=message, **fields)
    return calls(("declare_requests", {"items": [request]}), ("propose_add_task", dict(title=title, **fields)), number=number)


@pytest.mark.parametrize(
    "message,changes",
    [
        ("Đừng thêm họp nhóm lúc 9h sáng mai", {}),
        ("Thêm họp nhóm lúc 10h sáng mai", {}),
        ("Thêm họp nhóm 1,5 tiếng lúc 9h sáng mai", {}),
        ("Thêm họp nhóm 9h sáng mai và gọi mẹ lúc 11h", {}),
        ("Thêm họp nhóm lúc 9h sáng mai", {"title": "Đi bơi"}),
        ("Thêm họp nhóm lúc 9h sáng mai", {"day": "2026-11-24"}),
        ("Thêm họp nhóm lúc 9h sáng 24/11", {}),
    ],
)
async def test_wrong_but_consistent_model_cannot_autofinish(snap, message, changes):
    st = await run(snap, ScriptedModel([add(message, **changes), AIMessage("Bạn xác nhận lại giúp mình nhé?")]), message)
    assert not st.get("ops")
    assert any(r.get("error_code") in {"INTENT_MISMATCH", "EVIDENCE_MISMATCH"} for _, r in tool_results(st))


@pytest.mark.parametrize(
    "message,end",
    [
        ("Nhớ không xếp việc sau 18h30", "18:00"),
        ("Nhớ không xếp việc sau 18h", "18:30"),
        ("Nhớ không xếp việc trước 8h", "08:00"),
        ("Nhớ không xếp việc sau 6h sáng", "18:00"),
    ],
)
def test_invalid_memory_never_enters_ledger(snap, message, end):
    review = TurnReview({}, True)
    request = dict(id="a", action="remember", quote=message, rule_type="no_after", end=end)
    result = review.call(Ctx(snap, user_message=message), "declare_requests", {"items": [request]})
    assert result["error_code"] == "EVIDENCE_MISMATCH" and not review.requests


@pytest.mark.parametrize("duration", ["1,5 tiếng", "1.5 tiếng", "90 phút", "90p"])
async def test_corrected_call_can_reuse_failed_id(snap, duration):
    message = f"Thêm họp nhóm {duration} lúc 9h sáng mai"
    model = ScriptedModel([add(message), add(message, duration=90, number=2), calls(("finalize_plan", {"ready_ids": ["op1"]}), number=3)])
    st = await run(snap, model, message)
    assert tool_results(st)[0][1]["error_code"] == "EVIDENCE_MISMATCH"
    assert [(op["args"]["start"], op["args"]["duration"]) for op in st["ops"]] == [(540, 90)]
