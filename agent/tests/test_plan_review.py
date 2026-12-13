import pytest
from langchain_core.messages import AIMessage, HumanMessage

from app.graph import guard_ops, last_user_text
from app.schemas import BusyBlock
from app.tools import Ctx, run_tool


def test_finish_at_deadline_and_one_minute_late(snap):
    day = "2026-11-23"
    task = snap.tasks[0].model_copy(update={"date": None, "start": None, "status": "inbox", "duration": 60, "due": day, "due_time": 600})
    snap = snap.model_copy(update={"tasks": [task], "task_series": [], "external_busy": []})
    args = {"task_id": task.id, "date": day, "start": 540}
    assert run_tool(Ctx(snap=snap), "propose_schedule", args)["ok"]
    task.due_time = 599
    assert "error" in run_tool(Ctx(snap=snap), "propose_schedule", args)
    ctx = Ctx(snap=snap)
    assert run_tool(ctx, "propose_schedule", {**args, "user_specified": True})["after_due"] == day
    kept, notes = guard_ops(snap, ctx.ops)
    assert not notes and kept[0].args["deadline_minute"] == 599


def test_explicit_unscheduled_save_and_bad_selection_do_not_discard_other_drafts(snap):
    ctx = Ctx(snap=snap)
    run_tool(ctx, "propose_add_task", {"title": "Viết tài liệu"})
    assert "error" in run_tool(ctx, "finalize_plan", {"ready_ids": ["absent"]})
    assert "error" in run_tool(ctx, "finalize_plan", {"ready_ids": ["op1"]})
    assert run_tool(ctx, "finalize_plan", {"ready_ids": [], "save_without_time_ids": ["op1"]})["ok"]
    assert len(ctx.ops) == 1


def test_same_deadline_for_move_resize_and_week_plan(snap):
    day = "2026-11-23"
    task = snap.tasks[0].model_copy(update={"date": day, "start": 480, "status": "scheduled", "duration": 60, "due": day, "due_time": 600})
    snap = snap.model_copy(update={"tasks": [task], "task_series": [], "external_busy": [], "memories": []})
    move = {"task_id": task.id, "date": day, "start": 540}
    assert run_tool(Ctx(snap=snap), "propose_move", move)["ok"]
    task.due_time = 599
    assert "error" in run_tool(Ctx(snap=snap), "propose_move", move)
    task.start, task.duration, task.due_time = 540, 30, 600
    for duration in (60, 61):
        ctx = Ctx(snap=snap)
        assert run_tool(ctx, "propose_update_task", {"task_id": task.id, "duration": duration})["ok"]
        kept, notes = guard_ops(snap, ctx.ops)
        assert not notes and bool(kept[0].args.get("after_due")) == (duration == 61)
    task.date, task.start, task.status, task.duration = None, None, "inbox", 60
    for deadline in (600, 599):
        task.due_time = deadline
        ctx = Ctx(snap=snap, windows={day: [[540, 660]]})
        run_tool(ctx, "propose_week_plan", {"task_ids": [task.id], "date_from": day, "date_to": day})
        assert len(ctx.ops) == (1 if deadline == 600 else 0)
        if ctx.ops:
            assert ctx.ops[0].args["start"] == 540


def test_revising_one_draft_never_reuses_its_approval_id(snap):
    snap = snap.model_copy(update={"tasks": []})
    ctx = Ctx(snap=snap)
    first = run_tool(ctx, "propose_add_task", {"title": "Gọi điện"})["op_id"]
    other = run_tool(ctx, "propose_add_task", {"title": "Soạn slide"})["op_id"]
    assert "error" in run_tool(ctx, "withdraw_pending", {"draft_ids": [first]})
    assert run_tool(ctx, "withdraw_pending", {"draft_ids": [first], "reason": "Đổi sang việc đã xếp giờ"})["remaining_ids"] == [other]
    assert "Đổi sang việc đã xếp giờ" in ctx.withdrawn_drafts[0]
    revised = run_tool(ctx, "propose_add_task", {"title": "Gọi điện", "date": "2026-11-23", "start": "09:00"})["op_id"]
    assert revised not in {first, other}
    assert "error" in run_tool(ctx, "finalize_plan", {"ready_ids": [first]})
    incomplete = run_tool(ctx, "finalize_plan", {"ready_ids": [revised]})
    assert incomplete["unaccounted"][0]["op_id"] == other
    assert len(ctx.ops) == 2 and ctx.follow_up is None
    assert run_tool(
        ctx,
        "finalize_plan",
        {
            "ready_ids": [revised],
            "deferred": [{"draft_id": other, "title": "Soạn slide", "reason": "needs_date"}],
        },
    )["ok"]
    assert [o.id for o in ctx.ops] == [revised]
    assert "Soạn slide: Cần bạn chọn ngày." in ctx.follow_up


def test_question_alone_cannot_silently_discard_scheduled_work(snap):
    snap = snap.model_copy(update={"tasks": []})
    ctx = Ctx(snap=snap)
    op = run_tool(ctx, "propose_add_task", {"title": "Email", "date": "2026-11-23", "start": "17:00"})
    review = run_tool(ctx, "finalize_plan", {"ready_ids": [], "follow_up": "Chuyển các việc khác sang mai?"})
    assert review["unaccounted"] == [{"op_id": op["op_id"], "preview": op["preview"]}]
    assert ctx.follow_up is None
    assert run_tool(ctx, "finalize_plan", {"ready_ids": [op["op_id"]], "deferred": [{"title": "Slide", "reason": "Thiếu 90 phút"}]})["ok"]
    assert [draft.id for draft in ctx.ops] == [op["op_id"]]


def test_ready_item_cannot_reappear_as_deferred_without_id(snap):
    snap = snap.model_copy(update={"tasks": []})
    ctx = Ctx(snap=snap)
    draft = run_tool(ctx, "propose_add_task", {"title": "Email", "date": "2026-11-23", "start": "17:00", "duration": 30})
    result = run_tool(ctx, "finalize_plan", {"ready_ids": [draft["op_id"]], "deferred": [{"title": " email ", "reason": "Chưa xếp"}]})
    assert "error" in result and ctx.follow_up is None


def test_rule_time_matches_the_quoted_request(snap):
    """Giờ của luật phải là chữ số người dùng viết (18, không phải 8); thẻ ghi giờ và khoảng thật sự bị chặn."""
    quote = "Từ giờ đừng xếp việc sau 18 giờ"
    args = {"text": quote, "quote": quote, "rule_type": "no_after"}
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


def test_no_memory_consent_from_a_short_refusal_or_an_unrelated_yes():
    """Review class C, restored: a yes to an unrelated question never carries the earlier message into memory."""
    from app.graph import assistant_message

    said = HumanMessage("Tối thứ ba mình học tiếng Anh")
    remember = {"kind": "confirm", "intent": {"quote": "Tối thứ ba mình học tiếng Anh", "action": "remember"}}
    move = {"kind": "confirm", "intent": {"quote": "Tối thứ ba mình học tiếng Anh", "action": "move", "target_id": "t1"}}
    for memory in (False, True):
        assert last_user_text([said, AIMessage("Bạn muốn xem lịch không?"), HumanMessage("Có")], memory=memory) == "Có"
        assert last_user_text([said, AIMessage("Dời buổi họp nhóm?"), HumanMessage("Có")], memory=memory) == "Có"
        assert last_user_text([said, AIMessage("Mình nhớ rồi. Xem lịch nhé?"), HumanMessage("Có")], memory=memory) == "Có"
    # A record about another action, or a refusal of the memory record, keeps memory on the current reply only.
    assert last_user_text([said, assistant_message("Dời buổi họp nhóm?", move), HumanMessage("Có")], memory=True) == "Có"
    assert (
        last_user_text([said, assistant_message("Bạn muốn mình nhớ luôn không?", remember), HumanMessage("Đừng nhớ")], memory=True)
        == "Đừng nhớ"
    )
    assert last_user_text([said, assistant_message("Bạn muốn mình nhớ luôn không?", remember), HumanMessage("Có")], memory=True).endswith(
        "Có"
    )


def test_short_reply_carries_only_an_open_record_and_a_refusal_still_blocks_memory(snap):
    from app.graph import assistant_message

    said = HumanMessage("Tối thứ ba nào mình cũng bận học tiếng Anh")
    remember = {"kind": "confirm", "intent": {"quote": said.content, "action": "remember"}}
    refusal = last_user_text([said, assistant_message("Bạn muốn mình nhớ luôn không?", remember), HumanMessage("Đừng nhớ")], memory=True)
    assert refusal == "Đừng nhớ"
    args = {"text": "Bận học tiếng Anh tối thứ ba", "quote": "Tối thứ ba nào mình cũng bận học tiếng Anh"}
    assert "error" in run_tool(Ctx(snap=snap, user_message=refusal), "propose_remember", args)
    # No record, an applied result or a long new request: only the current message counts.
    assert last_user_text([said, AIMessage("Mình đã nhớ rồi."), HumanMessage("Có")]) == "Có"
    applied = assistant_message("Xem lịch nhé?\n\n[Kết quả: đã áp 1/1. Thêm việc]", remember)
    assert last_user_text([said, applied, HumanMessage("Có")], memory=True) == "Có"
    choose = {"kind": "choose", "intent": {"quote": said.content, "action": "move", "target_id": "t1"}}
    longer = "Thêm việc đọc sách tối mai lúc tám giờ nhé bạn"
    assert last_user_text([said, assistant_message("Dời buổi họp nhóm?", choose), HumanMessage(longer)]) == longer
    assert (
        last_user_text([said, assistant_message("Dời buổi họp nhóm sang hôm nào?", choose), HumanMessage("Thứ 5")])
        == said.content + " Thứ 5"
    )


@pytest.mark.parametrize(
    ("duration", "minutes"),
    [("1.5 tiếng", 90), ("1,5 giờ", 90), ("1h30", 90), ("một tiếng rưỡi", 90), ("nửa giờ", 30), ("0.25h", 15), ("45 phút", 45), (90, 90)],
)
def test_duration_units_reach_the_reviewed_op(snap, duration, minutes):
    ctx = Ctx(snap=snap)
    assert run_tool(ctx, "propose_add_task", {"title": "Viết tài liệu", "duration": duration})["ok"]
    kept, notes = guard_ops(snap, ctx.ops)
    assert not notes and kept[0].args["duration"] == minutes


@pytest.mark.parametrize("duration", [1.5, "1,5", "1h75", "0.01 tiếng", "25 giờ"])
def test_invalid_or_unitless_fraction_creates_no_draft(snap, duration):
    ctx = Ctx(snap=snap)
    assert "error" in run_tool(ctx, "propose_add_task", {"title": "Viết tài liệu", "duration": duration})
    assert not ctx.ops


def test_search_period_does_not_leak_and_disjoint_windows_stay_disjoint(snap):
    day = "2026-11-23"
    ctx = Ctx(snap=snap.model_copy(update={"tasks": [], "task_series": [], "external_busy": [], "memories": []}))
    run_tool(ctx, "find_free_slots", {"date": day, "period": "sang", "duration": 120})
    assert not ctx.windows
    assert run_tool(ctx, "propose_add_task", {"date": day, "title": "Email", "start": "17:00", "duration": 30})["ok"]
    ctx.windows[day] = [[540, 600], [780, 840]]
    result = run_tool(ctx, "find_free_slots", {"date": day, "earliest": "08:00", "latest": "17:30", "duration": 45})
    assert result["free_slots"] == [{"from": "09:00", "to": "10:00", "minutes": 60}, {"from": "13:00", "to": "14:00", "minutes": 60}]


def test_partial_task_title_returns_existing_candidates(snap):
    ctx = Ctx(snap=snap)
    args = {"title": "Chuẩn bị slide thuyết trình", "date": "2026-11-26"}
    existing = run_tool(ctx, "propose_add_task", args)["existing"]
    assert (existing["id"], existing["duration"]) == ("t3", 120)
    assert not ctx.ops
    original = next(t for t in snap.tasks if t.id == "t3")
    ctx.snap = snap.model_copy(
        update={"tasks": [original, original.model_copy(update={"id": "other", "title": args["title"] + " môn Toán"})]}
    )
    ambiguous = run_tool(ctx, "propose_add_task", args)
    assert {t["id"] for t in ambiguous["candidates"]} == {"other", "t3"}
    assert not ctx.ops
    assert run_tool(ctx, "propose_add_task", {**args, "duplicate_ok": True})["ok"]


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


def test_short_quote_does_not_hide_negation_or_time(snap):
    source = "Đừng ghi nhớ việc mình bận sau 18 giờ"
    ctx = Ctx(snap=snap, user_message=source)
    quote = "mình bận sau 18 giờ"
    error = run_tool(ctx, "propose_remember", {"quote": quote, "text": quote, "rule_type": "no_after", "end": "18:00"})
    assert "từ chối" in error["error"] and not ctx.ops
    # trích ngắn bỏ mất giờ: đoạn trích không có chữ số thì giờ của luật đối chiếu với cả câu (18), 08:00 bị chặn
    source, quote = "Từ giờ đừng xếp việc sau 18 giờ", "Từ giờ đừng xếp việc"
    ctx = Ctx(snap=snap, user_message=source)
    assert "error" in run_tool(ctx, "propose_remember", {"quote": quote, "text": quote, "rule_type": "no_after", "end": "08:00"})
    assert not ctx.ops


def test_topic_lists_candidates_and_a_name_the_user_said_picks_one(snap):
    slide = next(t for t in snap.tasks if t.id == "t3")
    snap.tasks = [slide, slide.model_copy(update={"id": "second", "title": "Soạn slide cho khách hàng"})]
    ctx = Ctx(snap=snap, user_message="Xếp slide vào ngày mai")
    found = run_tool(ctx, "get_tasks", {"query": "slide"})
    assert found["count"] == 2 and "Nhiều ứng viên" in found["note"]
    # đúng tên việc có sẵn vẫn được chuyển sang xếp việc đó
    error = run_tool(ctx, "propose_add_task", {"title": "soan slide cho khach hang"})
    assert (error["error_code"], error["existing"]["id"]) == ("DUPLICATE", "second")
    # "slide" khớp ngang hai việc khác tên: chọn một là đoán -> thẻ ghi việc cũng khớp và không tích sẵn
    assert run_tool(ctx, "propose_schedule", {"task_id": "t3", "date": "2026-11-23", "start": "09:00"})["ok"]
    op = ctx.ops[0]
    assert op.risk == "medium" and op.args["also_matches"] == [{"id": "second", "title": "Soạn slide cho khách hàng"}]
    # người dùng gọi đủ chữ của một việc: không còn hòa
    ctx = Ctx(snap=snap, user_message="Xếp slide thuyết trình nhóm vào ngày mai")
    assert run_tool(ctx, "propose_schedule", {"task_id": "t3", "date": "2026-11-23", "start": "09:00"})["ok"]
    assert "also_matches" not in ctx.ops[0].args and ctx.ops[0].risk == "low"


def test_bound_alias_tracks_rename_and_does_not_retarget_after_delete(snap):
    from app.schemas import Memory

    snap.memories = [Memory(id="a", text="Mây Tím là slide nhóm", alias="Mây Tím", task_id="t3")]
    target = next(t for t in snap.tasks if t.id == "t3")
    target.title = "Bản trình chiếu mới"
    ctx = Ctx(snap=snap)
    assert run_tool(ctx, "get_tasks", {"query": "may tim"})["tasks"][0]["id"] == "t3"
    snap.tasks = [target.model_copy(update={"id": "another", "title": "Mây Tím"})]
    assert not run_tool(ctx, "get_tasks", {"query": "Mây Tím"})["tasks"]
    assert "error" in run_tool(ctx, "propose_add_task", {"title": "Mây Tím"})


def test_weekday_shorthand_retains_structured_rule(snap):
    quote = "Mình đi gym tối thứ 2, 4, 6 từ 18h đến 19h30, nhớ né giờ đó ra nhé"
    args = dict(text=quote, quote=quote, rule_type="busy", start="18:00", end="19:30")
    ctx = Ctx(snap=snap, user_message=quote)
    # "thứ 2, 4, 6" là ba thứ: luật chỉ giữ thứ 2 bị chặn (số 4, 6 còn lại không nằm trong days)
    assert "error" in run_tool(ctx, "propose_remember", {**args, "days": ["t2"]}) and not ctx.ops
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
    args = dict(text="Bận trưa thứ 2 và thứ 4", quote=said, rule_type="busy", days=["t4", "t2"], start="11:45", end="13:15")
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
    assert not any("also_matches" in op.args for op in ctx.ops)
    # một việc trong 500 việc cùng chủ đề: chọn đơn lẻ là đoán, thẻ không tích sẵn
    single = Ctx(snap=snap, user_message="Xếp slide vào tuần tới")
    run_tool(single, "propose_week_plan", {"task_ids": ["3"], "date_from": "2026-11-23", "date_to": "2026-11-29"})
    assert single.ops[0].args["also_matches"] and single.ops[0].risk == "medium"


def test_alias_cannot_select_wrong_id_and_same_title_needs_source_evidence(snap):
    from app.schemas import Memory

    task = snap.tasks[0]
    snap.tasks = [
        task.model_copy(update={"id": key, "title": "Nộp báo cáo", "date": "2026-11-23", "status": "scheduled", "start": start})
        for key, start in [("a", 540), ("b", 1020)]
    ]
    # không có bằng chứng giờ: không gắn biệt danh cho một trong hai việc cùng tên
    text = "Gọi Nộp báo cáo là Rồng Đỏ"
    ctx = Ctx(snap=snap, user_message=text)
    error = run_tool(ctx, "propose_remember", dict(text=text, quote=text, task_id="a", alias="Rồng Đỏ"))
    assert error["error_code"] == "NEED_CONFIRMATION" and not ctx.ops
    # người dùng nói 09:00: evidence giờ hiện có của đúng việc a
    text = "Gọi Nộp báo cáo lúc 09:00 là Rồng Đỏ"
    ctx = Ctx(snap=snap, user_message=text)
    evidence = {"quote": "Nộp báo cáo lúc 09:00", "start": "09:00"}
    result = run_tool(ctx, "propose_remember", dict(text=text, quote=text, task_id="a", alias="Rồng Đỏ", evidence=evidence))
    assert "Rồng Đỏ → Nộp báo cáo · 2026-11-23 09:00" in result["preview"]
    assert ctx.ops[0].args["alias_disambiguated"] is True and ctx.ops[0].args["peer_ids"] == ["b"]
    # evidence chỉ việc b nhưng gắn cho a: bị chặn
    ctx = Ctx(snap=snap, user_message=text)
    wrong = run_tool(ctx, "propose_remember", dict(text=text, quote=text, task_id="b", alias="Rồng Đỏ", evidence=evidence))
    assert wrong["error_code"] == "NEED_CONFIRMATION" and not ctx.ops
    # biệt danh Rồng Đỏ gắn a: "Dời Rồng Đỏ" không được dời b
    snap.memories = [Memory(id="m", kind="pref", text="Rồng Đỏ", alias="Rồng Đỏ", task_id="a")]
    ctx = Ctx(snap=snap, user_message="Dời Rồng Đỏ sang ngày mai")
    result = run_tool(ctx, "propose_move", dict(task_id="b", date="2026-11-24", start="14:00"))
    assert result["error_code"] == "NEED_CONFIRMATION" and not ctx.ops
    result = run_tool(ctx, "propose_move", dict(task_id="a", date="2026-11-24", start="14:00"))
    assert result["preview"].startswith("Dời “Nộp báo cáo” (ngày mai 09:00 · 60 phút")


def test_guard_checks_all_rules_without_replaying_the_schedule(snap, monkeypatch):
    import app.graph as graph

    ctx = Ctx(snap=snap, user_message="Đừng xếp sau 18 giờ. Thứ 2 mình nghỉ.")
    for args in [
        {"quote": "Đừng xếp sau 18 giờ", "text": "Đừng xếp sau 18 giờ", "rule_type": "no_after", "end": "18:00"},
        {"quote": "Thứ 2 mình nghỉ", "text": "Thứ 2 mình nghỉ", "rule_type": "day_off", "days": ["t2"]},
    ]:
        assert run_tool(ctx, "propose_remember", args)["ok"]
    assert run_tool(ctx, "propose_add_task", {"title": "Viết tài liệu", "date": "2026-11-23", "start": "19:00", "duration": 30})["ok"]
    count = 0
    validate = graph._validate_ops

    def counted(*args, **kwargs):
        nonlocal count
        count += 1
        return validate(*args, **kwargs)

    monkeypatch.setattr(graph, "_validate_ops", counted)
    kept, notes = guard_ops(snap, ctx.ops, user_message=ctx.user_message)
    assert count == 1 and not notes
    assert kept[-1].args["incompatible_with"] == ["op1", "op2"]


@pytest.mark.parametrize("order", [("de 4", "on chuong 4 giai tich"), ("on chuong 4 giai tich", "de 4")])
def test_overlapping_queries_do_not_shadow_other_actions(snap, order):
    ctx = Ctx(snap=snap, user_message="xep viec on chuong 4 giai tich vao sang thu 7, va doi viec de 4 sang 20h cung ngay")
    for query in order:
        run_tool(ctx, "get_tasks", {"query": query})
    assert run_tool(ctx, "propose_schedule", {"task_id": "t4", "date": "2026-11-28", "start": "11:00"})["ok"]
    assert run_tool(ctx, "propose_move", {"task_id": "t30", "date": "2026-11-24", "start": "20:00"})["ok"]
