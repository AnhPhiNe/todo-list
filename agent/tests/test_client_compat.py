"""Frontend/backend compatibility while versions overlap.

Redeploy order is Supabase migration -> HF Space backend -> Vercel frontend, and the app is a PWA: an installed old frontend keeps
calling the new backend until the user reloads. The reverse (new frontend, old backend) happens on a backend rollback.

OLD frontend = the client at daa8059: history turns are {role, content} with no `pending`, pending-card notes have no item ids,
withdrawing is the boolean `withdraw_pending`, resume decisions are {op_id, accept}.
OLD backend = agent/tests/fixtures/legacy_schemas_daa8059.py.txt (the request models of daa8059).
"""

import copy
import json
import sys
import types
from pathlib import Path

import pytest
from langchain_core.messages import HumanMessage

from app.history import history_messages, user_text
from app.schemas import ChatRequest, ResumeRequest
from tests.acceptance_client import MOMS, TODAY, Chat, task

FIXTURES = Path(__file__).resolve().parent / "fixtures"
SEED = json.loads((Path(__file__).resolve().parents[1] / "fixtures" / "seed-snapshot.json").read_text(encoding="utf-8"))
# Snapshot fields added after daa8059: an old client never sends them.
NEW_SNAPSHOT_KEYS = ("omitted", "additionalBusy", "coveredDates", "incompleteCalendar", "incompleteCalendarDates")
NEW_MEMORY_KEYS = ("source", "validFrom", "validUntil", "labelId", "alias", "taskId")


def legacy_models() -> types.ModuleType:
    """The old request models, executed from the committed snapshot (no git history needed, so it also works in a shallow CI clone)."""
    name = "legacy_schemas_daa8059"
    module = types.ModuleType(name)
    module.__file__ = str(FIXTURES / "legacy_schemas_daa8059.py.txt")
    sys.modules[name] = module  # pydantic resolves postponed annotations through sys.modules
    source = (FIXTURES / "legacy_schemas_daa8059.py.txt").read_text(encoding="utf-8")
    exec(compile(source, module.__file__, "exec"), module.__dict__)  # noqa: S102
    return module


LEGACY = legacy_models()

RECORD = {
    "kind": "confirm",
    "intent": {"quote": "Ôn bài chiều nay", "action": "schedule", "target_id": "review", "date": TODAY, "start": 1020},
}


def new_client_snapshot() -> dict:
    snapshot = copy.deepcopy(SEED)
    snapshot["memories"] = [
        {"id": "m1", "text": "Mây Tím → Soạn slide nhóm", "kind": "pref", "alias": "Mây Tím", "taskId": "t1", "createdAt": TODAY},
        {
            "id": "m2",
            "text": "Đến 13/12 không xếp sau 20:00",
            "kind": "rule",
            "rule": {"type": "no_after", "end": 1200},
            "validFrom": TODAY,
            "validUntil": "2026-12-13",
            "labelId": "canhan",
            "createdAt": TODAY,
        },
    ]
    return snapshot


def old_client_snapshot() -> dict:
    snapshot = {key: value for key, value in new_client_snapshot().items() if key not in NEW_SNAPSHOT_KEYS}
    snapshot["memories"] = [{k: v for k, v in m.items() if k not in NEW_MEMORY_KEYS} for m in snapshot["memories"]]
    return snapshot


# ------------------------------------------------------------------ new frontend -> old backend


def test_old_backend_accepts_the_new_clients_request_and_ignores_what_it_does_not_know():
    note = "\n\n[Kết quả: người dùng chưa duyệt các đề xuất của lượt này: 4.op1: Xếp “Ôn bài” vào hôm nay 17:00]"
    body = {
        "request_id": "7b3f7a56-3a43-4e3e-a0e1-7b1f6c9d8a10",
        "message": "Có",
        "history": [
            {"role": "user", "content": "Ôn bài chiều nay nhé"},
            {"role": "assistant", "content": "Bạn có muốn mình xếp “Ôn bài” lúc 17:00 không?" + note, "pending": RECORD},
        ],
        "snapshot": new_client_snapshot(),
    }
    old = LEGACY.ChatRequest.model_validate(body)
    assert old.message == "Có" and [t.role for t in old.history] == ["user", "assistant"]
    assert not hasattr(old.history[1], "pending")  # the record is dropped, so an old backend can never bind "Có" to it
    assert old.snapshot.memories[0].id == "m1"
    # a v26–v28 client still sends the record; from v29 the backend accepts it and ignores it
    new = ChatRequest.model_validate(body)
    assert not hasattr(new.history[1], "pending") and "pending" not in new.history[1].model_dump()


def test_old_backend_accepts_the_new_resume_payload():
    body = {
        "thread_id": "abc",
        "decisions": [{"op_id": "op1", "accept": True, "applied": True}, {"op_id": "op2", "accept": False, "applied": False}],
        "apply_ms": 12,
        "proposal_ms": 3400,
    }
    old = LEGACY.ResumeRequest.model_validate(body)
    assert [(d.op_id, d.accept) for d in old.decisions] == [("op1", True), ("op2", False)]
    assert ResumeRequest.model_validate(body).decisions[0].applied is True


# ------------------------------------------------------------------ old frontend -> new backend

OLD_NOTES = [
    "",
    "\n\n[Kết quả: người dùng chưa duyệt các đề xuất của lượt này]",
    "\n\n[Kết quả: người dùng đã duyệt 1/2 đề xuất]",
    "\n\n[Kết quả: người dùng đã bỏ qua các đề xuất của lượt này]",
    "\n\n[Kết quả: các đề xuất của lượt này đã được thay bằng đề xuất sau hoặc rút lại]",
]


@pytest.mark.parametrize("note", OLD_NOTES, ids=["no-note", "pending", "applied", "dismissed", "superseded"])
def test_new_backend_never_rejects_an_old_clients_request(note):
    chat = Chat("plain", [], [])
    chat.history = [{"role": "user", "content": "Thêm họp 9h mai"}, {"role": "assistant", "content": "Mình đã soạn 1 đề xuất." + note}]
    turn = chat.say("Cảm ơn")  # Chat.say asserts HTTP 200 (never a 422)
    assert turn.text == "Mình đã nhận." and not turn.ops


def test_new_backend_accepts_the_full_old_snapshot_and_a_maximal_history():
    chat = Chat("plain", [], [])
    chat.history = [{"role": "user" if i % 2 == 0 else "assistant", "content": f"Lượt {i}" + OLD_NOTES[1]} for i in range(10)]
    assert chat.say("Cảm ơn").text == "Mình đã nhận."
    snapshot = old_client_snapshot()
    body = {"message": "Cảm ơn", "history": [], "snapshot": snapshot}
    assert ChatRequest.model_validate(body).snapshot.memories[1].valid_until is None


def test_yes_to_a_question_reads_the_previous_user_message_with_or_without_a_record():
    question = "Bạn có muốn mình xếp “Ôn bài” vào hôm nay 10/12 lúc 17:00 không?"
    for pending in (None, RECORD):
        history = [
            {"role": "user", "content": "Ôn bài chiều nay nhé"},
            {"role": "assistant", "content": "Chiều nay bạn còn trống.\n" + question, **({"pending": pending} if pending else {})},
        ]
        turns = [t.model_dump() for t in ChatRequest.model_validate({"message": "Có", "history": history, "snapshot": SEED}).history]
        assert user_text([*history_messages(turns), HumanMessage("Có")]) == "Ôn bài chiều nay nhé Có"


def test_legacy_withdraw_note_without_ids_sets_the_boolean_the_old_client_reads():
    chat = Chat("legacyWithdraw", [task("t1", "Họp")])
    chat.history = [
        {"role": "user", "content": "Thêm họp 9h mai"},
        {"role": "assistant", "content": "Mình đã soạn 1 đề xuất.\n\n[Kết quả: người dùng chưa duyệt các đề xuất của lượt này]"},
    ]
    turn = chat.say("Thôi bỏ cái họp đó")
    assert turn.failed == [] and "Mình đã bỏ đề xuất họp" in turn.text
    assert turn.final["withdraw_pending"] is True and turn.final["withdrawn"] == ["prev1"]


def test_keyed_withdraw_leaves_the_legacy_boolean_off_so_only_named_rows_close():
    chat = Chat("keyedWithdraw", [task("t1", "Họp")])
    note = "\n\n[Kết quả: người dùng chưa duyệt các đề xuất của lượt này: 9.op1: Thêm “Họp” (30 phút) | 9.op2: Thêm “Đọc”]"
    chat.history = [{"role": "user", "content": "Thêm họp 9h mai"}, {"role": "assistant", "content": "Mình đã soạn 2 đề xuất." + note}]
    turn = chat.say("Thôi bỏ cái họp đó")
    assert turn.final["withdrawn"] == ["9.op1"] and "withdraw_pending" not in turn.final


def test_old_resume_decisions_are_accepted_and_counted():
    chat = Chat("sameTitleNumbers", MOMS)
    turn = chat.say("Xếp gọi mẹ 15 phút lúc 9h sáng mai")
    assert len(turn.ops) == 1
    old = {"thread_id": turn.final["thread_id"], "decisions": [{"op_id": turn.ops[0]["id"], "accept": True}]}
    response = chat.client.post("/agent/resume", json=old)
    assert response.status_code == 200 and response.json() == {"ok": True, "accepted": 1}


def test_every_field_the_old_client_reads_is_still_in_the_stream():
    chat = Chat("sameTitleNumbers", MOMS)
    turn = chat.say("Xếp gọi mẹ 15 phút lúc 9h sáng mai")
    assert {"text", "thread_id", "tokens", "ms", "pending"} <= set(turn.final)
    assert {"id", "type", "args", "preview", "risk"} <= set(turn.ops[0])
    ends = [e for name, e in turn.events if name == "step" and e["phase"] == "end"]
    assert ends and all({"tool", "phase", "ok"} <= set(e) for e in ends)
    assert [name for name, _ in turn.events][-2:] == ["proposal", "final"]  # the old client builds the card on `proposal`


def test_new_only_final_fields_are_absent_unless_used():
    turn = Chat("sameTitleNumbers", MOMS).say("Xếp gọi mẹ 15 phút lúc 9h sáng mai")
    assert "confirm" not in turn.final and "withdrawn" not in turn.final and "withdraw_pending" not in turn.final


def test_an_old_client_is_never_offered_a_scoped_rule_it_would_store_wrongly():
    """App cũ không gửi supportsMemoryScope và bỏ các trường phạm vi khi lưu: không có thẻ, Trợ lý nhờ tải lại app."""
    temporary = Chat("rememberTemporary", [], legacy=True).say("Từ nay đến 13/12 việc cá nhân đừng xếp sau 20h")
    assert not temporary.ops and "tải lại" in temporary.errors


def test_old_alias_memories_reach_the_model_as_plain_preferences():
    """Biệt danh lưu từ bản cũ chỉ còn là câu sở thích: mô hình tự hiểu "Mây Tím → Soạn slide nhóm", mã không đọc trường alias."""
    from app.prompts import context_prompt
    from app.schemas import Snapshot

    prompt = context_prompt(Snapshot.model_validate(new_client_snapshot()))
    assert "Mây Tím → Soạn slide nhóm" in prompt and "Đến 13/12 không xếp sau 20:00" in prompt
    assert '"alias"' not in prompt


def test_cong_api_ben_thu_ba_dung_cho_ca_may_chu_that_lan_bo_cham():
    """OPENAI_BASE_URL đặt cổng API tương thích OpenAI cho cả máy chủ (bounded) lẫn bộ chấm; để trống thì gọi thẳng OpenAI."""
    from app.config import Settings
    from app.llm import make_model

    third = Settings(openai_api_key="sk-test", openai_base_url="https://proxy.example/v1", _env_file=None)
    assert str(make_model(third, bounded=True).openai_api_base) == "https://proxy.example/v1"
    assert str(make_model(third).openai_api_base) == "https://proxy.example/v1"
    direct = Settings(openai_api_key="sk-test", _env_file=None)
    assert str(make_model(direct, bounded=True).openai_api_base) == "https://api.openai.com/v1"
