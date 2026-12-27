from app.guard import guard_ops
from app.schemas import Snapshot, TaskSeries
from app.tools import Ctx, run_tool


def recurring_snapshot():
    return Snapshot(today="2026-11-22", now_minutes=600, version="series", supports_series=True)


def create_args():
    days = dict(first_date="2026-11-23", until="2026-12-31", weekdays=[1, 3])
    return dict(title="Ôn TOEIC", start=1140, duration=60, user_specified=True) | days


def test_agent_creates_one_reviewable_series_and_flags_future_clashes():
    ctx = Ctx(recurring_snapshot())
    result = run_tool(ctx, "propose_add_series", create_args())
    assert result["ok"]
    assert len(ctx.ops) == 1
    assert "2026-11-24" in result["preview"] and "2026-12-31" in result["preview"]
    guarded, notes = guard_ops(ctx.snap, ctx.ops)
    assert guarded == ctx.ops and not notes

    occupied = TaskSeries(
        id="existing", title="Lớp học", label_id="canhan", duration=60, start=1155, cadence="weekly", first_date="2026-12-15"
    )
    ctx.snap.task_series = [occupied]
    kept, notes = guard_ops(ctx.snap, ctx.ops)
    # trùng vài buổi không bác cả chuỗi: đề xuất liệt kê đúng các buổi trùng để giao diện bỏ tích sẵn
    assert not notes and len(kept) == 1
    clash = kept[0].args["conflicts"]
    assert {c["date"] for c in clash} == {"2026-12-15", "2026-12-22", "2026-12-29"} and clash[0]["title"] == "Lớp học"
    assert kept[0].risk == "medium" and "conflicts_all" not in kept[0].args
    skip = Ctx(ctx.snap)
    r = run_tool(skip, "propose_add_series", create_args() | {"skip_conflicts": True})
    assert r["ok"] and r["skipped"] == ["2026-12-15", "2026-12-22", "2026-12-29"] and "conflicts" not in skip.ops[0].args


def test_series_move_discovers_virtual_sessions_and_scopes_to_one_weekday():
    ctx = Ctx(recurring_snapshot())
    ctx.snap.task_series = [
        TaskSeries(
            id="l",
            title="Ôn TOEIC",
            label_id="canhan",
            duration=60,
            start=1140,
            first_date="2026-11-23",
            cadence="weekly",
            weekdays=[1, 3],
            until="2026-12-31",
        )
    ]
    session = run_tool(ctx, "get_tasks", {"query": "toeic", "date": "2026-12-10"})["tasks"][0]
    assert (session["date"], session["series_id"]) == ("2026-12-10", "l")
    move = {"task_id": session["id"], "date": "2026-12-11", "start": 1140}
    assert run_tool(ctx, "propose_move_series", move)["ok"]
    assert ctx.ops[0].args["weekdays"] == [4]
    assert guard_ops(ctx.snap, ctx.ops)[0] == ctx.ops
    single = Ctx(ctx.snap)
    assert run_tool(single, "propose_schedule", move)["ok"]
    assert single.ops[0].type == "move" and single.ops[0].args["source_date"] == "2026-12-10"


def test_series_proposals_require_capable_client_and_nonempty_period():
    ctx = Ctx(recurring_snapshot())
    assert "error" in run_tool(ctx, "propose_add_series", create_args() | {"until": "2026-11-23"})
    ctx.snap.supports_series = False
    assert "error" in run_tool(ctx, "propose_add_series", create_args())
    assert not ctx.ops


def test_long_clash_list_keeps_full_counts_for_the_card():
    """Danh sách chỗ trùng cắt ở 100 dòng: thẻ vẫn phải ghi đúng số buổi của từng việc, và guard tính lại số này."""
    snap = recurring_snapshot()
    snap.task_series = [
        TaskSeries(id=sid, title=title, label_id="canhan", first_date="2026-11-01", cadence="daily", start=start, duration=15)
        for sid, title, start in (("s1", "Đi ngủ", 1350), ("s2", "Uống thuốc", 1365))
    ]
    ctx = Ctx(snap)
    call = {"title": "Đọc sách", "weekdays": list(range(7)), "start": "22:15", "duration": 60, "user_specified": True}
    assert run_tool(ctx, "propose_add_series", call)["ok"]
    kept, _ = guard_ops(snap, ctx.ops)
    args = kept[0].args
    assert len(args["conflicts"]) == 100 and args["conflicts_all"] is True
    assert args["conflict_counts"] == [{"title": "Đi ngủ", "count": 84}, {"title": "Uống thuốc", "count": 84}]
    # chuỗi quá dài để quét từng buổi: không có số đếm đủ thì không ghi số
    long = Ctx(snap)
    assert run_tool(long, "propose_add_series", call | {"until": "2029-11-22"})["ok"]
    assert "conflict_counts" not in long.ops[0].args and long.ops[0].args["conflicts_all"] is True
