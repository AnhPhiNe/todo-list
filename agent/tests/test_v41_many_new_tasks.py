"""Nhiều việc mới trong một câu: xem giờ trống cả khoảng ngày bằng một lời gọi."""

from __future__ import annotations

from app.tools import Ctx, run_tool


def test_giong_tung_ngay_goi_rieng(snap):
    ctx = Ctx(snap=snap)
    out = run_tool(ctx, "find_free_slots", {"date": "2026-11-23", "date_to": "2026-11-29", "duration": 15})
    assert [d["date"] for d in out["days"]] == [f"2026-11-{n}" for n in range(23, 30)]
    for day in out["days"]:
        one = run_tool(ctx, "find_free_slots", {"date": day["date"], "duration": 15, "earliest": "08:00", "latest": "22:00"})
        assert day["free_slots"] == [f"{s['from']}–{s['to']}" for s in one["free_slots"]]


def test_ne_de_xuat_cua_luot_va_theo_buoi(snap):
    ctx = Ctx(snap=snap)
    call = {"date": "2026-11-23", "date_to": "2026-11-24", "duration": 60, "period": "chieu"}
    before = run_tool(ctx, "find_free_slots", call)["days"][0]["free_slots"]
    added = run_tool(ctx, "propose_add_task", {"title": "Vẽ tranh", "date": "2026-11-23", "start": "15:00", "duration": 60})
    assert added.get("op_id"), added
    after = run_tool(ctx, "find_free_slots", call)["days"][0]["free_slots"]
    assert before != after and any(s.endswith("–15:00") for s in after)


def test_khoang_ngay_sai_hoac_qua_dai(snap):
    ctx = Ctx(snap=snap)
    for date_to in ("2026-11-22", "2026-12-31", "mai"):
        assert run_tool(ctx, "find_free_slots", {"date": "2026-11-23", "date_to": date_to, "duration": 30}).get("error")


def test_thieu_lich_mot_ngay_trong_khoang_thi_tu_choi(snap):
    snap = snap.model_copy(update={"incomplete_calendar_dates": ["2026-11-25"]})
    call = {"date": "2026-11-23", "date_to": "2026-11-26", "duration": 30}
    assert run_tool(Ctx(snap=snap), "find_free_slots", call).get("error")
