"""Production-configuration acceptance over the real /agent/chat + /agent/resume SSE API (no browser).

Every scenario in tests/acceptance_server.py is a hand-written model script run through the graph exactly as
main.build_agent_graph builds it. The same scenarios run again through the real React store in
tests/integration/agentAcceptance.test.tsx; this module keeps the backend half fast and independent of node.
"""

from app import main
from tests.acceptance_client import LIBRARY_AND_MAIL, MOMS, REPORTS, REVIEW, TODAY, Chat, Turn
from tests.scripted_model import ScriptedModel


def only_op(turn: Turn) -> dict:
    assert len(turn.ops) == 1, turn.text
    return turn.ops[0]


# ------------------------------------------------------------------ same-title tasks


def test_same_title_pick_without_numbers_reaches_the_card_unticked():
    turn = Chat("sameTitleGuess", MOMS).say("Xếp gọi mẹ lúc 9h sáng mai")
    op = only_op(turn)
    assert not turn.failed and op["args"]["task_id"] == "gm1" and op["args"]["peer_ids"] == ["gm2"]
    assert op["args"]["pick_unconfirmed"] is True  # app cũ (trước v35) chỉ để trống ô chọn khi có cờ này


def test_same_title_named_by_duration_is_ticked():
    turn = Chat("sameTitleNumbers", MOMS).say("Xếp gọi mẹ 15 phút lúc 9h sáng mai")
    op = only_op(turn)
    assert not turn.failed and op["type"] == "schedule"
    assert op["args"]["task_id"] == "gm1" and op["args"]["peer_ids"] == ["gm2"] and op["args"]["start"] == 540
    assert op["args"]["pick_unconfirmed"] is True


def test_same_title_pick_by_source_date_is_the_models_and_carries_peers():
    turn = Chat("sameTitleDate", REPORTS).say("Dời Nộp báo cáo ngày 12 sang 9h sáng ngày 14")
    op = only_op(turn)
    assert not turn.failed and op["type"] == "move" and op["args"]["task_id"] == "b2" and op["args"]["peer_ids"] == ["b1"]
    assert (op["args"]["original_date"], op["args"]["date"], op["args"]["start"]) == ("2026-12-12", "2026-12-14", 540)


# ------------------------------------------------------------------ remembered rules


def test_rule_whose_text_and_hour_disagree_never_reaches_a_card():
    turn = Chat("ruleWrongHour", []).say("Từ giờ đừng xếp việc sau 21h nhé")
    assert not turn.ops and turn.failed == ["propose_remember"] and "text ghi 21:00 nhưng luật là 22:00" in turn.errors
    assert "21h" in turn.text


def test_correct_rule_is_an_unticked_medium_risk_row_that_spells_the_blocked_span():
    turn = Chat("ruleCorrect", []).say("Từ giờ đừng xếp việc sau 21h nhé")
    op = only_op(turn)
    assert op["type"] == "remember" and op["risk"] == "medium" and op["args"]["rule"] == {"type": "no_after", "end": 1260}
    assert "chặn 21:00–24:00 mọi ngày" in op["preview"]


# ------------------------------------------------------------------ a time the user never wrote


def test_a_relative_time_keeps_the_user_choice_mark_the_model_set():
    # mã không đọc câu chữ để đoán giờ có phải người dùng chọn: tin mô hình, thẻ vẫn hiện cờ để người dùng duyệt
    op = only_op(Chat("relativeTime", REVIEW).say("Xếp ôn bài một tiếng nữa nhé"))
    assert op["args"]["start"] == 1080 and op["args"]["user_specified"] is True


# ------------------------------------------------------------------ several requests, withdrawn drafts


def test_the_model_answers_the_part_it_did_not_draft_in_its_own_words():
    turn = Chat("twoRequests", []).say("Thêm đọc sách 17h hôm nay và gọi bác An")
    assert [op["args"]["title"] for op in turn.ops] == ["Đọc sách"]
    assert "Gọi bác An" in turn.text and turn.final["pending"]


def test_a_withdrawn_draft_never_reaches_the_card():
    turn = Chat("withdrawnDraft", []).say("Thêm đọc sách 17h hôm nay và gọi bác An")
    assert [op["args"]["title"] for op in turn.ops] == ["Đọc sách"] and not turn.failed


def test_repeated_identical_failure_is_refused_and_the_good_draft_stays():
    message = "Mai xếp gia hạn thẻ thư viện 9h và gửi email cho thầy 10h"
    turn = Chat("repeatedFailure", LIBRARY_AND_MAIL).say(message)
    assert [op["args"]["task_id"] for op in turn.ops] == ["lib"]
    assert turn.failed == ["propose_schedule"] * 3 and "đã lỗi hai lần" in turn.errors
    assert "Gửi email cho thầy" in turn.text


# ------------------------------------------------------------------ a short reply to the previous question


def test_yes_to_a_question_drafts_from_the_history():
    chat = Chat("yesAfterQuestion", REVIEW)
    first = chat.say("Ôn bài chiều nay nhé")
    assert not first.ops and first.text.endswith("không?") and "confirm" not in first.final
    op = only_op(chat.say("Có"))
    assert op["type"] == "schedule" and (op["args"]["task_id"], op["args"]["date"], op["args"]["start"]) == ("review", TODAY, 1020)


# ------------------------------------------------------------------ production configuration


def test_main_builds_the_graph_with_the_flags_production_needs(monkeypatch):
    """Guard against config drift: main.py passes the step and input limits and no retired flags."""
    seen = {}

    def spy(model, **kwargs):
        seen.update(kwargs)
        return object()

    monkeypatch.setattr(main, "build_graph", spy)
    main.build_agent_graph(ScriptedModel([]))
    assert "require_final_plan" not in seen and "require_intent" not in seen
    assert seen["max_steps"] == main.settings.max_steps and seen["max_input_bytes"] == main.settings.max_model_input_bytes
    assert seen["max_output_tokens"] == main.settings.max_model_output_tokens
