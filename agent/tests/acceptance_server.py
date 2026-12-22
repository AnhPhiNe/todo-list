"""Production-configuration transport for tests/integration/agentAcceptance.test.tsx.

Unlike review_server.py, nothing here is generated: every scenario is a HAND-WRITTEN sequence of model replies, the way a real
model reads, drafts and then answers in its own words. The graph is built by `main.build_agent_graph` itself, so it is the one
production uses. Only the model is scripted, and it is never an OpenAI call.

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
from tests.scripted_model import ScriptedModel

_ids = itertools.count(1)


def step(*calls: tuple[str, dict]) -> AIMessage:
    """One model reply: the tool calls it makes together."""
    return AIMessage("", tool_calls=[{"id": f"call-{next(_ids)}", "name": name, "args": args} for name, args in calls])


def say(text: str) -> AIMessage:
    return AIMessage(text)


def tomorrow(body: dict) -> str:
    return (date.fromisoformat(body["snapshot"]["today"]) + timedelta(days=1)).isoformat()


# ---------------------------------------------------------------- same-title tasks: the model picks, the card asks for a tick


def same_title_guess(body, turn):
    day = tomorrow(body)
    return [
        step(("get_tasks", {"query": "gọi mẹ"})),
        # two "Gọi mẹ" differ in duration and the user named neither: the pick goes through but the card leaves it unticked
        step(("propose_schedule", {"task_id": "gm1", "date": day, "start": "09:00", "user_specified": True})),
        say("Mình đề xuất gọi mẹ (15 phút) lúc 9:00 sáng mai. Có hai việc Gọi mẹ, bạn xem đúng việc rồi tích nhé."),
    ]


def same_title_numbers(body, turn):
    day = tomorrow(body)
    return [
        step(("get_tasks", {"query": "gọi mẹ"})),
        step(("propose_schedule", {"task_id": "gm1", "date": day, "start": "09:00", "user_specified": True})),
        say("Mình đề xuất gọi mẹ 15 phút lúc 9:00 sáng mai."),
    ]


def same_title_date(body, turn):
    move = {"date": "2026-12-14", "start": "09:00", "user_specified": True}
    return [
        step(("get_tasks", {"query": "Nộp báo cáo"})),
        # the model reads "ngày 12" and picks b2; the code does not read the wording
        step(("propose_schedule", {"task_id": "b2", **move})),
        say("Mình đề xuất dời Nộp báo cáo ngày 12 sang 9:00 ngày 14."),
    ]


# ---------------------------------------------------------------- a remembered rule says what the user said


RULE_SAID = "Từ giờ đừng xếp việc sau 21h nhé"
RULE_QUOTE = "Từ giờ đừng xếp việc sau 21h"


def rule_wrong_hour(body, turn):
    # the model writes 21:00 in the rule text but 22:00 in the rule: the two fields disagree, so the tool refuses it
    rule = {"text": "Không xếp việc sau 21:00", "rule_type": "no_after", "end": "22:00"}
    return [step(("propose_remember", rule)), say("Bạn muốn mình nhớ là không xếp việc sau 21h, đúng không?")]


def rule_correct(body, turn):
    rule = {"text": "Không xếp việc sau 21:00", "rule_type": "no_after", "end": "21:00"}
    return [step(("propose_remember", rule)), say("Mình đề xuất ghi nhớ: không xếp việc sau 21:00.")]


# ---------------------------------------------------------------- a time the user never wrote is not "the user's choice"


def relative_time(body, turn):
    day = body["snapshot"]["today"]
    # "một tiếng nữa" has no clock digits; the model works out 18:00 and marks it as the user's own choice
    return [
        step(("propose_schedule", {"task_id": "review", "date": day, "start": "18:00", "user_specified": True})),
        say("Mình đề xuất ôn bài lúc 18:00 hôm nay."),
    ]


# ---------------------------------------------------------------- several requests, withdrawn drafts and failures


def two_requests(body, turn):
    day = body["snapshot"]["today"]
    draft = {"title": "Đọc sách", "date": day, "start": "17:00", "duration": 30, "user_specified": True}
    return [step(("propose_add_task", draft)), say("Mình đề xuất thêm Đọc sách lúc 17:00 hôm nay. Còn Gọi bác An: bạn gọi lúc mấy giờ?")]


def withdrawn_draft(body, turn):
    day = body["snapshot"]["today"]
    read = {"title": "Đọc sách", "date": day, "start": "17:00", "duration": 30, "user_specified": True}
    call = {"title": "Gọi bác An", "duration": 15}
    # the model drafts both, then takes the untimed call back to ask about it first
    return [
        step(("propose_add_task", read), ("propose_add_task", call)),
        step(("withdraw_pending", {"draft_ids": ["op2"]})),
        say("Mình đề xuất thêm Đọc sách lúc 17:00 hôm nay. Còn Gọi bác An: bạn gọi lúc mấy giờ?"),
    ]


def repeated_failure(body, turn):
    day = tomorrow(body)
    bad = {"task_id": "nope", "date": day, "start": "10:00", "user_specified": True}
    # the very same failing call three times: the third is refused without running and says not to retry
    return [
        step(("propose_schedule", {"task_id": "lib", "date": day, "start": "09:00", "user_specified": True}), ("propose_schedule", bad)),
        step(("propose_schedule", bad)),
        step(("propose_schedule", bad)),
        say("Mình đề xuất gia hạn thẻ thư viện lúc 9:00 sáng mai. Mình chưa tìm thấy việc Gửi email cho thầy, bạn kiểm tra lại tên nhé."),
    ]


# ---------------------------------------------------------------- a short yes answers the question of the previous turn


def yes_after_question(body, turn):
    day = body["snapshot"]["today"]
    if turn == 1:
        return [say("Chiều nay bạn còn trống từ 17:00. Bạn có muốn mình xếp Ôn bài lúc 17:00 không?")]
    return [
        step(("propose_schedule", {"task_id": "review", "date": day, "start": "17:00"})),
        say("Mình đề xuất ôn bài lúc 17:00 chiều nay."),
    ]


# ---------------------------------------------------------------- compatibility: what an old or a new peer must cope with


def remember_temporary(body, turn):
    """A rule that is temporary and limited to one label: the scope lives in valid_from/valid_until/label_id of the op."""
    day = body["snapshot"]["today"]
    rule = {
        "text": "Đến 13/12 không xếp việc cá nhân sau 20:00",
        "rule_type": "no_after",
        "end": "20:00",
        "valid_from": day,
        "valid_until": "2026-12-13",
        "label_id": "canhan",
    }
    return [step(("propose_remember", rule)), say("Mình đề xuất ghi nhớ tạm đến 13/12.")]


def complete_twin(body, turn):
    return [step(("propose_complete", {"task_id": "gm1"})), say("Mình đề xuất đánh dấu xong Gọi mẹ (15 phút).")]


def withdraw(key: str):
    def script(body, turn):
        return [
            step(("withdraw_pending", {"pending_ids": [key]})),
            say("Mình đã bỏ đề xuất họp. Bạn cần mình xếp gì khác không?"),
        ]

    return script


def plain(body, turn):
    """A turn that only answers; used to prove that any request shape is accepted."""
    return [say("Mình đã nhận.")]


SCENARIOS: dict[str, Callable[[dict, int], list[AIMessage]]] = {
    "sameTitleGuess": same_title_guess,
    "sameTitleNumbers": same_title_numbers,
    "sameTitleDate": same_title_date,
    "ruleWrongHour": rule_wrong_hour,
    "ruleCorrect": rule_correct,
    "relativeTime": relative_time,
    "twoRequests": two_requests,
    "withdrawnDraft": withdrawn_draft,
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
