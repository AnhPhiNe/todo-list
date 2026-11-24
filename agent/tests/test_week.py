"""Khả năng 4: xếp nhiều việc qua nhiều ngày, sắp xếp lại khi lỡ kế hoạch. CN 22/11/2026 14:30, giờ vàng 10:00–12:00."""

from app.graph import guard_ops
from app.schemas import Op, Task
from app.tools import Ctx, run_tool
from app.week import HARD_DAY_CAP, golden_window

T, M = "2026-11-22", "2026-11-23"


def plan(snap, **kw):
    cx = Ctx(snap=snap)
    args = {"date_from": M, "date_to": "2026-11-29"} | kw
    return cx, run_tool(cx, "propose_week_plan", args)


def by_id(r):
    return {p["id"]: p for p in r["placed"]}


def test_gio_vang_tinh_tu_du_lieu(snap):
    assert golden_window(Ctx(snap=snap)) == (600, 720)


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
    r = run_tool(cx, "propose_week_plan", {"date_from": T, "date_to": M, "task_ids": ["t21", "t27"], "today_after": 870 + 60})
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
    run_tool(cx, "resolve_when", {"text": "tối mai"})
    r = run_tool(cx, "propose_week_plan", {"date_from": M, "date_to": M, "task_ids": ["t6", "t8"]})
    assert len(r["placed"]) == 2 and all(p["start"] >= "18:00" for p in r["placed"])


def test_them_viec_sau_han_co_co(snap):
    cx = Ctx(snap=snap)
    r = run_tool(cx, "propose_add_task", {"title": "Nộp báo cáo", "date": "2026-11-27", "start": 540, "due": "2026-11-25"})
    assert r["ok"] and cx.ops[0].args["after_due"] == "2026-11-25"


def test_tai_tuan_tinh_phan_giao_voi_8h(snap):
    snap.tasks.append(Task(id="early", title="Sớm", label_id="viec", duration=120, status="scheduled", date="2026-11-25", start=420))
    r = run_tool(Ctx(snap=snap), "get_week_load", {"date_from": "2026-11-25", "days": 1})
    assert r["days"][0]["busy_minutes"] == 60  # 7:00–9:00 chỉ chiếm 8:00–9:00 trong khung
