"""v42: tạo lịch lặp mới mà trừ sẵn ngày nghỉ lễ, Tết; ngày lễ lấy từ một bảng của mã (app/holidays.py), mô hình không tự suy."""

from __future__ import annotations

from datetime import date

import pytest

from app.guard import guard_ops
from app.holidays import HOLIDAYS, holiday_line
from app.prompts import STATIC, context_prompt
from app.tools import Ctx, run_tool
from evals.harness import snapshot_for

TODAY = "2026-12-27"
TET = ["2027-02-04", "2027-02-05", "2027-02-08", "2027-02-09", "2027-02-10"]


@pytest.fixture
def snap():
    s = snapshot_for({})
    return s.model_copy(update={"today": TODAY, "tasks": [], "task_series": [], "memories": []})


def work(cx: Ctx, **more):
    args = {"title": "Đi làm", "weekdays": [0, 1, 2, 3, 4], "start": "08:30", "end": "17:00", "user_specified": True}
    return run_tool(cx, "propose_add_series", args | more)


def test_bang_ngay_le_hop_le_va_theo_thu_tu():
    for _, a, b in HOLIDAYS:
        assert date.fromisoformat(a) <= date.fromisoformat(b)
    assert [a for _, a, _ in HOLIDAYS] == sorted(a for _, a, _ in HOLIDAYS)


def test_boi_canh_neu_dip_nghi_con_toi(snap):
    text = context_prompt(snap)
    assert "Tết Nguyên đán 2027-02-04/2027-02-10" in text and "2028-01-01" not in text
    # đang giữa kỳ nghỉ vẫn thấy, đã qua thì không
    assert "Tết Nguyên đán" in holiday_line(date(2027, 2, 10))
    assert "Tết Nguyên đán" not in holiday_line(date(2027, 2, 11))
    assert holiday_line(date(2040, 1, 1)) == "chưa có lịch chính thức"
    assert "dòng Nghỉ lễ" in STATIC


def test_chuoi_moi_tru_tet(snap):
    cx = Ctx(snap=snap)
    r = work(cx, skip_dates=["2027-02-04/2027-02-10"])
    args = cx.ops[0].args
    assert r["ok"] and args["skipped"] == TET and "Nghỉ 4/2–10/2 (5 buổi)" in r["preview"] and "5 buổi" in r["days_off_note"]
    kept, notes = guard_ops(snap, cx.ops, [])
    assert not notes and kept[0].args == args


def test_buoi_nghi_le_khong_tinh_la_trung_gio(snap):
    """Việc đã xếp đúng ngày Tết không làm chuỗi bị báo trùng, kể cả khi Trợ lý tự chọn giờ."""
    base = snapshot_for({}).tasks[0]
    busy = base.model_copy(update={"id": "x", "title": "Về quê", "status": "scheduled", "date": TET[0], "start": 540, "duration": 120})
    snap = snap.model_copy(update={"tasks": [busy]})
    cx = Ctx(snap=snap)
    assert "conflicts" not in work(cx, skip_dates=["2027-02-04/2027-02-10"], user_specified=False)
    assert work(Ctx(snap=snap), user_specified=False).get("error")


def test_nghi_le_va_bo_buoi_trung_dem_rieng(snap):
    base = snapshot_for({}).tasks[0]
    busy = base.model_copy(update={"id": "x", "title": "Khám", "status": "scheduled", "date": "2027-01-05", "start": 540, "duration": 60})
    cx = Ctx(snap=snap.model_copy(update={"tasks": [busy]}))
    r = work(cx, skip_dates=["2027-02-04/2027-02-10"], skip_conflicts=True)
    assert cx.ops[0].args["skipped"] == ["2027-01-05", *TET]
    assert "(5 buổi)" in r["preview"] and "Bỏ 1 buổi trùng giờ" in r["preview"]


def test_ngay_nghi_khong_co_buoi_nao_thi_noi_ro(snap):
    cx = Ctx(snap=snap)
    r = work(cx, weekdays=[5], skip_dates=["2027-02-04/2027-02-05"])
    assert r["ok"] and "không có buổi nào" in r["days_off_note"] and "skipped" not in cx.ops[0].args


@pytest.mark.parametrize("bad", [[], ["Tết"], ["2027-02-10/2027-02-04"], ["2027-01-01/2027-12-31"]])
def test_ngay_nghi_sai_thi_bao_loi(snap, bad):
    cx = Ctx(snap=snap)
    r = work(cx, skip_dates=bad)
    if bad:
        assert r.get("error") and not cx.ops
    else:
        assert r["ok"]


def test_nghi_het_moi_buoi_thi_khong_tao_chuoi_rong(snap):
    cx = Ctx(snap=snap)
    r = work(cx, first_date="2027-02-04", until="2027-02-10", skip_dates=["2027-02-04/2027-02-10"])
    assert r.get("error") and not cx.ops
