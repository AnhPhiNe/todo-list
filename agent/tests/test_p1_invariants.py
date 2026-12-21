"""Bất biến 1–3 (gói P1), kiểm bằng cấu trúc: trường đã lưu, chữ trong tên/biệt danh, chữ số trong lời người dùng.

Mỗi ca dưới đây là một lỗ hổng bài rà soát độc lập đã tái hiện (repro.py, repro2.py): trước bản sửa đều ok:true.
"""

from app.guard import guard_ops
from app.memory import violation
from app.schemas import Memory, Op, Rule, Task, TaskSeries
from app.tools import Ctx, run_tool

TOMORROW = "2026-11-23"
SERIES = {
    "id": "eng",
    "title": "Học tiếng Anh",
    "label_id": "hoc",
    "first_date": "2026-11-02",
    "cadence": "weekly",
    "weekdays": [1, 3],
    "start": 1140,
    "duration": 60,
}


def _task(tid, **fields):
    return Task.model_validate({"id": tid, "label_id": "canhan", "duration": 30, "status": "inbox", **fields})


def _moms(snap):
    snap.tasks += [_task("gm1", title="Gọi mẹ", duration=15), _task("gm2", title="Gọi mẹ", duration=30)]
    return snap


def _asks(result):
    return result.get("error_code") == "NEED_CONFIRMATION" and result.get("retryable") is False


# ------------------------------------------------------------------ bất biến 1: việc cùng tên


def test_s1a_identical_titles_without_numbers_reach_the_card_unticked(snap):
    snap = _moms(snap)
    slot = {"date": TOMORROW, "start": "09:00"}
    for tid in ("gm1", "gm2"):
        for message, tool, args in [
            ("Xếp gọi mẹ vào 9h mai", "propose_schedule", {"task_id": tid, **slot}),
            ("Xong việc gọi mẹ rồi", "propose_complete", {"task_id": tid}),
            ("Xóa việc gọi mẹ", "propose_update_task", {"task_id": tid, "discard": "task"}),
        ]:
            ctx = Ctx(snap=snap, user_message=message)
            assert run_tool(ctx, tool, args)["ok"] and ctx.ops[0].args["pick_unconfirmed"] is True
    found = run_tool(Ctx(snap=snap, user_message="Xếp gọi mẹ"), "get_tasks", {"query": "gọi mẹ"})
    groups = {row["id"]: row.get("same_title_group") for row in found["tasks"]}
    assert groups["gm1"] == groups["gm2"] is not None and "hỏi lại" in found["note"]


def test_s1a_numbers_naming_the_other_twin_ask_and_naming_the_pick_carry_peers(snap):
    snap = _moms(snap)
    assert _asks(run_tool(Ctx(snap=snap, user_message="Xong việc gọi mẹ 30 phút rồi"), "propose_complete", {"task_id": "gm1"}))
    ctx = Ctx(snap=snap, user_message="Xong việc gọi mẹ 15 phút rồi")
    result = run_tool(ctx, "propose_complete", {"task_id": "gm1"})
    assert result["preview"] == "Đánh dấu xong “Gọi mẹ” (chưa có ngày · 15 phút · Cá nhân)"
    op = ctx.ops[0]
    assert op.risk == "medium" and op.args["peer_ids"] == ["gm2"] and "pick_unconfirmed" not in op.args
    assert (op.args["original_date"], op.args["original_start"]) == (None, None)


def test_s1b_past_identical_task_is_confirmed_by_its_date(snap):
    ctx = Ctx(snap=snap, user_message="Dời việc gọi điện cho khách sang 9h mai")
    assert run_tool(ctx, "propose_schedule", {"task_id": "t212", "date": TOMORROW, "start": "09:00"})["ok"]
    assert ctx.ops[0].args["pick_unconfirmed"] is True
    ctx = Ctx(snap=snap, user_message="Dời việc gọi điện cho khách ngày 11 sang 9h mai")
    assert run_tool(ctx, "propose_schedule", {"task_id": "t212", "date": TOMORROW, "start": "09:00"})["ok"]
    assert "pick_unconfirmed" not in ctx.ops[0].args


def test_s1c_week_plan_single_pick_of_identical_titles(snap):
    snap = _moms(snap)
    plan = {"date_from": TOMORROW, "date_to": "2026-11-27"}
    ctx = Ctx(snap=snap, user_message="Xếp gọi mẹ 15 phút vào tuần sau")
    assert _asks(run_tool(ctx, "propose_week_plan", {**plan, "task_ids": ["gm2"]})) and not ctx.ops
    ctx = Ctx(snap=snap, user_message="Xếp gọi mẹ vào tuần sau")
    assert len(run_tool(ctx, "propose_week_plan", {**plan, "task_ids": ["gm2"]})["placed"]) == 1
    assert ctx.ops[0].args["pick_unconfirmed"] is True
    # cả nhóm: không cần chọn
    ctx = Ctx(snap=snap, user_message="Xếp gọi mẹ vào tuần sau")
    assert len(run_tool(ctx, "propose_week_plan", {**plan, "task_ids": ["gm1", "gm2"]})["placed"]) == 2


def test_s1d_destination_day_never_selects_the_source_occurrence(snap):
    snap.task_series = [TaskSeries.model_validate(SERIES)]
    snap.supports_series = True
    ctx = Ctx(snap=snap, user_message="Dời buổi học tiếng Anh thứ 3 tuần này sang thứ 5 lúc 20h")
    move = {"date": "2026-11-26", "start": "20:00", "user_specified": True}
    # mô hình đưa id buổi thứ 5 (ngày đích) thay vì buổi thứ 3
    assert _asks(run_tool(ctx, "propose_schedule", {"task_id": "eng:2026-11-26", **move}))
    assert run_tool(ctx, "propose_schedule", {"task_id": "eng:2026-11-24", **move})["ok"]


def test_s1e_guard_replays_the_digit_check_and_recomputes_peers(snap):
    snap = _moms(snap)
    args = {"task_id": "gm2", "title": "Gọi mẹ", "date": TOMORROW, "start": 540, "duration": 30, "peer_ids": []}
    forged = Op(id="op1", type="schedule", args=args, preview="Xếp “Gọi mẹ”", risk="low")
    kept, notes = guard_ops(snap, [forged], "Xếp gọi mẹ 15 phút vào 9h mai")
    assert not kept and notes
    kept, notes = guard_ops(snap, [forged], "Xếp gọi mẹ 30 phút vào 9h mai")
    assert [op.args["peer_ids"] for op in kept] == [["gm1"]] and not notes


def test_guard_rejects_complete_whose_original_time_changed(snap):
    args = {"task_id": "t20", "title": "x", "original_date": "2026-11-21", "original_start": 840}
    kept, notes = guard_ops(snap, [Op(id="op1", type="complete", args=args, preview="Xong")], "Xong gọi điện chốt tiến độ")
    assert not kept and notes


# ------------------------------------------------------------------ bất biến 2: luật đã nhớ


def _remember(snap, message, **args):
    ctx = Ctx(snap=snap, user_message=message)
    return run_tool(ctx, "propose_remember", {"text": message, **args}), ctx


def test_s2_rule_digits_must_match_the_user_words(snap):
    said = "Từ giờ đừng xếp việc sau 21h nhé"
    assert "error" in _remember(snap, said, rule_type="no_after", end="22:00")[0]
    said = "Thứ 3 và thứ 5 mình bận từ 14h đến 16h"
    assert _remember(snap, said, rule_type="busy", days=["t3", "t5"], start="14:00", end="16:00")[0]["ok"]
    # thứ nào là do mô hình hiểu; mã không đoán số 2..7 là thứ, thẻ ghi rõ các thứ để người dùng tự kiểm
    result = _remember(snap, said, rule_type="busy", days=["t3", "t6"], start="14:00", end="16:00")[0]
    assert "bận thứ 3, thứ 6" in result["preview"]


def test_twelve_hour_forms_match(snap):
    said = "Không xếp việc sau 9 giờ tối"
    result, ctx = _remember(snap, said, rule_type="no_after", end="21:00")
    assert result["ok"] and ctx.ops[0].args["rule"] == {"type": "no_after", "end": 1260}
    said = "Đừng xếp gì sau 22h"
    assert _remember(snap, said, rule_type="no_after", end="22:00")[0]["ok"]


def test_rule_card_spells_the_blocked_span_and_warns_when_it_covers_most_of_the_day(snap):
    # đảo chiều hay đọc sai 12 giờ: mã không đọc được nghĩa câu, thẻ ghi khoảng bị chặn và cảnh báo, không tích sẵn
    result, ctx = _remember(snap, "Không xếp việc trước 8:00", rule_type="no_after", end="08:00")
    assert "chặn 08:00–24:00 mọi ngày" in result["preview"] and "cảnh báo: chặn hơn nửa khung 08:00–22:00" in result["preview"]
    assert ctx.ops[0].risk == "medium"
    result, ctx = _remember(snap, "Không xếp việc sau 9 giờ tối", rule_type="no_after", end="21:00")
    assert "chặn 21:00–24:00 mọi ngày" in result["preview"] and "cảnh báo" not in result["preview"]


def test_day_specific_no_before_is_stored_with_days(snap):
    said = "Thứ 7 đừng xếp gì trước 10h"
    result, ctx = _remember(snap, said, rule_type="no_before", start="10:00", days=["t7"])
    assert result["ok"] and ctx.ops[0].args["rule"] == {"type": "no_before", "start": 600, "days": ["t7"]}
    assert "chặn 00:00–10:00 thứ 7" in result["preview"]
    m = Memory(id="m", text=said, kind="rule", rule=Rule.model_validate(ctx.ops[0].args["rule"]))
    assert violation([m], "2026-11-28", 540, 30) == m  # thứ 7
    assert violation([m], "2026-11-27", 540, 30) is None  # thứ 6


def test_guard_replays_the_rule_digit_check(snap):
    said = "Từ giờ đừng xếp việc sau 21h nhé"
    args = {"text": said, "kind": "rule", "rule": {"type": "no_after", "end": 1320}}
    kept, notes = guard_ops(snap, [Op(id="op1", type="remember", args=args, preview="Ghi nhớ")], said)
    assert not kept and notes


# ------------------------------------------------------------------ bất biến 3: biệt danh


# ------------------------------------------------------------------ hồi quy sau khi phát lại kết quả eval v24/v25 qua guard mới
# Các ca dưới đây là đề xuất ĐÚNG của v24/v25 mà guard sau gói P1 chặn oan (phát hiện bằng chỉ số E2E/revalidation).


def _yoga(snap):
    snap.task_series = [
        TaskSeries.model_validate(
            {
                "id": "s1",
                "title": "Lớp Yoga",
                "label_id": "sk",
                "first_date": "2026-11-23",
                "until": "2026-12-31",
                "cadence": "weekly",
                "weekdays": [0, 2],
                "start": 1080,
                "duration": 60,
            }
        )
    ]
    snap.supports_series = True
    return snap


def test_same_day_move_of_one_occurrence_is_not_a_same_title_pick(snap):
    """SR03: các buổi cùng chuỗi khác nhau ở ngày (thẻ nêu ngày giờ gốc), không phải việc cùng tên cần đối chiếu."""
    ctx = Ctx(snap=_yoga(snap), user_message="Riêng thứ 4 này lớp Yoga lùi sang 19h nhé, các tuần khác giữ nguyên")
    result = run_tool(ctx, "propose_schedule", {"task_id": "s1:2026-11-25", "date": "2026-11-25", "start": "19:00", "user_specified": True})
    assert result["ok"], result
    kept, notes = guard_ops(ctx.snap, ctx.ops, ctx.user_message)
    assert len(kept) == 1 and not notes


def test_occurrence_named_by_another_weekday_still_asks(snap):
    """Nói thứ 2 (buổi khác cùng chuỗi) mà chọn buổi thứ 4 khi dời trong ngày: hỏi lại (bất biến 1, cấu trúc chữ số)."""
    ctx = Ctx(snap=_yoga(snap), user_message="Buổi yoga thứ 2 lùi sang 19h nhé")
    result = run_tool(ctx, "propose_schedule", {"task_id": "s1:2026-11-25", "date": "2026-11-25", "start": "19:00", "user_specified": True})
    assert _asks(result) and not ctx.ops
    monday = {"task_id": "s1:2026-11-23", "date": "2026-11-23", "start": "19:00", "user_specified": True}
    assert run_tool(ctx, "propose_schedule", monday)["ok"]


def test_weekday_digit_alone_does_not_demand_clock_digits(snap):
    """LL03: "chiều thứ 5" - số 5 là thứ, giờ nói bằng chữ: không đòi 13/18 là chữ số. Giờ có chữ số thì vẫn kiểm."""
    said = "Nhớ giúp mình chiều thứ 5 nào mình cũng bận, đừng xếp gì vào đó nhé"
    assert _remember(snap, said, rule_type="busy", days=["t5"], start="13:00", end="18:00")[0]["ok"]
    assert "error" in _remember(snap, "Thứ 5 mình bận sau 21h", rule_type="no_after", days=["t5"], end="22:00")[0]
    assert "error" in _remember(snap, said, rule_type="busy", days=["t6"], start="13:00", end="18:00")[0]
