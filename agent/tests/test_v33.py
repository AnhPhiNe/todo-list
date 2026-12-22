"""v33: tìm việc báo mục tiêu khớp tên; kế hoạch tuần báo cách xếp dày khi các ngày đã đủ tải."""

from app.schemas import Goal
from app.tools import HARD_DAY_CAP, Ctx, run_tool


def test_tim_viec_bao_muc_tieu_khop_ten(snap):
    snap.goals.append(Goal(id="g9", title="Học xong khóa nhiếp ảnh", label_id=snap.labels[0].id, due="2027-02-01"))
    r = run_tool(Ctx(snap=snap), "get_tasks", {"query": "khóa nhiếp ảnh"})
    assert r["goal_matches"] == [{"id": "g9", "title": "Học xong khóa nhiếp ảnh", "due": "2027-02-01"}]
    assert "get_review" in r["note"]
    assert "goal_matches" not in run_tool(Ctx(snap=snap), "get_tasks", {"query": "ôn chương 4"})


def test_ke_hoach_tuan_du_tai_thi_bao_goi_lai_voi_tran_cao(snap):
    ids = [t.id for t in snap.tasks if t.status == "unscheduled" and not (t.due and t.due < "2026-11-26")]
    day = {"date_from": "2026-11-26", "date_to": "2026-11-26"}
    r = run_tool(Ctx(snap=snap), "propose_week_plan", {"task_ids": ids, **day, "max_minutes_per_day": 60})
    assert any("đủ tải" in u["reason"] for u in r["unplaced"]) and "1440" in r["full_note"]
    r = run_tool(Ctx(snap=snap), "propose_week_plan", {"task_ids": ids, **day, "max_minutes_per_day": 1440})
    assert "full_note" not in r


def test_nguoi_dung_muon_xep_day_thi_qua_10_gio_mang_co_khong_bi_bo(snap):
    """Người dùng tự chọn ngày và muốn dồn: kế hoạch tuần xếp quá trần cứng, đề xuất mang cờ over_capacity và qua guard_ops."""
    from app.guard import guard_ops
    from app.schemas import Task

    day = "2026-11-26"
    for i in range(6):  # ngày đã bận 9 giờ 30
        snap.tasks.append(
            Task(
                id=f"bận{i}",
                title=f"Việc sẵn {i}",
                label_id=snap.labels[0].id,
                status="scheduled",
                date=day,
                start=480 + i * 95,
                duration=95,
            )
        )
    ids = ["t4", "t7"]
    one_day = {"task_ids": ids, "date_from": day, "date_to": day}
    tight = run_tool(Ctx(snap=snap), "propose_week_plan", {**one_day, "max_minutes_per_day": HARD_DAY_CAP})
    assert not tight["placed"]
    cx = Ctx(snap=snap)
    dense = run_tool(cx, "propose_week_plan", {**one_day, "max_minutes_per_day": 1440})
    assert {p["id"] for p in dense["placed"]} == set(ids)
    assert all(p.get("over_capacity", 0) > HARD_DAY_CAP for p in dense["placed"])
    kept, notes = guard_ops(cx.snap, cx.ops)
    assert len(kept) == 2 and not notes and all(o.args.get("over_capacity") for o in kept)
