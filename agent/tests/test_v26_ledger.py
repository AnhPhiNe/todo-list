"""v26: the request ledger checks structure only; users never see internal checks."""

import json

import pytest
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage

from app import intent
from app.graph import STOP_TEXT, bound_schemas, build_graph, last_user_text, open_request
from app.intent import TurnReview, declare
from app.llm import ScriptedModel
from app.prompts import INTENT_POLICY, static_prompt
from app.tools import DEFERRED_REASONS, Ctx, run_tool

TOMORROW = "2026-11-23"
INTERNAL = ("câu trích", "ghi nhận", "công cụ", "error", "intent", "declare", "propose", "op_id", "lỗi", "INVALID", "TOOL_")


def calls(*pairs, number=1):
    return AIMessage(
        "", tool_calls=[{"name": name, "args": args, "id": f"c{number}-{i}", "type": "tool_call"} for i, (name, args) in enumerate(pairs)]
    )


async def run(snap, model, message, history=(), thread="v26"):
    graph = build_graph(model, require_intent=True, require_final_plan=True)
    state = dict(snapshot=snap.model_dump(), messages=[*history, HumanMessage(message)])
    return await graph.ainvoke(state, {"configurable": {"thread_id": thread}})


def tool_results(st):
    return [(m.name, json.loads(m.content)) for m in st["messages"] if isinstance(m, ToolMessage)]


def test_paraphrased_quote_is_accepted_and_unrelated_quote_rejected():
    message = "Tôi luôn bận trưa thứ hai và tư, 11h45–13h15. Nhớ tránh giờ đó."
    item = dict(id="r", action="remember", start="11:45", end="13:15")
    ok = declare({"items": [{**item, "quote": "bận trưa thứ hai và thứ tư 11:45-13:15, nhớ tránh"}]}, message)
    assert ok["r"]["start"] == 705 and ok["r"]["end"] == 795
    with pytest.raises(ValueError):
        declare({"items": [{**item, "quote": "đi chợ mua rau cuối tuần với mẹ"}]}, message)


def test_duration_phrase_goes_through_the_duration_type():
    message = "Thêm Đọc tài liệu 1,5 tiếng"
    requests = declare({"items": [dict(id="a", quote="Đọc tài liệu 1,5 tiếng", action="add_task", duration="1,5 tiếng")]}, message)
    assert requests["a"]["duration"] == 90
    # The quote is no longer scanned for units: an undeclared duration constrains nothing.
    assert "duration" not in declare({"items": [dict(id="a", quote="Đọc tài liệu 1,5 tiếng", action="add_task")]}, message)["a"]


def test_list_line_check_is_a_hint_that_never_blocks_twice(snap):
    message = "Việc hôm nay:\n- Viết bài\n- Gọi khách"
    one = {"items": [dict(id="a", quote="Viết bài", action="add_task")]}
    review = TurnReview({}, True)
    ctx = Ctx(snap=snap, user_message=message)
    first = review.call(ctx, "declare_requests", one)
    assert first["error_code"] == "INVALID_ARGUMENT" and review.lines_checked
    assert review.call(ctx, "declare_requests", one)["ok"]
    # Paraphrased lines still count as covered.
    both = {"items": [dict(id="a", quote="viết bài", action="add_task"), dict(id="b", quote="gọi cho khách", action="add_task")]}
    assert set(declare(both, message)) == {"a", "b"}


def test_open_previous_turn_is_state_based():
    said = HumanMessage("Mai mình cần ôn chương 4 Giải tích lúc chín giờ.")
    now = HumanMessage("Buổi tối cơ.")
    assert open_request([said, AIMessage("Ý bạn là sáng hay tối?"), now]) == said.content
    pending = AIMessage("Mình đề xuất 9:00.\n\n[Kết quả: người dùng chưa duyệt các đề xuất của lượt này]")
    assert open_request([said, pending, now]) == said.content
    assert open_request([said, AIMessage("Đã xếp xong.\n\n[Kết quả: đã áp 1/1. Xếp]"), now]) == ""
    assert open_request([said, AIMessage("Mình đã thêm việc đó."), now]) == ""
    assert open_request([now]) == ""


async def test_follow_up_answer_carries_the_open_request_without_keywords(snap):
    history = [HumanMessage("Mai mình cần ôn chương 4 Giải tích lúc chín giờ."), AIMessage("Ý bạn là sáng hay tối?")]
    request = dict(id="a", quote="ôn chương 4 Giải tích lúc chín giờ", action="add_task", date=TOMORROW, start="21:00")
    model = ScriptedModel(
        [
            calls(("declare_requests", {"items": [request]}), ("propose_add_task", {"title": "Ôn chương 4 Giải tích"})),
            calls(("propose_schedule", {"task_id": "t4", "date": TOMORROW, "start": "21:00"}), number=2),
        ]
    )
    st = await run(snap, model, "Buổi tối cơ.", history)
    results = tool_results(st)
    assert results[0][1]["ok"], results
    # The tool redirects to the existing task; scheduling it still satisfies the declared "add" request.
    assert [o["type"] for o in st["ops"]] == ["schedule"] and st["ops"][0]["args"]["start"] == 1260
    assert len(model.seen) == 2  # the clean single draft closes the turn without a finalize_plan call


async def test_short_confirmation_still_remembers(snap):
    said = "Tối thứ 3 nào mình cũng bận học tiếng Anh từ 19h đến 21h"
    history = [HumanMessage(said), AIMessage("Bạn muốn mình nhớ luôn không?")]
    request = dict(id="m", quote=said, action="remember", start="19:00", end="21:00")
    rule = dict(text="Bận học tiếng Anh tối thứ 3", quote=said, rule_type="busy", days=["t3"], start="19:00", end="21:00")
    model = ScriptedModel([calls(("declare_requests", {"items": [request]}), ("propose_remember", rule))])
    st = await run(snap, model, "Ừ nhớ đi", history)
    assert [o["type"] for o in st["ops"]] == ["remember"], tool_results(st)
    assert last_user_text([*history, HumanMessage("Có")]) == said + " Có"


@pytest.mark.parametrize("code", sorted(DEFERRED_REASONS))
def test_deferred_reasons_render_from_codes(snap, code):
    ctx = Ctx(snap=snap.model_copy(update={"tasks": []}))
    assert run_tool(ctx, "finalize_plan", {"ready_ids": [], "deferred": [{"title": "Soạn slide", "reason": code}]})["ok"]
    assert ctx.follow_up.splitlines()[1].startswith("• Soạn slide: ")
    assert not any(term.lower() in ctx.follow_up.lower() for term in INTERNAL)


def test_free_text_reason_never_reaches_the_user(snap):
    ctx = Ctx(snap=snap.model_copy(update={"tasks": []}))
    leak = "Chưa tạo được đề xuất do lỗi ghi nhận yêu cầu, hệ thống chưa nhận diện được câu trích"
    assert run_tool(ctx, "finalize_plan", {"ready_ids": [], "deferred": [{"title": "Ôn bài", "reason": leak}]})["ok"]
    assert ctx.follow_up == "Chưa chốt:\n• Ôn bài: Cần thêm thông tin."


async def test_repeated_error_stops_with_a_plain_question(snap):
    bad = ("propose_schedule", {"task_id": "missing", "date": TOMORROW, "start": "09:00"})
    request = dict(id="a", quote="Xếp việc ôn bài", action="schedule")
    model = ScriptedModel([calls(("declare_requests", {"items": [request]})), *[calls(bad, number=n) for n in range(2, 6)]])
    st = await run(snap, model, "Xếp việc ôn bài sáng mai")
    assert st["stopped"] and not st["ops"]
    text = st["messages"][-1].content
    assert text == STOP_TEXT and "?" in text
    assert not any(term.lower() in text.lower() for term in INTERNAL)


def test_error_codes_come_from_the_tool_result(snap, monkeypatch):
    replies = iter(
        [
            {"error": "Cần xác nhận", "error_code": "NEED_CONFIRMATION"},
            {"error": "Trùng giờ với việc khác"},
            {"error": "Sai", "error_code": "INVALID_ARGUMENT", "retryable": False},
        ]
    )
    monkeypatch.setattr(intent, "run_tool", lambda ctx, name, args: next(replies))
    review = TurnReview({}, False)
    ctx = Ctx(snap=snap)
    first, second, third = (review.call(ctx, "get_tasks", {"query": str(i)}) for i in range(3))
    assert (first["error_code"], first["retryable"]) == ("NEED_CONFIRMATION", False)
    # Message wording is never mapped to a category.
    assert (second["error_code"], second["retryable"]) == ("TOOL_REJECTED", True)
    assert (third["error_code"], third["retryable"]) == ("INVALID_ARGUMENT", False)


def test_series_scope_does_not_block_a_rule_and_adding_may_end_as_scheduling(snap):
    message = "Mình đi gym tối thứ 2, 4, 6 từ 18h đến 19h30, nhớ né giờ đó ra nhé"
    review = TurnReview({}, True)
    ctx = Ctx(snap=snap, user_message=message)
    item = dict(id="g", quote=message, action="remember", scope="series", start="18:00", end="19:30")
    assert review.call(ctx, "declare_requests", {"items": [item]})["ok"]
    rule = dict(text="Đi gym tối thứ 2, 4, 6", quote=message, rule_type="busy", days=["t2", "t4", "t6"], start="18:00", end="19:30")
    assert review.call(ctx, "propose_remember", rule)["ok"]

    message = "Thêm việc gia hạn thẻ thư viện vào thứ 4 nữa nhé"
    review = TurnReview({}, True)
    ctx = Ctx(snap=snap, user_message=message)
    assert review.call(ctx, "declare_requests", {"items": [dict(id="t", quote=message, action="add_task", date="2026-11-25")]})["ok"]
    assert review.call(ctx, "propose_schedule", {"task_id": "t8", "date": "2026-11-25", "start": "09:00"})["ok"]
    assert review.links == {"op1": "t"}


async def test_turns_that_need_an_answer_still_go_back_to_the_model(snap):
    request = dict(id="a", quote="xếp gia hạn thẻ thư viện 9h sáng mai", action="schedule", date=TOMORROW, start="09:00")
    draft = ("propose_schedule", {"task_id": "t8", "date": TOMORROW, "start": "09:00"})
    model = ScriptedModel(
        [
            calls(("declare_requests", {"items": [request]}), ("get_day_brief", {"date": TOMORROW})),
            calls(draft, number=2),
            calls(("finalize_plan", {"ready_ids": ["op1"], "follow_up": "Mai bạn còn khá thoáng."}), number=3),
        ]
    )
    st = await run(snap, model, "xếp gia hạn thẻ thư viện 9h sáng mai, mai mình bận không")
    assert len(model.seen) == 3 and "Mai bạn còn khá thoáng." in st["messages"][-1].content


def test_prompt_and_tool_schemas_stay_small():
    size = len((static_prompt(10) + INTENT_POLICY).encode()) + len(json.dumps(bound_schemas(True), ensure_ascii=False).encode())
    assert size < 53_000
    final = next(s for s in bound_schemas(True) if s["function"]["name"] == "finalize_plan")["function"]["parameters"]
    assert final["properties"]["deferred"]["items"]["properties"]["reason"]["enum"] == list(DEFERRED_REASONS)
    assert "intent_id" in final["properties"]["deferred"]["items"]["properties"]
    assert "không nhắc" in INTENT_POLICY.lower() or "Không nhắc" in INTENT_POLICY
