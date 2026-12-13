"""v26: the request ledger checks structure only; users never see internal checks."""

import json

import pytest
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage

from app import intent
from app.graph import STOP_TEXT, affirmative, assistant_message, bound_schemas, build_graph, last_user_text, open_request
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


def asked(text, kind="confirm", options=(), **intent):
    """An assistant turn that asked the user about exactly one request (the record the browser sends back)."""
    return assistant_message(text, {"kind": kind, "intent": intent, "options": list(options), "op_ids": []})


def test_paraphrased_quote_is_accepted_and_unrelated_quote_rejected():
    message = "Tôi luôn bận trưa thứ hai và tư, 11h45–13h15. Nhớ tránh giờ đó."
    item = dict(id="r", action="remember", start="11:45", end="13:15")
    ok, _ = declare({"items": [{**item, "quote": "tôi luôn bận trưa thứ hai và thứ tư 11:45-13:15, nhớ tránh"}]}, message)
    assert ok["r"]["start"] == 705 and ok["r"]["end"] == 795
    with pytest.raises(ValueError):
        declare({"items": [{**item, "quote": "đi chợ mua rau cuối tuần với mẹ"}]}, message)


def test_duration_phrase_goes_through_the_duration_type():
    message = "Thêm Đọc tài liệu 1,5 tiếng"
    requests, _ = declare({"items": [dict(id="a", quote="Thêm Đọc tài liệu 1,5 tiếng", action="add_task", duration="1,5 tiếng")]}, message)
    assert requests["a"]["duration"] == 90
    # A duration numeral in the quote that no field accounts for is sent back to be declared.
    with pytest.raises(ValueError, match="duration"):
        declare({"items": [dict(id="a", quote="Thêm Đọc tài liệu 1,5 tiếng", action="add_task")]}, message)
    # A clock the item declared is not a duration.
    meeting = "Thêm họp nhóm 9h sáng mai"
    assert declare({"items": [dict(id="a", quote=meeting, action="add_task", start="09:00")]}, meeting)[0]["a"]["start"] == 540
    with pytest.raises(ValueError, match="start"):
        declare({"items": [dict(id="a", quote=meeting, action="add_task")]}, meeting)


def test_list_line_check_never_lets_an_identical_redeclaration_through(snap):
    message = "Việc hôm nay:\n- Viết bài\n- Gọi khách"
    one = {"items": [dict(id="a", quote="Viết bài hôm nay", action="add_task")]}
    review = TurnReview({}, True)
    ctx = Ctx(snap=snap, user_message=message)
    # Resending exactly the same incomplete declaration is checked again every time (G1): the line cannot vanish.
    for _ in range(2):
        assert review.call(ctx, "declare_requests", one)["error_code"] == "INVALID_ARGUMENT" and not review.requests
    assert review.call(ctx, "declare_requests", one)["error_code"] == "REPEATED_ERROR"
    # Paraphrased lines still count as covered.
    both = {"items": [dict(id="a", quote="viết bài hôm nay", action="add_task"), dict(id="b", quote="gọi cho khách", action="add_task")]}
    assert set(declare(both, message)[0]) == {"a", "b"}


def test_open_previous_turn_is_state_based():
    said = HumanMessage("Mai mình cần ôn chương 4 Giải tích lúc chín giờ.")
    now = HumanMessage("Buổi tối cơ.")
    choose = asked("Ý bạn là sáng hay tối?", "choose", ["sáng", "tối"], quote="ôn chương 4 Giải tích lúc chín giờ", action="add_task")
    assert open_request([said, choose, now]) == said.content
    # A question mark alone opens nothing: only a structured record does.
    assert open_request([said, AIMessage("Ý bạn là sáng hay tối?"), now]) == ""
    pending = AIMessage("Mình đề xuất 9:00.\n\n[Kết quả: người dùng chưa duyệt các đề xuất của lượt này]")
    assert open_request([said, pending, now]) == said.content
    assert open_request([said, AIMessage("Đã xếp xong.\n\n[Kết quả: đã áp 1/1. Xếp]"), now]) == ""
    assert open_request([said, AIMessage("Mình đã thêm việc đó."), now]) == ""
    assert open_request([now]) == ""


async def test_follow_up_answer_carries_the_open_request_without_keywords(snap):
    record = dict(quote="ôn chương 4 Giải tích lúc chín giờ", action="add_task", date=TOMORROW)
    history = [
        HumanMessage("Mai mình cần ôn chương 4 Giải tích lúc chín giờ."),
        asked("Ý bạn là sáng hay tối?", "choose", ["sáng", "tối"], **record),
    ]
    request = dict(id="a", quote="ôn chương 4 Giải tích lúc chín giờ", action="add_task", start="21:00")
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
    request = dict(quote=said, action="remember", rule_type="busy", days=["t3"], start="19:00", end="21:00")
    history = [HumanMessage(said), asked("Bạn muốn mình nhớ luôn không?", **request)]
    rule = dict(text="Bận học tiếng Anh tối thứ 3", quote=said, rule_type="busy", days=["t3"], start="19:00", end="21:00")
    model = ScriptedModel(
        [
            # The yes seeds the ledger with exactly the recorded request; a new declaration is refused.
            calls(("declare_requests", {"items": [{**request, "id": "x"}]}), ("propose_remember", rule)),
            calls(("finalize_plan", {"ready_ids": ["op1"]}), number=2),
        ]
    )
    st = await run(snap, model, "Ừ nhớ đi", history)
    assert [o["type"] for o in st["ops"]] == ["remember"], tool_results(st)
    assert tool_results(st)[0][1]["error_code"] == "CONFIRMED_REQUEST"
    assert last_user_text([*history, HumanMessage("Có")], memory=True) == said + " Có"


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
    item = dict(
        id="g", quote=message, action="remember", scope="series", rule_type="busy", days=["t2", "t4", "t6"], start="18:00", end="19:30"
    )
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
    # v26 + structural ledger (other, append-only, confirm record, rule fields): 52_816 -> 54_775 bytes.
    assert size < 55_000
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
    request = dict(id="m", quote="không làm việc sau 22h", action="remember", rule_type="no_after", end="22:00")
    rule = dict(text="Không làm việc sau 22h", quote="không làm việc sau 22h", rule_type="no_after", end="22:00")
    record = {k: v for k, v in request.items() if k != "id"}
    model = ScriptedModel(
        [
            calls(("declare_requests", {"items": [request]}), ("propose_remember", rule)),
            calls(("propose_remember", {**rule, "intent_id": "m"}), number=2),
            AIMessage("Vâng, mình không ghi nhớ."),
        ]
    )
    st = await run(snap, model, reply, [HumanMessage(said), asked(question, **record)])
    assert not st["ops"], tool_results(st)
    # Even without the ledger, the remember tool and the guard only see the current reply.
    history = [HumanMessage(said), asked(question, **record), HumanMessage(reply)]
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
    record = dict(quote="không làm việc sau 22h", action="remember", rule_type="no_after", end="22:00")
    rule = dict(text="Không làm việc sau 22h", quote="không làm việc sau 22h", rule_type="no_after", end="22:00")
    model = ScriptedModel(
        [
            calls(("propose_remember", rule)),
            calls(("finalize_plan", {"ready_ids": ["op1"]}), number=2),
        ]
    )
    st = await run(snap, model, "Có", [HumanMessage(said), asked(question, **record)])
    assert [o["type"] for o in st["ops"]] == ["remember"], tool_results(st)
    assert len(model.seen) == 2  # memory is never auto-finished


def test_filler_quote_cannot_pass():
    message = "Mai mình cần ôn chương 4 Giải tích lúc chín giờ nhé"
    with pytest.raises(ValueError):
        declare({"items": [dict(id="a", quote="mai mình lúc giờ nhé", action="add_task")]}, message)
    assert declare({"items": [dict(id="a", quote="cần ôn chương 4 giải tích lúc chín giờ", action="add_task")]}, message)


async def test_simple_turn_finishes_only_plain_single_requests(snap):
    message = "Xếp gia hạn thẻ thư viện 9h sáng mai"
    request = dict(id="a", quote=message, action="schedule", date=TOMORROW, start="09:00")
    draft = ("propose_schedule", {"task_id": "t8", "date": TOMORROW, "start": "09:00"})
    model = ScriptedModel([calls(("declare_requests", {"items": [request]}), draft)])
    st = await run(snap, model, message)
    assert len(model.seen) == 1 and [o["type"] for o in st["ops"]] == ["schedule"]

    # A carried turn (previous turn still open) goes back to the model.
    ask = asked("Bạn muốn xếp lúc nào?", "choose", quote="Xếp gia hạn thẻ thư viện", action="schedule", target_id="t8")
    history = [HumanMessage("Xếp gia hạn thẻ thư viện giúp mình"), ask]
    model = ScriptedModel(
        [
            calls(("declare_requests", {"items": [{**request, "quote": "gia hạn thẻ thư viện 9h sáng mai"}]}), draft),
            calls(("finalize_plan", {"ready_ids": ["op1"]}), number=2),
        ]
    )
    st = await run(snap, model, "9h sáng mai", history, thread="carried")
    assert len(model.seen) == 2 and len(st["ops"]) == 1

    # A message listing several lines: the second line must be declared (here: not done this turn) and is shown.
    listed = "Xếp giúp mình:\n- gia hạn thẻ thư viện 9h sáng mai\n- còn lại để sau"
    line = {**request, "quote": "gia hạn thẻ thư viện 9h sáng mai"}
    model = ScriptedModel(
        [
            calls(("declare_requests", {"items": [line]})),
            calls(("declare_requests", {"items": [line], "other": [{"quote": "còn lại để sau", "kind": "not_doing"}]}), draft, number=2),
            calls(("finalize_plan", {"ready_ids": ["op1"]}), number=3),
        ]
    )
    st = await run(snap, model, listed, thread="listed")
    assert tool_results(st)[0][1]["error_code"] == "INVALID_ARGUMENT"
    assert len(model.seen) == 3 and len(st["ops"]) == 1
    assert "• còn lại để sau: Chưa làm ở lượt này." in st["messages"][-1].content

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

    # Auto-finish negatives: a question without "?", a second prose request, or a declared question/not-done part.
    for text, other in (
        ("Xếp gia hạn thẻ thư viện 9h sáng mai, mai mình bận không", []),
        ("Xếp gia hạn thẻ thư viện lúc 9h sáng mai, gọi mẹ", []),
        ("Xếp gia hạn thẻ thư viện 9h sáng mai, mai mình bận không", [{"quote": "mai mình bận không", "kind": "question"}]),
        ("Xếp gia hạn thẻ thư viện 9h sáng mai, gọi mẹ để sau", [{"quote": "gọi mẹ để sau", "kind": "not_doing"}]),
    ):
        declared = {"items": [{**request, "quote": "Xếp gia hạn thẻ thư viện 9h sáng mai"}], "other": other}
        model = ScriptedModel([calls(("declare_requests", declared), draft), AIMessage("")])
        await run(snap, model, text, thread="negative")
        assert len(model.seen) >= 2, text  # the code never closed the turn by itself


def test_declare_schema_keeps_short_hints():
    props = intent.schema()["function"]["parameters"]["properties"]["items"]["items"]["properties"]
    for key in ("date", "through", "start", "end", "needs_time", "scope", "target_id", "duration"):
        assert props[key].get("description"), key


async def test_simple_turn_regression_audit(snap):
    """Đường tự chốt chỉ mở khi lời khai phủ hết câu, một bản nháp sạch, không chọn giữa việc trùng tên.

    Mỗi ca: mô hình khai báo thiếu hoặc bản nháp cần nói rõ → mã không tự đóng lượt (mô hình được gọi lại)."""
    request = dict(id="a", quote="Xếp gia hạn thẻ thư viện 9h sáng mai", action="schedule", date=TOMORROW, start="09:00")
    draft = ("propose_schedule", {"task_id": "t8", "date": TOMORROW, "start": "09:00"})

    async def reopened(message, declared, step=draft, snapshot=snap, thread="audit"):
        """Lớp nào giữ lượt mở: 'ledger' (lời khai thiếu bị trả lại) hay 'no_auto_finish' (nháp hợp lệ nhưng không tự chốt)."""
        model = ScriptedModel([calls(("declare_requests", declared), step), AIMessage("")])
        st = await run(snapshot, model, message, thread=thread)
        assert len(model.seen) >= 2, message  # mã không tự đóng lượt
        results = dict(tool_results(st))
        if results["declare_requests"].get("error_code"):
            return "ledger"
        assert results[step[0]].get("ok"), (message, results)
        return "no_auto_finish"

    cases = {
        # hai yêu cầu, mô hình chỉ khai một
        "multi": "Xếp gia hạn thẻ thư viện 9h sáng mai và thêm việc mua quà sinh nhật",
        # phủ định chưa được khai
        "negation": "Xếp gia hạn thẻ thư viện 9h sáng mai, đừng đặt nhắc nhở",
        # ràng buộc thời gian chưa được khai
        "constraint": "Xếp gia hạn thẻ thư viện 9h sáng mai, nhớ xong trước 10h30",
        # thêm việc và ghi nhớ cùng lúc, chỉ khai việc
        "add_and_remember": "Xếp gia hạn thẻ thư viện 9h sáng mai, từ giờ đừng xếp việc sau 22h",
    }
    layers = {name: await reopened(message, {"items": [request]}, thread=name) for name, message in cases.items()}
    assert set(layers.values()) <= {"ledger", "no_auto_finish"}, layers
    # Khai đủ (phần còn lại vào other) thì nháp hợp lệ, và other không rỗng nên vẫn không tự chốt.
    rest = {"negation": ("đừng đặt nhắc nhở", "context"), "add_and_remember": ("từ giờ đừng xếp việc sau 22h", "not_doing")}
    for name, (quote, kind) in rest.items():
        declared = {"items": [request], "other": [{"quote": quote, "kind": kind}]}
        assert await reopened(cases[name], declared, thread=f"{name}-full") == "no_auto_finish", name

    # Việc trùng tên: bản nháp mang peer_ids/evidence không bao giờ tự chốt, kể cả khi lời khai phủ hết câu.
    twin = snap.model_copy(deep=True)
    base = next(t for t in twin.tasks if t.id == "t8")
    twin.tasks.append(base.model_copy(update={"id": "t8b", "duration": base.duration + 15}))
    message = f"Xếp gia hạn thẻ thư viện {base.duration} phút vào 9h sáng mai"
    pick = (
        "propose_schedule",
        {
            "task_id": "t8",
            "date": TOMORROW,
            "start": "09:00",
            "evidence": {"quote": f"gia hạn thẻ thư viện {base.duration} phút", "duration": base.duration},
        },
    )
    assert await reopened(message, {"items": [{**request, "quote": message}]}, step=pick, snapshot=twin, thread="twin") == "no_auto_finish"

    # Điều chỉnh kế hoạch cũ (nối vào thẻ chưa duyệt): lượt nối tiếp luôn để mô hình chốt.
    note = "[Kết quả: người dùng chưa duyệt 3: 3.op1: Xếp “Gia hạn thẻ thư viện”]"
    pending = assistant_message(f"Mình đề xuất:\n• Xếp “Gia hạn thẻ thư viện” 9:00 {note}")
    model = ScriptedModel(
        [
            calls(("declare_requests", {"items": [{**request, "quote": "đổi sang 9h sáng mai"}]}), draft),
            calls(("finalize_plan", {"ready_ids": ["op1"]}), number=2),
        ]
    )
    st = await run(snap, model, "đổi sang 9h sáng mai", [HumanMessage("Xếp gia hạn thẻ thư viện chiều mai"), pending], thread="adjust")
    assert len(model.seen) == 2 and len(st["ops"]) == 1, tool_results(st)

    # Đối chứng: câu một yêu cầu, khai đủ, bản nháp sạch → vẫn tự chốt sau một lần gọi mô hình.
    model = ScriptedModel([calls(("declare_requests", {"items": [request]}), draft)])
    st = await run(snap, model, "Xếp gia hạn thẻ thư viện 9h sáng mai", thread="control")
    assert len(model.seen) == 1 and len(st["ops"]) == 1
