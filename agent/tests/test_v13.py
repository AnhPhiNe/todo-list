"""Lời nhắc v13: chuỗi lặp không cần ngày kết thúc, đổi lịch cả chuỗi bằng một đề xuất, giờ người dùng nói rõ ngoài khung mặc định."""

from datetime import date

from app.guard import guard_ops
from app.prompts import PROMPT_VERSION, STATIC
from app.schemas import Snapshot, Task, TaskSeries
from app.tools import SERIES_DEFAULT_WEEKS, Ctx, default_series_until, run_tool
from tests.helpers import mins, model_text

SUN, MON, TUE, WED = "2026-11-22", "2026-11-23", "2026-11-24", "2026-11-25"


def snap(**kw) -> Snapshot:
    base = dict(today=SUN, now_minutes=600, version="v13", supports_series=True)
    return Snapshot(**(base | kw))


def class_357(**kw) -> TaskSeries:
    """Lớp dạy thứ 3, 5, 7 lúc 18:00–19:30, bắt đầu từ 10/11."""
    base = dict(
        id="day",
        title="Dạy lớp 10A",
        label_id="viec",
        duration=90,
        start=1080,
        first_date="2026-11-10",
        cadence="weekly",
        weekdays=[1, 3, 5],
        until="2027-01-31",
    )
    return TaskSeries(**(base | kw))


# ------------------------------------------------------------------ chuỗi không nói ngày kết thúc


def test_chuoi_khong_co_until_dung_mac_dinh_12_tuan_va_nhac_noi_ro():
    ctx = Ctx(snap())
    r = run_tool(ctx, "propose_add_series", {"title": "Dạy", "first_date": MON, "weekdays": [0, 2, 4], "start": 600, "duration": 420})
    assert r["ok"], r
    until = default_series_until(MON)
    assert until == "2027-02-14" and (date.fromisoformat(until) - date.fromisoformat(MON)).days == SERIES_DEFAULT_WEEKS * 7 - 1
    assert ctx.ops[0].args["until"] == until and r["until"] == until
    assert "14/2/2027" in r["note"] and "đổi được" in r["note"]
    assert until in ctx.ops[0].preview
    kept, notes = guard_ops(ctx.snap, ctx.ops)
    assert not notes and kept[0].args["until"] == until


# ------------------------------------------------------------------ đổi lịch cả chuỗi


def test_get_tasks_tra_muc_series_de_tim_id_chuoi():
    ctx = Ctx(snap(task_series=[class_357()]))
    res = run_tool(ctx, "get_tasks", {"query": "day lop"})
    assert res["series"][0]["series_id"] == "day" and res["series"][0]["weekdays"] == [1, 3, 5]
    assert res["series"][0]["start"] == "18:00"
    assert "series" not in run_tool(ctx, "get_tasks", {"query": "khong co"})


def test_doi_chuoi_357_sang_246_trong_mot_de_xuat():
    ctx = Ctx(snap(task_series=[class_357()]))
    r = run_tool(ctx, "propose_reschedule_series", {"series_id": "day", "weekdays": [4, 0, 2]})
    assert r["ok"], r
    assert len(ctx.ops) == 1 and ctx.ops[0].type == "reschedule_series"
    a = ctx.ops[0].args
    assert a["weekdays"] == [0, 2, 4] and a["first_date"] == SUN and a["start"] == 1080 and a["until"] == "2027-01-31"
    # điều kiện tiên quyết để app từ chối khi chuỗi đã đổi
    assert a["source_weekdays"] == [1, 3, 5] and a["source_start"] == 1080 and a["source_until"] == "2027-01-31"
    assert "Thứ 3, Thứ 5, Thứ 7" in ctx.ops[0].preview and "Thứ 2, Thứ 4, Thứ 6" in ctx.ops[0].preview
    # buổi theo lịch cũ từ ngày đổi nhường chỗ: thứ 3 tuần sau trống, thứ 2 có lịch mới
    assert run_tool(ctx, "get_tasks", {"date": TUE})["count"] == 0
    kept, notes = guard_ops(ctx.snap, ctx.ops)
    assert not notes and kept[0].args == a
    # lượt này không đề xuất thêm thay đổi cho cùng chuỗi: app chỉ áp được một thay đổi mẫu lặp
    again = run_tool(ctx, "propose_reschedule_series", {"series_id": "day", "start": 1140})
    assert "MỘT propose_reschedule_series" in again["error"]


def test_nhieu_move_series_cung_chuoi_bi_chan_tu_cong_cu():
    ctx = Ctx(snap(task_series=[class_357()]))
    first = run_tool(ctx, "propose_move_series", {"task_id": f"day:{TUE}", "date": MON, "start": 1080})
    assert first["ok"], first
    second = run_tool(ctx, "propose_move_series", {"task_id": "day:2026-11-26", "date": WED, "start": 1080})
    assert "propose_reschedule_series" in second["error"]


def test_doi_lich_chuoi_kiem_trung_gio_va_giu_buoi_sua_rieng():
    meeting = Task(id="m", title="Họp phụ huynh", label_id="viec", duration=60, status="scheduled", date="2026-11-30", start=1110)
    ctx = Ctx(snap(task_series=[class_357()], tasks=[meeting]))
    r = run_tool(ctx, "propose_reschedule_series", {"series_id": "day", "weekdays": [0, 2, 4]})
    # v14: trùng một buổi không bác cả chuỗi, đề xuất liệt kê buổi trùng
    assert r["ok"] and ctx.ops[0].args["conflicts"] == [{"date": "2026-11-30", "title": "Họp phụ huynh", "time": "18:30–19:30"}]
    # buổi thứ 3 đã dời riêng sang 20:00 vẫn giữ chỗ; buổi còn đúng mẫu thì nhường chỗ
    moved = Task(id="x", title="Dạy lớp 10A", label_id="viec", duration=90, status="scheduled", date=TUE, start=1200,
                 repeat_series_id="day", repeat_on=TUE)  # fmt: skip
    templ = Task(id="y", title="Dạy lớp 10A", label_id="viec", duration=90, status="scheduled", date="2026-11-26", start=1080,
                 repeat_series_id="day", repeat_on="2026-11-26")  # fmt: skip
    ctx = Ctx(snap(task_series=[class_357()], tasks=[moved, templ]))
    kept = run_tool(ctx, "propose_reschedule_series", {"series_id": "day", "weekdays": [1, 3], "start": 1170})
    assert kept["ok"] and {c["date"] for c in ctx.ops[0].args["conflicts"]} == {TUE}  # buổi dời riêng 20:00 vẫn giữ chỗ
    ctx = Ctx(snap(task_series=[class_357()], tasks=[moved, templ]))
    ok = run_tool(ctx, "propose_reschedule_series", {"series_id": "day", "weekdays": [1, 3], "start": 1080, "from_date": MON})
    assert ok["ok"], ok  # buổi đúng mẫu thứ 5 18:00 nhường chỗ cho chính lịch mới
    same = run_tool(Ctx(snap(task_series=[class_357()])), "propose_reschedule_series", {"series_id": "day", "weekdays": [5, 3, 1]})
    assert "giống hệt" in same["error"]


def test_doi_lich_tu_ngay_trong_tuong_lai_giu_buoi_truoc_do():
    ctx = Ctx(snap(task_series=[class_357()]))
    r = run_tool(ctx, "propose_reschedule_series", {"series_id": "day", "from_date": "2026-11-30", "weekdays": [0, 2, 4]})
    assert r["ok"], r
    # thứ 3 24/11 vẫn theo lịch cũ, thứ 3 1/12 không còn
    assert [t["id"] for t in run_tool(ctx, "get_tasks", {"date": TUE})["tasks"]] == [f"day:{TUE}"]
    assert run_tool(ctx, "get_tasks", {"date": "2026-12-01"})["count"] == 0
    assert "error" in run_tool(Ctx(snap(task_series=[class_357()])), "propose_reschedule_series",
                               {"series_id": "day", "from_date": "2026-11-20", "weekdays": [0]})  # fmt: skip


# ------------------------------------------------------------------ giờ người dùng nói rõ ngoài khung mặc định


def test_gio_muon_nguoi_dung_chon_duoc_de_xuat_kem_nhac():
    books = Task(id="b", title="Đọc sách", label_id="canhan", duration=30, status="inbox")
    ctx = Ctx(snap(tasks=[books]))
    r = run_tool(ctx, "propose_schedule", {"task_id": "b", "date": SUN, "start": 1350})
    assert r["ok"] and r["off_hours"] == "muộn" and "không hỏi lại" in r["note"]
    assert guard_ops(ctx.snap, ctx.ops)[1] == []
    early = run_tool(Ctx(snap(tasks=[books])), "propose_schedule", {"task_id": "b", "date": MON, "start": 390})
    assert early["off_hours"] == "sớm"
    assert "24:00" in run_tool(Ctx(snap(tasks=[books])), "propose_schedule", {"task_id": "b", "date": MON, "start": 1425})["error"]
    add = run_tool(Ctx(snap()), "propose_add_task", {"title": "Gọi bạn", "date": MON, "start": 1380, "duration": 30})
    assert add["ok"] and add["off_hours"] == "muộn"


def test_khung_toi_khong_chan_gio_muon_nguoi_dung_noi_ro():
    books = Task(id="b", title="Đọc sách", label_id="canhan", duration=30, status="inbox")
    ctx = Ctx(snap(tasks=[books]))
    # tự tìm thì vẫn trong 18:00–22:00
    slots = run_tool(ctx, "find_free_slots", {"date": MON, "duration": 30, "period": "toi"})
    assert max(mins(slots["suggested_starts"])) <= 1290
    args = {"task_id": "b", "date": MON, "start": 1350, "task_period": "toi", "user_specified": True}
    assert run_tool(ctx, "propose_schedule", args)["ok"]
    assert guard_ops(ctx.snap, ctx.ops)[1] == []
    # người dùng tự đặt khung muộn: tìm được tới 24:00
    late = run_tool(Ctx(snap()), "find_free_slots", {"date": MON, "duration": 60, "earliest": 1320, "latest": 1440})
    assert mins(late["suggested_starts"])[0] == 1320


# ------------------------------------------------------------------ lời nhắc v13


def test_loi_nhac_v13():
    assert PROMPT_VERSION == "v42"
    assert "propose_reschedule_series" in STATIC and f"{SERIES_DEFAULT_WEEKS} tuần (cách tuần" in model_text()
    assert "chưa duyệt" in STATIC and "một lần propose_week_plan" in STATIC
    assert "00:00–24:00" in STATIC and "8:00–22:00" in STATIC
