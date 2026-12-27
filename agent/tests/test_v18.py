"""v18: chuỗi cách tuần / N tuần, chuỗi hằng tháng, nhắc riêng từng việc và từng chuỗi (remind_before)."""

from datetime import date, timedelta

from app.guard import guard_ops
from app.prompts import PROMPT_VERSION, STATIC
from app.recurrence import default_series_until, monthly_date, moved_month_day, phase_start, series_occurs
from app.schemas import Snapshot, Task, TaskSeries
from app.tools import Ctx, openai_tool_schemas, run_tool
from tests.helpers import model_text

SUN, MON, TUE, THU = "2026-11-22", "2026-11-23", "2026-11-24", "2026-11-26"


def snap(**kw) -> Snapshot:
    base = dict(today=SUN, now_minutes=600, version="v18", supports_series=True, supports_repeat_every=True, supports_remind_before=True)
    return Snapshot(**(base | kw))


def series(**kw) -> TaskSeries:
    base = dict(id="s", title="Họp nhóm", label_id="viec", duration=60, start=900, first_date=MON, cadence="weekly", weekdays=[0])
    return TaskSeries(**(base | kw))


def dates(s: TaskSeries, frm: str, days: int) -> list[str]:
    d0 = date.fromisoformat(frm)
    return [(d0 + timedelta(days=i)).isoformat() for i in range(days) if series_occurs(s, d0 + timedelta(days=i))]


# ------------------------------------------------------------------ dữ liệu, mẫu lặp


def test_snapshot_cu_doc_duoc_va_gia_tri_la_bi_bo_qua():
    old = Snapshot.model_validate(
        {
            "today": SUN,
            "version": "v1",
            "nowMinutes": 600,
            "taskSeries": [
                {"id": "a", "title": "A", "labelId": "viec", "firstDate": MON, "cadence": "weekly", "weekdays": [0], "duration": 30}
            ],
        }
    )
    s = old.task_series[0]
    assert s.interval is None and s.month_day is None and s.remind_before is None
    assert not old.supports_repeat_every and not old.supports_remind_before
    odd = series(interval="x", month_day=40, remind_before=99999)
    assert odd.interval is None and odd.month_day is None and odd.remind_before is None


def test_cach_tuan_theo_tuan_moc_cua_first_date():
    s = series(first_date="2026-11-25", weekdays=[0, 2], interval=2)  # T4 25/11: tuần 23–29/11 là tuần có buổi
    assert dates(s, "2026-11-23", 28) == ["2026-11-25", "2026-12-07", "2026-12-09"]


def test_hang_thang_ngay_31_ve_ngay_cuoi_thang():
    s = series(first_date="2027-01-31", weekdays=[6], month_day=31)
    assert dates(s, "2027-01-01", 130) == ["2027-01-31", "2027-02-28", "2027-03-31", "2027-04-30"]
    assert monthly_date(2028 * 12 + 1, 31) == date(2028, 2, 29)


def test_ngay_ket_thuc_mac_dinh_12_chu_ky():
    assert default_series_until(MON) == "2027-02-14"
    assert default_series_until(MON, every_weeks=2) == "2027-05-09"
    assert default_series_until("2027-01-31", monthly=True) == "2028-01-30"


def test_pha_khi_doi_lich_giu_tuan_co_buoi():
    anchor = date(2026, 11, 23)
    assert phase_start(anchor, date(2026, 12, 2), 2) == date(2026, 12, 7)
    assert phase_start(anchor, date(2026, 12, 8), 2) == date(2026, 12, 8)
    assert phase_start(anchor, date(2026, 12, 2), 1) == date(2026, 12, 2)


# ------------------------------------------------------------------ đề xuất chuỗi


def test_de_xuat_chuoi_cach_tuan_co_nhac_rieng():
    ctx = Ctx(snap())
    r = run_tool(
        ctx,
        "propose_add_series",
        {"title": "Họp nhóm", "first_date": THU, "weekdays": [3], "every_weeks": 2, "start": "15:00", "duration": 60, "remind_before": 30},
    )
    assert r["ok"], r
    args = ctx.ops[0].args
    assert args["every_weeks"] == 2 and args["remind_before"] == 30 and args["weekdays"] == [3]
    assert "monthly" not in args and "month_day" not in args
    assert args["until"] == default_series_until(THU, every_weeks=2)
    assert "cách tuần" in r["preview"] and "nhắc trước 30" in r["preview"]
    assert "2026-11-26, 2026-12-10, 2026-12-24" in r["preview"]
    kept, notes = guard_ops(ctx.snap, ctx.ops)
    assert not notes and kept[0].args == args


def test_de_xuat_chuoi_hang_thang_va_trung_gio_dung_ngay():
    busy = Task(id="b", title="Khám răng", label_id="canhan", duration=60, status="scheduled", date="2027-02-28", start=540)
    ctx = Ctx(snap(tasks=[busy]))
    r = run_tool(
        ctx,
        "propose_add_series",
        {"title": "Đóng tiền nhà", "first_date": "2027-01-31", "monthly": True, "start": "09:00", "duration": 30, "user_specified": True},
    )
    assert r["ok"], r
    args = ctx.ops[0].args
    assert args["monthly"] is True and args["month_day"] == 31 and "every_weeks" not in args
    assert args["until"] == "2028-01-30"
    assert "hằng tháng" in r["preview"] and "2027-02-28" in r["preview"]
    assert any("Khám răng" in c for c in r["conflicts"])
    kept, notes = guard_ops(ctx.snap, ctx.ops)
    assert not notes and kept[0].args == args


def test_hang_thang_first_date_khong_dung_ngay_bi_tu_choi():
    ctx = Ctx(snap())
    r = run_tool(
        ctx,
        "propose_add_series",
        {"title": "X", "first_date": "2027-02-28", "monthly": True, "month_day": 15, "start": "09:00", "duration": 30},
    )
    assert "error" in r


def test_app_cu_khong_nhan_cach_tuan_hang_thang_nhac_rieng():
    ctx = Ctx(snap(supports_repeat_every=False, supports_remind_before=False))
    base = {"title": "Họp", "first_date": THU, "start": "15:00", "duration": 60}
    assert "error" in run_tool(ctx, "propose_add_series", base | {"weekdays": [3], "every_weeks": 2})
    assert "error" in run_tool(ctx, "propose_add_series", base | {"monthly": True})
    assert "error" in run_tool(ctx, "propose_add_series", base | {"weekdays": [3], "remind_before": 10})
    assert "error" in run_tool(
        ctx, "propose_add_task", {"title": "Gọi mẹ", "duration": 15, "date": MON, "start": "20:00", "remind_before": 5}
    )
    assert run_tool(ctx, "propose_add_series", base | {"weekdays": [3]})["ok"]
    assert not ctx.ops[0].args.get("every_weeks")


# ------------------------------------------------------------------ nhắc riêng cho việc


def test_them_viec_co_nhac_rieng_va_sua_nhac():
    ctx = Ctx(snap())
    r = run_tool(ctx, "propose_add_task", {"title": "Gọi mẹ", "duration": 15, "date": MON, "start": "20:00", "remind_before": 0})
    assert r["ok"], r
    assert ctx.ops[0].args["remind_before"] == 0 and "nhắc đúng giờ" in r["preview"]

    t = Task(id="t1", title="Nộp báo cáo", label_id="viec", duration=30, status="scheduled", date=MON, start=600, remind_before=15)
    ctx = Ctx(snap(tasks=[t]))
    r = run_tool(ctx, "propose_update_task", {"task_id": "t1", "remind_before": -1})
    assert r["ok"], r
    assert ctx.ops[0].args["remind_before"] == -1 and "cài đặt chung" in r["preview"]
    back = run_tool(ctx, "propose_update_task", {"task_id": "t1", "remind_before": 15})  # về đúng như cũ: bỏ bản nháp
    assert back["removed"] == ["op1"] and not ctx.ops
    assert "error" in run_tool(ctx, "propose_update_task", {"task_id": "t1", "remind_before": 15})  # không đổi gì
    assert "error" in run_tool(ctx, "propose_update_task", {"task_id": "t1", "remind_before": 2000})
    assert run_tool(ctx, "get_tasks", {"query": "nop bao cao"})["tasks"][0]["remind_before"] == 15


# ------------------------------------------------------------------ đổi chuỗi đã có


def test_xem_buoi_lap_cua_chuoi_cach_tuan_va_hang_thang():
    s2 = series(id="hop", first_date=MON, weekdays=[0], interval=2, remind_before=20)
    sm = series(id="tien", title="Đóng tiền", first_date="2026-11-30", weekdays=[0], month_day=30)
    ctx = Ctx(snap(task_series=[s2, sm]))
    on = lambda d: {t["title"] for t in run_tool(ctx, "get_tasks", {"date": d})["tasks"]}  # noqa: E731
    assert "Họp nhóm" in on("2026-12-07") and "Họp nhóm" not in on("2026-11-30")
    assert "Đóng tiền" in on("2026-11-30") and "Đóng tiền" not in on("2026-12-07") and "Đóng tiền" in on("2026-12-30")
    view = run_tool(ctx, "get_tasks", {"query": "hop nhom"})["series"][0]
    assert view["every_weeks"] == 2 and view["remind_before"] == 20
    view = run_tool(ctx, "get_tasks", {"query": "dong tien"})["series"][0]
    assert view["monthly"] is True and view["month_day"] == 30 and "weekdays" not in view


def test_doi_lich_chuoi_cach_tuan_giu_pha_va_doi_nhac():
    s2 = series(id="hop", first_date=MON, weekdays=[0], interval=2)
    ctx = Ctx(snap(task_series=[s2]))
    r = run_tool(ctx, "propose_reschedule_series", {"series_id": "hop", "from_date": "2026-12-01", "start": "16:00"})
    assert r["ok"], r
    args = ctx.ops[0].args
    assert args["every_weeks"] == 2 and args["source_every_weeks"] == 2
    assert args["first_date"] == "2026-12-07"  # tuần 30/11 là tuần nghỉ
    kept, notes = guard_ops(ctx.snap, ctx.ops)
    assert not notes and kept[0].args == args

    ctx = Ctx(snap(task_series=[s2]))
    r = run_tool(ctx, "propose_reschedule_series", {"series_id": "hop", "remind_before": 45})
    assert r["ok"], r
    assert ctx.ops[0].args["remind_before"] == 45 and "nhắc trước 45" in r["preview"]


def test_chuoi_hang_thang_chi_doi_gio_va_khong_doi_lui_thang():
    sm = series(id="tien", title="Đóng tiền", first_date="2026-11-30", weekdays=[0], month_day=30)
    ctx = Ctx(snap(task_series=[sm]))
    assert "error" in run_tool(ctx, "propose_reschedule_series", {"series_id": "tien", "weekdays": [2]})
    r = run_tool(ctx, "propose_reschedule_series", {"series_id": "tien", "start": "08:00"})
    assert r["ok"], r
    assert ctx.ops[0].args["monthly"] is True and ctx.ops[0].args["source_month_day"] == 30

    ctx = Ctx(snap(task_series=[sm]))
    assert "error" in run_tool(ctx, "propose_move_series", {"task_id": "tien:2026-12-30", "date": "2026-11-28", "start": "09:00"})
    r = run_tool(ctx, "propose_move_series", {"task_id": "tien:2026-12-30", "date": "2027-01-05", "start": "09:00"})
    assert r["ok"], r
    assert ctx.ops[0].args["month_day"] == 5 and ctx.ops[0].args["source_month_day"] == 30  # nhánh mới lặp ngày 5


# (ngày D của chuỗi, buổi gốc, ngày dời tới, ngày D của nhánh mới). Cùng bảng ở src/store/repeat.v18.test.ts (movedMonthDay).
MOVED_MONTH_DAY_CASES = [
    (31, "2027-04-30", "2027-04-30", 31),  # chỉ đổi giờ buổi 30/4 (tháng thiếu ngày 31): vẫn ngày 31
    (31, "2027-04-30", "2027-06-30", 31),  # buổi gốc ngày cuối tháng thiếu ngày, dời tới ngày cuối tháng khác
    (31, "2027-02-28", "2027-02-28", 31),
    (31, "2027-04-30", "2027-05-30", 30),  # 30/5 không phải buổi của mẫu ngày 31
    (31, "2027-02-28", "2027-03-28", 28),
    (31, "2027-03-31", "2027-04-30", 30),  # buổi gốc đúng ngày 31: dời sang ngày khác là theo ngày mới
    (15, "2027-04-15", "2027-04-15", 15),
    (15, "2027-04-15", "2027-05-15", 15),
    (15, "2027-04-15", "2027-04-20", 20),
    (30, "2027-02-28", "2027-03-31", 31),
]


def test_doi_chuoi_hang_thang_giu_ngay_khi_ngay_khong_doi():
    for month_day, frm, to, expected in MOVED_MONTH_DAY_CASES:
        assert moved_month_day(month_day, date.fromisoformat(frm), date.fromisoformat(to)) == expected, (month_day, frm, to)

    sm = series(id="tien", title="Đóng tiền", first_date="2027-01-31", weekdays=[6], month_day=31, start=480)
    other = Task(id="x", title="Khác", label_id="viec", duration=60, status="scheduled", date="2027-05-31", start=510, created_at=SUN)
    ctx = Ctx(snap(task_series=[sm], tasks=[other]))
    r = run_tool(ctx, "propose_move_series", {"task_id": "tien:2027-04-30", "date": "2027-04-30", "start": "08:30", "user_specified": True})
    assert r["ok"], r
    assert ctx.ops[0].args["month_day"] == 31 and ctx.ops[0].args["source_month_day"] == 31
    # xem trước và trùng giờ theo đúng mẫu ngày 31: buổi tháng 5 là 31/5, không phải 30/5
    assert "2027-04-30, 2027-05-31, 2027-06-30" in r["preview"]
    assert [c["date"] for c in ctx.ops[0].args["conflicts"]] == ["2027-05-31"]


# ------------------------------------------------------------------ lời nhắc, lược đồ


def test_loi_nhac_v18():
    assert PROMPT_VERSION == "v42"
    assert "every_weeks" in model_text() and "monthly" in model_text() and "remind_before" in STATIC and "Thông báo" in STATIC
    schema = {s["function"]["name"]: s["function"]["parameters"]["properties"] for s in openai_tool_schemas()}
    assert "month_day" not in schema["propose_add_series"]  # chỉ app và guard_ops dùng
    for name in ("propose_add_series", "propose_add_task", "propose_update_task", "propose_reschedule_series"):
        assert "remind_before" in schema[name]
