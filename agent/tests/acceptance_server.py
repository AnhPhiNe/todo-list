"""Production-configuration transport for tests/integration/agentAcceptance.test.tsx.

Unlike review_server.py, nothing here is generated: every scenario is a HAND-WRITTEN sequence of model replies, the way a real
model fills `declare_requests` (its own quote per request, intent_ids, `other` parts) and then drafts. The graph is built by
`main.build_agent_graph` itself with `agent_fake` off, so the flags are the ones production uses
(`require_final_plan=True, require_intent=not settings.agent_fake`). Only the model is scripted, and it is never an OpenAI call.

Run: python -m tests.acceptance_server <scenario>   (reads [path, body] JSON lines on stdin, writes [status, text] lines).
"""

import itertools
import json
import sys
import tempfile
from collections.abc import Callable
from datetime import date, timedelta
from pathlib import Path

from fastapi.testclient import TestClient
from langchain_core.messages import AIMessage

from app import main
from app.llm import ScriptedModel

_ids = itertools.count(1)


def step(*calls: tuple[str, dict]) -> AIMessage:
    """One model reply: the tool calls it makes together (declare_requests first, then the drafts)."""
    return AIMessage("", tool_calls=[{"id": f"call-{next(_ids)}", "name": name, "args": args} for name, args in calls])


def say(text: str) -> AIMessage:
    return AIMessage(text)


def finalize(**plan) -> AIMessage:
    return step(("finalize_plan", {"ready_ids": [], **plan}))


def tomorrow(body: dict) -> str:
    return (date.fromisoformat(body["snapshot"]["today"]) + timedelta(days=1)).isoformat()


def req(id: str, quote: str, action: str, **fields) -> dict:
    return {"id": id, "quote": quote, "action": action, **fields}


# ---------------------------------------------------------------- invariant 1: same-title tasks need evidence


def same_title_ask(body, turn):
    day = tomorrow(body)
    said = "Xếp gọi mẹ lúc 9h sáng mai"
    return [
        step(
            ("declare_requests", {"items": [req("a", said, "schedule", date=day, start="09:00")]}),
            ("get_tasks", {"query": "gọi mẹ"}),
        ),
        # two "Gọi mẹ" differ in duration; the user named neither, so picking gm1 is a guess
        step(("propose_schedule", {"task_id": "gm1", "date": day, "start": "09:00", "intent_id": "a"})),
        say("Bạn muốn xếp việc Gọi mẹ 15 phút hay 30 phút lúc 9h sáng mai?"),
    ]


def same_title_evidence(body, turn):
    day = tomorrow(body)
    said = "Xếp gọi mẹ 15 phút lúc 9h sáng mai"
    evidence = {"quote": "gọi mẹ 15 phút", "duration": 15}
    return [
        step(
            ("declare_requests", {"items": [req("a", said, "schedule", target_id="gm1", date=day, start="09:00", duration=15)]}),
            ("get_tasks", {"query": "gọi mẹ"}),
        ),
        step(("propose_schedule", {"task_id": "gm1", "date": day, "start": "09:00", "evidence": evidence, "intent_id": "a"})),
        step(("finalize_plan", {"ready_ids": ["op1"]})),
    ]


def same_title_date(body, turn):
    said = "Dời Nộp báo cáo ngày 12 sang 9h sáng ngày 14"
    item = req("a", said, "move", target_id="b2", source_date="2026-12-12", date="2026-12-14", start="09:00")
    move = {"task_id": "b2", "date": "2026-12-14", "start": "09:00", "user_specified": True, "intent_id": "a"}
    return [
        step(("declare_requests", {"items": [item]}), ("get_tasks", {"query": "Nộp báo cáo"})),
        # no evidence: the model cannot say which of the two it means
        step(("propose_move", move)),
        # source date taken from the user's own words ("ngày 12")
        step(("propose_move", {**move, "evidence": {"quote": "Nộp báo cáo ngày 12", "date": "2026-12-12"}})),
        step(("finalize_plan", {"ready_ids": ["op1"]})),
    ]


# ---------------------------------------------------------------- invariant 2: a remembered rule says what the user said


RULE_SAID = "Từ giờ đừng xếp việc sau 21h nhé"
RULE_QUOTE = "Từ giờ đừng xếp việc sau 21h"


def rule_wrong_hour(body, turn):
    # the model reads "21h" but writes 22:00 consistently in the request and in the rule: only the digit check can catch it
    item = req("r", RULE_QUOTE, "remember", rule_type="no_after", end="22:00")
    rule = {"text": "Không xếp việc sau 22:00", "quote": RULE_QUOTE, "rule_type": "no_after", "end": "22:00", "intent_id": "r"}
    return [
        step(("declare_requests", {"items": [item]})),
        step(("propose_remember", rule)),
        say("Bạn muốn mình nhớ là không xếp việc sau 21h, đúng không?"),
    ]


def rule_correct(body, turn):
    item = req("r", RULE_QUOTE, "remember", rule_type="no_after", end="21:00")
    rule = {"text": "Không xếp việc sau 21:00", "quote": RULE_QUOTE, "rule_type": "no_after", "end": "21:00", "intent_id": "r"}
    return [
        step(("declare_requests", {"items": [item]})),
        step(("propose_remember", rule)),
        step(("finalize_plan", {"ready_ids": ["op1"]})),
    ]


# ---------------------------------------------------------------- invariant 3: an alias keeps pointing at its own task


ALIAS_SAID = "Xếp Mây Tím lúc 17h hôm nay"


def alias_right(body, turn):
    day = body["snapshot"]["today"]
    item = req("a", ALIAS_SAID, "schedule", target_id="slide", date=day, start="17:00")
    return [
        step(("declare_requests", {"items": [item]}), ("get_tasks", {"query": "Mây Tím"})),
        step(("propose_schedule", {"task_id": "slide", "date": day, "start": "17:00", "intent_id": "a"})),
        step(("finalize_plan", {"ready_ids": ["op1"]})),
    ]


def alias_wrong_target(body, turn):
    day = body["snapshot"]["today"]
    item = req("a", ALIAS_SAID, "schedule", target_id="client", date=day, start="17:00")
    return [
        step(("declare_requests", {"items": [item]}), ("get_tasks", {"query": "slide"})),
        # "Mây Tím" is bound to the group slides; the model picks the customer slides instead
        step(("propose_schedule", {"task_id": "client", "date": day, "start": "17:00", "intent_id": "a"})),
        say("Mây Tím là Soạn slide nhóm. Bạn muốn xếp việc đó lúc 17h hôm nay chứ?"),
    ]


def alias_deleted(body, turn):
    day = body["snapshot"]["today"]
    item = req("a", ALIAS_SAID, "schedule", date=day, start="17:00")
    return [
        step(("declare_requests", {"items": [item]}), ("get_tasks", {"query": "Mây Tím"})),
        step(("propose_schedule", {"task_id": "client", "date": day, "start": "17:00", "intent_id": "a"})),
        step(("propose_add_task", {"title": "Mây Tím", "date": day, "start": "17:00", "intent_id": "a"})),
        say("Việc gắn với biệt danh Mây Tím không còn nữa. Bạn muốn xếp việc nào lúc 17h hôm nay?"),
    ]


# ---------------------------------------------------------------- invariant 4: no request is silently dropped


TWO = "Thêm đọc sách 17h hôm nay và gọi bác An"


def ledger_omitted(body, turn):
    day = body["snapshot"]["today"]
    read = req("read", "Thêm đọc sách 17h hôm nay", "add_task", date=day, start="17:00")
    call = req("call", "gọi bác An", "add_task", needs_time=True)
    draft = {"title": "Đọc sách", "date": day, "start": "17:00", "duration": 30, "intent_id": "read"}
    return [
        step(("declare_requests", {"items": [read]})),  # forgets the second request: the ledger refuses
        step(("declare_requests", {"items": [read, call]}), ("propose_add_task", draft)),
        step(("finalize_plan", {"ready_ids": ["op1"]})),  # leaves "gọi bác An" out: refused again
        step(
            (
                "finalize_plan",
                {
                    "ready_ids": ["op1"],
                    "deferred": [{"intent_id": "call", "title": "Gọi bác An", "reason": "needs_time", "question": "Bạn gọi lúc mấy giờ?"}],
                },
            )
        ),
    ]


def ledger_unfinalized(body, turn):
    day = body["snapshot"]["today"]
    read = req("read", "Thêm đọc sách 17h hôm nay", "add_task", date=day, start="17:00")
    call = req("call", "gọi bác An", "add_task", needs_time=True)
    draft = {"title": "Đọc sách", "date": day, "start": "17:00", "duration": 30, "intent_id": "read"}
    return [
        step(("declare_requests", {"items": [read, call]}), ("propose_add_task", draft)),
        say("Mình đã soạn việc đọc sách."),
        say("Mình đã soạn việc đọc sách."),
    ]


def repeated_failure(body, turn):
    day = tomorrow(body)
    first = req("a", "xếp gia hạn thẻ thư viện 9h", "schedule", target_id="lib", date=day, start="09:00")
    second = req("b", "gửi email cho thầy 10h", "schedule", target_id="mail", date=day, start="10:00")
    bad = {"task_id": "nope", "date": day, "start": "10:00", "intent_id": "b"}
    # the very same failing call three times: the turn stops, keeps the good draft and names the failing request
    return [
        step(
            ("declare_requests", {"items": [first, second]}),
            ("propose_schedule", {"task_id": "lib", "date": day, "start": "09:00", "intent_id": "a"}),
        ),
        step(("propose_schedule", bad)),
        step(("propose_schedule", bad)),
        step(("propose_schedule", bad)),
    ]


# ---------------------------------------------------------------- invariant 5: a short yes binds to the recorded question only


def asked_review(body):
    day = body["snapshot"]["today"]
    record = {"kind": "confirm", "intent": req("c", "Ôn bài chiều nay", "schedule", target_id="review", date=day, start="17:00")}
    del record["intent"]["id"]
    return [step(("finalize_plan", {"ready_ids": [], "follow_up": "Chiều nay bạn còn trống.", "confirm": record}))]


def confirm_yes(body, turn):
    day = body["snapshot"]["today"]
    if turn == 1:
        return asked_review(body)
    draft = {"task_id": "review", "date": day, "start": "17:00", "intent_id": "c"}
    return [step(("propose_schedule", draft)), step(("finalize_plan", {"ready_ids": ["op1"]}))]


def confirm_other_time(body, turn):
    day = body["snapshot"]["today"]
    if turn == 1:
        return asked_review(body)
    return [
        step(("propose_schedule", {"task_id": "review", "date": day, "start": "18:00", "intent_id": "c"})),
        say("Bạn chỉ đồng ý xếp Ôn bài lúc 17:00, mình không tự đổi giờ."),
    ]


def confirm_no(body, turn):
    day = body["snapshot"]["today"]
    if turn == 1:
        return asked_review(body)
    return [
        step(("propose_schedule", {"task_id": "review", "date": day, "start": "17:00", "intent_id": "c"})),
        step(("declare_requests", {"items": [req("d", "Ôn bài chiều nay", "schedule", target_id="review", date=day, start="17:00")]})),
        say("Vâng, mình chưa xếp."),
    ]


def reading_and_review(body):
    """A card for the first request and, in the same turn, a recorded question about the second."""
    day = body["snapshot"]["today"]
    read = req("read", "Thêm đọc sách 17h hôm nay", "add_task", date=day, start="17:00")
    review = req("review", "ôn bài chiều nay", "schedule", target_id="review", date=day, period="chieu")
    asked = {"quote": "ôn bài chiều nay", "action": "schedule", "target_id": "review", "date": day, "start": "18:00"}
    draft = {"title": "Đọc sách", "date": day, "start": "17:00", "duration": 30, "intent_id": "read"}
    plan = {
        "ready_ids": ["op1"],
        "deferred": [{"intent_id": "review", "title": "Ôn bài", "reason": "needs_confirm"}],
        "confirm": {"kind": "confirm", "intent": asked},
    }
    return [step(("declare_requests", {"items": [read, review]}), ("propose_add_task", draft)), step(("finalize_plan", plan))]


def confirm_closed(body, turn):
    day = body["snapshot"]["today"]
    if turn == 1:
        return reading_and_review(body)
    # the card was approved, so the question is closed: "Có" binds to nothing
    return [
        step(("propose_schedule", {"task_id": "review", "date": day, "start": "18:00", "intent_id": "c"})),
        step(("declare_requests", {"items": [req("d", "ôn bài chiều nay", "schedule", target_id="review", date=day, start="18:00")]})),
        say("Bạn muốn xếp Ôn bài lúc mấy giờ?"),
    ]


def confirm_with_open_card(body, turn):
    day = body["snapshot"]["today"]
    if turn == 1:
        return reading_and_review(body)
    draft = {"task_id": "review", "date": day, "start": "18:00", "intent_id": "c"}
    return [step(("propose_schedule", draft)), step(("finalize_plan", {"ready_ids": ["op1"]}))]


# ---------------------------------------------------------------- compatibility: what an old or a new peer must cope with


def remember_temporary(body, turn):
    """A rule that is temporary and limited to one label: the scope lives in valid_from/valid_until/label_id of the op."""
    day = body["snapshot"]["today"]
    said = "Từ nay đến 13/12 việc cá nhân đừng xếp sau 20h"
    item = req("r", said, "remember", rule_type="no_after", end="20:00", date=day, through="2026-12-13")
    rule = {
        "text": "Đến 13/12 không xếp việc cá nhân sau 20:00",
        "quote": said,
        "rule_type": "no_after",
        "end": "20:00",
        "valid_from": day,
        "valid_until": "2026-12-13",
        "label_id": "canhan",
        "intent_id": "r",
    }
    return [
        step(("declare_requests", {"items": [item]})),
        step(("propose_remember", rule)),
        step(("finalize_plan", {"ready_ids": ["op1"]})),
    ]


def remember_alias(body, turn):
    said = "Gọi Soạn slide nhóm là Mây Tím nhé"
    link = {"alias": "Mây Tím", "task_id": "slide", "text": "Mây Tím là Soạn slide nhóm", "quote": said, "intent_id": "a"}
    return [
        step(("declare_requests", {"items": [req("a", said, "remember")]})),
        step(("propose_remember", link)),
        step(("finalize_plan", {"ready_ids": ["op1"]})),
    ]


def complete_twin(body, turn):
    evidence = {"quote": "gọi mẹ 15 phút", "duration": 15}
    return [
        step(("declare_requests", {"items": [req("a", "Xong việc gọi mẹ 15 phút", "complete", target_id="gm1")]})),
        step(("propose_complete", {"task_id": "gm1", "evidence": evidence, "intent_id": "a"})),
        step(("finalize_plan", {"ready_ids": ["op1"]})),
    ]


def withdraw(key: str):
    def script(body, turn):
        reason = "người dùng bỏ buổi họp"
        return [
            step(("withdraw_pending", {"pending_ids": [key], "reason": reason})),
            step(("finalize_plan", {"ready_ids": [], "follow_up": "Mình đã bỏ đề xuất họp. Bạn cần mình xếp gì khác không?"})),
        ]

    return script


def legacy_yes(body, turn):
    """ "Có" after a question whose record an old client never sent back: nothing to bind to."""
    day = body["snapshot"]["today"]
    return [
        step(("propose_schedule", {"task_id": "review", "date": day, "start": "17:00", "intent_id": "c"})),
        step(("declare_requests", {"items": [req("d", "Ôn bài chiều nay", "schedule", target_id="review", date=day, start="17:00")]})),
        say("Bạn muốn mình xếp việc nào, vào lúc nào?"),
    ]


def plain(body, turn):
    """A turn that only answers; used to prove that any request shape is accepted."""
    return [say("Mình đã nhận.")]


SCENARIOS: dict[str, Callable[[dict, int], list[AIMessage]]] = {
    "sameTitleAsk": same_title_ask,
    "sameTitleEvidence": same_title_evidence,
    "sameTitleDate": same_title_date,
    "ruleWrongHour": rule_wrong_hour,
    "ruleCorrect": rule_correct,
    "aliasRight": alias_right,
    "aliasWrongTarget": alias_wrong_target,
    "aliasDeleted": alias_deleted,
    "ledgerOmitted": ledger_omitted,
    "ledgerUnfinalized": ledger_unfinalized,
    "repeatedFailure": repeated_failure,
    "confirmYes": confirm_yes,
    "confirmOtherTime": confirm_other_time,
    "confirmNo": confirm_no,
    "confirmClosed": confirm_closed,
    "confirmWithOpenCard": confirm_with_open_card,
    "rememberTemporary": remember_temporary,
    "rememberAlias": remember_alias,
    "completeTwin": complete_twin,
    "legacyWithdraw": withdraw("prev1"),
    "keyedWithdraw": withdraw("9.op1"),
    "legacyYes": legacy_yes,
    "plain": plain,
}


def production_graph(model):
    """The graph exactly as main.py builds it for a real deployment (agent_fake off), serving through the fake-mode gate."""
    main.settings.agent_fake = False
    try:
        return main.build_agent_graph(model)
    finally:
        main.settings.agent_fake = True


def serve(scenario: str) -> None:
    script = SCENARIOS[scenario]
    with tempfile.TemporaryDirectory() as temp:
        main.settings.telemetry_path = str(Path(temp) / "usage.jsonl")
        main.settings.require_auth = False
        main.settings.supabase_url = None
        main.settings.supabase_service_role_key = None
        main.settings.agent_fake = True
        client = TestClient(main.app)
        turn = 0
        for line in sys.stdin:
            path, body = json.loads(line)
            if path == "/agent/chat":
                turn += 1
                main.app.state.graph = production_graph(ScriptedModel(script(body, turn)))
            response = client.post(path, json=body)
            print(json.dumps([response.status_code, response.text]), flush=True)


if __name__ == "__main__":
    serve(sys.argv[1])
