"""Production-configuration transport for tests/integration/agentAcceptance.test.tsx.

Unlike review_server.py, nothing here is generated: every scenario is a HAND-WRITTEN sequence of model replies, the way a real
model reads, drafts and closes the turn with finalize_plan. The graph is built by `main.build_agent_graph` itself, so the flags
are the ones production uses (`require_final_plan=True`). Only the model is scripted, and it is never an OpenAI call.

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
    """One model reply: the tool calls it makes together."""
    return AIMessage("", tool_calls=[{"id": f"call-{next(_ids)}", "name": name, "args": args} for name, args in calls])


def say(text: str) -> AIMessage:
    return AIMessage(text)


def finalize(**plan) -> AIMessage:
    return step(("finalize_plan", {"ready_ids": [], **plan}))


def tomorrow(body: dict) -> str:
    return (date.fromisoformat(body["snapshot"]["today"]) + timedelta(days=1)).isoformat()


# ---------------------------------------------------------------- same-title tasks need evidence


def same_title_ask(body, turn):
    day = tomorrow(body)
    return [
        step(("get_tasks", {"query": "gọi mẹ"})),
        # two "Gọi mẹ" differ in duration; the user named neither, so picking gm1 is a guess
        step(("propose_schedule", {"task_id": "gm1", "date": day, "start": "09:00", "user_specified": True})),
        say("Bạn muốn xếp việc Gọi mẹ 15 phút hay 30 phút lúc 9h sáng mai?"),
    ]


def same_title_evidence(body, turn):
    day = tomorrow(body)
    evidence = {"quote": "gọi mẹ 15 phút", "duration": 15}
    return [
        step(("get_tasks", {"query": "gọi mẹ"})),
        step(("propose_schedule", {"task_id": "gm1", "date": day, "start": "09:00", "user_specified": True, "evidence": evidence})),
        step(("finalize_plan", {"ready_ids": ["op1"]})),
    ]


def same_title_date(body, turn):
    move = {"task_id": "b2", "date": "2026-12-14", "start": "09:00", "user_specified": True}
    return [
        step(("get_tasks", {"query": "Nộp báo cáo"})),
        # no evidence: the model cannot say which of the two it means
        step(("propose_move", move)),
        # source date taken from the user's own words ("ngày 12")
        step(("propose_move", {**move, "evidence": {"quote": "Nộp báo cáo ngày 12", "date": "2026-12-12"}})),
        step(("finalize_plan", {"ready_ids": ["op1"]})),
    ]


# ---------------------------------------------------------------- a remembered rule says what the user said


RULE_SAID = "Từ giờ đừng xếp việc sau 21h nhé"
RULE_QUOTE = "Từ giờ đừng xếp việc sau 21h"


def rule_wrong_hour(body, turn):
    # the model reads "21h" but writes 22:00: the digit check refuses the rule
    rule = {"text": "Không xếp việc sau 22:00", "quote": RULE_QUOTE, "rule_type": "no_after", "end": "22:00"}
    return [step(("propose_remember", rule)), say("Bạn muốn mình nhớ là không xếp việc sau 21h, đúng không?")]


def rule_correct(body, turn):
    rule = {"text": "Không xếp việc sau 21:00", "quote": RULE_QUOTE, "rule_type": "no_after", "end": "21:00"}
    return [step(("propose_remember", rule)), step(("finalize_plan", {"ready_ids": ["op1"]}))]


# ---------------------------------------------------------------- a time the user never wrote is not "the user's choice"


def unsaid_time(body, turn):
    day = body["snapshot"]["today"]
    # the user wrote 17h; the model marks 18:00 as the user's own choice
    return [
        step(("propose_schedule", {"task_id": "review", "date": day, "start": "18:00", "user_specified": True})),
        step(("finalize_plan", {"ready_ids": ["op1"]})),
    ]


# ---------------------------------------------------------------- several requests, finalize_plan and failures


def two_requests(body, turn):
    day = body["snapshot"]["today"]
    draft = {"title": "Đọc sách", "date": day, "start": "17:00", "duration": 30, "user_specified": True}
    deferred = [{"title": "Gọi bác An", "reason": "needs_time", "question": "Bạn gọi lúc mấy giờ?"}]
    return [step(("propose_add_task", draft)), step(("finalize_plan", {"ready_ids": ["op1"], "deferred": deferred}))]


def unfinalized(body, turn):
    day = body["snapshot"]["today"]
    draft = {"title": "Đọc sách", "date": day, "start": "17:00", "duration": 30, "user_specified": True}
    return [step(("propose_add_task", draft)), say("Mình đã soạn việc đọc sách."), say("Mình đã soạn việc đọc sách.")]


def repeated_failure(body, turn):
    day = tomorrow(body)
    bad = {"task_id": "nope", "date": day, "start": "10:00", "user_specified": True}
    # the very same failing call three times: the third is refused without running and says not to retry
    return [
        step(("propose_schedule", {"task_id": "lib", "date": day, "start": "09:00", "user_specified": True}), ("propose_schedule", bad)),
        step(("propose_schedule", bad)),
        step(("propose_schedule", bad)),
        step(
            (
                "finalize_plan",
                {"ready_ids": ["op1"], "deferred": [{"title": "Gửi email cho thầy", "reason": "needs_target"}]},
            )
        ),
    ]


# ---------------------------------------------------------------- a short yes answers the question of the previous turn


def yes_after_question(body, turn):
    day = body["snapshot"]["today"]
    if turn == 1:
        return [say("Chiều nay bạn còn trống từ 17:00. Bạn có muốn mình xếp Ôn bài lúc 17:00 không?")]
    return [
        step(("propose_schedule", {"task_id": "review", "date": day, "start": "17:00"})),
        step(("finalize_plan", {"ready_ids": ["op1"]})),
    ]


# ---------------------------------------------------------------- compatibility: what an old or a new peer must cope with


def remember_temporary(body, turn):
    """A rule that is temporary and limited to one label: the scope lives in valid_from/valid_until/label_id of the op."""
    day = body["snapshot"]["today"]
    said = "Từ nay đến 13/12 việc cá nhân đừng xếp sau 20h"
    rule = {
        "text": "Đến 13/12 không xếp việc cá nhân sau 20:00",
        "quote": said,
        "rule_type": "no_after",
        "end": "20:00",
        "valid_from": day,
        "valid_until": "2026-12-13",
        "label_id": "canhan",
    }
    return [step(("propose_remember", rule)), step(("finalize_plan", {"ready_ids": ["op1"]}))]


def complete_twin(body, turn):
    evidence = {"quote": "gọi mẹ 15 phút", "duration": 15}
    return [step(("propose_complete", {"task_id": "gm1", "evidence": evidence})), step(("finalize_plan", {"ready_ids": ["op1"]}))]


def withdraw(key: str):
    def script(body, turn):
        reason = "người dùng bỏ buổi họp"
        return [
            step(("withdraw_pending", {"pending_ids": [key], "reason": reason})),
            step(("finalize_plan", {"ready_ids": [], "follow_up": "Mình đã bỏ đề xuất họp. Bạn cần mình xếp gì khác không?"})),
        ]

    return script


def plain(body, turn):
    """A turn that only answers; used to prove that any request shape is accepted."""
    return [say("Mình đã nhận.")]


SCENARIOS: dict[str, Callable[[dict, int], list[AIMessage]]] = {
    "sameTitleAsk": same_title_ask,
    "sameTitleEvidence": same_title_evidence,
    "sameTitleDate": same_title_date,
    "ruleWrongHour": rule_wrong_hour,
    "ruleCorrect": rule_correct,
    "unsaidTime": unsaid_time,
    "twoRequests": two_requests,
    "unfinalized": unfinalized,
    "repeatedFailure": repeated_failure,
    "yesAfterQuestion": yes_after_question,
    "rememberTemporary": remember_temporary,
    "completeTwin": complete_twin,
    "legacyWithdraw": withdraw("prev1"),
    "keyedWithdraw": withdraw("9.op1"),
    "plain": plain,
}


def production_graph(model):
    """The graph exactly as main.py builds it for a real deployment."""
    return main.build_agent_graph(model)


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
