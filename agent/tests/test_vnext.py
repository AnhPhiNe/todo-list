"""Regression cases for the production intent gate, not just isolated tools."""

from langchain_core.messages import AIMessage, HumanMessage

from app.memory import violation
from app.messages import compact_history
from app.schemas import Memory, Rule
from app.tools import Ctx, run_tool
from evals.harness import load_cases, snapshot_for


def call(name, args, number):
    return AIMessage("", tool_calls=[{"name": name, "args": args, "id": f"c{number}", "type": "tool_call"}])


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
    args = dict(text=said, rule_type="day_off", days=["t2"])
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
    assert (len(development), len(heldout)) == (359, 89)
    assert len({c["id"] for c in [*development, *heldout]}) == 445
    for case in load_cases(extended=True):
        assert snapshot_for(case).version


def test_feedback_only_changes_a_free_choice(snap):
    task = snap.tasks[0].model_copy(update={"due": None, "status": "inbox", "start": None, "date": None})
    m = Memory(id="feedback", text="Ưu tiên xếp việc vào buổi chiều", source="schedule_feedback", period="chieu")
    snap = snap.model_copy(update={"tasks": [task], "memories": [m], "task_series": [], "external_busy": []})
    request = {"date_from": "2026-11-23", "date_to": "2026-11-23", "task_ids": [task.id]}
    ctx = Ctx(snap=snap)
    run_tool(ctx, "propose_week_plan", request)
    assert 780 <= ctx.ops[0].args["start"] < 1080
    ctx = Ctx(snap=snap)
    run_tool(ctx, "propose_week_plan", {**request, "period": "sang"})
    assert ctx.ops[0].args["start"] < 720


def test_typo_returns_candidates_and_the_model_picks(snap):
    t = snap.tasks[0].model_copy(update={"title": "Marketing", "status": "inbox", "date": None, "start": None})
    ctx = Ctx(snap=snap.model_copy(update={"tasks": [t]}), user_message="Xếp Marketnig ngày mai")
    result = run_tool(ctx, "get_tasks", {"query": "Marketnig"})
    assert not result["tasks"] and result["count"] == 0
    assert [c["id"] for c in result["candidates"]] == [t.id] and "hỏi lại" in result["note"]
    # mô hình chọn việc gõ sai tên: mã không so chữ, đề xuất đi tiếp tới thẻ duyệt
    assert run_tool(ctx, "propose_schedule", {"task_id": t.id, "date": "2026-11-23", "start": "09:00"})["ok"]
