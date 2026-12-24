from app.scheduling import Ev, next_free_start
from app.tools import BY_NAME, Ctx, check_slot, openai_tool_schemas, run_tool
from tests.helpers import mins

TODAY = "2026-11-22"  # 14:30; bận 14:00–14:45, 15:15–15:45, 17:00–17:45, 20:30–21:00


def ctx(snap):
    return Ctx(snap=snap)


def test_bo_gio_giu_ngay(snap):
    old_client = snap.model_copy(update={"supports_task_removal_actions": False})
    assert "error" in run_tool(ctx(old_client), "propose_update_task", {"task_id": "t20", "clear_time": True})
    snap = snap.model_copy(update={"supports_task_removal_actions": True})
    cx = ctx(snap)
    result = run_tool(cx, "propose_update_task", {"task_id": "t20", "clear_time": True})
    assert "error" not in result
    assert cx.ops[0].args["original"]["date"] == TODAY
    assert cx.ops[0].args["original"]["start"] == 840
    assert "giữ ngày" in cx.ops[0].preview
    assert "error" in run_tool(ctx(snap), "propose_update_task", {"task_id": "t20", "clear_time": True, "status": "inbox"})


def test_de_xuat_xoa_can_client_ho_tro_va_khong_gop_sua(snap):
    args = {"task_id": "t20", "discard": "task"}
    old_client = snap.model_copy(update={"supports_task_removal_actions": False})
    assert "error" in run_tool(ctx(old_client), "propose_update_task", args)
    snap = snap.model_copy(update={"supports_task_removal_actions": True})
    cx = ctx(snap)
    run_tool(cx, "propose_update_task", args)
    assert cx.ops[0].args["discard"] == "task"
    assert cx.ops[0].args["original"]["start"] == 840
    assert run_tool(cx, "propose_update_task", {"task_id": "t21", "discard": "task"})["ok"] and len(cx.ops) == 2
    assert "error" in run_tool(ctx(snap), "propose_update_task", args | {"title": "Tên khác"})
    assert "error" in run_tool(ctx(snap), "propose_update_task", args | {"discard": "occurrence"})


# ---------------- quy tắc xếp lịch khớp với app (src/lib/calendar.ts nextFreeStart)


def test_next_free_start_khop_app():
    evs = [Ev("a", "A", TODAY, 540, 60, False), Ev("b", "B", TODAY, 630, 30, False)]
    assert next_free_start(evs, 540, 30) == 600
    assert next_free_start(evs, 540, 45) == 660
    assert next_free_start(evs, 545, 30) == 600  # làm tròn lên 15 phút
    assert next_free_start(evs, 1300, 30) == 1305
    assert next_free_start(evs, 1410, 30) == 1410
    assert next_free_start(evs, 1411, 30) is None
    assert next_free_start(evs, 540, 60, ignore_id="a") == 540


# ---------------- công cụ đọc


def test_viec_chua_xep(snap):
    r = run_tool(ctx(snap), "get_tasks", {"status": "unscheduled"})
    ids = {t["id"] for t in r["tasks"]}
    assert {"t1", "t2", "t3"} <= ids
    assert "t20" not in ids


def test_tim_gio_trong_tinh_ca_gio_hien_tai(snap):
    r = run_tool(ctx(snap), "find_free_slots", {"date": TODAY, "duration": 60})
    assert mins(r["suggested_starts"])[0] == 945  # 15:45, không phải trước 14:30
    r30 = run_tool(ctx(snap), "find_free_slots", {"date": TODAY, "duration": 30})
    assert mins(r30["suggested_starts"])[0] == 885  # 14:45 vừa khít trước 15:15


def test_lich_toi_da_14_ngay(snap):
    assert "error" in run_tool(ctx(snap), "get_calendar", {"date_from": "2026-11-22", "date_to": "2026-12-31"})
    r = run_tool(ctx(snap), "get_calendar", {"date_from": "2026-11-22", "date_to": "2026-11-23"})
    assert r["days"][0]["day"] == "hôm nay"
    assert len(r["days"][0]["blocks"]) >= 4


def test_so_lieu_tap_trung(snap):
    r = run_tool(ctx(snap), "get_review", {"days": 7})["focus"]
    assert r["total_minutes"] > 0
    assert r["best_hour"]
    assert len(r["by_day"]) == 7


def test_thoi_quen_va_muc_tieu(snap):
    h = run_tool(ctx(snap), "get_review", {})["habits"]
    assert len(h) == 4 and all(0 <= x["rate_30_days_pct"] <= 100 for x in h)
    g = run_tool(ctx(snap), "get_review", {})["goals"]
    assert len(g) == 4 and all(0 <= x["progress_pct"] <= 100 for x in g)


def test_resolve_when_cong_cu(snap):
    # mô hình hiểu "thứ 6 tuần sau 9h" thành cấu trúc; mã tính ngày, phút và ghi chú Chủ nhật
    r = run_tool(ctx(snap), "resolve_when", {"weekday": 4, "weeks_ahead": 1, "start": "09:00"})
    assert (r["date"], r["start_min"], r["day"]) == ("2026-11-27", 540, "Thứ 6 27/11/2026")
    assert "window" not in r and any("Chủ nhật" in n for n in r["notes"])
    span = run_tool(ctx(snap), "resolve_when", {"weekday": 1, "weeks_ahead": 2, "start": "19:00", "end": "21:00"})
    assert (span["date"], span["duration"], span["end"]) == ("2026-12-01", 120, "21:00")
    assert "error" in run_tool(ctx(snap), "resolve_when", {"days_ahead": 1, "start": "21:00", "end": "19:00"})
    assert "error" in run_tool(ctx(snap), "resolve_when", {"weekday": 1, "days_ahead": 1})
    late = run_tool(ctx(snap), "resolve_when", {"days_ahead": 1, "start": "23:00", "end": "24:00"})
    assert late["end"] == "24:00" and late["duration"] == 60 and any("muộn" in n for n in late["notes"])
    wk = run_tool(ctx(snap), "resolve_when", {"span": "weekend", "weeks_ahead": 1, "period": "sang"})
    assert (wk["date_from"], wk["date_to"]) == ("2026-11-28", "2026-11-29")


# ---------------- công cụ đề xuất: không ghi, chỉ thêm đề xuất hợp lệ


def test_de_xuat_xep_hop_le(snap):
    c = ctx(snap)
    r = run_tool(c, "propose_schedule", {"task_id": "t1", "date": TODAY, "start": 945})
    assert r["ok"] and c.ops[0].type == "schedule"
    assert "15:45" in c.ops[0].preview
    assert snap.tasks[0].start is None  # ảnh chụp không bị đổi


def test_de_xuat_trung_gio_bi_tu_choi(snap):
    c = ctx(snap)
    r = run_tool(c, "propose_schedule", {"task_id": "t1", "date": TODAY, "start": 900})  # trùng 15:15
    assert "Trùng giờ" in r["error"] and not c.ops


def test_hai_de_xuat_khong_duoc_trung_nhau(snap):
    c = ctx(snap)
    assert run_tool(c, "propose_schedule", {"task_id": "t1", "date": "2026-11-23", "start": 540})["ok"]
    r = run_tool(c, "propose_schedule", {"task_id": "t4", "date": "2026-11-23", "start": 570})
    assert "Trùng giờ" in r["error"]
    # tìm giờ trống cũng thấy chỗ đã được đề xuất
    s = run_tool(c, "find_free_slots", {"date": "2026-11-23", "duration": 60, "earliest": 540})
    assert mins(s["suggested_starts"])[0] == 600


def test_khong_xep_vao_qua_khu_hoac_ngoai_luoi(snap):
    c = ctx(snap)
    assert "đã qua" in run_tool(c, "propose_schedule", {"task_id": "t1", "date": TODAY, "start": 600})["error"]
    assert "ngày đã qua" in run_tool(c, "propose_schedule", {"task_id": "t1", "date": "2026-11-21", "start": 600})["error"]
    assert "24:00" in run_tool(c, "propose_schedule", {"task_id": "t1", "date": "2026-11-23", "start": 1410})["error"]
    early = run_tool(ctx(snap), "propose_schedule", {"task_id": "t1", "date": "2026-11-23", "start": 300})
    assert early["ok"] and early["off_hours"] == "sớm"
    assert run_tool(ctx(snap), "propose_schedule", {"task_id": "t1", "date": "2026-11-23", "start": 300, "user_specified": True})["ok"]
    assert "chia hết cho 5" in run_tool(c, "propose_schedule", {"task_id": "t1", "date": "2026-11-23", "start": 547})["error"]


def test_id_bia_bi_tu_choi(snap):
    r = run_tool(ctx(snap), "propose_schedule", {"task_id": "khong-co", "date": "2026-11-23", "start": 540})
    assert "Không có việc" in r["error"]


def test_viec_da_xong_khong_dung_toi(snap):
    c = ctx(snap)
    assert "error" in run_tool(c, "propose_schedule", {"task_id": "t22", "date": "2026-11-23", "start": 540})
    assert "error" in run_tool(c, "propose_complete", {"task_id": "t22"})


def test_doi_viec_bo_qua_cho_cu_cua_chinh_no(snap):
    c = ctx(snap)
    r = run_tool(c, "propose_schedule", {"task_id": "t21", "date": TODAY, "start": 900})  # dời 15:15 lên 15:00, đè lên chỗ cũ của nó
    assert r["ok"] and c.ops[0].risk == "medium"


def test_them_viec(snap):
    c = ctx(snap)
    r = run_tool(c, "propose_add_task", {"title": "  Gọi   nha sĩ ", "duration": 30, "date": "2026-11-27", "start": 540, "label_id": "la"})
    assert r["ok"]
    assert c.ops[0].args["title"] == "Gọi nha sĩ"
    assert c.ops[0].args["label_id"] == "canhan"  # nhãn không có thì về Cá nhân
    assert "error" in run_tool(c, "propose_add_task", {"title": "X", "start": 540})


def test_tham_so_sai_va_cong_cu_la(snap):
    c = ctx(snap)
    assert "Tham số" in run_tool(c, "find_free_slots", {"date": TODAY})["error"]
    assert "Không có công cụ" in run_tool(c, "delete_task", {})["error"]


def test_check_slot_tra_ve_none_khi_hop_le(snap):
    assert check_slot(ctx(snap), "2026-11-23", 540, 60) is None


def test_dinh_nghia_cong_cu_cho_mo_hinh():
    schemas = openai_tool_schemas()
    names = {s["function"]["name"] for s in schemas}
    assert names == set(BY_NAME)
    assert not any("delete" in n for n in names)  # không có công cụ xóa
    for s in schemas:
        assert s["function"]["description"]
        assert s["function"]["parameters"]["type"] == "object"


def test_gio_trong_mac_dinh_tu_8h(snap):
    r = run_tool(ctx(snap), "find_free_slots", {"date": "2026-11-23", "duration": 60})
    assert mins(r["suggested_starts"])[0] == 480
    r = run_tool(ctx(snap), "find_free_slots", {"date": "2026-11-23", "duration": 60, "earliest": 360})
    assert mins(r["suggested_starts"])[0] == 360  # người dùng muốn sớm thì vẫn được


def test_them_viec_sau_han_co_risk_medium_va_ghi_chu(snap):
    cx = ctx(snap)
    assert "trống" in run_tool(cx, "propose_add_task", {"title": "   ", "duration": 30})["error"]
    r = run_tool(cx, "propose_add_task", {"title": "Nộp bài", "duration": 30, "date": "2026-11-26", "start": 540, "due": "2026-11-24"})
    assert r["ok"] and r["after_due"] == "2026-11-24" and "kịp hạn" in r["note"]
    assert cx.ops[0].risk == "medium"


def test_find_free_slots_tra_them_gio_co_khoang_tho(snap):
    c = ctx(snap)
    assert run_tool(c, "propose_schedule", {"task_id": "t1", "date": "2026-11-23", "start": 540})["ok"]
    r = run_tool(c, "find_free_slots", {"date": "2026-11-23", "duration": 60, "earliest": 540})
    assert mins(r["suggested_starts"])[0] == 600  # giữ khả năng xếp khít
    assert mins(r["spaced_starts"])[0] == 615  # gợi ý mặc định chừa 15 phút nghỉ sau 09:00–10:00
    assert mins(r["spaced_starts"])[1] - mins(r["spaced_starts"])[0] >= 90


def test_busy_minutes_count_overlap_once_everywhere(snap):
    """Hai việc chồng giờ: xem một ngày, xem lịch và tải tuần phải nói cùng một số phút bận."""
    day = "2026-12-20"
    base = next(t for t in snap.tasks if t.status == "scheduled")
    for i, (start, duration) in enumerate(((600, 60), (630, 60))):
        extra = {"id": f"chong{i}", "date": day, "start": start, "duration": duration, "repeat_series_id": None, "repeat_on": None}
        snap.tasks.append(base.model_copy(update=extra))
    ctx = Ctx(snap)
    brief = run_tool(ctx, "get_day_brief", {"date": day})["busy_minutes"]
    calendar = run_tool(ctx, "get_calendar", {"date_from": day, "date_to": day})["days"][0]["busy_minutes"]
    week = run_tool(ctx, "get_week_load", {"date_from": day, "days": 1})["days"][0]["busy_minutes"]
    assert brief == calendar == week
    without = [t for t in snap.tasks if not t.id.startswith("chong")]
    alone = run_tool(Ctx(snap.model_copy(update={"tasks": without})), "get_day_brief", {"date": day})["busy_minutes"]
    assert brief - alone <= 90
