"""Production-configuration acceptance over the real /agent/chat + /agent/resume SSE API (no browser).

Every scenario in tests/acceptance_server.py is a hand-written model script run through the graph exactly as
main.build_agent_graph builds it. The same scenarios run again through the real React store in
tests/integration/agentAcceptance.test.tsx; this module keeps the backend half fast and independent of node.
"""

from app import main
from app.graph import UNSETTLED_TEXT
from app.llm import ScriptedModel
from tests.acceptance_client import LIBRARY_AND_MAIL, MOMS, REPORTS, REVIEW, TODAY, Chat, Turn


def only_op(turn: Turn) -> dict:
    assert len(turn.ops) == 1, turn.text
    return turn.ops[0]


# ------------------------------------------------------------------ same-title tasks


def test_same_title_without_evidence_asks_and_drafts_nothing():
    turn = Chat("sameTitleAsk", MOMS).say("Xếp gọi mẹ lúc 9h sáng mai")
    assert not turn.ops and not turn.final["pending"]
    assert turn.failed == ["propose_schedule"] and "evidence" in turn.errors
    assert "15 phút hay 30 phút" in turn.text


def test_same_title_with_duration_evidence_selects_the_named_task():
    turn = Chat("sameTitleEvidence", MOMS).say("Xếp gọi mẹ 15 phút lúc 9h sáng mai")
    op = only_op(turn)
    assert not turn.failed and op["type"] == "schedule"
    assert op["args"]["task_id"] == "gm1" and op["args"]["peer_ids"] == ["gm2"] and op["args"]["start"] == 540


def test_same_title_with_source_date_in_the_users_words_selects_the_dated_task():
    turn = Chat("sameTitleDate", REPORTS).say("Dời Nộp báo cáo ngày 12 sang 9h sáng ngày 14")
    op = only_op(turn)
    assert turn.failed == ["propose_move"] and "evidence" in turn.errors  # the first attempt had no evidence
    assert op["type"] == "move" and op["args"]["task_id"] == "b2"
    assert (op["args"]["original_date"], op["args"]["date"], op["args"]["start"]) == ("2026-12-12", "2026-12-14", 540)


# ------------------------------------------------------------------ remembered rules


def test_rule_with_an_hour_other_than_the_users_digits_never_reaches_a_card():
    turn = Chat("ruleWrongHour", []).say("Từ giờ đừng xếp việc sau 21h nhé")
    assert not turn.ops and turn.failed == ["propose_remember"] and "22:00 của luật không có trong lời người dùng" in turn.errors
    assert "21h" in turn.text


def test_correct_rule_is_an_unticked_medium_risk_row_that_spells_the_blocked_span():
    turn = Chat("ruleCorrect", []).say("Từ giờ đừng xếp việc sau 21h nhé")
    op = only_op(turn)
    assert op["type"] == "remember" and op["risk"] == "medium" and op["args"]["rule"] == {"type": "no_after", "end": 1260}
    assert "chặn 21:00–24:00 mọi ngày" in op["preview"]


# ------------------------------------------------------------------ a time the user never wrote


def test_a_time_missing_from_the_users_digits_loses_the_user_choice_mark():
    op = only_op(Chat("unsaidTime", REVIEW).say("Xếp ôn bài 17h hôm nay"))
    assert op["args"]["start"] == 1080 and "user_specified" not in op["args"]


# ------------------------------------------------------------------ several requests and the final plan


def test_a_request_without_a_draft_is_named_under_not_settled():
    turn = Chat("twoRequests", []).say("Thêm đọc sách 17h hôm nay và gọi bác An")
    assert [op["args"]["title"] for op in turn.ops] == ["Đọc sách"]
    assert "Chưa chốt:" in turn.text and "Gọi bác An: Cần bạn chọn giờ. Bạn gọi lúc mấy giờ?" in turn.text


def test_turn_without_a_final_plan_shows_no_card():
    turn = Chat("unfinalized", []).say("Thêm đọc sách 17h hôm nay và gọi bác An")
    assert not turn.ops and not turn.final["pending"] and turn.text == UNSETTLED_TEXT


def test_repeated_identical_failure_is_refused_and_the_good_draft_stays():
    message = "Mai xếp gia hạn thẻ thư viện 9h và gửi email cho thầy 10h"
    turn = Chat("repeatedFailure", LIBRARY_AND_MAIL).say(message)
    assert [op["args"]["task_id"] for op in turn.ops] == ["lib"]
    assert turn.failed == ["propose_schedule"] * 3 and "đã lỗi hai lần" in turn.errors
    assert "Chưa chốt:" in turn.text and "Gửi email cho thầy" in turn.text


# ------------------------------------------------------------------ a short reply to the previous question


def test_yes_to_a_question_drafts_from_the_history():
    chat = Chat("yesAfterQuestion", REVIEW)
    first = chat.say("Ôn bài chiều nay nhé")
    assert not first.ops and first.text.endswith("không?") and "confirm" not in first.final
    op = only_op(chat.say("Có"))
    assert op["type"] == "schedule" and (op["args"]["task_id"], op["args"]["date"], op["args"]["start"]) == ("review", TODAY, 1020)


# ------------------------------------------------------------------ production configuration


def test_main_builds_the_graph_with_the_flags_production_needs(monkeypatch):
    """Guard against config drift: main.py must require a final plan and pass the step and input limits."""
    seen = {}

    def spy(model, **kwargs):
        seen.update(kwargs)
        return object()

    monkeypatch.setattr(main, "build_graph", spy)
    main.build_agent_graph(ScriptedModel([]))
    assert seen["require_final_plan"] is True and "require_intent" not in seen
    assert seen["max_steps"] == main.settings.max_steps and seen["max_input_bytes"] == main.settings.max_model_input_bytes
