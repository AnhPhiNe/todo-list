"""v32: sửa công cụ sau lần đo gpt-6-luna đầu tiên (21/12). Mã chỉ tìm và tính; mô hình quyết."""

from app.tools import Ctx, run_tool
from evals.harness import load_cases, snapshot_for

CASES = {c["id"]: c for c in load_cases()}


def test_tim_viec_bao_viec_khop_ten_bi_bo_loc_che(snap):
    """Bộ lọc trạng thái hay ngày che mất việc khớp tên: báo ở matches_outside_filters thay vì "không có việc nào"."""
    snap = snapshot_for(CASES["W07"])
    r = run_tool(Ctx(snap=snap), "get_tasks", {"query": "học guitar cơ bản", "status": "unscheduled"})
    assert [t["id"] for t in r["matches_outside_filters"]] == ["t25"] and "candidates" not in r
    assert "Không việc nào có tên khớp" not in r["note"]
    # lọc theo ngày hôm nay mà việc còn trong Hộp việc (chưa có ngày)
    today = run_tool(Ctx(snap=snap), "get_tasks", {"query": "ôn chương 4", "date": snap.today})
    assert [t["id"] for t in today["matches_outside_filters"]] == ["t4"]


def test_them_viec_ten_gan_giong_viec_co_san_thi_dua_ung_vien_de_mo_hinh_quyet():
    snap = snapshot_for(CASES["S02"])
    cx = Ctx(snap=snap)
    r = run_tool(cx, "propose_add_task", {"title": "Gửi email cho thầy", "date": "2026-11-26", "start": "10:00"})
    assert r["error_code"] == "DUPLICATE" and r["retryable"] and [c["id"] for c in r["candidates"]] == ["t2"] and not cx.ops
    # mô hình đã xem và người dùng muốn việc mới thật
    ok = run_tool(cx, "propose_add_task", {"title": "Gửi email cho thầy", "date": "2026-11-26", "start": "10:00", "duplicate_ok": True})
    assert ok["ok"] and len(cx.ops) == 1
    # chỉ chung một động từ thì không chặn
    assert run_tool(Ctx(snap=snap), "propose_add_task", {"title": "Gọi cho mẹ", "date": "2026-11-26", "start": "10:00"})["ok"]


def test_chuoi_khong_noi_ngay_bat_dau_thi_ma_lay_buoi_ke_tiep():
    """Thứ 4 25/11 10:00, chuỗi 7:00 thứ 2, 4, 6: buổi hôm nay đã qua nên buổi đầu là thứ 6 27/11 (mã tính, không để mô hình đếm)."""
    from evals.harness import first_occurrence

    cx = Ctx(snap=snapshot_for(CASES["TM09"]))
    r = run_tool(cx, "propose_add_series", {"title": "Tập thể dục", "weekdays": [0, 2, 4], "start": "07:00", "end": "08:00"})
    assert r["ok"] and first_occurrence(cx.ops[0].args) == "2026-11-27"
    args = {"title": "Họp", "monthly": True, "start": "09:00", "duration": 60}
    monthly = run_tool(Ctx(snap=snapshot_for(CASES["TM09"])), "propose_add_series", args)
    assert monthly["error_code"] == "INVALID_ARGUMENT" and "first_date" in monthly["error"]
