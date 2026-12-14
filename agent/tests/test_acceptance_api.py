"""Production-configuration acceptance over the real /agent/chat + /agent/resume SSE API (no browser).

Every scenario in tests/acceptance_server.py is a hand-written model script (own quotes, intent_ids, `other` parts) run through
the graph exactly as main.build_agent_graph builds it with agent_fake off. The same scenarios run again through the real React
store in tests/integration/agentAcceptance.test.tsx; this module keeps the backend half fast and independent of node.
"""

import pytest

from app import main
from app.graph import UNSETTLED_TEXT
from app.llm import ScriptedModel
from tests.acceptance_client import (
    GROUP_AND_CLIENT,
    LIBRARY_AND_MAIL,
    MOMS,
    REPORTS,
    REVIEW,
    TODAY,
    Chat,
    Turn,
    alias,
)


def only_op(turn: Turn) -> dict:
    assert len(turn.ops) == 1, turn.text
    return turn.ops[0]


# ------------------------------------------------------------------ (1) same-title tasks


def test_same_title_without_evidence_asks_and_drafts_nothing():
    turn = Chat("sameTitleAsk", MOMS).say("Xếp gọi mẹ lúc 9h sáng mai")
    assert not turn.ops and not turn.final["pending"]
    assert turn.failed == ["propose_schedule"] and "evidence" in turn.errors
    assert "15 phút hay 30 phút" in turn.text and "Chưa chốt:" in turn.text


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


# ------------------------------------------------------------------ (2) remembered rules


def test_rule_with_an_hour_other_than_the_users_digits_never_reaches_a_card():
    turn = Chat("ruleWrongHour", []).say("Từ giờ đừng xếp việc sau 21h nhé")
    assert not turn.ops and turn.failed == ["propose_remember"] and "22:00 của luật không có trong lời người dùng" in turn.errors
    assert "21h" in turn.text


def test_correct_rule_is_an_unticked_medium_risk_row_that_spells_the_blocked_span():
    turn = Chat("ruleCorrect", []).say("Từ giờ đừng xếp việc sau 21h nhé")
    op = only_op(turn)
    assert op["type"] == "remember" and op["risk"] == "medium" and op["args"]["rule"] == {"type": "no_after", "end": 1260}
    assert "chặn 21:00–24:00 mọi ngày" in op["preview"]


# ------------------------------------------------------------------ (3) aliases


def test_alias_to_its_own_task_drafts_that_task():
    chat = Chat("aliasRight", GROUP_AND_CLIENT, [alias("slide")])
    assert only_op(chat.say("Xếp Mây Tím lúc 17h hôm nay"))["args"]["task_id"] == "slide"


def test_write_aimed_at_a_different_task_than_the_alias_asks():
    turn = Chat("aliasWrongTarget", GROUP_AND_CLIENT, [alias("slide")]).say("Xếp Mây Tím lúc 17h hôm nay")
    assert not turn.ops and turn.failed == ["propose_schedule"] and "biệt danh" in turn.errors and "Soạn slide nhóm" in turn.text


def test_alias_to_a_deleted_task_asks_and_guesses_nothing():
    turn = Chat("aliasDeleted", GROUP_AND_CLIENT, [alias("gone")]).say("Xếp Mây Tím lúc 17h hôm nay")
    assert not turn.ops and turn.failed == ["propose_schedule", "propose_add_task"]
    assert "Việc gắn biệt danh không còn" in turn.errors and "Mây Tím không còn" in turn.text


# ------------------------------------------------------------------ (4) the ledger


def test_second_request_is_named_when_the_model_declared_only_one():
    turn = Chat("ledgerOmitted", []).say("Thêm đọc sách 17h hôm nay và gọi bác An")
    assert turn.failed == ["declare_requests", "finalize_plan"]
    assert "goi bac an" in turn.errors and "Thiếu call" in turn.errors
    assert [op["args"]["title"] for op in turn.ops] == ["Đọc sách"]
    assert "Chưa chốt:" in turn.text and "Gọi bác An" in turn.text


def test_turn_without_a_final_plan_shows_no_card():
    turn = Chat("ledgerUnfinalized", []).say("Thêm đọc sách 17h hôm nay và gọi bác An")
    assert not turn.ops and not turn.final["pending"] and turn.text == UNSETTLED_TEXT


def test_repeated_identical_failure_stops_keeps_the_good_draft_and_names_the_failed_request():
    message = "Mai xếp gia hạn thẻ thư viện 9h và gửi email cho thầy 10h"
    turn = Chat("repeatedFailure", LIBRARY_AND_MAIL).say(message)
    assert [op["args"]["task_id"] for op in turn.ops] == ["lib"]
    assert "Chưa chốt:" in turn.text and "gửi email cho thầy 10h" in turn.text
    assert turn.failed == ["propose_schedule"] * 3 and "Cùng lời gọi đã lỗi hai lần" in turn.errors


# ------------------------------------------------------------------ (5) confirmation records


def asked(scenario: str) -> tuple[Chat, Turn]:
    chat = Chat(scenario, REVIEW)
    first = chat.say("Ôn bài chiều nay nhé")
    assert not first.ops and first.final["confirm"]["intent"]["start"] == 1020
    assert "Bạn có muốn mình xếp “Ôn bài” vào hôm nay 10/12 lúc 17:00 không?" in first.text
    return chat, first


def test_yes_binds_to_the_recorded_request_and_the_card_equals_it():
    chat, _ = asked("confirmYes")
    op = only_op(chat.say("Có"))
    assert op["type"] == "schedule" and (op["args"]["task_id"], op["args"]["date"], op["args"]["start"]) == ("review", TODAY, 1020)


def test_yes_with_a_different_time_than_the_record_is_rejected():
    chat, _ = asked("confirmOtherTime")
    turn = chat.say("Có")
    assert not turn.ops and turn.failed == ["propose_schedule"] and "Sai start, cần 1020" in turn.errors


def test_no_leaves_no_card_even_if_the_model_tries_the_recorded_action_again():
    chat, _ = asked("confirmNo")
    turn = chat.say("Không")
    assert not turn.ops and turn.text == "Vâng, mình chưa xếp." and turn.failed == ["propose_schedule", "declare_requests"]
    assert "Gọi declare_requests" in turn.errors and "quote của d phải lấy từ lời người dùng" in turn.errors


def test_yes_after_the_card_was_approved_no_longer_binds():
    chat = Chat("confirmClosed", REVIEW)
    first = chat.say("Thêm đọc sách 17h hôm nay, còn ôn bài chiều nay nhé")
    assert only_op(first)["args"]["title"] == "Đọc sách" and first.final["confirm"]["intent"]["start"] == 1080
    chat.approve(first)
    turn = chat.say("Có")
    assert not turn.ops and turn.failed == ["propose_schedule", "declare_requests"]
    assert "Gọi declare_requests" in turn.errors and "quote của d phải lấy từ lời người dùng" in turn.errors


def test_yes_while_the_card_is_still_open_binds_to_the_record():
    chat = Chat("confirmWithOpenCard", REVIEW)
    first = chat.say("Thêm đọc sách 17h hôm nay, còn ôn bài chiều nay nhé")
    assert first.final["confirm"] and chat.history[-1]["pending"]["kind"] == "confirm"
    op = only_op(chat.say("Có"))
    assert (op["args"]["task_id"], op["args"]["start"]) == ("review", 1080)


# ------------------------------------------------------------------ production configuration


@pytest.mark.parametrize("fake", [False, True])
def test_main_builds_the_graph_with_the_flags_production_needs(monkeypatch, fake):
    """Guard against config drift: with a real model main.py must require the request ledger and a final plan."""
    seen = {}

    def spy(model, **kwargs):
        seen.update(kwargs)
        return object()

    monkeypatch.setattr(main, "build_graph", spy)
    monkeypatch.setattr(main.settings, "agent_fake", fake)
    main.build_agent_graph(ScriptedModel([]))
    assert seen["require_final_plan"] is True
    assert seen["require_intent"] is (not fake)
    assert seen["max_steps"] == main.settings.max_steps and seen["max_input_bytes"] == main.settings.max_model_input_bytes
