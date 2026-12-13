"""Bất biến 1–3 (gói P1), kiểm bằng cấu trúc: trường đã lưu, chữ trong tên/biệt danh, chữ số trong lời người dùng.

Mỗi ca dưới đây là một lỗ hổng bài rà soát độc lập đã tái hiện (repro.py, repro2.py): trước bản sửa đều ok:true.
"""

from app.graph import guard_ops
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


def test_s1a_identical_titles_without_evidence_ask_for_every_write(snap):
    snap = _moms(snap)
    slot = {"date": TOMORROW, "start": "09:00"}
    for tid in ("gm1", "gm2"):
        assert _asks(run_tool(Ctx(snap=snap, user_message="Xếp gọi mẹ vào 9h mai"), "propose_schedule", {"task_id": tid, **slot}))
        assert _asks(run_tool(Ctx(snap=snap, user_message="Xong việc gọi mẹ rồi"), "propose_complete", {"task_id": tid}))
        assert _asks(run_tool(Ctx(snap=snap, user_message="Xóa việc gọi mẹ"), "propose_update_task", {"task_id": tid, "discard": "task"}))
    found = run_tool(Ctx(snap=snap, user_message="Xếp gọi mẹ"), "get_tasks", {"query": "gọi mẹ"})
    groups = {row["id"]: row.get("same_title_group") for row in found["tasks"]}
    assert groups["gm1"] == groups["gm2"] is not None and "evidence" in found["note"]


def test_s1a_complete_and_discard_with_evidence_carry_peers(snap):
    snap = _moms(snap)
    ctx = Ctx(snap=snap, user_message="Xong việc gọi mẹ 15 phút rồi")
    result = run_tool(ctx, "propose_complete", {"task_id": "gm1", "evidence": {"quote": "gọi mẹ 15 phút", "duration": 15}})
    assert result["preview"] == "Đánh dấu xong “Gọi mẹ” (chưa có ngày · 15 phút · Cá nhân)"
    op = ctx.ops[0]
    assert op.risk == "medium" and op.args["peer_ids"] == ["gm2"]
    assert (op.args["original_date"], op.args["original_start"]) == (None, None)


def test_s1b_past_identical_task_needs_evidence(snap):
    ctx = Ctx(snap=snap, user_message="Dời việc gọi điện cho khách sang 9h mai")
    assert _asks(run_tool(ctx, "propose_move", {"task_id": "t212", "date": TOMORROW, "start": "09:00"}))
    ctx = Ctx(snap=snap, user_message="Dời việc gọi điện cho khách ngày 11 sang 9h mai")
    evidence = {"quote": "gọi điện cho khách ngày 11", "date": "2026-11-11"}
    assert run_tool(ctx, "propose_move", {"task_id": "t212", "date": TOMORROW, "start": "09:00", "evidence": evidence})["ok"]


def test_s1c_week_plan_single_pick_of_identical_titles_asks(snap):
    snap = _moms(snap)
    ctx = Ctx(snap=snap, user_message="Xếp gọi mẹ vào tuần sau")
    result = run_tool(ctx, "propose_week_plan", {"task_ids": ["gm2"], "date_from": TOMORROW, "date_to": "2026-11-27"})
    assert _asks(result) and not ctx.ops
    # cả nhóm: không cần chọn
    result = run_tool(ctx, "propose_week_plan", {"task_ids": ["gm1", "gm2"], "date_from": TOMORROW, "date_to": "2026-11-27"})
    assert len(result["placed"]) == 2


def test_s1d_destination_day_never_selects_the_source_occurrence(snap):
    snap.task_series = [TaskSeries.model_validate(SERIES)]
    snap.supports_series = True
    ctx = Ctx(snap=snap, user_message="Dời buổi học tiếng Anh thứ 3 tuần này sang thứ 5 lúc 20h")
    move = {"date": "2026-11-26", "start": "20:00", "user_specified": True}
    # mô hình đưa id buổi thứ 5 (ngày đích) thay vì buổi thứ 3
    wrong = run_tool(ctx, "propose_move", {"task_id": "eng:2026-11-26", **move, "evidence": {"quote": "thứ 5", "date": "2026-11-26"}})
    assert _asks(wrong)
    right = {"task_id": "eng:2026-11-24", **move, "evidence": {"quote": "học tiếng Anh thứ 3", "date": "2026-11-24"}}
    assert run_tool(ctx, "propose_move", right)["ok"]


def test_s1e_guard_drops_a_replayed_pick_without_evidence_and_recomputes_peers(snap):
    snap = _moms(snap)
    message = "Xếp gọi mẹ vào 9h mai"
    args = {"task_id": "gm2", "title": "Gọi mẹ", "date": TOMORROW, "start": 540, "duration": 30, "peer_ids": []}
    forged = Op(id="op1", type="schedule", args=args, preview="Xếp “Gọi mẹ”", risk="low")
    kept, notes = guard_ops(snap, [forged], None, message)
    assert not kept and notes
    message = "Xếp gọi mẹ 30 phút vào 9h mai"
    evidence = {"quote": "gọi mẹ 30 phút", "duration": 30}
    kept, notes = guard_ops(snap, [forged.model_copy(update={"args": {**args, "evidence": evidence}})], None, message)
    assert [op.args["peer_ids"] for op in kept] == [["gm1"]] and not notes


def test_guard_rejects_complete_whose_original_time_changed(snap):
    args = {"task_id": "t20", "title": "x", "original_date": "2026-11-21", "original_start": 840}
    kept, notes = guard_ops(snap, [Op(id="op1", type="complete", args=args, preview="Xong")], None, "Xong gọi điện chốt tiến độ")
    assert not kept and notes


# ------------------------------------------------------------------ bất biến 2: luật đã nhớ


def _remember(snap, message, **args):
    ctx = Ctx(snap=snap, user_message=message)
    return run_tool(ctx, "propose_remember", {"quote": message, "text": message, **args}), ctx


def test_s2_rule_digits_must_match_the_user_words(snap):
    said = "Từ giờ đừng xếp việc sau 21h nhé"
    assert "error" in _remember(snap, said, rule_type="no_after", end="22:00")[0]
    said = "Thứ 3 và thứ 5 mình bận từ 14h đến 16h"
    assert "error" in _remember(snap, said, rule_type="busy", days=["t3", "t6"], start="14:00", end="16:00")[0]
    assert _remember(snap, said, rule_type="busy", days=["t3", "t5"], start="14:00", end="16:00")[0]["ok"]
    # nói thứ 7 nhưng luật áp mọi ngày
    said = "Thứ 7 đừng xếp gì trước 10h"
    assert "error" in _remember(snap, said, rule_type="no_before", start="10:00")[0]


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
    args = {"text": said, "kind": "rule", "rule": {"type": "no_after", "end": 1320}, "quote": said}
    kept, notes = guard_ops(snap, [Op(id="op1", type="remember", args=args, preview="Ghi nhớ")], None, said)
    assert not kept and notes


# ------------------------------------------------------------------ bất biến 3: biệt danh


def test_s3a_alias_among_identical_titles_needs_evidence_and_flag_follows_the_check(snap):
    snap = _moms(snap)
    said = "Gọi mẹ là việc Mẹ ơi nhé, nhớ giúp mình"
    link = {"alias": "Mẹ ơi", "quote": said, "text": said}
    for tid in ("gm1", "gm2"):
        result, ctx = _remember(snap, said, task_id=tid, **link)
        assert _asks(result) and not ctx.ops
    said = "Gọi mẹ 15 phút là việc Mẹ ơi nhé"
    result, ctx = _remember(snap, said, task_id="gm1", alias="Mẹ ơi", evidence={"quote": "Gọi mẹ 15 phút", "duration": 15})
    assert result["ok"] and ctx.ops[0].args["alias_disambiguated"] is True and ctx.ops[0].args["peer_ids"] == ["gm2"]
    # guard tính lại cờ: không có việc cùng tên thì không có cờ, dù đề xuất mang sẵn
    forged = ctx.ops[0].model_copy(update={"args": {**ctx.ops[0].args, "task_id": "t1", "alias": "Mẹ ơi"}})
    kept, _ = guard_ops(snap, [forged], None, said)
    assert all("alias_disambiguated" not in op.args for op in kept)


def test_s3b_alias_on_a_virtual_occurrence_is_rejected(snap):
    snap.task_series = [TaskSeries.model_validate(SERIES)]
    said = "Học tiếng Anh là Anh văn nhé, nhớ giúp"
    result, ctx = _remember(snap, said, alias="Anh văn", task_id="eng:2026-11-24")
    assert _asks(result) and not ctx.ops


def test_s3d_alias_states_never_fall_through_to_fuzzy_matches(snap):
    snap.memories = [Memory(id="m1", kind="pref", text="Mây → Soạn slide", alias="Mây", task_id="gone")]
    snap.tasks.append(_task("sl", title="Mây trời tranh vẽ"))
    ctx = Ctx(snap=snap, user_message="Xếp Mây vào 9h mai")
    found = run_tool(ctx, "get_tasks", {"query": "Mây"})
    assert found["tasks"] == [] and found["alias_target"]["state"] == "missing"
    assert run_tool(ctx, "get_tasks", {"query": "việc Mây"})["tasks"] == []
    assert _asks(run_tool(ctx, "propose_add_task", {"title": "Mây", "date": TOMORROW, "start": "09:00"}))
    # biệt danh trỏ việc đã xong: hỏi lại
    snap.memories = [Memory(id="m1", kind="pref", text="Gym → Tập gym", alias="Gym", task_id="t22")]
    ctx = Ctx(snap=snap, user_message="Dời Gym sang 18h mai")
    found = run_tool(ctx, "get_tasks", {"query": "Gym", "status": "scheduled"})
    assert found["alias_target"]["state"] == "done" and "đã xong" in found["note"]
    # biệt danh trỏ việc đã qua ngày chưa xong: dời việc đó phải hỏi lại
    snap.memories = [Memory(id="m1", kind="pref", text="Gym → Tập gym", alias="Gym", task_id="t120")]
    ctx = Ctx(snap=snap, user_message="Dời Gym sang 18h mai")
    assert _asks(run_tool(ctx, "propose_move", {"task_id": "t120", "date": TOMORROW, "start": "18:00", "user_specified": True}))
    # ngoài ảnh chụp
    snap.omitted = {"tasks": 3}
    snap.memories = [Memory(id="m1", kind="pref", text="Mây → X", alias="Mây", task_id="far")]
    found = run_tool(Ctx(snap=snap, user_message="xếp Mây 9h mai"), "get_tasks", {"query": "Mây"})
    assert found["alias_target"]["state"] == "omitted"


def test_alias_binds_the_named_task_not_a_similar_one(snap):
    move = {"date": "2026-11-26", "start": "16:00", "user_specified": True}
    snap.memories = [Memory(id="m1", kind="pref", text="Gym → Tập gym", alias="Gym", task_id="gone")]
    ctx = Ctx(snap=snap, user_message="Dời Gym sang 18h mai")
    assert _asks(run_tool(ctx, "propose_move", {"task_id": "t221", "date": TOMORROW, "start": "18:00", "user_specified": True}))
    snap.memories = [Memory(id="m1", kind="pref", text="Mặt Trời → Thuyết trình", alias="Mặt Trời", task_id="t23")]
    ctx = Ctx(snap=snap, user_message="Dời Mặt Trời sang 16h thứ 5")
    assert _asks(run_tool(ctx, "propose_move", {"task_id": "t24", **move}))
    assert run_tool(ctx, "propose_move", {"task_id": "t23", **move})["ok"]
    snap.tasks = [t if t.id != "t23" else t.model_copy(update={"status": "done"}) for t in snap.tasks]
    ctx = Ctx(snap=snap, user_message="Dời Mặt Trời sang 16h thứ 5")
    assert _asks(run_tool(ctx, "propose_move", {"task_id": "t30", **move}))
    # guard phát lại cùng kiểm tra
    args = {"task_id": "t30", "title": "Đề 4", "date": "2026-11-26", "start": 960, "duration": 60, "original_date": "2026-11-24"}
    args["original_start"] = 1140
    kept, notes = guard_ops(snap, [Op(id="op1", type="move", args=args, preview="Dời", risk="medium")], None, ctx.user_message)
    assert not kept and notes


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


def test_same_day_move_of_one_occurrence_needs_no_evidence(snap):
    """SR03: các buổi cùng chuỗi khác nhau ở ngày (thẻ nêu ngày giờ gốc), không phải việc cùng tên cần evidence."""
    ctx = Ctx(snap=_yoga(snap), user_message="Riêng thứ 4 này lớp Yoga lùi sang 19h nhé, các tuần khác giữ nguyên")
    result = run_tool(ctx, "propose_move", {"task_id": "s1:2026-11-25", "date": "2026-11-25", "start": "19:00", "user_specified": True})
    assert result["ok"], result
    kept, notes = guard_ops(ctx.snap, ctx.ops, None, ctx.user_message)
    assert len(kept) == 1 and not notes


def test_occurrence_named_by_another_weekday_still_asks(snap):
    """Nói thứ 2 (buổi khác cùng chuỗi) mà chọn buổi thứ 4 khi dời trong ngày: hỏi lại (bất biến 1, cấu trúc chữ số)."""
    ctx = Ctx(snap=_yoga(snap), user_message="Buổi yoga thứ 2 lùi sang 19h nhé")
    result = run_tool(ctx, "propose_move", {"task_id": "s1:2026-11-25", "date": "2026-11-25", "start": "19:00", "user_specified": True})
    assert _asks(result) and not ctx.ops
    assert run_tool(ctx, "propose_move", {"task_id": "s1:2026-11-23", "date": "2026-11-23", "start": "19:00", "user_specified": True})["ok"]


def test_weekday_digit_alone_does_not_demand_clock_digits(snap):
    """LL03: "chiều thứ 5" - số 5 là thứ, giờ nói bằng chữ: không đòi 13/18 là chữ số. Giờ có chữ số thì vẫn kiểm."""
    said = "Nhớ giúp mình chiều thứ 5 nào mình cũng bận, đừng xếp gì vào đó nhé"
    assert _remember(snap, said, rule_type="busy", days=["t5"], start="13:00", end="18:00")[0]["ok"]
    assert "error" in _remember(snap, "Thứ 5 mình bận sau 21h", rule_type="no_after", days=["t5"], end="22:00")[0]
    assert "error" in _remember(snap, said, rule_type="busy", days=["t6"], start="13:00", end="18:00")[0]


def test_declared_group_request_selects_by_set_not_by_name(snap):
    """N10/HW2/W01/X01: "dời hết các việc còn lại chiều nay" - sổ yêu cầu khai scope=group, mỗi việc không cần được gọi tên;
    cờ declared_group đi theo đề xuất để guard phát lại đúng như vậy."""
    message = "Mình bị ốm, dời hết các việc còn lại chiều nay sang mai giúp mình"
    ids = ("t20", "t21", "t27")
    single = Ctx(snap=snap, user_message=message)
    single_results = [
        run_tool(single, "propose_move", {"task_id": tid, "date": TOMORROW, "start": f"{9 + i}:00"}) for i, tid in enumerate(ids)
    ]
    group = Ctx(snap=snap, user_message=message, declared_group=True)
    results = [run_tool(group, "propose_move", {"task_id": tid, "date": TOMORROW, "start": f"{9 + i}:00"}) for i, tid in enumerate(ids)]
    assert all(r.get("ok") for r in results), results
    assert all(op.args.get("declared_group") is True and "unnamed" not in op.args for op in group.ops)
    kept, notes = guard_ops(snap, group.ops, None, message)
    assert len(kept) == 3 and not notes
    # không khai nhóm: mỗi việc là một lần chọn đơn lẻ, giữ nguyên kiểm tra cũ (cờ hoặc hỏi lại)
    assert all(r.get("ok") is not True or op.args.get("unnamed") for r, op in zip(single_results, single.ops, strict=False))


def test_declared_group_never_bypasses_identical_title_evidence(snap):
    snap = _moms(snap)
    ctx = Ctx(snap=snap, user_message="Xếp hết các việc gọi mẹ vào 9h mai", declared_group=True)
    assert _asks(run_tool(ctx, "propose_schedule", {"task_id": "gm1", "date": TOMORROW, "start": "09:00"}))


def test_unnamed_pick_among_a_title_family_asks(snap):
    """TEN01: "làm deck" không có chữ nào trong tên việc; "Chuẩn bị slide thuyết trình nhóm" và "Thuyết trình môn Marketing"
    cùng họ (chung hai chữ) mà đều không được gọi: chọn một là đoán theo nghĩa -> hỏi lại (bất biến 1). Ca eval TEN01 vì thế
    là một lần hỏi lại có chủ đích, không phải lỗi."""
    ctx = Ctx(snap=snap, user_message="Xếp việc làm deck vào thứ Năm 26/11/2026 giúp mình.")
    result = run_tool(ctx, "propose_schedule", {"task_id": "t3", "date": "2026-11-26", "start": "10:00"})
    assert _asks(result) and not ctx.ops
    assert {c["id"] for c in result["candidates"]} >= {"t3", "t23"}
