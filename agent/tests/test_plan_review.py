import pytest

from app.guard import guard_ops
from app.schemas import BusyBlock
from app.tools import Ctx, run_tool


def test_finish_at_deadline_and_one_minute_late(snap):
    day = "2026-11-23"
    task = snap.tasks[0].model_copy(update={"date": None, "start": None, "status": "inbox", "duration": 60, "due": day, "due_time": 600})
    snap = snap.model_copy(update={"tasks": [task], "task_series": [], "external_busy": []})
    args = {"task_id": task.id, "date": day, "start": 540}
    assert run_tool(Ctx(snap=snap), "propose_schedule", args)["ok"]
    task.due_time = 599
    # trễ hạn một phút: không chặn, đề xuất mang cờ after_due (thẻ để trống ô chọn)
    late = Ctx(snap=snap)
    assert run_tool(late, "propose_schedule", args)["after_due"] == day and late.ops[0].risk == "medium"
    ctx = Ctx(snap=snap)
    assert run_tool(ctx, "propose_schedule", {**args, "user_specified": True})["after_due"] == day
    kept, notes = guard_ops(snap, ctx.ops)
    assert not notes and kept[0].args["deadline_minute"] == 599


def test_same_deadline_for_move_resize_and_week_plan(snap):
    day = "2026-11-23"
    task = snap.tasks[0].model_copy(update={"date": day, "start": 480, "status": "scheduled", "duration": 60, "due": day, "due_time": 600})
    snap = snap.model_copy(update={"tasks": [task], "task_series": [], "external_busy": [], "memories": []})
    move = {"task_id": task.id, "date": day, "start": 540}
    assert run_tool(Ctx(snap=snap), "propose_schedule", move)["ok"]
    task.due_time = 599
    assert run_tool(Ctx(snap=snap), "propose_schedule", move)["after_due"] == day
    task.start, task.duration, task.due_time = 540, 30, 600
    for duration in (60, 61):
        ctx = Ctx(snap=snap)
        assert run_tool(ctx, "propose_update_task", {"task_id": task.id, "duration": duration})["ok"]
        kept, notes = guard_ops(snap, ctx.ops)
        assert not notes and bool(kept[0].args.get("after_due")) == (duration == 61)
    task.date, task.start, task.status, task.duration = None, None, "inbox", 60
    for deadline in (540, 539):  # Trợ lý tự xếp sớm nhất 08:00: 60 phút xong lúc 09:00
        task.due_time = deadline
        ctx = Ctx(snap=snap)
        result = run_tool(ctx, "propose_week_plan", {"task_ids": [task.id], "date_from": day, "date_to": day})
        # giờ ngoài khung thường được báo ngay cho mô hình (để nói rõ trong câu trả lời), không đợi bước kiểm cuối
        late = deadline == 539
        assert bool(result["placed"][0].get("off_hours")) == late and ("off_hours_note" in result) == late
        kept, notes = guard_ops(snap, ctx.ops)
        op = kept[0]
        assert not notes and op.args["start"] + 60 <= deadline  # không bao giờ trễ hạn
        # vừa kịp trong khung tự xếp thì 08:00; trễ một phút thì chỉ còn giờ ngoài khung, thẻ gắn cờ off_hours
        assert (op.args["start"], bool(op.args.get("off_hours"))) == ((480, False) if deadline == 540 else (op.args["start"], True))


def test_revising_one_draft_never_reuses_its_approval_id(snap):
    snap = snap.model_copy(update={"tasks": []})
    ctx = Ctx(snap=snap)
    first = run_tool(ctx, "propose_add_task", {"title": "Gọi điện"})["op_id"]
    other = run_tool(ctx, "propose_add_task", {"title": "Soạn slide"})["op_id"]
    assert run_tool(ctx, "withdraw_pending", {})["error_code"] == "INVALID_ARGUMENT"
    assert run_tool(ctx, "withdraw_pending", {"draft_ids": ["op99"]})["error_code"] == "NOT_FOUND"
    assert run_tool(ctx, "withdraw_pending", {"draft_ids": [first]})["remaining_ids"] == [other]
    revised = run_tool(ctx, "propose_add_task", {"title": "Gọi điện", "date": "2026-11-23", "start": "09:00"})["op_id"]
    assert revised not in {first, other}
    assert [o.id for o in ctx.ops if o.id not in ctx.withdrawn_ids] == [other, revised]


def test_rule_time_matches_the_quoted_request(snap):
    """Giờ của luật phải là chữ số người dùng viết (18, không phải 8); thẻ ghi giờ và khoảng thật sự bị chặn."""
    quote = "Từ giờ đừng xếp việc sau 18 giờ"
    args = {"text": quote, "rule_type": "no_after"}
    ctx = Ctx(snap=snap, user_message=quote)
    assert "error" in run_tool(ctx, "propose_remember", {**args, "end": "08:00"}) and not ctx.ops
    preview = run_tool(ctx, "propose_remember", {**args, "end": "18:00"})["preview"]
    assert preview == f"Ghi nhớ: “{quote}” — luật: không xếp việc kết thúc sau 18:00, mọi ngày (chặn 18:00–24:00 mọi ngày) · lâu dài"
    assert ctx.ops[0].args["rule"] == {"type": "no_after", "end": 1080}
    # luật tự áp lên mọi lần xếp sau này: thẻ không tích sẵn
    assert ctx.ops[0].risk == "medium"


def test_partial_calendar_cannot_report_a_missing_day_as_free(snap):
    day = "2026-11-23"
    snap.incomplete_calendar_dates = [day]
    result = run_tool(Ctx(snap=snap), "get_calendar", {"date_from": day, "date_to": day})
    assert "error" in result
    other = "2026-11-24"
    assert "days" in run_tool(Ctx(snap=snap), "get_calendar", {"date_from": other, "date_to": other})
    snap.covered_dates = [day]
    snap.additional_busy = [BusyBlock(date=day, start=540, duration=60)]
    result = run_tool(Ctx(snap=snap), "propose_add_task", {"title": "Hẹn", "date": day, "start": 555, "duration": 30})
    assert "trùng" in result["error"].lower()


def test_duration_in_minutes_reaches_the_reviewed_op(snap):
    ctx = Ctx(snap=snap)
    assert run_tool(ctx, "propose_add_task", {"title": "Viết tài liệu", "duration": 90})["ok"]
    kept, notes = guard_ops(snap, ctx.ops)
    assert not notes and kept[0].args["duration"] == 90


# mô hình quy đổi "1 tiếng rưỡi" ra 90 phút; mã không đọc đơn vị bằng chữ
@pytest.mark.parametrize("duration", [1.5, "1,5", "1.5 tiếng", "1h30", "nửa giờ", "45 phút", "25 giờ"])
def test_invalid_or_unitless_fraction_creates_no_draft(snap, duration):
    ctx = Ctx(snap=snap)
    assert "error" in run_tool(ctx, "propose_add_task", {"title": "Viết tài liệu", "duration": duration})
    assert not ctx.ops


def test_task_search_matches_folded_words_without_synonyms(snap):
    ctx = Ctx(snap=snap)
    ctx.snap.tasks = [next(t for t in snap.tasks if t.id == "t3")]
    assert run_tool(ctx, "get_tasks", {"query": "slide thuyet trinh"})["tasks"][0]["id"] == "t3"
    # không còn bảng từ đồng nghĩa: mô hình tra bằng chính chữ trong tên việc
    assert run_tool(ctx, "get_tasks", {"query": "làm deck"})["count"] == 0
    assert run_tool(ctx, "get_tasks", {"query": "boongdecker"})["count"] == 0
    # tên mới không trùng chữ với việc có sẵn: thẻ ghi rõ là thêm việc mới
    assert run_tool(ctx, "propose_add_task", {"title": "Làm deck"})["preview"].startswith("Thêm “Làm deck”")


def test_reject_misspelled_duration_and_repeated_day(snap):
    ctx = Ctx(snap=snap)
    assert "duraton" in run_tool(ctx, "propose_add_task", {"title": "Test", "duraton": 90})["error"]
    assert not ctx.ops
    for day in ("2026-11-23", "2026-11-24", "2026-11-24"):
        run_tool(ctx, "propose_add_task", {"title": "Gọi bác Minh", "date": day})
    assert len(ctx.ops) == 2
    duplicate = ctx.ops[-1].model_copy(update={"id": "op3"})
    kept, notes = guard_ops(snap, [*ctx.ops, duplicate])
    assert len(kept) == 2 and notes


def test_weekday_shorthand_retains_structured_rule(snap):
    quote = "Mình đi gym tối thứ 2, 4, 6 từ 18h đến 19h30, nhớ né giờ đó ra nhé"
    args = dict(text=quote, rule_type="busy", start="18:00", end="19:30")
    ctx = Ctx(snap=snap, user_message=quote)
    assert run_tool(ctx, "propose_remember", {**args, "days": ["t2", "t4", "t6"]})["preview"].endswith(
        "luật: bận thứ 2, thứ 4, thứ 6, 18:00–19:30 · lâu dài"
    )
    assert ctx.ops[0].args["rule"]["days"] == ["t2", "t4", "t6"]


def test_rule_preview_spells_out_type_days_times_label_and_validity(snap):
    from app.memory import describe
    from app.schemas import Rule

    said = "Tôi luôn bận trưa thứ hai và tư, 11h45–13h15 trong tuần này. Nhớ tránh giờ đó."
    ctx = Ctx(snap=snap, user_message=said)
    label = snap.labels[0].id
    args = dict(text="Bận trưa thứ 2 và thứ 4", rule_type="busy", days=["t4", "t2"], start="11:45", end="13:15")
    scope = dict(label_id=label, valid_from="2026-11-23", valid_until="2026-11-29")
    preview = run_tool(ctx, "propose_remember", {**args, **scope})["preview"]
    assert preview == (
        f"Ghi nhớ: “Bận trưa thứ 2 và thứ 4” — luật: bận thứ 2, thứ 4, 11:45–13:15 · chỉ nhãn {ctx.label_name(label)} · "
        "từ ngày mai 23/11 · đến hết ngày 29/11 (Chủ nhật)"
    )
    assert describe(Rule.model_validate({"type": "day_off", "days": ["cn", "t7"]})) == "nghỉ cả ngày thứ 7, Chủ nhật"
    assert describe(Rule.model_validate({"type": "no_before", "start": 480})) == "không xếp việc bắt đầu trước 08:00, mọi ngày"


def test_group_plan_keeps_every_selected_task(snap):
    task = next(t for t in snap.tasks if t.id == "t3")
    snap.tasks = [task.model_copy(update={"title": f"Slide nhóm {i}", "id": str(i), "duration": 30}) for i in range(500)]
    ctx = Ctx(snap=snap, user_message="Xếp tất cả slide vào tuần tới")
    found = run_tool(ctx, "get_tasks", {"query": "slide"})
    assert found["truncated"] and len(found["tasks"]) == 40
    ids = [row["id"] for row in found["tasks"][:12]]
    result = run_tool(ctx, "propose_week_plan", {"task_ids": ids, "date_from": "2026-11-23", "date_to": "2026-11-29"})
    assert sorted(row["id"] for row in result["placed"]) == sorted(ids)


def test_guard_checks_all_rules_without_replaying_the_schedule(snap, monkeypatch):
    import app.guard as guard

    ctx = Ctx(snap=snap, user_message="Đừng xếp sau 18 giờ. Thứ 2 mình nghỉ.")
    for args in [
        {"text": "Đừng xếp sau 18 giờ", "rule_type": "no_after", "end": "18:00"},
        {"text": "Thứ 2 mình nghỉ", "rule_type": "day_off", "days": ["t2"]},
    ]:
        assert run_tool(ctx, "propose_remember", args)["ok"]
    assert run_tool(ctx, "propose_add_task", {"title": "Viết tài liệu", "date": "2026-11-23", "start": "19:00", "duration": 30})["ok"]
    count = 0
    validate = guard._validate_ops

    def counted(*args, **kwargs):
        nonlocal count
        count += 1
        return validate(*args, **kwargs)

    monkeypatch.setattr(guard, "_validate_ops", counted)
    kept, notes = guard_ops(snap, ctx.ops, user_message=ctx.user_message)
    assert count == 1 and not notes
    assert kept[-1].args["incompatible_with"] == ["op1", "op2"]


@pytest.mark.parametrize("order", [("de 4", "on chuong 4 giai tich"), ("on chuong 4 giai tich", "de 4")])
def test_overlapping_queries_do_not_shadow_other_actions(snap, order):
    ctx = Ctx(snap=snap, user_message="xep viec on chuong 4 giai tich vao sang thu 7, va doi viec de 4 sang 20h cung ngay")
    for query in order:
        run_tool(ctx, "get_tasks", {"query": query})
    assert run_tool(ctx, "propose_schedule", {"task_id": "t4", "date": "2026-11-28", "start": "11:00"})["ok"]
    assert run_tool(ctx, "propose_schedule", {"task_id": "t30", "date": "2026-11-24", "start": "20:00"})["ok"]


def test_a_time_the_user_named_wins_over_the_period_they_declared(snap):
    """Trợ lý tự chọn giờ thì phải nằm trong buổi đã khai; người dùng nói rõ giờ thì giờ đó thắng, thẻ gắn cờ ngoài buổi."""
    day = "2026-11-23"
    task = snap.tasks[0].model_copy(update={"date": None, "start": None, "status": "inbox", "duration": 30, "due": None, "due_time": None})
    snap = snap.model_copy(update={"tasks": [task], "task_series": [], "external_busy": []})
    args = {"task_id": task.id, "date": day, "start": "17:00", "task_period": "toi"}
    assert "error" in run_tool(Ctx(snap=snap), "propose_schedule", args)
    chosen = Ctx(snap=snap)
    assert run_tool(chosen, "propose_schedule", {**args, "user_specified": True})["ok"]
    assert chosen.ops[0].args["outside_window"]
    kept, notes = guard_ops(snap, chosen.ops)
    assert kept and not notes and kept[0].risk == "medium"  # thẻ để trống ô chọn
