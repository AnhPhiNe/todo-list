"""Regression cases for the production intent gate, not just isolated tools."""

import json

import pytest
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage

from app.graph import build_graph, compact_history
from app.intent import TurnReview, declare
from app.llm import ScriptedModel
from app.memory import violation
from app.schemas import Memory, Rule
from app.tools import Ctx, run_tool
from evals.harness import load_cases, snapshot_for


def call(name, args, number):
    return AIMessage("", tool_calls=[{"name": name, "args": args, "id": f"c{number}", "type": "tool_call"}])


async def test_repair_and_link_every_request_before_approval(snap):
    message = "Thêm Đọc tài liệu 1,5 tiếng và gọi bác An"
    items = [
        dict(id="a", quote="Đọc tài liệu 1,5 tiếng", action="add_task", start="08:00", date="2026-11-23", duration="1,5 tiếng"),
        dict(id="b", quote="gọi bác An", action="add_task"),
    ]
    draft = dict(intent_id="a", title="Đọc tài liệu", date="2026-11-23", start="08:00")
    model = ScriptedModel(
        [
            call("declare_requests", {"items": items}, 1),
            call("propose_add_task", {**draft, "duration": 30}, 2),
            call("propose_add_task", {**draft, "duration": 90}, 3),
            call("finalize_plan", {"ready_ids": ["op1"]}, 4),
            call("finalize_plan", {"ready_ids": ["op1"], "deferred": [dict(intent_id="b", title="Gọi bác An", reason="needs_date")]}, 5),
        ]
    )
    graph = build_graph(model, require_intent=True, require_final_plan=True)
    st = await graph.ainvoke(dict(snapshot=snap.model_dump(), messages=[HumanMessage(message)]), {"configurable": {"thread_id": "intent"}})
    responses = [json.loads(m.content) for m in st["messages"] if isinstance(m, ToolMessage)]
    assert responses[1]["error_code"] == "INTENT_MISMATCH"
    assert responses[3]["error_code"] == "MISSING_INTENT"
    assert st["links"] == {"op1": "a"} and len(st["ops"]) == 1
    assert st["ops"][0]["args"]["duration"] == 90
    assert "Gọi bác An" in st["follow_up"]


def test_repeated_error_does_not_allocate_new_ids(snap):
    ctx = Ctx(snap=snap, user_message="Thêm Viết tài liệu lúc 08:00")
    review = TurnReview({}, True)
    review.call(ctx, "declare_requests", {"items": [dict(id="1", quote="Viết tài liệu", action="add_task", start="08:00")]})
    args = {"title": "Viết tài liệu", "date": "2026-11-23", "start": "09:00"}
    results = [review.call(ctx, "propose_add_task", args) for _ in range(3)]
    assert [r["error_code"] for r in results] == ["INTENT_MISMATCH", "INTENT_MISMATCH", "REPEATED_ERROR"]
    assert review.stopped and not ctx.ops and not review.links


def test_explicit_list_cannot_omit_a_line():
    with pytest.raises(ValueError):
        declare({"items": [dict(id="a", quote="Viết bài", action="add_task")]}, "Thêm:\n- Viết bài\n- Gọi khách")


def test_memory_scope_dates_and_labels(snap):
    m = Memory(
        id="rule",
        text="Nghỉ tối",
        kind="rule",
        rule=Rule(type="no_after", end=1080),
        valid_from="2026-11-23",
        valid_until="2026-11-24",
        label_id="hoc",
    )
    for day in ["2026-11-23", "2026-11-24"]:
        assert violation([m], day, 1080, 60, "hoc") == m
        assert violation([m], day, 1080, 60, "viec") is None
    assert violation([m], "2026-11-25", 1080, 60, "hoc") is None
    assert violation([m], "2026-11-22", 1080, 60, "hoc") is None
    # "tuần này": mô hình điền valid_until; mã không đoán thời hạn từ chữ mà thẻ ghi rõ hạn (hoặc "lâu dài" nếu bỏ trống)
    said = "Tuần này mình nghỉ vào thứ hai"
    args = dict(text=said, quote=said, rule_type="day_off", days=["t2"])
    ctx = Ctx(snap=snap, user_message=said)
    assert run_tool(ctx, "propose_remember", args)["preview"].endswith("luật: nghỉ cả ngày thứ 2 · lâu dài")
    ctx = Ctx(snap=snap, user_message=said)
    preview = run_tool(ctx, "propose_remember", {**args, "valid_until": "2026-11-29"})["preview"]
    assert preview.endswith("luật: nghỉ cả ngày thứ 2 · đến hết ngày 29/11 (Chủ nhật)")


def test_context_keeps_pending_history_and_recent_turns():
    pending = AIMessage("Kế hoạch " * 150 + "[Kết quả: người dùng chưa duyệt các đề xuất của lượt này]")
    messages = [
        HumanMessage("a"),
        pending,
        HumanMessage("b"),
        AIMessage("x" * 1000),
        HumanMessage("c"),
        AIMessage("y" * 1000),
        HumanMessage("d"),
        AIMessage("z" * 1000),
        HumanMessage("e"),
    ]
    compact = compact_history(messages)
    assert compact[1].content == pending.content and len(compact[3].content) < 600
    assert compact[-5:] == messages[-5:]


def test_extended_benchmark_is_disjoint_and_loadable():
    development = load_cases(split="development")
    heldout = load_cases(split="held-out")
    assert (len(development), len(heldout)) == (344, 86)
    assert len({c["id"] for c in [*development, *heldout]}) == 430
    for case in load_cases(extended=True):
        assert snapshot_for(case).version


def test_feedback_only_changes_a_free_choice(snap):
    task = snap.tasks[0].model_copy(update={"due": None, "status": "inbox", "start": None, "date": None})
    m = Memory(id="feedback", text="Ưu tiên xếp việc vào buổi chiều", source="schedule_feedback")
    snap = snap.model_copy(update={"tasks": [task], "memories": [m], "task_series": [], "external_busy": []})
    request = {"date_from": "2026-11-23", "date_to": "2026-11-23", "task_ids": [task.id]}
    ctx = Ctx(snap=snap)
    run_tool(ctx, "propose_week_plan", request)
    assert 780 <= ctx.ops[0].args["start"] < 1080
    ctx = Ctx(snap=snap)
    run_tool(ctx, "propose_week_plan", {**request, "period": "sang"})
    assert ctx.ops[0].args["start"] < 720


def test_typo_candidate_needs_confirmation(snap):
    t = snap.tasks[0].model_copy(update={"title": "Marketing", "status": "inbox", "date": None, "start": None})
    ctx = Ctx(snap=snap.model_copy(update={"tasks": [t]}), user_message="Xếp Marketnig ngày mai")
    result = run_tool(ctx, "get_tasks", {"query": "Marketnig"})
    assert not result["tasks"] and result["count"] == 0
    assert [c["id"] for c in result["candidates"]] == [t.id] and "hỏi lại" in result["note"]
    # tên việc không có chữ nào người dùng nói: đề xuất mang cờ unnamed, thẻ để trống ô chọn
    assert run_tool(ctx, "propose_schedule", {"task_id": t.id, "date": "2026-11-23", "start": "09:00"})["ok"]
    assert ctx.ops[0].args["unnamed"] is True and ctx.ops[0].risk == "medium"
    # có việc tên gần giống (chung hai chữ) mà người dùng cũng không gọi: chọn một là đoán -> hỏi lại
    plan = t.model_copy(update={"id": "plan", "title": "Marketing kế hoạch quý"})
    sheet = t.model_copy(update={"id": "sheet", "title": "Marketing kế hoạch tuần"})
    ctx = Ctx(snap=snap.model_copy(update={"tasks": [plan, sheet]}), user_message="Xếp Marketnig ngày mai")
    error = run_tool(ctx, "propose_schedule", {"task_id": "plan", "date": "2026-11-23", "start": "09:00"})
    assert (error["error_code"], error["retryable"]) == ("NEED_CONFIRMATION", False) and not ctx.ops
    # người dùng gọi đúng tên: không cờ
    ctx = Ctx(snap=snap.model_copy(update={"tasks": [t]}), user_message="Xếp Marketing ngày mai")
    assert run_tool(ctx, "propose_schedule", {"task_id": t.id, "date": "2026-11-23", "start": "09:00"})["ok"]
    assert "unnamed" not in ctx.ops[0].args  # (risk medium ở đây chỉ vì sau hạn chót của việc mẫu)
