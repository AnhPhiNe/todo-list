"""Khung giờ (v28.2): Nhịp chạy đủ 24 giờ, nhưng Trợ lý TỰ chọn giờ theo thứ tự 8:00–22:00, rồi 22:00–24:00, rồi 6:00–8:00.

Giờ trước 6:00 chỉ đến từ chính người dùng (user_specified, đối chiếu chữ số họ viết). Giờ ngoài 8:00–22:00 do Trợ lý tự
chọn mang cờ off_hours nên thẻ không tích sẵn.
"""

import pytest

from app.schemas import Memory, Snapshot, Task
from app.tools import Ctx, run_tool

DAY = "2026-11-23"


def packed_daytime() -> list[Task]:
    """8:00–22:00 không còn khoảng trống 60 phút (khối 30 phút cách nhau 55 phút), tổng tải còn xa trần ngày."""
    blocks, start = [], 480
    while start < 1320:
        blocks.append(Task(id=f"b{start}", title=f"Ca {start}", label_id="viec", duration=30, status="scheduled", date=DAY, start=start))
        start += 85
    return blocks


def test_daytime_first_and_never_self_picks_before_six():
    ctx = Ctx(Snapshot(today="2026-11-22", now_minutes=600, version="v28"))
    slots = run_tool(ctx, "find_free_slots", dict(date=DAY, duration=30))
    assert slots["free_slots"] == [{"from": "06:00", "to": "24:00", "minutes": 1080}]
    assert slots["suggested_starts_min"][0] == 480
    assert "trước 06:00" in run_tool(ctx, "propose_add_task", dict(title="Đêm", date=DAY, start=0, duration=30))["error"]
    late = run_tool(ctx, "propose_add_task", dict(title="Muộn", date=DAY, start=1410, duration=30))
    assert late["ok"] and late["off_hours"] == "muộn"
    own = run_tool(ctx, "propose_add_task", dict(title="Của tôi", date=DAY, start=0, duration=30, user_specified=True))
    assert own["ok"] and own["off_hours"] == "sớm"
    assert "error" in run_tool(ctx, "propose_add_task", dict(title="Quá lưới", date=DAY, start=1415, duration=30))


def test_packed_daytime_falls_back_to_late_evening_then_early_morning():
    ctx = Ctx(Snapshot(today="2026-11-22", now_minutes=600, version="v28", tasks=packed_daytime()))
    r = run_tool(ctx, "find_free_slots", dict(date=DAY, duration=60))
    assert r["suggested_starts_min"][0] == 1320 and min(r["suggested_starts_min"]) >= 360
    late = Ctx(Snapshot(today="2026-11-22", now_minutes=600, version="v28", tasks=[*packed_daytime(), _task("late", 1320, 120)]))
    r = run_tool(late, "find_free_slots", dict(date=DAY, duration=60))
    assert r["suggested_starts_min"][0] == 360 and min(r["suggested_starts_min"]) >= 360


def test_week_plan_never_lands_before_six():
    inbox = Task(id="t", title="Ôn bài", label_id="hoc", duration=60, status="inbox")
    ctx = Ctx(Snapshot(today="2026-11-22", now_minutes=600, version="v28", tasks=[*packed_daytime(), _task("late", 1320, 120), inbox]))
    r = run_tool(ctx, "propose_week_plan", dict(task_ids=["t"], date_from=DAY, date_to=DAY, max_minutes_per_day=600))
    assert [p["start"] for p in r["placed"]] in (["06:00"], ["06:15"]), r
    # Máy chủ gắn cờ khi kiểm lại: dòng 6:00 do Trợ lý tự chọn không được tích sẵn.
    from app.graph import guard_ops

    (op,), _ = guard_ops(ctx.snap, ctx.ops)
    assert op.args["off_hours"] == "sớm" and op.risk == "medium"


def _task(tid: str, start: int, duration: int) -> Task:
    return Task(id=tid, title=tid, label_id="viec", duration=duration, status="scheduled", date=DAY, start=start)


def test_daily_busy_is_the_whole_day_and_free_is_the_daytime_window():
    tasks = [_task(str(i), i, 60) for i in (1350, 1380)]
    rule = Memory(id="r", text="Sau 21h", kind="rule", rule={"type": "no_after", "end": 1260})
    ctx = Ctx(Snapshot(today="2026-11-22", now_minutes=600, version="v28", tasks=tasks, memories=[rule]))
    day = run_tool(ctx, "get_week_load", dict(date_from=DAY, days=1))["days"][0]
    # 22:30–24:00 bận (hợp hai khối chồng nhau); 21:00–22:00 bị luật chặn; 8:00–21:00 còn trống
    assert (day["busy_minutes"], day["restricted_minutes"], day["free_minutes"]) == (90, 60, 780)


@pytest.mark.parametrize(
    "bounds,expected",
    [({"latest": "17:00"}, 480), ({"earliest": "15:00"}, 900), ({"earliest": "06:30"}, 390), ({"earliest": "23:00"}, 1380)],
)
def test_partial_bounds(bounds, expected):
    ctx = Ctx(Snapshot(today="2026-11-22", now_minutes=600, version="v28"))
    r = run_tool(ctx, "find_free_slots", dict(date=DAY, duration=30, **bounds))
    assert r["suggested_starts_min"][0] == r["spaced_starts_min"][0] == expected


def test_a_cutoff_before_six_has_no_self_chosen_slot():
    ctx = Ctx(Snapshot(today="2026-11-22", now_minutes=600, version="v28"))
    r = run_tool(ctx, "find_free_slots", dict(date=DAY, duration=30, latest="06:00"))
    assert r["suggested_starts_min"] == [] and r["note"]


def test_last_five_minutes_of_today_are_bookable():
    ctx = Ctx(Snapshot(today=DAY, now_minutes=1435, version="v28"))
    r = run_tool(ctx, "find_free_slots", dict(date=DAY, duration=5))
    assert r["suggested_starts_min"] == [1435] and not r["note"]
    assert run_tool(ctx, "propose_add_task", dict(title="Đọc sách", date=DAY, start=1435, duration=5))["ok"]
