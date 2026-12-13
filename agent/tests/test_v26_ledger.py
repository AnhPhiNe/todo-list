"""v26: the request ledger checks structure only; users never see internal checks."""

import json

import pytest
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage

from app import intent
from app.graph import STOP_TEXT, affirmative, bound_schemas, build_graph, last_user_text, open_request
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
    assert first["error_code"] == "INVALID_ARGUMENT" and review.lines_hint
    # Only resending the same declaration is accepted; a different incomplete one is checked again.
    other = {"items": [dict(id="a", quote="Viết bài hôm nay", action="add_task")]}
    assert review.call(ctx, "declare_requests", other)["error_code"] == "INVALID_ARGUMENT"
    assert review.call(ctx, "declare_requests", other)["ok"]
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
            calls(("finalize_plan", {"ready_ids": ["op1"]}), number=3),
        ]
    )
    st = await run(snap, model, "Buổi tối cơ.", history)
    results = tool_results(st)
    assert results[0][1]["ok"], results
    assert results[1][1]["error_code"] == "DUPLICATE" and results[1][1]["existing"]["id"] == "t4"
    # The tool redirected the add to the existing inbox task; scheduling exactly that task satisfies the request.
    assert [o["type"] for o in st["ops"]] == ["schedule"] and st["ops"][0]["args"]["start"] == 1260
    assert st["adopted"] == {"a": ["t4"]}
    assert len(model.seen) == 3  # a carried turn is always closed by the model


async def test_short_confirmation_still_remembers(snap):
    said = "Tối thứ 3 nào mình cũng bận học tiếng Anh từ 19h đến 21h"
    history = [HumanMessage(said), AIMessage("Bạn muốn mình nhớ luôn không?")]
    request = dict(id="m", quote=said, action="remember", start="19:00", end="21:00")
    rule = dict(text="Bận học tiếng Anh tối thứ 3", quote=said, rule_type="busy", days=["t3"], start="19:00", end="21:00")
    model = ScriptedModel(
        [
            calls(("declare_requests", {"items": [request]}), ("propose_remember", rule)),
            calls(("finalize_plan", {"ready_ids": ["op1"]}), number=2),
        ]
    )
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
    schedule = {"task_id": "t8", "date": "2026-11-25", "start": "09:00"}
    # Without the tool's redirect an add request cannot be met by scheduling an existing task.
    assert review.call(ctx, "propose_schedule", schedule)["error_code"] == "INTENT_MISMATCH"
    redirected = review.call(ctx, "propose_add_task", {"title": "Gia hạn thẻ thư viện", "date": "2026-11-25"})
    assert redirected["error_code"] == "DUPLICATE" and review.adopted == {"t": ["t8"]}
    assert review.call(ctx, "propose_schedule", schedule)["ok"]
    assert list(review.links.values()) == ["t"]


def test_new_copy_follows_the_declared_action_not_the_wording(snap):
    """duplicate_ok và "danh sách thiếu" dựa vào hành động đã khai báo trong sổ yêu cầu, không dò chữ "thêm/tạo/mới"."""
    copy = {"title": "Gia hạn thẻ thư viện", "date": "2026-11-25", "duplicate_ok": True}
    for action, ok in (("add_task", True), ("plan", False)):
        message = "Gia hạn thẻ thư viện thứ 4 nữa nhé"  # không có chữ nào trong danh sách cũ
        review = TurnReview({}, True)
        ctx = Ctx(snap=snap, user_message=message)
        assert review.call(ctx, "declare_requests", {"items": [dict(id="t", quote=message, action=action)]})["ok"]
        result = review.call(ctx, "propose_add_task", copy)
        assert bool(result.get("ok")) == ok, result
        assert ok or result["error_code"] == "NEED_CONFIRMATION"
    # không có sổ yêu cầu: mô hình tự đặt duplicate_ok, thẻ ghi rõ "Thêm"
    assert run_tool(Ctx(snap=snap, user_message="Gia hạn thẻ thư viện thứ 4"), "propose_add_task", copy)["ok"]
    # ảnh chụp thiếu việc: chỉ thêm khi đã khai báo add_task hoặc duplicate_ok, không thì hỏi lại
    partial = snap.model_copy(update={"omitted": {"tasks": 3}})
    fresh = {"title": "Đọc sách", "date": "2026-11-25"}
    assert run_tool(Ctx(snap=partial, user_message="Thêm đọc sách thứ 4"), "propose_add_task", fresh)["error_code"] == "NEED_CONFIRMATION"
    assert run_tool(Ctx(snap=partial, declared_action="add_task"), "propose_add_task", fresh)["ok"]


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


def with_task(snap, **fields):
    task = snap.tasks[0].model_copy(update=fields)
    return snap.model_copy(update={"tasks": [*snap.tasks, task]})


async def test_schedule_request_cannot_become_a_new_task(snap):
    message = "Xếp ôn thi giải tích lúc 9h sáng mai"
    request = dict(id="a", quote=message, action="schedule", date=TOMORROW, start="09:00")
    model = ScriptedModel(
        [
            calls(("declare_requests", {"items": [request]}), ("get_tasks", {"query": "giải tích"})),
            calls(("propose_add_task", {"title": "Ôn thi giải tích", "date": TOMORROW, "start": "09:00"}), number=2),
            AIMessage("Bạn muốn xếp việc Ôn chương 4 Giải tích có sẵn phải không?"),
        ]
    )
    st = await run(snap, model, message)
    assert tool_results(st)[-1][1]["error_code"] == "INTENT_MISMATCH"
    assert not st["ops"]


async def test_add_request_cannot_move_a_scheduled_task(snap):
    snap = with_task(snap, id="hop", title="Họp nhóm", status="scheduled", date="2026-11-25", start=540, duration=60)
    message = "Thêm một buổi họp nhóm lúc 9h sáng mai"
    request = dict(id="a", quote=message, action="add_task", date=TOMORROW, start="09:00")
    model = ScriptedModel(
        [
            calls(
                ("declare_requests", {"items": [request]}), ("propose_add_task", {"title": "Họp nhóm", "date": TOMORROW, "start": "09:00"})
            ),
            calls(("propose_move", {"task_id": "hop", "date": TOMORROW, "start": "09:00"}), number=2),
            AIMessage("Bạn muốn thêm buổi họp mới hay dời buổi thứ 4?"),
        ]
    )
    st = await run(snap, model, message)
    results = tool_results(st)
    assert results[1][1]["error_code"] == "DUPLICATE" and results[1][1]["existing"]["id"] == "hop"
    assert results[2][1]["error_code"] == "INTENT_MISMATCH"
    assert not st["ops"]


@pytest.mark.parametrize("reply", ["Thôi khỏi", "Không", "Không cần đâu", "Khỏi, cảm ơn", "Đừng", "Để sau"])
@pytest.mark.parametrize("pending", [False, True])
async def test_refusing_a_memory_never_reaches_the_card(snap, reply, pending):
    said = "Mình không làm việc sau 22h đâu, xếp ôn chương 4 tối mai giúp mình"
    question = "Mình đề xuất ôn lúc 20:00. Bạn có muốn mình nhớ luôn là không làm việc sau 22h không?"
    if pending:
        question += "\n\n[Kết quả: người dùng chưa duyệt các đề xuất của lượt này]"
    request = dict(id="m", quote="không làm việc sau 22h", action="remember", end="22:00")
    rule = dict(text="Không làm việc sau 22h", quote="không làm việc sau 22h", rule_type="no_after", end="22:00")
    model = ScriptedModel(
        [
            calls(("declare_requests", {"items": [request]}), ("propose_remember", rule)),
            calls(("propose_remember", {**rule, "intent_id": "m"}), number=2),
            AIMessage("Vâng, mình không ghi nhớ."),
        ]
    )
    st = await run(snap, model, reply, [HumanMessage(said), AIMessage(question)])
    assert not st["ops"], tool_results(st)
    # Even without the ledger, the remember tool and the guard only see the current reply.
    history = [HumanMessage(said), AIMessage(question), HumanMessage(reply)]
    review = TurnReview({}, False)
    review.memory_message = last_user_text(history, memory=True)
    ctx = Ctx(snap=snap, user_message=last_user_text(history))
    assert "error" in review.call(ctx, "propose_remember", rule)
    assert not affirmative(reply)


@pytest.mark.parametrize("reply", ["Có", "Ừ nhớ đi", "Ok nhé", "Đồng ý", "Có, nhớ luôn nhé", "ừ"])
def test_affirmative_replies(reply):
    assert affirmative(reply)


@pytest.mark.parametrize("pending", [False, True])
async def test_affirmative_yes_still_remembers_from_the_question(snap, pending):
    said = "Mình không làm việc sau 22h đâu, xếp ôn chương 4 tối mai giúp mình"
    question = "Bạn có muốn mình nhớ luôn là không làm việc sau 22h không?"
    if pending:
        question = "Mình đề xuất ôn lúc 20:00. " + question + "\n\n[Kết quả: người dùng chưa duyệt các đề xuất của lượt này]"
    request = dict(id="m", quote="không làm việc sau 22h", action="remember", end="22:00")
    rule = dict(text="Không làm việc sau 22h", quote="không làm việc sau 22h", rule_type="no_after", end="22:00")
    model = ScriptedModel(
        [
            calls(("declare_requests", {"items": [request]}), ("propose_remember", rule)),
            calls(("finalize_plan", {"ready_ids": ["op1"]}), number=2),
        ]
    )
    st = await run(snap, model, "Có", [HumanMessage(said), AIMessage(question)])
    assert [o["type"] for o in st["ops"]] == ["remember"], tool_results(st)
    assert len(model.seen) == 2  # memory is never auto-finished


def test_filler_quote_cannot_pass():
    message = "Mai mình cần ôn chương 4 Giải tích lúc chín giờ nhé"
    with pytest.raises(ValueError):
        declare({"items": [dict(id="a", quote="mai mình lúc giờ nhé", action="add_task")]}, message)
    assert declare({"items": [dict(id="a", quote="ôn chương 4 giải tích", action="add_task")]}, message)


async def test_simple_turn_finishes_only_plain_single_requests(snap):
    message = "Xếp gia hạn thẻ thư viện 9h sáng mai"
    request = dict(id="a", quote=message, action="schedule", date=TOMORROW, start="09:00")
    draft = ("propose_schedule", {"task_id": "t8", "date": TOMORROW, "start": "09:00"})
    model = ScriptedModel([calls(("declare_requests", {"items": [request]}), draft)])
    st = await run(snap, model, message)
    assert len(model.seen) == 1 and [o["type"] for o in st["ops"]] == ["schedule"]

    # A carried turn (previous turn still open) goes back to the model.
    history = [HumanMessage("Xếp gia hạn thẻ thư viện giúp mình"), AIMessage("Bạn muốn xếp lúc nào?")]
    model = ScriptedModel(
        [
            calls(("declare_requests", {"items": [{**request, "quote": "gia hạn thẻ thư viện 9h sáng mai"}]}), draft),
            calls(("finalize_plan", {"ready_ids": ["op1"]}), number=2),
        ]
    )
    st = await run(snap, model, "9h sáng mai", history, thread="carried")
    assert len(model.seen) == 2 and len(st["ops"]) == 1

    # A message listing several lines goes back to the model.
    listed = "Xếp giúp mình:\n- gia hạn thẻ thư viện 9h sáng mai\n- còn lại để sau"
    model = ScriptedModel(
        [
            calls(("declare_requests", {"items": [{**request, "quote": "gia hạn thẻ thư viện 9h sáng mai"}]})),
            calls(("declare_requests", {"items": [{**request, "quote": "gia hạn thẻ thư viện 9h sáng mai"}]}), draft, number=2),
            calls(("finalize_plan", {"ready_ids": ["op1"]}), number=3),
        ]
    )
    st = await run(snap, model, listed, thread="listed")
    assert len(model.seen) == 3 and len(st["ops"]) == 1

    # A draft whose type differs from the declared action (adopted existing task) goes back to the model.
    add = dict(id="a", quote="Thêm gia hạn thẻ thư viện 9h sáng mai", action="add_task", date=TOMORROW, start="09:00")
    model = ScriptedModel(
        [
            calls(("declare_requests", {"items": [add]}), ("propose_add_task", {"title": "Gia hạn thẻ thư viện", "date": TOMORROW})),
            calls(draft, number=2),
            calls(("finalize_plan", {"ready_ids": ["op1"]}), number=3),
        ]
    )
    st = await run(snap, model, "Thêm gia hạn thẻ thư viện 9h sáng mai", thread="adopted")
    assert len(model.seen) == 3 and [o["type"] for o in st["ops"]] == ["schedule"]


def test_declare_schema_keeps_short_hints():
    props = intent.schema()["function"]["parameters"]["properties"]["items"]["items"]["properties"]
    for key in ("date", "through", "start", "end", "needs_time", "scope", "target_id", "duration"):
        assert props[key].get("description"), key
