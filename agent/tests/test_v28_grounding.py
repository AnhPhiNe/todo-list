"""Wrong model calls through the real graph: structure and written digits block, reading Vietnamese wording only flags.

Bất biến: kiểm tra không phụ thuộc ngôn ngữ (ngày dd/mm, chữ số của giờ người dùng chọn, tên việc so với câu trích, sổ
yêu cầu) thì chặn; đọc chữ tiếng Việt ("mai", "tối", "trước/sau", "đừng thêm", "tiếng/phút") thì chỉ gắn cờ recheck:
đề xuất vẫn tới thẻ nhưng không tích sẵn và có lý do. Không đề xuất nào bị bỏ hay mất cờ vì regex đọc sai câu.
"""

import pytest
from langchain_core.messages import AIMessage

from app.llm import ScriptedModel
from tests.test_v26_ledger import TOMORROW, calls, run, tool_results


def add(message, title="Họp nhóm", duration=30, day=TOMORROW, number=1, **extra):
    fields = dict(date=day, start="09:00", duration=duration)
    request = dict(id="a", action="add_task", quote=message, **fields)
    return calls(("declare_requests", {"items": [request]}), ("propose_add_task", dict(title=title, **fields, **extra)), number=number)


async def drafted(snap, message, **changes):
    model = ScriptedModel([add(message, **changes), calls(("finalize_plan", {"ready_ids": ["op1"]}), number=2), AIMessage("Xong.")])
    return await run(snap, model, message)


@pytest.mark.parametrize(
    "message,changes",
    [
        ("Thêm họp nhóm lúc 9h sáng mai", {"title": "Đi bơi"}),  # the title is not in the quote
        ("Thêm họp nhóm lúc 9h sáng 24/11", {}),  # written dd/mm differs from the date
        ("Thêm họp nhóm lúc 10h sáng mai", {"user_specified": True}),  # a user-chosen time absent from the digits
    ],
)
async def test_structural_and_digit_mismatch_never_reaches_a_card(snap, message, changes):
    st = await drafted(snap, message, **changes)
    assert not st.get("ops")
    assert any(r.get("error_code") == "INTENT_MISMATCH" for _, r in tool_results(st))


@pytest.mark.parametrize(
    "message,changes,reason",
    [
        ("Đừng thêm họp nhóm lúc 9h sáng mai", {}, "câu có “Đừng thêm”"),
        ("Thêm họp nhóm lúc 10h sáng mai", {}, "lời bạn có giờ 10:00"),
        ("Thêm họp nhóm 1,5 tiếng lúc 9h sáng mai", {}, "thời lượng bạn nói là 90 phút"),
        ("Thêm họp nhóm 9h sáng mai và gọi mẹ lúc 11h", {}, "nhiều mốc giờ"),
        ("Thêm họp nhóm lúc 9h sáng mai", {"day": "2026-11-24"}, "ngày bạn nói là 23/11"),
    ],
)
async def test_suspicious_wording_is_an_unticked_row_with_a_reason(snap, message, changes, reason):
    st = await drafted(snap, message, **changes)
    (op,) = st["ops"]
    assert op["risk"] == "medium" and reason in op["args"]["recheck"], op["args"]
    result = tool_results(st)[1][1]
    assert result["ok"] and result["recheck"] == op["args"]["recheck"] and "rút bản nháp" in result["recheck_note"]


async def test_a_clean_draft_carries_no_recheck(snap):
    st = await drafted(snap, "Thêm họp nhóm lúc 9h sáng mai")
    (op,) = st["ops"]
    assert "recheck" not in op["args"]


def test_guard_recomputes_recheck_and_never_trusts_a_stored_one(snap):
    """The flag comes from the server only: a forged flag is dropped, a missing one is restored."""
    from app.graph import guard_ops
    from app.schemas import Op

    def op(message_start, recheck):
        args = dict(title="Họp nhóm", date=TOMORROW, start=message_start, duration=30, label_id=snap.labels[0].id)
        return Op(id="op1", type="add_task", args=args | ({"recheck": recheck} if recheck is not None else {}), preview="x")

    message = "Thêm họp nhóm lúc 9h sáng mai"
    (clean,), _ = guard_ops(snap, [op(540, "giả")], None, message, quotes={"op1": message})
    assert "recheck" not in clean.args
    (flagged,), _ = guard_ops(snap, [op(600, None)], None, message, quotes={"op1": message})
    assert "09:00" in flagged.args["recheck"] and flagged.risk == "medium"


@pytest.mark.parametrize(
    "message,rule_type,end,reason",
    [
        ("Nhớ không xếp việc sau 18h30", "no_after", "18:00", "18:30"),
        ("Nhớ không xếp việc sau 18h", "no_after", "18:30", "18:00"),
        ("Nhớ không xếp việc trước 8h", "no_after", "08:00", "đảo trước/sau"),
        ("Nhớ không xếp việc sau 6h sáng", "no_after", "18:00", "06:00"),
    ],
)
async def test_suspicious_rule_is_flagged_not_dropped(snap, message, rule_type, end, reason):
    request = dict(id="a", action="remember", quote=message, rule_type=rule_type, end=end)
    remember = dict(text=f"Không xếp việc sau {end}", quote=message, rule_type=rule_type, end=end)
    model = ScriptedModel(
        [
            calls(("declare_requests", {"items": [request]}), ("propose_remember", remember)),
            calls(("finalize_plan", {"ready_ids": ["op1"]}), number=2),
            AIMessage("Xong."),
        ]
    )
    st = await run(snap, model, message)
    (op,) = st["ops"]
    assert op["type"] == "remember" and reason in op["args"]["recheck"], op["args"]


@pytest.mark.parametrize(
    "message,start",
    [
        ("Thêm họp nhóm 7 rưỡi tối mai", "19:30"),
        ("Thêm họp nhóm bảy giờ tối mai", "19:00"),
        ("Thêm họp nhóm 10 giờ kém 15 tối mai", "21:45"),
        ("Thêm họp nhóm tối mai lúc 8h", "20:00"),
    ],
)
async def test_user_chosen_time_in_any_wording_survives_a_conflict(snap, message, start):
    """Hồi quy v28.1: regex không đọc được cách nói giờ thì gỡ user_specified, guard bỏ luôn đề xuất trùng giờ."""
    from app.schemas import Task

    busy = Task(id="busy", title="Họp CLB", label_id=snap.labels[0].id, duration=180, status="scheduled", date=TOMORROW, start=1140)
    snap = snap.model_copy(update={"tasks": [*snap.tasks, busy]})
    fields = dict(date=TOMORROW, start=start, duration=30)
    request = dict(id="a", action="add_task", quote=message, **fields)
    model = ScriptedModel(
        [
            calls(("declare_requests", {"items": [request]}), ("propose_add_task", dict(title="Họp nhóm", user_specified=True, **fields))),
            calls(("finalize_plan", {"ready_ids": ["op1"]}), number=2),
            AIMessage("Xong."),
        ]
    )
    st = await run(snap, model, message)
    (op,) = st["ops"]
    assert op["args"]["user_specified"] is True and op["args"]["conflicts"][0]["title"] == "Họp CLB", tool_results(st)
