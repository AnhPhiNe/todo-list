from app.schemas import Memory, Snapshot, Task
from app.tools import Ctx, run_tool

DAY = "2026-11-23"


def test_all_hours_with_soft_preference():
    ctx = Ctx(Snapshot(today="2026-11-22", now_minutes=600, version="v28"))
    slots = run_tool(ctx, "find_free_slots", dict(date=DAY, duration=30))
    assert slots["free_slots"] == [{"from": "00:00", "to": "24:00", "minutes": 1440}]
    assert slots["suggested_starts_min"][0] == 480
    for start in (0, 1410):
        assert run_tool(ctx, "propose_add_task", dict(title=f"Task {start}", date=DAY, start=start, duration=30))["ok"]
    assert "error" in run_tool(ctx, "propose_add_task", dict(title="Late", date=DAY, start=1415, duration=30))


def test_daily_union_and_rule_minutes():
    tasks = [Task(id=str(i), title="Late", label_id="viec", duration=60, status="scheduled", date=DAY, start=i) for i in (1350, 1380)]
    rule = Memory(id="r", text="Sau 22h", kind="rule", rule={"type": "no_after", "end": 1320})
    ctx = Ctx(Snapshot(today="2026-11-22", now_minutes=600, version="v28", tasks=tasks, memories=[rule]))
    day = run_tool(ctx, "get_week_load", dict(date_from=DAY, days=1))["days"][0]
    assert (day["busy_minutes"], day["restricted_minutes"], day["free_minutes"]) == (90, 30, 1320)


def test_partial_bounds_prefer_daytime_but_allow_night():
    ctx = Ctx(Snapshot(today="2026-11-22", now_minutes=600, version="v28"))
    for bounds, expected in [
        ({"latest": "17:00"}, 480),
        ({"earliest": "15:00"}, 900),
        ({"latest": "06:00"}, 0),
        ({"earliest": "23:00"}, 1380),
    ]:
        r = run_tool(ctx, "find_free_slots", dict(date=DAY, duration=30, **bounds))
        assert r["suggested_starts_min"][0] == r["spaced_starts_min"][0] == expected


def test_last_five_minutes_of_today_are_bookable():
    ctx = Ctx(Snapshot(today=DAY, now_minutes=1435, version="v28"))
    r = run_tool(ctx, "find_free_slots", dict(date=DAY, duration=5))
    assert r["suggested_starts_min"] == [1435] and not r["note"]
    assert run_tool(ctx, "propose_add_task", dict(title="Đọc sách", date=DAY, start=1435, duration=5))["ok"]
