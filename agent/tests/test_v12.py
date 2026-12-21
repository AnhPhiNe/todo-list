"""Bước 7–8: buổi lặp ảo trong công cụ đọc, giờ bận Google trong tải ngày, preview add_task, lời nhắc v12."""

from app.guard import guard_ops
from app.prompts import PROMPT_VERSION, STATIC, static_prompt, system_prompt
from app.schemas import BusyBlock, Snapshot, Task, TaskSeries
from app.tools import HARD_DAY_CAP, Ctx, day_load, run_tool
from evals.harness import load_cases

WED, THU = "2026-11-25", "2026-11-26"


def yoga(**kw) -> TaskSeries:
    base = dict(
        id="s1",
        title="Lớp Yoga",
        label_id="sk",
        duration=60,
        start=1080,
        first_date="2026-11-16",
        cadence="weekly",
        weekdays=[0, 2],
        until="2026-12-31",
    )
    return TaskSeries(**(base | kw))


def snap(**kw) -> Snapshot:
    base = dict(today=WED, now_minutes=600, version="v12", supports_series=True)
    return Snapshot(**(base | kw))


# ------------------------------------------------------------------ 7.3 buổi lặp ảo trong công cụ đọc


def test_get_calendar_va_day_brief_thay_buoi_lap_ao():
    ctx = Ctx(snap(task_series=[yoga()]))
    cal = run_tool(ctx, "get_calendar", {"date_from": WED, "date_to": THU})
    wed, thu = cal["days"]
    assert [b["id"] for b in wed["blocks"]] == [f"s1:{WED}"] and wed["busy_minutes"] == 60
    assert thu["blocks"] == []
    brief = run_tool(ctx, "get_day_brief", {"date": WED})
    assert brief["blocks"][0]["title"] == "Lớp Yoga" and brief["blocks"][0]["label"] == "sk"
    assert brief["busy_minutes"] == 60


def test_day_brief_buoi_lap_khong_gio_la_viec_chua_co_gio():
    ctx = Ctx(snap(task_series=[yoga(start=None)]))
    brief = run_tool(ctx, "get_day_brief", {"date": WED})
    assert brief["blocks"] == [] and brief["unscheduled_for_day"][0]["id"] == f"s1:{WED}"


def test_get_missed_thay_buoi_lap_ao_da_qua_va_bo_buoi_da_xong():
    done = Task(id="x", title="Lớp Yoga", label_id="sk", duration=60, status="done", date="2026-11-23", start=1080,
                repeat_series_id="s1", repeat_on="2026-11-23")  # fmt: skip
    ctx = Ctx(snap(task_series=[yoga()], tasks=[done], now_minutes=1200))
    missed = run_tool(ctx, "get_missed", {"days": 7})["missed"]
    # 7 ngày gần nhất là 19–25/11: thứ 2 23/11 đã xong (bản ghi thật), thứ 4 25/11 18:00–19:00 đã qua lúc 20:00
    assert [m["id"] for m in missed] == [f"s1:{WED}"] and missed[0]["series_id"] == "s1"


# ------------------------------------------------------------------ 7.1 kế hoạch tuần dời buổi lặp


def test_week_plan_doi_buoi_lap_gan_nguon_chuoi():
    ctx = Ctx(snap(task_series=[yoga()], now_minutes=1200))
    r = run_tool(ctx, "propose_week_plan", {"date_from": THU, "date_to": "2026-11-27", "task_ids": [f"s1:{WED}"]})
    assert r["placed"], r
    op = ctx.ops[0]
    assert op.type == "move" and op.args["source_series_id"] == "s1" and op.args["source_date"] == WED
    kept, notes = guard_ops(ctx.snap, ctx.ops)
    assert kept and not notes and kept[0].args["source_date"] == WED


# ------------------------------------------------------------------ 7.4 giờ bận Google trong tải ngày


def test_gio_ban_google_tinh_vao_tran_ngay_va_khong_cong_trung():
    meeting = Task(id="m", title="Họp", label_id="viec", duration=120, status="scheduled", date=THU, start=540)
    google = [BusyBlock(date=THU, start=600, duration=420)]  # 10:00–17:00, trùng 1 giờ với buổi họp
    ctx = Ctx(snap(tasks=[meeting], external_busy=google))
    assert day_load(ctx, THU) == 120 + 360  # phần trùng 10:00–11:00 chỉ tính một lần
    # còn 120 phút trước trần 10 giờ: việc 150 phút bị chặn dù giờ 17:00–19:30 trống
    add = {"title": "Viết báo cáo", "duration": 150, "date": THU, "start": 1020}
    assert "Google" in run_tool(ctx, "propose_add_task", add)["error"]
    assert run_tool(ctx, "propose_add_task", add | {"duration": 90})["ok"]
    week = run_tool(Ctx(ctx.snap), "get_week_load", {"date_from": THU, "days": 1})["days"][0]
    assert week["busy_minutes"] == 480 and week["google_busy_minutes"] == 360
    brief = run_tool(Ctx(ctx.snap), "get_day_brief", {"date": THU})
    assert brief["remaining_capacity_minutes"] == HARD_DAY_CAP - 480
    assert brief["google_conflicts"][0]["id"] == "m" and brief["google_conflicts"][0]["google_busy"] == "10:00–17:00"


def test_week_plan_tran_mem_tinh_ca_gio_ban_google():
    google = [BusyBlock(date=THU, start=480, duration=330)]  # 5,5 giờ bận Google
    task = Task(id="t", title="Ôn bài", label_id="hoc", duration=60, status="inbox")
    ctx = Ctx(snap(tasks=[task], external_busy=google))
    r = run_tool(ctx, "propose_week_plan", {"date_from": THU, "date_to": THU})
    assert not r["placed"] and "đủ tải" in r["unplaced"][0]["reason"]


# ------------------------------------------------------------------ 7.5, 7.6


def test_preview_add_task_co_ngay_chua_co_gio_khop_app():
    ctx = Ctx(snap())
    r = run_tool(ctx, "propose_add_task", {"title": "Mua sữa", "date": THU})
    assert "chưa có giờ" in r["preview"] and "Hộp việc" not in r["preview"]
    assert "Hộp việc" in run_tool(ctx, "propose_add_task", {"title": "Đọc sách"})["preview"]


def test_get_tasks_loc_theo_nhan_va_period_dem():
    tasks = [
        Task(id="a", title="Ôn bài", label_id="hoc", duration=30, status="inbox"),
        Task(id="b", title="Đi chợ", label_id="canhan", duration=30, status="inbox"),
    ]
    ctx = Ctx(snap(tasks=tasks))
    assert [t["id"] for t in run_tool(ctx, "get_tasks", {"label_id": "hoc"})["tasks"]] == ["a"]
    r = run_tool(ctx, "propose_week_plan", {"date_from": THU, "date_to": THU, "task_ids": ["a"], "period": "dem"})
    assert r["placed"][0]["start"] >= "20:00"


# ------------------------------------------------------------------ lời nhắc v12


def test_loi_nhac_co_gio_bang_phut_va_gioi_han_buoc_that():
    p = system_prompt(snap(now_minutes=870), max_steps=6)
    assert PROMPT_VERSION == "v30.1"
    assert "Bây giờ: 14:30." in p and "870 phút" not in p
    assert "tối đa 5 vòng gọi công cụ" in p and "24 đề xuất" in p
    assert "tối đa 9 vòng gọi công cụ" in STATIC and STATIC == static_prompt(10)
    assert "8:00–22:00" in STATIC and f"ngày bận quá {HARD_DAY_CAP // 60} giờ" in STATIC
    assert "{" not in STATIC and "}" not in STATIC
    assert "Điều đã nhớ (0/30" in p


def test_loi_nhac_khong_chua_cau_nao_cua_bo_danh_gia():
    for c in load_cases():
        assert c["message"] not in STATIC, c["id"]


def test_day_brief_thay_viec_ngay_truoc_chua_xep_gio():
    # việc gắn ngày đã qua mà chưa có giờ vẫn nằm trong "Chưa xếp giờ" của app: brief hôm nay phải liệt kê
    old = Task(id="a", title="Đọc sách", label_id="sk", duration=120, status="scheduled", date="2026-11-20")
    done = Task(id="b", title="Xong rồi", label_id="sk", duration=30, status="done", date="2026-11-20")
    timed = Task(id="c", title="Có giờ", label_id="sk", duration=30, status="scheduled", date="2026-11-20", start=600)
    ctx = Ctx(snap(tasks=[old, done, timed]))
    assert [t["id"] for t in run_tool(ctx, "get_day_brief", {"date": WED})["unscheduled_earlier"]] == ["a"]
    assert [t["id"] for t in run_tool(ctx, "get_day_brief", {"date": THU})["unscheduled_earlier"]] == ["a"]
    assert run_tool(ctx, "get_day_brief", {"date": "2026-11-21"})["unscheduled_earlier"] == []


def test_day_brief_dem_hop_viec_nhu_app_va_get_tasks_unscheduled_khop():
    # Hộp việc của app = việc chưa có ngày + việc có ngày mà chưa có giờ (unscheduledTasks); số trong brief phải bằng số đó
    inbox = Task(id="i", title="Chưa ngày", label_id="sk", duration=30, status="inbox")
    dated = Task(id="d", title="Có ngày chưa giờ", label_id="sk", duration=30, status="scheduled", date=THU)
    timed = Task(id="t", title="Có giờ", label_id="sk", duration=30, status="scheduled", date=THU, start=600)
    later = Task(id="l", title="Để sau", label_id="sk", duration=30, status="later")
    ctx = Ctx(snap(tasks=[inbox, dated, timed, later]))
    brief = run_tool(ctx, "get_day_brief", {"date": WED})
    assert brief["unscheduled_count"] == 2 and "inbox_count" not in brief
    ids = {t["id"] for t in run_tool(ctx, "get_tasks", {"status": "unscheduled"})["tasks"]}
    assert ids == {"i", "d"}


def test_get_missed_khop_app_bo_khoi_thoi_quen_va_tinh_viec_ngay_cu_chua_co_gio():
    # như missedTasks của app: việc gắn ngày đã qua mà chưa có giờ là lỡ; khối nhắc thói quen thì không
    untimed = Task(id="u", title="Đọc sách", label_id="sk", duration=60, status="scheduled", date="2026-11-23")
    habit = Task(id="h", title="Thiền", label_id="sk", duration=10, status="scheduled", date="2026-11-23", start=420, habit_id="hb")
    today_untimed = Task(id="v", title="Chưa giờ hôm nay", label_id="sk", duration=30, status="scheduled", date=WED)
    ctx = Ctx(snap(tasks=[untimed, habit, today_untimed], task_series=[yoga(start=None)]))
    missed = run_tool(ctx, "get_missed", {"days": 7})["missed"]
    assert [(m["id"], m["start"], m.get("no_time")) for m in missed] == [("u", None, True)]


def test_get_habits_tinh_nhu_trang_thoi_quen():
    from app.schemas import Habit

    # WED = thứ tư 25/11; tuần từ thứ hai 23/11. Làm T2, T3; tuần trước làm T5, T6, CN
    log = {d: True for d in ["2026-11-19", "2026-11-20", "2026-11-22", "2026-11-23", "2026-11-24"]}
    h = Habit(id="hb", name="Chạy", label_id="sk", per_week=5, log=log)
    out = run_tool(Ctx(snap(habits=[h])), "get_review", {})["habits"][0]
    assert out["this_week"] == 2 and out["done_today"] is False
    assert out["rest_days_left_this_week"] == 2  # chưa bỏ ngày nào từ thứ hai tới hôm qua
    # chuỗi: 19,20,(21 nghỉ),22,23,24 = 6 ngày; hôm nay chưa tick không làm đứt chuỗi
    assert out["streak_days"] == 6
    assert out["slipping"] is False  # còn T4..CN = 5 ngày, cần thêm 3 buổi


def test_get_goals_tinh_nhu_trang_muc_tieu():
    from app.schemas import Goal, GoalTask, Milestone

    g = Goal(
        id="g", title="TOEIC", label_id="sk",
        milestones=[
            Milestone(id="m1", title="Nền", tasks=[GoalTask(id="a", title="A", done=True)]),
            Milestone(id="m2", title="Đề", tasks=[GoalTask(id="b", title="B", done=True), GoalTask(id="c", title="C")]),
            Milestone(id="m3", title="Thi thử"),  # chặng trống: không làm tụt % việc thật, như app
        ],
    )  # fmt: skip
    out = run_tool(Ctx(snap(goals=[g])), "get_review", {})["goals"][0]
    assert out["progress_pct"] == 67  # 2 xong / 3 việc thật
    assert (out["tasks_done"], out["tasks_total"], out["stages_done"], out["empty_stages"]) == (2, 3, 1, 1)
    assert out["current_stage"].startswith("2/3") and out["next_task"] == "C"
    done_goal = g.model_copy(update={"done": True})
    assert run_tool(Ctx(snap(goals=[done_goal])), "get_review", {})["goals"][0]["next_task"] is None
