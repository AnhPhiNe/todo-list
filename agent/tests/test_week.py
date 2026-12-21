"""Khả năng 4: xếp nhiều việc qua nhiều ngày, sắp xếp lại khi lỡ kế hoạch. CN 22/11/2026 14:30, giờ vàng 10:00–12:00."""

from app.guard import guard_ops
from app.schemas import Op, Task
from app.tools import MAX_OPS, Ctx, run_tool
from app.tools.week import HARD_DAY_CAP, golden_window

T, M = "2026-11-22", "2026-11-23"


def plan(snap, **kw):
    cx = Ctx(snap=snap)
    args = {"date_from": M, "date_to": "2026-11-29"} | kw
    return cx, run_tool(cx, "propose_week_plan", args)


def by_id(r):
    return {p["id"]: p for p in r["placed"]}


def test_khong_con_so_sanh_hai_phuong_an():
    from app.tools.week import WeekPlanArgs

    assert not {"preview_only", "style"} & set(WeekPlanArgs.model_fields)


def test_gio_vang_tinh_tu_du_lieu(snap):
    assert golden_window(Ctx(snap=snap)) == (600, 720)


def test_xep_lai_hom_nay_tranh_khoang_ban_moi(snap):
    cx = Ctx(snap=snap)
    result = run_tool(cx, "propose_week_plan", {"date_from": T, "date_to": T, "task_ids": ["t21", "t2"], "busy_today": [900, 975]})
    assert set(by_id(result)) == {"t21"}
    op = cx.ops[0]
    assert op.type == "move" and op.args["original_start"] == 915
    assert op.args["date"] == T and op.args["start"] >= 975
    assert "t2" not in by_id(result)


def test_xep_ca_tuan_dung_luat(snap):
    cx, r = plan(snap)
    placed = by_id(r)
    # mọi việc trong Hộp việc (trừ Để sau) đều có chỗ; t1 hạn hôm nay nên không xếp sang tuần tới
    assert {"t2", "t3", "t4", "t5", "t6", "t7", "t8"} <= set(placed)
    assert "t25" not in placed
    assert any(u["id"] == "t1" and "hạn" in u["reason"] for u in r["unplaced"])
    # không việc nào sau hạn chót
    tasks = {t.id: t for t in snap.tasks}
    assert all(not tasks[i].due or p["date"] <= tasks[i].due for i, p in placed.items())
    # việc cần tập trung vào giờ vàng
    assert placed["t3"]["start"] in ("10:00", "10:15", "10:30") and placed["t3"]["golden"]
    # không ngày nào vượt trần mặc định 6 giờ
    assert all(v <= 360 for v in r["day_load_minutes"].values())
    # đề xuất hợp lệ khi guard kiểm lại
    kept, notes = guard_ops(snap, cx.ops)
    assert len(kept) == len(cx.ops) and not notes


def test_viec_gap_va_han_gan_xep_som(snap):
    _, r = plan(snap)
    assert by_id(r)["t2"]["date"] <= "2026-11-24"  # gấp, hạn 24


def test_ngay_tranh_va_buoi(snap):
    _, r = plan(snap, avoid_dates=["2026-11-25"], period="toi")
    assert all(p["date"] != "2026-11-25" for p in r["placed"])
    assert all(p["start"] >= "18:00" for p in r["placed"])


def test_tran_tai_moi_ngay(snap):
    _, r = plan(snap, date_to=M, max_minutes_per_day=120)
    assert r["day_load_minutes"][M] <= 120
    assert r["unplaced"]


def test_viec_de_sau_duoc_xep_khi_goi_dich_danh(snap):
    _, r = plan(snap, task_ids=["t25"])
    assert [p["id"] for p in r["placed"]] == ["t25"]


def test_id_sai_va_viec_da_xong(snap):
    _, r = plan(snap, task_ids=["khong-co", "t22", "t4"])
    assert [p["id"] for p in r["placed"]] == ["t4"]
    assert any("không có" in n for n in r["notes"]) and any("đã xong" in n for n in r["notes"])


def test_tre_mot_tieng_sap_lai_chieu_nay(snap):
    cx = Ctx(snap=snap)
    r = run_tool(cx, "propose_week_plan", {"date_from": T, "date_to": M, "task_ids": ["t21", "t27"], "late_minutes": 60})
    placed = by_id(r)
    assert {op.type for op in cx.ops} == {"move"}
    assert all(p["date"] > T or p["start"] >= "15:30" for p in placed.values())
    assert not guard_ops(snap, cx.ops)[1]


def test_viec_lo_ke_hoach(snap):
    cx = Ctx(snap=snap)
    missed = run_tool(cx, "get_missed", {"days": 7})["missed"]
    ids = [m["id"] for m in missed]
    assert {"t120", "t150", "t151", "t160"} <= set(ids)
    assert "t171" not in ids  # 15/11 nằm ngoài 7 ngày gần nhất
    assert "t171" in [m["id"] for m in run_tool(cx, "get_missed", {"days": 8})["missed"]]
    assert "t21" not in ids  # 15:15 hôm nay chưa tới giờ
    r = run_tool(cx, "propose_week_plan", {"date_from": T, "date_to": "2026-11-28", "task_ids": ids})
    assert all(p["date"] >= T for p in r["placed"]) and {op.type for op in cx.ops} == {"move"}


def test_tai_tuan(snap):
    r = run_tool(Ctx(snap=snap), "get_week_load", {"date_from": M, "days": 7})
    assert len(r["days"]) == 7 and r["golden_hours"] == "10:00–12:00"
    thu = next(d for d in r["days"] if d["date"] == "2026-11-26")
    assert thu["busy_minutes"] == 180  # Marketing 90' + Ăn tối 90'


def test_canh_bao_sau_han_chot(snap):
    cx = Ctx(snap=snap)
    r = run_tool(cx, "propose_schedule", {"task_id": "t2", "date": "2026-11-27", "start": 600})
    assert r["ok"] and "sau hạn chót 24/11" in r["preview"] and cx.ops[0].risk == "medium"


def test_guard_tran_cung_moi_ngay(snap):
    for i in range(12):
        snap.tasks.append(Task(id=f"b{i}", title="Bận", label_id="viec", duration=60, status="scheduled", date=M, start=360 + 60 * i))
    op = Op(id="o", type="schedule", args={"task_id": "t8", "date": M, "start": 1080, "duration": 5}, preview="x")
    kept, notes = guard_ops(snap, [op])
    assert not kept and f"{HARD_DAY_CAP // 60} giờ" in notes[0]


def test_khoang_ngay_sai(snap):
    assert "error" in plan(snap, date_to="2027-01-30")[1]
    assert "error" in plan(snap, date_from="2026-11-20", date_to="2026-11-21")[1]


def test_de_xuat_sau_han_mang_co_va_ghi_chu(snap):
    cx = Ctx(snap=snap)
    r = run_tool(cx, "propose_schedule", {"task_id": "t1", "date": M, "start": 480})
    assert r["after_due"] == T and "kịp hạn" in r["note"]
    assert cx.ops[0].args["after_due"] == T
    r = run_tool(cx, "propose_schedule", {"task_id": "t4", "date": M, "start": 600})  # không có hạn
    assert "after_due" not in r and "after_due" not in cx.ops[1].args


# ---------------- sửa sau code review nhánh tuần


def test_ke_hoach_tuan_tim_trong_khung_nguoi_dung_noi(snap):
    cx = Ctx(snap=snap)
    r = run_tool(cx, "propose_week_plan", {"date_from": M, "date_to": M, "task_ids": ["t6", "t8"], "period": "toi"})
    assert len(r["placed"]) == 2 and all(p["start"] >= "18:00" for p in r["placed"])


def test_them_viec_sau_han_co_co(snap):
    cx = Ctx(snap=snap)
    r = run_tool(cx, "propose_add_task", {"title": "Nộp báo cáo", "date": "2026-11-27", "start": 540, "due": "2026-11-25"})
    assert r["ok"] and cx.ops[0].args["after_due"] == "2026-11-25"


def test_tai_tuan_tinh_ca_gio_truoc_8h(snap):
    snap.tasks.append(Task(id="early", title="Sớm", label_id="viec", duration=120, status="scheduled", date="2026-11-25", start=420))
    r = run_tool(Ctx(snap=snap), "get_week_load", {"date_from": "2026-11-25", "days": 1})
    assert r["days"][0]["busy_minutes"] == 120  # 07:00–09:00


def test_ke_hoach_tuan_dung_dung_max_ops_va_khong_bi_guard_cat(snap):
    for i in range(MAX_OPS + 3):
        snap.tasks.append(Task(id=f"extra{i}", title=f"Việc thêm {i}", label_id="canhan", duration=15, status="inbox"))
    cx = Ctx(snap=snap)
    assert run_tool(cx, "propose_add_task", {"title": "Việc sẵn", "duration": 15})["ok"]
    r = run_tool(cx, "propose_week_plan", {"date_from": M, "date_to": "2026-11-29"})
    assert len(cx.ops) == MAX_OPS and len(r["placed"]) == MAX_OPS - 1
    assert any(f"giới hạn {MAX_OPS}" in u["reason"] for u in r["unplaced"])
    kept, notes = guard_ops(snap, cx.ops)
    assert len(kept) == MAX_OPS and not notes


def test_gio_vang_gioi_han_trong_luoi_va_tai_tuan_khong_tru_trung(snap):
    from app.schemas import FocusSession, Memory

    night_snap = snap.model_copy(update={"focus": [FocusSession(date=T, start=1320, minutes=120, label_id="hoc")]})
    assert golden_window(Ctx(snap=night_snap)) is None

    late_snap = snap.model_copy(
        update={
            "focus": [
                FocusSession(date="2026-11-20", start=1260, minutes=60, label_id="hoc"),
                FocusSession(date="2026-11-21", start=1260, minutes=60, label_id="hoc"),
                FocusSession(date=T, start=1260, minutes=60, label_id="hoc"),
            ]
        }
    )
    gw = golden_window(Ctx(snap=late_snap))
    assert gw == (1200, 1320)

    # 20:30–21:00 hôm nay đã bận Tổng kết tuần (t28), cộng thêm luật bận 20:00–21:00: chỉ trừ thêm 30 phút chưa bị chiếm (20:00–20:30)
    base_free = run_tool(Ctx(snap=snap), "get_week_load", {"date_from": T, "days": 1})["days"][0]["free_minutes"]
    busy_mem = Memory.model_validate(
        {"id": "mb", "text": "Bận tối CN 20:00–21:00", "kind": "rule", "rule": {"type": "busy", "days": ["cn"], "start": 1200, "end": 1260}}
    )
    snap2 = snap.model_copy(update={"memories": [busy_mem]})
    r = run_tool(Ctx(snap=snap2), "get_week_load", {"date_from": T, "days": 1})
    assert base_free == 1170 and r["days"][0]["free_minutes"] == base_free - 30


def test_ke_hoach_tuan_rai_buoi_va_chua_khoang_tho(snap):
    day = "2026-11-24"  # thứ 3 hoàn toàn trống trong dữ liệu mẫu ngoài các việc cần test
    clean_tasks = [t for t in snap.tasks if t.date != day] + [
        Task(id="sp1", title="Việc 1", label_id="canhan", duration=60, status="inbox"),
        Task(id="sp2", title="Việc 2", label_id="canhan", duration=60, status="inbox"),
        Task(id="sp3", title="Việc 3", label_id="canhan", duration=60, status="inbox"),
        Task(id="sp4", title="Việc 4", label_id="canhan", duration=60, status="inbox"),
    ]
    clean_snap = snap.model_copy(update={"tasks": clean_tasks})
    _, r = plan(clean_snap, date_from=day, date_to=day, task_ids=["sp1", "sp2", "sp3", "sp4"], use_golden=False)
    starts = sorted(int(p["start"].split(":")[0]) * 60 + int(p["start"].split(":")[1]) for p in r["placed"])
    assert len(starts) == 4
    # Ba việc đầu rải sang Sáng, Chiều, Tối chứ không dồn cục sáng; việc thứ 4 cách việc đầu ít nhất 15 phút
    assert any(480 <= x < 720 for x in starts)
    assert any(810 <= x < 1050 for x in starts)
    assert any(1110 <= x < 1320 for x in starts)
    assert all(b - (a + 60) >= 15 for a, b in zip(starts, starts[1:], strict=False))


def test_ke_hoach_tuan_van_xep_sat_khi_lich_day(snap):
    day = "2026-11-24"
    clean_tasks = [t for t in snap.tasks if t.date != day] + [
        Task(id="w1", title="Kín sáng 1", label_id="canhan", duration=120, status="scheduled", date=day, start=480),
        Task(id="w2", title="Kín sáng 2", label_id="canhan", duration=120, status="scheduled", date=day, start=660),
        Task(id="fit", title="Khe vừa khít", label_id="canhan", duration=60, status="inbox"),
    ]
    clean_snap = snap.model_copy(update={"tasks": clean_tasks})
    _, r = plan(clean_snap, date_from=day, date_to=day, task_ids=["fit"], period="sang", use_golden=False)
    assert [p["start"] for p in r["placed"]] == ["10:00"]


def test_nguoi_dung_chon_ngay_sau_han_thi_van_xep_kem_co(snap):
    """Người dùng gọi đích danh việc kèm ngày (user_dated_ids) mà ngày đó đã sau hạn chót: vẫn xếp, gắn after_due, không trả "không xếp
    được". Việc không nằm trong user_dated_ids (xếp chung cả Hộp việc) thì không xếp sau hạn."""
    cx, r = plan(snap, date_from="2026-11-26", date_to="2026-11-26", task_ids=["t2"], user_dated_ids=["t2"])
    row = by_id(r)["t2"]
    assert row["date"] == "2026-11-26" and row["after_due"] == "2026-11-24" and "user_date_note" in r
    assert cx.ops[0].args["after_due"] == "2026-11-24" and cx.ops[0].risk == "medium"
    kept, _ = guard_ops(cx.snap, cx.ops)
    assert kept and kept[0].args["after_due"] == "2026-11-24"
    _, bulk = plan(snap, date_from="2026-11-26", date_to="2026-11-26", task_ids=["t2"])
    assert "t2" not in by_id(bulk) and any(u["id"] == "t2" and "hạn" in u["reason"] for u in bulk["unplaced"])
    _, wide = plan(snap, task_ids=["t2"], user_dated_ids=["t2"])
    assert by_id(wide)["t2"]["date"] <= "2026-11-24" and "after_due" not in by_id(wide)["t2"]


def test_nguoi_dung_chon_ngay_nghi_da_nho_thi_xep_kem_co_breaks_rule(snap):
    """Ngày nghỉ đã nhớ: mặc định không xếp; người dùng tự chọn đúng ngày đó thì vẫn xếp, mang cờ breaks_rule."""
    from app.schemas import Memory, Rule

    snap.memories.append(Memory(id="m9", text="Thứ 7 nghỉ", kind="rule", rule=Rule(type="day_off", days=["t7"])))
    sat = "2026-11-28"
    _, strict = plan(snap, date_from=sat, date_to=sat, task_ids=["t7"])
    assert "t7" not in by_id(strict)
    cx, r = plan(snap, date_from=sat, date_to=sat, task_ids=["t7"], user_dated_ids=["t7"])
    assert by_id(r)["t7"]["date"] == sat and by_id(r)["t7"]["breaks_rule"] == "Thứ 7 nghỉ"
    kept, _ = guard_ops(cx.snap, cx.ops)
    assert kept and kept[0].args["breaks_rule"] == "Thứ 7 nghỉ" and kept[0].risk == "medium"


def test_noi_han_chi_ap_cho_viec_duoc_goi_ten(snap):
    """Xếp chung nhiều việc vào một ngày đã qua hạn của t1, t2: chỉ việc trong user_dated_ids được xếp sau hạn."""
    day = "2026-11-27"
    _, r = plan(snap, date_from=day, date_to=day, task_ids=["t1", "t2", "t4"], user_dated_ids=["t2"])
    placed = by_id(r)
    assert placed["t2"]["after_due"] == "2026-11-24" and "t4" in placed and "t1" not in placed
