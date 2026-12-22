"""Bất biến 1–3 (gói P1), kiểm bằng cấu trúc: trường đã lưu, tên trùng hệt, luật đã nhớ. Mã không đọc câu người dùng.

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


def test_s1a_identical_titles_carry_peer_ids_so_the_card_leaves_them_unticked(snap):
    """Mô hình chọn việc; mã không đọc câu. Việc có bản cùng tên luôn mang peer_ids: thẻ để trống ô chọn, app kiểm lại tập này."""
    snap = _moms(snap)
    slot = {"date": TOMORROW, "start": "09:00"}
    for tid, other in (("gm1", "gm2"), ("gm2", "gm1")):
        for tool, args in [
            ("propose_schedule", {"task_id": tid, **slot}),
            ("propose_complete", {"task_id": tid}),
            ("propose_update_task", {"task_id": tid, "discard": "task"}),
        ]:
            ctx = Ctx(snap=snap)
            assert run_tool(ctx, tool, args)["ok"] and ctx.ops[0].args["peer_ids"] == [other]
            assert ctx.ops[0].args["pick_unconfirmed"] is True  # cho app bản cũ
    found = run_tool(Ctx(snap=snap), "get_tasks", {"query": "gọi mẹ"})
    groups = {row["id"]: row.get("same_title_group") for row in found["tasks"]}
    assert groups["gm1"] == groups["gm2"] is not None and "hỏi lại" in found["note"]


def test_s1a_complete_of_a_twin_names_distinguishing_fields(snap):
    snap = _moms(snap)
    ctx = Ctx(snap=snap)
    result = run_tool(ctx, "propose_complete", {"task_id": "gm1"})
    assert result["preview"] == "Đánh dấu xong “Gọi mẹ” (chưa có ngày · 15 phút · Cá nhân)"
    op = ctx.ops[0]
    assert op.risk == "medium" and op.args["peer_ids"] == ["gm2"]
    assert (op.args["original_date"], op.args["original_start"]) == (None, None)


def test_s1c_week_plan_single_pick_of_identical_titles_carries_peers(snap):
    snap = _moms(snap)
    plan = {"date_from": TOMORROW, "date_to": "2026-11-27"}
    ctx = Ctx(snap=snap)
    assert len(run_tool(ctx, "propose_week_plan", {**plan, "task_ids": ["gm2"]})["placed"]) == 1
    assert ctx.ops[0].args["peer_ids"] == ["gm1"] and ctx.ops[0].args["group"] is False
    # cả nhóm: group=true
    ctx = Ctx(snap=snap)
    assert len(run_tool(ctx, "propose_week_plan", {**plan, "task_ids": ["gm1", "gm2"]})["placed"]) == 2
    assert all(op.args["group"] is True for op in ctx.ops)


def test_s1e_guard_recomputes_peers_on_a_clean_snapshot(snap):
    snap = _moms(snap)
    args = {"task_id": "gm2", "title": "Gọi mẹ", "date": TOMORROW, "start": 540, "duration": 30, "peer_ids": []}
    forged = Op(id="op1", type="schedule", args=args, preview="Xếp “Gọi mẹ”", risk="low")
    kept, notes = guard_ops(snap, [forged])
    assert [op.args["peer_ids"] for op in kept] == [["gm1"]] and not notes


def test_guard_rejects_complete_whose_original_time_changed(snap):
    args = {"task_id": "t20", "title": "x", "original_date": "2026-11-21", "original_start": 840}
    kept, notes = guard_ops(snap, [Op(id="op1", type="complete", args=args, preview="Xong")])
    assert not kept and notes


# ------------------------------------------------------------------ bất biến 2: luật đã nhớ


def _remember(snap, message, **args):
    ctx = Ctx(snap=snap)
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


def test_guard_replays_the_rule_text_check(snap):
    # text của luật ghi 21h nhưng luật là 22:00: hai trường do mô hình viết không khớp nhau
    said = "Từ giờ đừng xếp việc sau 21h nhé"
    args = {"text": said, "kind": "rule", "rule": {"type": "no_after", "end": 1320}}
    kept, notes = guard_ops(snap, [Op(id="op1", type="remember", args=args, preview="Ghi nhớ")])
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
    ctx = Ctx(snap=_yoga(snap))
    result = run_tool(ctx, "propose_schedule", {"task_id": "s1:2026-11-25", "date": "2026-11-25", "start": "19:00", "user_specified": True})
    assert result["ok"], result
    kept, notes = guard_ops(ctx.snap, ctx.ops)
    assert len(kept) == 1 and not notes


def test_rule_days_are_the_models_reading_and_the_card_spells_them(snap):
    """Thứ nào là do mô hình hiểu; mã không đối chiếu với câu người dùng. Thẻ ghi rõ các thứ để người dùng tự kiểm."""
    said = "Nhớ giúp mình chiều thứ 5 nào mình cũng bận, đừng xếp gì vào đó nhé"
    assert _remember(snap, said, rule_type="busy", days=["t5"], start="13:00", end="18:00")[0]["ok"]
    result = _remember(snap, said, rule_type="busy", days=["t6"], start="13:00", end="18:00")[0]
    assert result["ok"] and "thứ 6" in result["preview"]
    # text ghi giờ khác giờ của luật thì vẫn lỗi (nhất quán giữa hai trường mô hình viết)
    assert "error" in _remember(snap, "Thứ 5 mình bận sau 21h", rule_type="no_after", days=["t5"], end="22:00")[0]
