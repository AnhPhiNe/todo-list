"""Trường hợp biên: trùng lịch, sát giờ, nhiều ngày, nhiều tuần, qua năm, dữ liệu lạ."""

from datetime import date, timedelta

import pytest
from pydantic import ValidationError

from app.graph import MAX_OPS, guard_ops
from app.schemas import ChatRequest, FocusSession, Op, SnapshotSettings, Task
from app.timeparse import resolve_when
from app.tools import Ctx, run_tool

T = "2026-11-22"  # CN, 14:30


def c(snap):
    return Ctx(snap=snap)


def sched(cx, tid, d, start):
    return run_tool(cx, "propose_schedule", {"task_id": tid, "date": d, "start": start})


# ---------------- trùng lịch


def test_sat_gio_khong_tinh_la_trung(snap):
    # Đi chợ 17:00–17:45: việc 60' kết thúc đúng 17:00 hoặc bắt đầu đúng 17:45 đều được
    cx = c(snap)
    assert sched(cx, "t1", T, 960)["ok"]  # 16:00–17:00
    assert sched(cx, "t4", T, 1065)["ok"]  # 17:45–18:45


def test_trung_mot_phut_cung_bi_chan(snap):
    cx = c(snap)
    assert "Trùng" in sched(cx, "t1", T, 975)["error"]  # 16:15–17:15 đè 17:00


def test_bao_trum_ca_khoi_khac(snap):
    cx = c(snap)
    assert "Trùng" in sched(cx, "t3", T, 1200)["error"]  # 20:00–22:00 trùm Tổng kết tuần 20:30–21:00


def test_viec_da_xong_tren_lich_van_chiem_cho(snap):
    # Yoga 8:00 hôm nay đã xong nhưng vẫn là khối trên lịch: không xếp đè (giống app)
    t = Task(id="z", title="Z", label_id="canhan", duration=30, status="inbox")
    snap.tasks.append(t)
    tomorrow = "2026-11-23"
    snap.tasks.append(Task(id="d1", title="Đã xong", label_id="canhan", duration=60, status="done", date=tomorrow, start=600))
    assert "Trùng" in sched(c(snap), "z", tomorrow, 630)["error"]


def test_hai_de_xuat_cung_viec_trong_mot_luot(snap):
    cx = c(snap)
    assert sched(cx, "t1", "2026-11-23", 540)["ok"]
    assert "Đã có đề xuất" in sched(cx, "t1", "2026-11-24", 540)["error"]
    assert "Đã có đề xuất" in run_tool(cx, "propose_complete", {"task_id": "t1"})["error"]


def test_xep_viec_da_co_gio_phai_dung_doi(snap):
    assert "propose_move" in sched(c(snap), "t20", "2026-11-23", 540)["error"]


def test_dien_kin_ca_ngay(snap):
    cx = c(snap)
    d = "2026-11-25"
    ids = []
    for i in range(11):  # mỗi việc 60' từ 8:00
        tid = f"f{i}"
        snap.tasks.append(Task(id=tid, title=f"Việc {i}", label_id="canhan", duration=60, status="inbox"))
        ids.append(tid)
    for i, tid in enumerate(ids[:10]):  # 8:00–18:00 = 10 giờ, đúng trần
        assert sched(cx, tid, d, 480 + 60 * i)["ok"], i
    # giờ thứ 11 vẫn trống trên lịch nhưng ngày đã đủ 10 giờ: bị từ chối ngay ở công cụ, không đợi tới guard
    assert "bận quá 10 giờ" in sched(cx, ids[10], d, 1080)["error"]
    full = run_tool(cx, "find_free_slots", {"date": d, "duration": 15})
    assert full["suggested_starts_min"] == [] and "10 giờ" in full["note"]


def test_viec_dai_hon_ca_ngay(snap):
    snap.tasks.append(Task(id="long", title="Dài", label_id="canhan", duration=480, status="inbox"))
    # kết thúc sau nửa đêm: ngoài lưới Lịch 6:00–24:00 (khung 8:00–22:00 chỉ là mặc định khi Trợ lý tự tìm giờ)
    assert "24:00" in sched(c(snap), "long", "2026-11-23", 1020)["error"]
    assert sched(c(snap), "long", "2026-11-23", 900)["off_hours"] == "muộn"
    assert "Tham số" in run_tool(c(snap), "find_free_slots", {"date": "2026-11-23", "duration": 900})["error"]


# ---------------- nhiều ngày, nhiều tuần


def test_xep_ca_tuan_moi_ngay_mot_viec(snap):
    cx = c(snap)
    days = [(date(2026, 11, 23) + timedelta(days=i)).isoformat() for i in range(7)]
    for i, d in enumerate(days):
        snap.tasks.append(Task(id=f"w{i}", title=f"Tuần {i}", label_id="hoc", duration=90, status="inbox"))
        slot = run_tool(cx, "find_free_slots", {"date": d, "duration": 90})["suggested_starts_min"][0]
        assert sched(cx, f"w{i}", d, slot)["ok"]
    kept, notes = guard_ops(snap, cx.ops)
    assert len(kept) == 7 and not notes


def test_nhieu_tuan_va_xa_hon_cua_so_anh_chup(snap):
    # việc rất xa (2 tháng sau) vẫn nằm trong ảnh chụp nên vẫn chặn trùng
    far = "2027-01-20"
    snap.tasks.append(Task(id="far", title="Hẹn xa", label_id="canhan", duration=60, status="scheduled", date=far, start=600))
    assert "Trùng" in sched(c(snap), "t1", far, 600)["error"]
    assert sched(c(snap), "t1", far, 660)["ok"]


def test_lich_qua_nam_moi(snap):
    snap.tasks.append(Task(id="ny", title="Giao thừa", label_id="canhan", duration=60, status="scheduled", date="2027-01-01", start=600))
    r = run_tool(c(snap), "get_calendar", {"date_from": "2026-12-25", "date_to": "2027-01-07"})
    assert len(r["days"]) == 14 and r["days"][-1]["date"] == "2027-01-07"
    assert any(b["title"] == "Giao thừa" for b in r["days"][7]["blocks"])


def test_ngay_khong_co_that(snap):
    assert "không hợp lệ" in sched(c(snap), "t1", "2026-02-30", 540)["error"]
    assert "error" in run_tool(c(snap), "find_free_slots", {"date": "2026-13-01", "duration": 30})
    assert "error" in run_tool(c(snap), "get_calendar", {"date_from": "2026-11-30", "date_to": "2026-11-20"})


def test_tuan_sau_qua_nam():
    wed = date(2026, 12, 30)
    assert resolve_when("thứ 2 tuần sau", wed).date == "2027-01-04"
    assert resolve_when("ngày mai", date(2026, 12, 31)).date == "2027-01-01"
    assert resolve_when("29/2", date(2027, 3, 1)).date is None  # 2027, 2028 không phải năm nhuận ngày 29/2/2027; báo không hợp lệ


# ---------------- guard với dữ liệu lạ


def test_guard_cat_bot_khi_qua_nhieu(snap):
    ops = [Op(id=f"op{i}", type="add_task", args={"title": f"V{i}", "duration": 15}, preview=f"V{i}") for i in range(MAX_OPS + 5)]
    kept, notes = guard_ops(snap, ops)
    assert len(kept) == MAX_OPS and any("Chỉ giữ" in n for n in notes)


def test_guard_chan_loai_la_va_tham_so_thieu(snap):
    bad = Op.model_construct(id="x", type="delete", args={"task_id": "t1"}, preview="xóa", risk="low")
    kept, notes = guard_ops(snap, [bad])
    assert not kept and notes


def test_viec_den_han_hom_nay_van_xep_duoc_toi_nay(snap):
    # t1 hạn hôm nay: tối nay còn chỗ
    slot = run_tool(c(snap), "find_free_slots", {"date": T, "duration": 60, "earliest": 1080})["suggested_starts_min"][0]
    assert slot == 1080


# ---------------- sửa sau code review


def test_mot_khong_phai_mot():
    sun = date(2026, 11, 22)
    assert resolve_when("một giờ chiều mai", sun).date == "2026-11-23"
    assert resolve_when("mốt", sun).date == "2026-11-24"
    assert resolve_when("ngay mot", sun).date == "2026-11-24"  # gõ không dấu nhưng rõ nghĩa
    assert resolve_when("mot", sun).date is None and resolve_when("mot", sun).rewrite == ["mot"]  # một/mốt: để Agent viết lại
    assert resolve_when("thử 2 lần chiều nay", sun).date == "2026-11-22"  # "thử" không phải "thứ"
    assert resolve_when("thu 6", sun).date == "2026-11-27"  # gõ không dấu


def test_danh_dau_xong_van_giu_cho_tren_lich(snap):
    cx = c(snap)
    assert run_tool(cx, "propose_complete", {"task_id": "t21"})["ok"]  # 15:15–15:45
    assert "Trùng" in sched(cx, "t2", T, 915)["error"]


def test_tim_viec_khong_dau(snap):
    r = run_tool(c(snap), "get_tasks", {"query": "sua loi dang nhap"})
    assert [t["id"] for t in r["tasks"]] == ["t1"]


def test_khong_them_viec_vao_ngay_da_qua(snap):
    assert "đã qua" in run_tool(c(snap), "propose_add_task", {"title": "X", "date": "2026-11-21"})["error"]
    kept, notes = guard_ops(snap, [Op(id="o", type="add_task", args={"title": "X", "duration": 15, "date": "2026-11-21"}, preview="x")])
    assert not kept and notes


# ---------------- khung giờ người dùng nói ("tối mai") được ép


def test_khung_gio_duoc_ghi_va_tu_ap_dung(snap):
    cx = c(snap)
    r = run_tool(cx, "resolve_when", {"text": "tối mai"})
    assert r["window"] == [1080, 1320] and cx.windows == {"2026-11-23": [[1080, 1320]]}
    s = run_tool(cx, "find_free_slots", {"date": "2026-11-23", "duration": 60})
    assert s["suggested_starts_min"][0] == 1080  # tự tìm trong khung tối, không phải 8:00
    assert "Ngoài khung" in sched(cx, "t4", "2026-11-23", 480)["error"]
    assert sched(cx, "t4", "2026-11-23", 1140)["ok"]
    # ngày khác không bị ràng buộc
    assert sched(cx, "t1", "2026-11-24", 480)["ok"]


def test_guard_ep_khung_gio(snap):
    op = Op(id="o", type="schedule", args={"task_id": "t1", "date": "2026-11-23", "start": 480, "duration": 60}, preview="x")
    kept, notes = guard_ops(snap, [op], {"2026-11-23": [[1080, 1320]]})
    assert not kept and "Ngoài khung" in notes[0]
    kept, _ = guard_ops(snap, [op])  # không có khung thì vẫn hợp lệ
    assert kept


def test_hai_khung_cung_ngay(snap):
    cx = c(snap)
    run_tool(cx, "resolve_when", {"text": "sáng mai"})
    run_tool(cx, "resolve_when", {"text": "tối mai"})
    assert sched(cx, "t1", "2026-11-23", 540)["ok"]
    assert sched(cx, "t4", "2026-11-23", 1140)["ok"]
    assert "Ngoài khung" in sched(cx, "t7", "2026-11-23", 840)["error"]  # 14:00 không thuộc sáng hay tối


def test_toi_khong_phai_toi():
    sun = date(2026, 11, 22)
    # "tới" (kế tiếp) không được hiểu là "tối" (buổi tối) — lỗi bắt được khi thử thật
    assert resolve_when("thứ 2 tuần tới", sun).window is None
    assert resolve_when("chủ nhật tuần tới", sun).window is None
    assert resolve_when("tối thứ 2 tuần tới", sun).window == (1080, 1320)
    assert resolve_when("tuan toi", sun).window is None  # gõ không dấu
    assert resolve_when("toi mai", sun).window == (1080, 1320)
    assert resolve_when("sáng mai", sun).window == (480, 720)


def test_buoi_tron_dau_va_khong_dau():
    sun = date(2026, 11, 22)
    # "toi" không dấu chưa rõ tối/tới: code không đoán, Agent viết lại cụm có dấu
    assert resolve_when("toi thứ 2", sun).window is None and resolve_when("toi thứ 2", sun).rewrite == ["toi"]
    assert resolve_when("tối thứ 2", sun).window == (1080, 1320)
    assert resolve_when("thứ 2 tuần toi", sun).window is None


def test_chu_khong_dau_nhieu_nghia_thi_de_agent_viet_lai():
    sun, wed = date(2026, 11, 22), date(2026, 11, 25)
    assert resolve_when("mot gio chieu", wed).rewrite == ["mot"]  # một giờ chiều hay mốt?
    assert resolve_when("toi thu 2", wed).rewrite == ["toi"]  # tối thứ 2 hay tới thứ 2?
    assert resolve_when("sang thu 3", wed).rewrite == ["sang"]  # sáng thứ 3 hay (dời) sang thứ 3?
    assert resolve_when("doi sang chieu mai", wed).window == (780, 1080)  # "chiều" rõ, "sang" không bị đoán thành sáng
    assert resolve_when("dem so trang toi nay", wed).window == (1080, 1320)  # "toi nay" rõ, "dem" (đếm) không thành đêm
    note = resolve_when("toi thu 2", wed).as_dict()["note"]
    assert "CÓ DẤU" in note
    # Chủ nhật + "thứ 2 tuần sau": luật hỏi lại nằm ở lời nhắc, công cụ không gắn cờ
    assert not resolve_when("thứ 2 tuần sau", sun).ambiguous
    # có dấu hoặc không dấu nhưng rõ nghĩa thì không báo
    for txt, d in [
        ("tối mai", wed),
        ("thứ 2 tuần sau", wed),
        ("một giờ chiều mai", wed),
        ("toi nay", wed),
        ("tuan toi", wed),
        ("sáng thứ 3", wed),
        ("sang nay", wed),
        ("dem nay", wed),
        ("ngay mot", wed),
    ]:
        w = resolve_when(txt, d)
        assert not w.ambiguous and not w.rewrite, txt


# ---------------- gia cố schema và guard_ops


def test_schema_tu_choi_ngay_ao_va_so_vuot_bien(snap):
    raw = snap.model_dump(by_alias=True)
    with pytest.raises(ValidationError):
        ChatRequest.model_validate({"message": "   \n\t ", "snapshot": raw})
    with pytest.raises(ValidationError):
        ChatRequest.model_validate({"message": "Xem lịch", "snapshot": raw | {"today": "2026-02-31"}})
    with pytest.raises(ValidationError):
        Task(id="x", title="X", label_id="canhan", duration=2000, status="inbox")
    with pytest.raises(ValidationError):
        Task(id="x", title="X", label_id="canhan", duration=30, status="scheduled", date="2026-04-31", start=540)
    with pytest.raises(ValidationError):
        FocusSession(date="2026-11-22", start=-10, minutes=25, label_id="hoc")
    with pytest.raises(ValidationError):
        FocusSession(date="2026-11-22", start=600, minutes=0, label_id="hoc")
    with pytest.raises(ValidationError):
        SnapshotSettings(focus_goal_minutes=0)


def test_guard_op_loi_khong_chan_oan_op_hop_le_va_tinh_lai_after_due(snap):
    ops = [
        # op1 của t1 sai ngày quá khứ -> bị bỏ nhưng không được đánh dấu t1 đã xử lý
        Op(id="op1", type="schedule", args={"task_id": "t1", "date": "2026-11-21", "start": 540, "duration": 60}, preview="sai"),
        # op2 của t1 hợp lệ, lại sau hạn (t1 due=2026-11-22) -> phải được giữ và tự gắn after_due + risk=medium
        Op(id="op2", type="schedule", args={"task_id": "t1", "date": "2026-11-23", "start": 540, "duration": 60}, preview="đúng"),
        # op3 của t4 (không có due) giả mạo cờ after_due -> phải bị guard gỡ cờ giả
        Op(
            id="op3",
            type="schedule",
            args={"task_id": "t4", "date": "2026-11-23", "start": 660, "duration": 60, "after_due": "2026-11-20"},
            preview="cờ giả",
        ),
        # op4 add_task sau hạn chưa có cờ after_due -> được tính lại after_due + risk=medium
        Op(
            id="op4",
            type="add_task",
            args={"title": "Báo cáo", "duration": 30, "date": "2026-11-26", "start": 540, "due": "2026-11-24"},
            preview="thêm sau hạn",
        ),
        # op5, op6 add_task hỏng (rỗng tên / có giờ thiếu ngày) -> bỏ gọn, không văng ngoại lệ
        Op(id="op5", type="add_task", args={"title": "   ", "duration": 30}, preview="tên rỗng"),
        Op(id="op6", type="add_task", args={"title": "Thiếu ngày", "duration": 30, "start": 540}, preview="thiếu ngày"),
    ]
    kept, notes = guard_ops(snap, ops)
    assert [o.id for o in kept] == ["op2", "op3", "op4"]
    assert len(notes) == 3
    assert kept[0].args["after_due"] == "2026-11-22" and kept[0].risk == "medium"
    assert "after_due" not in kept[1].args
    assert kept[2].args["after_due"] == "2026-11-24" and kept[2].risk == "medium"
