"""Invariants 4 and 5, enforced by structure only.

4. Every requested change reaches a card or is named as not settled: list lines, prose and re-declarations cannot drop one.
5. A short yes binds only to the one action the previous assistant turn recorded as awaiting confirmation.
"""

import json

import pytest
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage

from app.graph import STOP_TEXT, assistant_message, binding, build_graph, final_text, last_user_text, pending_cards
from app.intent import TurnReview, declare, mismatch
from app.llm import ScriptedModel
from app.schemas import ChatRequest, Op
from app.tools import Ctx, run_tool

T = "2026-11-23"
LIST = "Mai giúp mình:\n- Xếp gia hạn thẻ thư viện 9h sáng\n- Gửi email cho thầy hướng dẫn 10h"
PROSE = "Xếp gia hạn thẻ thư viện 9h sáng mai và gửi email cho thầy hướng dẫn lúc 10h sáng mai"
LIBRARY = dict(id="a", quote="Xếp gia hạn thẻ thư viện 9h sáng mai", action="schedule", target_id="t8", date=T, start="09:00")
EMAIL = dict(id="b", quote="gửi email cho thầy hướng dẫn lúc 10h sáng mai", action="schedule", target_id="t2", date=T, start="10:00")
SAID = "Mình không làm việc sau 22h đâu, xếp ôn chương 4 tối mai giúp mình"
RULE = dict(text="Không làm việc sau 22h", quote="không làm việc sau 22h", rule_type="no_after", end="22:00")
REMEMBER = dict(quote="không làm việc sau 22h", action="remember", rule_type="no_after", end="22:00")
REVIEW = dict(quote="xếp ôn chương 4 tối mai", action="schedule", target_id="t4", date=T, start="20:00")
PENDING = "\n\n[Kết quả: người dùng chưa duyệt các đề xuất của lượt này]"
N = [0]


def calls(*pairs):
    N[0] += 1
    return AIMessage("", tool_calls=[{"name": n, "args": a, "id": f"k{N[0]}-{i}", "type": "tool_call"} for i, (n, a) in enumerate(pairs)])


def asked(text, kind="confirm", options=(), **intent):
    return assistant_message(text, {"kind": kind, "intent": intent, "options": list(options), "op_ids": []})


async def run(snap, model, message, history=(), max_steps=10):
    graph = build_graph(model, max_steps=max_steps, require_intent=True, require_final_plan=True)
    N[0] += 1
    state = dict(snapshot=snap.model_dump(), messages=[*history, HumanMessage(message)])
    return await graph.ainvoke(state, {"configurable": {"thread_id": f"v27-{N[0]}"}})


def results(st):
    return [(m.name, json.loads(m.content)) for m in st["messages"] if isinstance(m, ToolMessage)]


def codes(st):
    return [r.get("error_code") for _, r in results(st)]


def schedule(task, start, **extra):
    return ("propose_schedule", {"task_id": task, "date": T, "start": start, **extra})


# ------------------------------------------------------------------ invariant 4: the ledger catches omitted requests


async def test_g1_identical_redeclaration_never_drops_a_list_line(snap):
    line = {**LIBRARY, "quote": "Xếp gia hạn thẻ thư viện 9h sáng"}
    model = ScriptedModel([calls(("declare_requests", {"items": [line]})) for _ in range(3)])
    st = await run(snap, model, LIST)
    assert codes(st) == ["INVALID_ARGUMENT", "INVALID_ARGUMENT", "REPEATED_ERROR"]
    assert not st["ops"] and final_text(st["messages"]) == STOP_TEXT
    # Declaring the forgotten line too is the only way through.
    email = {**EMAIL, "quote": "Gửi email cho thầy hướng dẫn 10h"}
    model = ScriptedModel(
        [
            calls(("declare_requests", {"items": [line]})),
            calls(
                ("declare_requests", {"items": [line, email]}),
                schedule("t8", "09:00", intent_id="a"),
                schedule("t2", "10:00", intent_id="b"),
            ),
            calls(("finalize_plan", {"ready_ids": ["op1", "op2"]})),
        ]
    )
    st = await run(snap, model, LIST)
    assert [o["args"]["task_id"] for o in st["ops"]] == ["t8", "t2"]


def test_g2_one_single_item_cannot_collect_several_lines():
    with pytest.raises(ValueError, match="gom 2 dòng"):
        declare({"items": [{**LIBRARY, "quote": LIST}]}, LIST)
    # A group request may cover several lines it quotes.
    plan = dict(id="p", quote=LIST, action="plan", date=T)
    assert declare({"items": [plan]}, LIST)[0]["p"]["scope"] == "group"


def test_g3_group_scope_no_longer_disables_the_line_check():
    group = dict(id="p", quote="Xếp gia hạn thẻ thư viện 9h sáng", action="plan", date=T)
    with pytest.raises(ValueError):
        declare({"items": [group]}, LIST)
    # A list line can never hide in context; not doing it must be said.
    hidden = {"quote": "Gửi email cho thầy hướng dẫn", "kind": "context"}
    with pytest.raises(ValueError, match="context"):
        declare({"items": [{**LIBRARY, "quote": "Xếp gia hạn thẻ thư viện 9h sáng"}], "other": [hidden]}, LIST)


async def test_g4_prose_with_two_requests_needs_both(snap):
    model = ScriptedModel([calls(("declare_requests", {"items": [LIBRARY]}), schedule("t8", "09:00"))])
    st = await run(snap, model, PROSE)
    assert codes(st)[:2] == ["INVALID_ARGUMENT", "MISSING_INTENT"] and not st["ops"]
    assert "gui email" in results(st)[0][1]["error"]


def test_g5_redeclaration_is_append_only(snap):
    message = "Xếp gia hạn thẻ thư viện 9h sáng mai, gọi mẹ"
    review = TurnReview({}, True)
    ctx = Ctx(snap=snap, user_message=message)
    first = review.call(ctx, "declare_requests", {"items": [LIBRARY]})
    # Below the blocking threshold the unclaimed words are still reported, so a short request can be appended.
    assert first["ok"] and first["unclaimed"] == "goi me"
    email = dict(id="b", quote="gọi mẹ", action="add_task")
    assert review.call(ctx, "declare_requests", {"items": [email]})["ids"] == ["a", "b"]
    changed = review.call(ctx, "declare_requests", {"items": [{**LIBRARY, "start": "10:00"}]})
    assert changed["error_code"] == "INVALID_ARGUMENT" and "không đổi" in changed["error"]
    assert review.call(ctx, "declare_requests", {"items": [LIBRARY, email]})["ok"]


async def test_g6_repeated_error_keeps_good_drafts_and_names_the_failing_request(snap):
    bad = schedule("nope", "10:00", intent_id="b")
    model = ScriptedModel(
        [
            calls(("declare_requests", {"items": [LIBRARY, EMAIL]}), schedule("t8", "09:00", intent_id="a")),
            calls(bad),
            calls(bad),
            calls(bad),
        ]
    )
    st = await run(snap, model, PROSE)
    assert st["stopped"] and [o["args"]["task_id"] for o in st["ops"]] == ["t8"]
    text = final_text(st["messages"])
    assert "Chưa chốt:" in text and EMAIL["quote"] in text and text.rstrip().endswith("?")


async def test_g7_failed_last_step_never_shows_the_previous_answer(snap):
    question = "Xếp gia hạn thẻ thư viện 9h sáng mai được không?"
    history = [HumanMessage("Hôm nay mình có gì?"), AIMessage("Hôm nay bạn còn 4 việc đã xếp.")]
    item = {**LIBRARY, "quote": question}
    model = ScriptedModel(
        [calls(("declare_requests", {"items": [item]}), ("get_tasks", {"query": "thẻ"})), calls(("finalize_plan", {"ready_ids": []}))]
    )
    st = await run(snap, model, question, history, max_steps=2)
    text = final_text(st["messages"])
    assert text != "Hôm nay bạn còn 4 việc đã xếp." and question in text and "Chưa chốt:" in text
    assert final_text([*history, HumanMessage("x")]) == ""


async def test_g8_withdraw_names_ids_and_a_reason(snap):
    previous = "Mai xếp gia hạn thẻ thư viện 9h và gửi email cho thầy hướng dẫn 10h"
    items = "7.op1: Xếp “Gia hạn thẻ thư viện” | 7.op2: Xếp “Gửi email”"
    card = f"Mình đã soạn 2 đề xuất.\n\n[Kết quả: người dùng chưa duyệt các đề xuất của lượt này: {items}]"
    history = [HumanMessage(previous), AIMessage(card)]
    assert pending_cards([*history, HumanMessage("x")]) == {"7.op1": "Xếp “Gia hạn thẻ thư viện”", "7.op2": "Xếp “Gửi email”"}
    message = "Thôi bỏ gia hạn thẻ thư viện"
    item = dict(id="a", quote=message, action="schedule", target_id="t8")
    model = ScriptedModel(
        [
            calls(("withdraw_pending", {}), ("withdraw_pending", {"pending_ids": ["7.op1"]}), ("declare_requests", {"items": [item]})),
            calls(("withdraw_pending", {"pending_ids": ["7.op1"], "reason": "người dùng bỏ việc này"})),
            calls(
                (
                    "finalize_plan",
                    {"ready_ids": [], "deferred": [{"title": "Gia hạn thẻ thư viện", "reason": "user_choice", "intent_id": "a"}]},
                )
            ),
        ]
    )
    st = await run(snap, model, message, history)
    assert codes(st)[:2] == ["INVALID_ARGUMENT", "INVALID_ARGUMENT"]
    assert st["withdrawn_ids"] == ["7.op1"]
    text = final_text(st["messages"])
    assert "Bản nháp đã rút:" in text and "• Xếp “Gia hạn thẻ thư viện”: người dùng bỏ việc này" in text and "Gửi email" not in text


def test_duration_and_rule_fields_are_compared_structurally(snap):
    item = dict(id="m", quote="không làm việc sau 22h", action="remember", rule_type="no_after", end=1320, scope="single")

    def op(**args):
        return Op(id="op1", type="remember", args=args, preview="x")

    assert mismatch(item, op(rule={"type": "no_after", "end": 1320})) is None
    assert mismatch(item, op(rule={"type": "no_before", "end": 1320}))
    assert mismatch(item, op(rule={"type": "no_after", "end": 1320, "days": ["t2"]}))  # days the user never declared
    assert mismatch(item, op(rule={"type": "no_after", "end": 1320}, valid_until="2026-11-29"))  # not a temporary memory
    temporary = {**item, "temporary": True}
    assert mismatch(temporary, op(rule={"type": "no_after", "end": 1320}))
    assert mismatch(temporary, op(rule={"type": "no_after", "end": 1320}, valid_until="2026-11-29")) is None
    assert mismatch({**item, "rule_type": None}, op(rule={"type": "no_after", "end": 1320}))
    move = dict(id="d", quote="dời họp", action="move", source_date="2026-11-24", source_start=540, scope="single")
    moved = Op(id="op1", type="move", args={"task_id": "x", "original_date": "2026-11-26", "original_start": 540, "date": T}, preview="x")
    assert "source_date" in mismatch(move, moved)


# ------------------------------------------------------------------ auto-finish only covers the whole message


async def test_q1_question_without_mark_goes_back_to_the_model(snap):
    message = "xếp gia hạn thẻ thư viện 9h sáng mai, mai mình bận không"
    item = {**LIBRARY, "quote": "xếp gia hạn thẻ thư viện 9h sáng mai"}
    # (a) the question is not declared: the quote does not cover the message, so the model closes the turn.
    model = ScriptedModel(
        [calls(("declare_requests", {"items": [item]}), schedule("t8", "09:00")), calls(("finalize_plan", {"ready_ids": ["op1"]}))]
    )
    st = await run(snap, model, message)
    assert len(model.seen) == 2 and len(st["ops"]) == 1
    # (b) declared as a question: finalize needs the answer.
    asking = {"items": [item], "other": [{"quote": "mai mình bận không", "kind": "question"}]}
    model = ScriptedModel(
        [
            calls(("declare_requests", asking), schedule("t8", "09:00")),
            calls(("finalize_plan", {"ready_ids": ["op1"]})),
            calls(("finalize_plan", {"ready_ids": ["op1"], "follow_up": "Mai bạn còn trống buổi chiều."})),
        ]
    )
    st = await run(snap, model, message)
    assert codes(st)[-2:] == ["ANSWER_NEEDED", None] and "Mai bạn còn trống buổi chiều." in final_text(st["messages"])


async def test_q1b_one_of_two_prose_requests_is_never_auto_finished(snap):
    message = "Xếp gia hạn thẻ thư viện lúc 9h sáng mai, gọi mẹ"
    model = ScriptedModel([calls(("declare_requests", {"items": [LIBRARY]}), schedule("t8", "09:00")), AIMessage("")])
    st = await run(snap, model, message)
    assert results(st)[0][1]["unclaimed"] == "goi me"
    assert len(model.seen) >= 2  # never closed by code


# ------------------------------------------------------------------ invariant 5: a short yes binds to the record only


async def test_y1_yes_to_a_scheduling_question_cannot_remember(snap):
    history = [HumanMessage(SAID), asked("Mình xếp ôn chương 4 lúc 20:00 tối mai được không?", **REVIEW)]
    model = ScriptedModel([calls(("declare_requests", {"items": [dict(id="m", **REMEMBER)]}), ("propose_remember", RULE)), AIMessage("")])
    st = await run(snap, model, "Có", history)
    # The ledger is exactly the recorded scheduling request, and the remember tool only sees "Có".
    assert codes(st)[0] == "CONFIRMED_REQUEST" and codes(st)[1] in ("TOOL_REJECTED", "INTENT_MISMATCH") and not st["ops"]
    assert last_user_text([*history, HumanMessage("Có")], memory=True) == "Có"


async def test_y2_yes_yields_exactly_the_recorded_time(snap):
    history = [HumanMessage(SAID), asked("Mình xếp ôn chương 4 lúc 20:00 tối mai được không?", **REVIEW)]
    model = ScriptedModel(
        [calls(schedule("t4", "21:00")), calls(schedule("t4", "20:00")), calls(("finalize_plan", {"ready_ids": ["op1"]}))]
    )
    st = await run(snap, model, "Có", history)
    assert codes(st)[0] == "INTENT_MISMATCH"
    assert [(o["args"]["task_id"], o["args"]["date"], o["args"]["start"]) for o in st["ops"]] == [("t4", T, 1200)]


async def test_y3_no_closes_the_record(snap):
    history = [HumanMessage(SAID), asked("Mình xếp ôn chương 4 lúc 20:00 tối mai được không?", **REVIEW)]
    item = dict(id="s", quote="Không", action="schedule", target_id="t4")
    model = ScriptedModel([calls(("declare_requests", {"items": [item]}), schedule("t4", "20:00")), AIMessage("Vâng, mình chưa xếp.")])
    st = await run(snap, model, "Không", history)
    assert codes(st) == [None, "INTENT_MISMATCH"] and not st["ops"]
    # The previous message cannot be quoted after a refusal.
    carried = dict(id="s", action="schedule", **{k: v for k, v in REVIEW.items() if k != "action"})
    model = ScriptedModel([calls(("declare_requests", {"items": [carried]})), AIMessage("")])
    assert codes(await run(snap, model, "Không", history))[0] == "INVALID_ARGUMENT"
    # Another time the user gives in the reply itself is a new request.
    later = dict(id="s", quote="Không, 21h", action="schedule", target_id="t4", start="21:00")
    model = ScriptedModel(
        [calls(("declare_requests", {"items": [later]}), schedule("t4", "21:00")), calls(("finalize_plan", {"ready_ids": ["op1"]}))]
    )
    st = await run(snap, model, "Không, 21h", history)
    assert [o["args"]["start"] for o in st["ops"]] == [1260]


async def test_y4_record_is_closed_once_the_card_was_decided(snap):
    for outcome in ("[Kết quả: đã áp 1/1. Xếp ôn — đã áp]", "[Kết quả: người dùng đã bỏ qua các đề xuất của lượt này]"):
        reply = asked(f"Mình đã xếp ôn lúc 20:00. Bạn có muốn mình nhớ luôn không?\n\n{outcome}", **REMEMBER)
        bound = binding([HumanMessage(SAID), reply, HumanMessage("Có")])
        assert bound.record is None and not bound.affirmed and bound.memory_message == "Có"
        model = ScriptedModel([calls(("propose_remember", RULE)), AIMessage("")])
        st = await run(snap, model, "Có", [HumanMessage(SAID), reply])
        assert codes(st) == ["MISSING_INTENT"] and not st["ops"]
    # Still open while the card waits.
    reply = asked("Mình đề xuất ôn lúc 20:00. Bạn có muốn mình nhớ luôn không?" + PENDING, **REMEMBER)
    assert binding([HumanMessage(SAID), reply, HumanMessage("Có")]).affirmed


async def test_y5_rule_said_two_turns_back_is_reachable_through_the_record(snap):
    first = asked("Bạn muốn ôn lúc mấy giờ?", "choose", quote="xếp ôn chương 4 tối mai", action="schedule", target_id="t4", date=T)
    history = [HumanMessage(SAID), first]
    # Turn 2: the reply fills the open time, and the model asks about remembering with a record quoting turn 1.
    reply = "Tầm 8 giờ tối"
    item = dict(id="s", quote="xếp ôn chương 4 tối mai tầm 8 giờ tối", action="schedule", start="20:00")
    model = ScriptedModel(
        [
            calls(("declare_requests", {"items": [item]}), schedule("t4", "20:00")),
            calls(("finalize_plan", {"ready_ids": ["op1"], "confirm": {"kind": "confirm", "intent": REMEMBER}})),
        ]
    )
    st = await run(snap, model, reply, history)
    second = st["messages"][-1]
    assert second.content.endswith(
        "Bạn có muốn mình ghi nhớ “không làm việc sau 22h” — luật: không xếp việc kết thúc sau 22:00, mọi ngày · lâu dài không?"
    )
    assert second.additional_kwargs["nhip_confirm"]["intent"]["end"] == 1320
    # Turn 3: "Có" reaches exactly the recorded rule.
    later = [*history, HumanMessage(reply), assistant_message(second.content + PENDING, second.additional_kwargs["nhip_confirm"])]
    model = ScriptedModel([calls(("propose_remember", RULE)), calls(("finalize_plan", {"ready_ids": ["op1"]}))])
    st = await run(snap, model, "Có", later)
    assert [o["type"] for o in st["ops"]] == ["remember"], results(st)
    # A different rule than the recorded one is refused.
    model = ScriptedModel([calls(("propose_remember", {**RULE, "end": "23:00"})), AIMessage("")])
    assert codes(await run(snap, model, "Có", later)) == ["INTENT_MISMATCH"]


def test_y6_question_mark_in_a_card_title_opens_nothing():
    reply = AIMessage("Chờ bạn duyệt 1 đề xuất:\n• Thêm “Hỏi thầy đề cương?” vào ngày mai 09:00" + PENDING)
    assert last_user_text([HumanMessage(SAID), reply, HumanMessage("Ok")], memory=True) == "Ok"
    assert binding([HumanMessage(SAID), reply, HumanMessage("Ok")]).record is None


async def test_choose_reply_fills_only_the_open_slot(snap):
    record = dict(quote="ôn chương 4 Giải tích lúc chín giờ", action="schedule", target_id="t4", date=T)
    history = [
        HumanMessage("Mai mình cần ôn chương 4 Giải tích lúc chín giờ."),
        asked("Ý bạn là sáng hay tối?", "choose", ["sáng", "tối"], **record),
    ]
    evening = dict(id="a", quote="Buổi tối cơ", action="schedule", target_id="t4", start="21:00")
    model = ScriptedModel(
        [calls(("declare_requests", {"items": [evening]}), schedule("t4", "21:00")), calls(("finalize_plan", {"ready_ids": ["op1"]}))]
    )
    st = await run(snap, model, "Buổi tối cơ.", history)
    assert st["requests"]["a"]["date"] == T and [o["args"]["start"] for o in st["ops"]] == [1260]
    # The reply cannot change the task or the date the question fixed.
    for change in ({"target_id": "t8"}, {"date": "2026-11-24"}):
        model = ScriptedModel([calls(("declare_requests", {"items": [{**evening, **change}]})), AIMessage("")])
        assert codes(await run(snap, model, "Buổi tối cơ.", history))[0] == "INVALID_ARGUMENT"


def test_confirm_record_is_checked_and_rendered_by_code(snap):
    review = TurnReview({}, True)
    ctx = Ctx(snap=snap, user_message=SAID)
    review.current = SAID
    plan = {"ready_ids": [], "follow_up": "Mình chưa xếp."}
    bad = [
        {"kind": "confirm", "intent": {**REVIEW, "target_id": "nope"}},
        {"kind": "confirm", "intent": {**REVIEW, "quote": "đi chợ mua rau cuối tuần"}},
        {"kind": "confirm", "intent": REVIEW, "op_ids": ["op9"]},
        {"kind": "confirm", "intent": {**REVIEW, "start": "25:00"}},
    ]
    for record in bad:
        assert review.call(ctx, "finalize_plan", {**plan, "confirm": record})["error_code"] == "INVALID_ARGUMENT", record
    assert review.call(ctx, "finalize_plan", {**plan, "confirm": {"kind": "confirm", "intent": REVIEW}})["ok"]
    assert ctx.follow_up.endswith("Bạn có muốn mình xếp “Ôn chương 4 Giải tích” vào ngày mai 23/11 lúc 20:00 không?")
    assert ctx.confirm["intent"]["start"] == 1200
    choose = Ctx(snap=snap, user_message=SAID)
    record = {"kind": "choose", "intent": {**REVIEW, "start": None}, "options": ["19:00", "20:00"]}
    assert run_tool(choose, "finalize_plan", {"ready_ids": [], "confirm": record})["ok"]
    assert choose.follow_up == "Bạn chọn giúp mình để xếp “Ôn chương 4 Giải tích” vào ngày mai 23/11: 19:00 hay 20:00?"


def test_consent_and_records_cross_the_api_boundary(snap):
    base = {"message": "Có", "snapshot": snap.model_dump(by_alias=True)}
    ok = ChatRequest.model_validate(
        {
            **base,
            "history": [
                {"role": "user", "content": SAID},
                {"role": "assistant", "content": "?", "pending": {"kind": "confirm", "intent": REVIEW}},
            ],
        }
    )
    assert ok.history[1].pending.intent["start"] == 1200
    with pytest.raises(ValueError):
        ChatRequest.model_validate(
            {**base, "history": [{"role": "user", "content": SAID, "pending": {"kind": "confirm", "intent": REVIEW}}]}
        )
    # A record that does not validate binds nothing (dropped), it never reaches the graph.
    for pending in ({"kind": "confirm", "intent": {**REVIEW, "action": "launch"}}, {"kind": "maybe", "intent": REVIEW}):
        turn = ChatRequest.model_validate({**base, "history": [{"role": "assistant", "content": "?", "pending": pending}]}).history[0]
        assert turn.pending is None
