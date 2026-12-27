"""v14: AI hiểu, code tính. Cờ thay chặn cho lựa chọn chủ động của người dùng, điều kiện tiên quyết khi dời,
tìm việc theo độ khớp, rút lại đề xuất chưa duyệt, ngày giờ có cấu trúc trong lời nhắc."""

from app.guard import guard_ops
from app.prompts import PROMPT_VERSION, STATIC, system_prompt
from app.schemas import Memory, Op, Rule, Snapshot, Task, TaskSeries
from app.tools import HARD_DAY_CAP, MAX_DURATION, Ctx, match_score, run_tool, slot_review
from tests.helpers import mins, model_text

SUN, MON, TUE, WED, FRI = "2026-11-22", "2026-11-23", "2026-11-24", "2026-11-25", "2026-11-27"


def snap(**kw) -> Snapshot:
    base = dict(today=SUN, now_minutes=870, version="v14", supports_series=True)
    return Snapshot(**(base | kw))


def task(tid: str, title: str, **kw) -> Task:
    base = dict(id=tid, title=title, label_id="canhan", duration=60, status="inbox")
    return Task(**(base | kw))


MEETING = task("m", "Họp nhóm", status="scheduled", date=MON, start=600, duration=60)


# ------------------------------------------------------------------ giờ người dùng nói rõ: cờ thay chặn


def test_trung_gio_nguoi_dung_noi_ro_thanh_co_con_tu_chon_thi_loi():
    ctx = Ctx(snap(tasks=[MEETING, task("a", "Đọc sách")]))
    auto = run_tool(ctx, "propose_schedule", {"task_id": "a", "date": MON, "start": "10:30"})
    assert "Trùng giờ" in auto["error"] and "user_specified=true" in auto["error"] and not ctx.ops
    r = run_tool(ctx, "propose_schedule", {"task_id": "a", "date": MON, "start": "10:30", "user_specified": True})
    assert r["ok"] and r["conflicts"] == [{"title": "Họp nhóm", "time": "10:00–11:00"}]
    a = ctx.ops[0].args
    assert a["start"] == 630 and a["user_specified"] is True and ctx.ops[0].risk == "medium"
    kept, notes = guard_ops(ctx.snap, ctx.ops)
    assert not notes and kept[0].args["conflicts"] == a["conflicts"]
    # guard không tin cờ: bỏ user_specified thì trùng giờ lại là lỗi
    forged = Op(id="x", type="schedule", args={k: v for k, v in a.items() if k != "user_specified"}, preview="x")
    assert guard_ops(ctx.snap, [forged])[1]


def test_vuot_tran_ngay_voi_gio_nguoi_dung_chon_la_co():
    busy = [task(f"b{i}", f"Việc {i}", status="scheduled", date=MON, start=480 + 60 * i, duration=60) for i in range(9)]
    ctx = Ctx(snap(tasks=[*busy, task("a", "Đọc sách", duration=90)]))
    assert "bận quá" in run_tool(ctx, "propose_schedule", {"task_id": "a", "date": MON, "start": "20:00"})["error"]
    r = run_tool(ctx, "propose_schedule", {"task_id": "a", "date": MON, "start": "20:00", "user_specified": True})
    assert r["ok"] and r["over_capacity"] == 630 > HARD_DAY_CAP
    assert guard_ops(ctx.snap, ctx.ops)[1] == []


def test_vi_pham_that_van_la_loi_du_nguoi_dung_chon():
    ctx = Ctx(snap(tasks=[task("a", "Đọc sách")]))
    assert "đã qua" in run_tool(ctx, "propose_schedule", {"task_id": "a", "date": SUN, "start": "09:00", "user_specified": True})["error"]
    assert "24:00" in run_tool(ctx, "propose_schedule", {"task_id": "a", "date": MON, "start": "23:30", "user_specified": True})["error"]
    odd = {"task_id": "a", "date": MON, "start": "09:07", "user_specified": True}
    assert "chia hết cho 5" in run_tool(ctx, "propose_schedule", odd)["error"]
    assert "HH:MM" in run_tool(ctx, "propose_schedule", {"task_id": "a", "date": MON, "start": "9h"})["error"]


def test_them_viec_bang_khoang_gio_va_thoi_luong_dai():
    ctx = Ctx(snap())
    r = run_tool(ctx, "propose_add_task", {"title": "Đi làm", "date": MON, "start": "08:00", "end": "17:00", "user_specified": True})
    assert r["ok"] and ctx.ops[0].args["duration"] == 540 and r["long_duration"] == 540
    late = run_tool(Ctx(snap()), "propose_add_task", {"title": "Gọi bạn", "date": MON, "start": "23:00", "end": "24:00"})
    assert late["ok"] and late["off_hours"] == "muộn"
    assert (
        "sau giờ bắt đầu"
        in run_tool(Ctx(snap()), "propose_add_task", {"title": "X", "date": MON, "start": "21:00", "end": "19:00"})["error"]
    )
    assert "error" in run_tool(Ctx(snap()), "propose_add_task", {"title": "X", "date": MON, "duration": MAX_DURATION + 15})
    op = Op(id="o", type="add_task", args={"title": "Đi làm", "duration": 540, "date": MON, "start": 480}, preview="x")
    kept, notes = guard_ops(ctx.snap, [op])
    assert not notes and kept[0].args["long_duration"] == 540


# ------------------------------------------------------------------ chuỗi: dài, trái ngày nghỉ, bắt đầu hôm nay đã qua giờ


def test_chuoi_di_lam_9_tieng_trung_vai_buoi_van_de_xuat():
    marketing = task("mk", "Thuyết trình", status="scheduled", date="2026-11-26", start=840, duration=90)
    ctx = Ctx(snap(tasks=[marketing]))
    r = run_tool(
        ctx,
        "propose_add_series",
        {"title": "Đi làm", "first_date": MON, "weekdays": [0, 1, 2, 3, 4], "start": "08:00", "end": "17:00", "user_specified": True},
    )
    assert r["ok"], r
    a = ctx.ops[0].args
    assert a["duration"] == 540 and a["long_duration"] == 540 and a["conflicts"][0]["date"] == "2026-11-26"
    assert "Trùng giờ 1 buổi" in ctx.ops[0].preview
    assert guard_ops(ctx.snap, ctx.ops)[1] == []


def test_chuoi_trai_ngay_nghi_da_nho_co_co_khong_chan():
    sat_off = Memory(id="m2", text="Thứ 7 nghỉ", kind="rule", rule=Rule(type="day_off", days=["t7"]))
    ctx = Ctx(snap(memories=[sat_off]))
    r = run_tool(ctx, "propose_add_series", {"title": "Đá bóng", "first_date": MON, "weekdays": [5], "start": "07:00", "end": "09:00"})
    assert r["ok"] and r["breaks_rule"] == "Thứ 7 nghỉ" and ctx.ops[0].risk == "medium"


def test_chuoi_bat_dau_hom_nay_da_qua_gio_thi_bat_dau_buoi_ke_tiep():
    ctx = Ctx(snap(today=WED, now_minutes=600))
    r = run_tool(
        ctx, "propose_add_series", {"title": "Tập thể dục", "first_date": WED, "weekdays": [0, 2, 4], "start": "07:00", "end": "08:00"}
    )
    assert r["ok"], r
    assert ctx.ops[0].args["first_date"] == "2026-11-26" and "27/11" in r["note"] and "2026-11-27" in ctx.ops[0].preview
    # giờ hôm nay chưa qua thì vẫn bắt đầu hôm nay
    ok = run_tool(Ctx(snap(today=WED, now_minutes=600)), "propose_add_series",
                  {"title": "Đọc", "first_date": WED, "weekdays": [2], "start": "20:00", "duration": 30})  # fmt: skip
    assert ok["ok"] and "first_date" not in ok


# ------------------------------------------------------------------ điều kiện tiên quyết khi dời


def test_doi_mang_ngay_gio_goc_va_guard_kiem():
    ctx = Ctx(snap(tasks=[MEETING]))
    r = run_tool(ctx, "propose_schedule", {"task_id": "m", "date": MON, "start": "14:00"})
    assert r["ok"] and ctx.ops[0].args["original_date"] == MON and ctx.ops[0].args["original_start"] == 600
    stale = ctx.ops[0].model_copy(update={"args": ctx.ops[0].args | {"original_start": 540}})
    assert "gốc" in guard_ops(ctx.snap, [stale])[1][0]
    same = run_tool(Ctx(snap(tasks=[MEETING])), "propose_schedule", {"task_id": "m", "date": MON, "start": "10:00"})
    assert "đúng ngày giờ" in same["error"]


def test_sua_viec_mang_gia_tri_goc():
    ctx = Ctx(snap(tasks=[MEETING]))
    assert run_tool(ctx, "propose_update_task", {"task_id": "m", "status": "later"})["ok"]
    assert ctx.ops[0].args["original"]["status"] == "scheduled" and ctx.ops[0].args["original"]["start"] == 600


# ------------------------------------------------------------------ tìm việc theo độ khớp


def test_tim_viec_xep_hang_theo_tu_khong_can_chuoi_con():
    tasks = [
        task("a", "Gọi điện chốt tiến độ với nhóm thiết kế", created_at="2026-11-20"),
        task("b", "Gọi mẹ", created_at="2026-11-22"),
        task("c", "Thiết kế slide", created_at="2026-11-21"),
    ]
    r = run_tool(Ctx(snap(tasks=tasks)), "get_tasks", {"query": "gọi nhóm thiết kế"})
    assert r["tasks"][0]["id"] == "a" and "match" not in r["tasks"][0]  # xếp theo độ khớp, mô hình tự chọn
    assert "note" in r  # nhiều ứng viên: mô hình chọn
    assert all(t["id"] != "b" for t in r["tasks"])  # chỉ khớp "gọi" (1/3 từ): không đưa vào
    assert match_score("goi nhom thiet ke", "Gọi điện chốt tiến độ với nhóm thiết kế") > match_score("goi nhom thiet ke", "Thiết kế slide")
    newest = run_tool(Ctx(snap(tasks=tasks)), "get_tasks", {"sort": "newest"})
    assert [t["id"] for t in newest["tasks"]] == ["b", "c", "a"] and newest["tasks"][0]["created_at"] == "2026-11-22"


# ------------------------------------------------------------------ ngày giờ có cấu trúc, kế hoạch khi trễ, rút đề xuất


def test_find_free_slots_chi_gioi_han_rieng_viec():
    ctx = Ctx(snap(tasks=[task("a", "Đọc sách")]))
    r = run_tool(ctx, "find_free_slots", {"date": MON, "duration": 60, "period": "chieu"})
    assert mins(r["suggested_starts"])[0] == 780
    wrong = run_tool(ctx, "propose_schedule", {"task_id": "a", "date": MON, "start": "09:00", "task_period": "chieu"})
    assert "Ngoài khung" in wrong["error"]


def test_tre_late_minutes_ma_tu_cong():
    t = [task("a", "Rà soát", status="scheduled", date=SUN, start=900, duration=30)]
    ctx = Ctx(snap(tasks=t))
    r = run_tool(ctx, "propose_week_plan", {"date_from": SUN, "date_to": SUN, "task_ids": ["a"], "late_minutes": 90})
    assert r["placed"][0]["start"] >= "16:00"
    assert ctx.ops[0].args["original_date"] == SUN and ctx.ops[0].args["original_start"] == 900


def test_rut_lai_de_xuat_chua_duyet():
    ctx = Ctx(snap(), pending_cards={"4.op1": "Thêm lịch bơi"})
    # phải nêu đúng mã mục trên thẻ cũ; không còn rút hàng loạt
    assert run_tool(ctx, "withdraw_pending", {})["error_code"] == "INVALID_ARGUMENT" and not ctx.withdraw_pending
    assert run_tool(ctx, "withdraw_pending", {"pending_ids": ["9.op1"]})["error_code"] == "NOT_FOUND"
    assert run_tool(ctx, "withdraw_pending", {"pending_ids": ["4.op1"]})["ok"] and ctx.withdraw_pending
    assert ctx.withdrawn_ids == ["4.op1"]


def test_chuoi_bo_qua_buoi_trung_khi_nguoi_dung_muon():
    yoga = TaskSeries(id="y", title="Yoga", label_id="sk", duration=60, start=1080, cadence="weekly", weekdays=[0], first_date=MON)
    ctx = Ctx(snap(task_series=[yoga]))
    args = {"title": "Học", "first_date": MON, "until": "2026-12-07", "weekdays": [0, 2], "start": "18:00", "duration": 60}
    r = run_tool(ctx, "propose_add_series", args | {"skip_conflicts": True})
    assert r["ok"] and r["skipped"] == [MON, "2026-11-30", "2026-12-07"]
    # các buổi bị bỏ không chiếm chỗ cho đề xuất khác trong lượt
    assert [c["title"] for c in slot_review(ctx, "2026-11-30", 1110, 15)[1]] == ["Yoga"]
    assert [c["title"] for c in slot_review(ctx, "2026-11-25", 1110, 15)[1]] == ["Học"]


# ------------------------------------------------------------------ lời nhắc v14


def test_loi_nhac_v14_nguyen_tac_va_boi_canh_tinh_san():
    assert PROMPT_VERSION == "v42"
    assert "user_specified=true" in STATIC and "withdraw_pending" in STATIC and "late_minutes" in STATIC
    assert "Thông báo trong Cài đặt" in STATIC and "Để sau" in STATIC and "every_weeks" in model_text() and "monthly" in model_text()
    assert 'resolve_when("' not in STATIC and "today_after" not in STATIC
    # câu khuôn cũ của few-shot không còn
    assert "cũng được" not in STATIC and "còn trống" not in STATIC
    p = system_prompt(snap())
    assert "tuần sau 23/11–29/11" in p and "tuần sau nữa 30/11–6/12" in p
    assert "T3 24/11 (mốt) = 2026-11-24" in p and "CN 22/11 (hôm nay)" in p and "T2 16/11 (đã qua)" in p
    assert "Hôm nay là Chủ nhật" in p
    assert "Giờ vàng" in p and "chưa có" in p
    wed = system_prompt(snap(today=WED))
    assert "Hôm nay là Chủ nhật" not in wed and "tuần này 23/11–29/11" in wed
    # v41 thêm cách xếp nhiều việc mới một lần (khoảng 400 ký tự)
    # STATIC phải ngắn hơn bản v13 (khoảng 14.200 ký tự); v20 thêm sửa, dừng cả chuỗi; v21 thêm nghỉ lễ (skip_dates)
    assert len(STATIC) < 14_250


def test_khong_de_xuat_them_moi_hai_lan_trong_mot_luot():
    ctx = Ctx(snap())
    series = {"title": "Học piano", "first_date": TUE, "weekdays": [1, 4], "start": "20:00", "end": "21:00"}
    assert run_tool(ctx, "propose_add_series", series)["ok"]
    assert "lần hai" in run_tool(ctx, "propose_add_series", series | {"title": "học  Piano"})["error"]
    assert run_tool(ctx, "propose_add_task", {"title": "Gọi mẹ", "date": MON, "start": "09:00", "duration": 15})["ok"]
    again = run_tool(ctx, "propose_add_task", {"title": "gọi mẹ", "date": MON, "start": "09:00", "duration": 20})
    assert again["replaced"] and [o.args["duration"] for o in ctx.ops if o.type == "add_task"] == [20]  # cùng ngày giờ: bản mới thay
    # khác giờ là việc thứ hai (gọi mẹ sáng và tối), không thay
    assert "replaced" not in run_tool(ctx, "propose_add_task", {"title": "Gọi mẹ", "date": MON, "start": "20:00", "duration": 15})
    assert run_tool(ctx, "propose_add_task", {"title": "Gọi mẹ", "date": WED, "start": "09:00", "duration": 15})["ok"]  # ngày khác
    # việc chưa xong cùng tên đã có: chỉ tới id đó thay vì tạo bản sao; người dùng thật sự muốn thì duplicate_ok
    have = Ctx(snap(tasks=[task("t8", "Gia hạn thẻ thư viện"), task("d", "Đi chợ", status="done")]))
    r = run_tool(have, "propose_add_task", {"title": "gia hạn thẻ  thư viện", "date": WED})
    assert "t8" in r["error"] and r["existing"]["id"] == "t8" and not have.ops
    assert run_tool(have, "propose_add_task", {"title": "Gia hạn thẻ thư viện", "date": WED, "duplicate_ok": True})["ok"]
    assert run_tool(have, "propose_add_task", {"title": "Đi chợ", "date": WED})["ok"]  # việc đã xong không tính


def test_doi_lich_chuoi_sau_khi_thay_nhap_khong_trung_ma_de_xuat():
    """Bản nháp bị thay trong lượt làm số mã lớn hơn số đề xuất còn lại: đổi lịch chuỗi không được cấp lại mã đang dùng."""
    yoga = TaskSeries(id="y", title="Yoga", label_id="sk", duration=60, start=1080, cadence="weekly", weekdays=[0], first_date=MON)
    ctx = Ctx(snap(task_series=[yoga], tasks=[task("b", "Đọc sách")]))
    assert run_tool(ctx, "propose_add_task", {"title": "Họp nhóm", "date": WED, "start": "09:00"})["ok"]
    assert run_tool(ctx, "propose_schedule", {"task_id": "b", "date": WED, "start": "14:00"})["ok"]
    assert run_tool(ctx, "propose_add_task", {"title": "Họp nhóm", "date": WED, "start": "09:00", "duration": 90})["ok"]
    assert run_tool(ctx, "propose_reschedule_series", {"series_id": "y", "start": "19:30"})["ok"]
    assert run_tool(ctx, "propose_add_task", {"title": "Gọi mẹ", "date": WED})["ok"]
    ids = [op.id for op in ctx.ops]
    assert len(ids) == len(set(ids)) == 4


def test_doi_gio_chuoi_nhieu_thu_phai_noi_ro_pham_vi():
    yoga = TaskSeries(id="y", title="Yoga", label_id="sk", duration=60, start=1080, cadence="weekly", weekdays=[0, 2], first_date=MON)
    ctx = Ctx(snap(task_series=[yoga]))
    # chỉ đổi giờ của chuỗi nhiều thứ mà chưa nói phạm vi: mã bắt mô hình chọn (mọi thứ hay một thứ), không đoán
    err = run_tool(ctx, "propose_reschedule_series", {"series_id": "y", "start": "19:30"})["error"]
    assert "all_weekdays=true" in err and "propose_move_series" in err and not ctx.ops
    ok = run_tool(ctx, "propose_reschedule_series", {"series_id": "y", "start": "19:30", "all_weekdays": True})
    assert ok["ok"] and ctx.ops[0].args["all_weekdays"] is True
    assert guard_ops(ctx.snap, ctx.ops)[1] == []
    # đổi tập thứ (hay chuỗi một thứ) là phạm vi rõ, không cần cờ
    assert run_tool(Ctx(snap(task_series=[yoga])), "propose_reschedule_series", {"series_id": "y", "weekdays": [1, 3]})["ok"]
    one = yoga.model_copy(update={"weekdays": [0]})
    assert run_tool(Ctx(snap(task_series=[one])), "propose_reschedule_series", {"series_id": "y", "start": "19:30"})["ok"]
    # chỉ nhánh thứ 4 từ 2/12: move_series
    branch = run_tool(
        Ctx(snap(task_series=[yoga])), "propose_move_series", {"task_id": "y:2026-12-02", "date": "2026-12-02", "start": "20:00"}
    )
    assert branch["ok"]


def test_cham_buoi_dau_thuc_te_cua_chuoi():
    from evals.harness import first_occurrence

    assert first_occurrence({"first_date": SUN, "weekdays": [1, 3]}) == TUE
    assert first_occurrence({"first_date": TUE, "weekdays": [1, 3], "skipped": [TUE]}) == "2026-11-26"
    assert first_occurrence({"first_date": "x", "weekdays": [1]}) == ""


def test_loi_nhac_ngay_nguoi_dung_chon_va_tuan_sau_vao_chu_nhat():
    assert "Ngày người dùng nói vẫn là lựa chọn của họ" in STATIC
    assert '"tuần sau", "tuần tới" không kèm thứ' in STATIC and '"thứ X tuần sau" là thứ đó trong tuần sau' in STATIC
    assert "spaced_starts" in STATIC
    note = system_prompt(snap())
    assert "'tuần sau', 'tuần tới' không kèm thứ là T2 23/11–CN 29/11" in note and "CHỈ hỏi lại về ngày khi" in note
