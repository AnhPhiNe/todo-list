"""Hàm thuần tính ngày giờ từ tham số có cấu trúc (v14): mô hình hiểu câu, mã chỉ tính."""

from datetime import date, timedelta

import pytest

from app.timeparse import (
    WhenError,
    fold,
    parse_clock,
    relative_label,
    resolve_day,
    resolve_span,
    sunday_note,
    week_monday,
    week_range,
)

SUN = date(2026, 11, 22)  # Chủ nhật, ngày cuối tuần 16–22/11
MON0 = date(2026, 11, 16)  # thứ 2 của tuần chứa SUN


def test_fold():
    assert fold("Thứ Sáu Đẹp") == "thu sau dep"


# ------------------------------------------------------------------ tuần này / tuần sau / tuần sau nữa


@pytest.mark.parametrize("offset", range(7))  # hôm nay lần lượt là thứ 2 … Chủ nhật của tuần 16–22/11
@pytest.mark.parametrize("weeks", [0, 1, 2])
@pytest.mark.parametrize("wd", range(7))
def test_thu_trong_tuan_tu_moi_ngay(offset, weeks, wd):
    today = MON0 + timedelta(days=offset)
    got = resolve_day(today, weekday=wd, weeks_ahead=weeks)
    assert got.day == MON0 + timedelta(weeks=weeks, days=wd)
    assert got.day.weekday() == wd
    # tuần này mà thứ đó đã qua: vẫn trả ngày (để đọc) nhưng ghi rõ đã qua và lần tới
    passed = got.day < today
    assert any("ĐÃ QUA" in n for n in got.notes) == passed


@pytest.mark.parametrize("offset", range(7))
@pytest.mark.parametrize("wd", range(7))
def test_thu_khong_noi_tuan_la_lan_toi_gan_nhat(offset, wd):
    today = MON0 + timedelta(days=offset)
    d = resolve_day(today, weekday=wd).day
    assert d.weekday() == wd and 0 <= (d - today).days <= 6


def test_chu_nhat_ghi_ro_tuan_sau_bat_dau_tu_mai():
    got = resolve_day(SUN, weekday=1, weeks_ahead=1)
    assert got.day == date(2026, 11, 24)
    assert any("Chủ nhật" in n and "23/11" in n for n in got.notes)
    assert resolve_day(SUN, weekday=1, weeks_ahead=2).day == date(2026, 12, 1)
    assert sunday_note(SUN) and not sunday_note(date(2026, 11, 25))
    assert "đã qua" in resolve_day(SUN, weekday=0, weeks_ahead=0).notes[-1]


def test_week_range_va_monday():
    assert week_monday(SUN) == MON0
    assert week_range(SUN, 1) == (date(2026, 11, 23), date(2026, 11, 29))
    assert week_range(date(2026, 12, 30), 1) == (date(2027, 1, 4), date(2027, 1, 10))  # qua năm


# ------------------------------------------------------------------ số ngày, ngày trong tháng, ngày cụ thể


def test_so_ngay_toi_va_hom_kia():
    assert resolve_day(SUN, days_ahead=3).day == date(2026, 11, 25)
    assert resolve_day(SUN, days_ahead=2).day == date(2026, 11, 24)
    past = resolve_day(SUN, days_ahead=-2)
    assert past.day == date(2026, 11, 20) and "đã qua" in past.notes[-1]
    assert resolve_day(date(2026, 12, 31), days_ahead=1).day == date(2027, 1, 1)
    assert "hôm kia" in relative_label(date(2026, 11, 20), SUN)


def test_ngay_trong_thang():
    assert resolve_day(SUN, day_of_month=25).day == date(2026, 11, 25)
    five = resolve_day(SUN, day_of_month=5)  # ngày 5 tháng này đã qua: tháng sau
    assert five.day == date(2026, 12, 5) and five.notes
    assert resolve_day(date(2026, 12, 20), day_of_month=5).day == date(2027, 1, 5)  # qua năm
    assert resolve_day(SUN, day_of_month=5, month=12).day == date(2026, 12, 5)
    assert resolve_day(SUN, day_of_month=20, month=11).day == date(2027, 11, 20)  # đã qua trong năm: năm sau
    assert resolve_day(SUN, day_of_month=31, month_offset=1).day == date(2026, 12, 31)


def test_ngay_31_khong_co_thi_bao_loi_khong_doan():
    with pytest.raises(WhenError, match="không có ngày 31"):
        resolve_day(date(2026, 11, 1), day_of_month=31)
    with pytest.raises(WhenError):
        resolve_day(date(2027, 2, 1), day_of_month=30, month_offset=0)
    with pytest.raises(WhenError):
        resolve_day(SUN, day_of_month=31, month=4)
    assert resolve_day(date(2027, 1, 31), day_of_month=31).day == date(2027, 1, 31)
    assert resolve_day(date(2028, 2, 1), day_of_month=29, month_offset=0).day == date(2028, 2, 29)  # năm nhuận


def test_dung_mot_cach_chi_ngay():
    with pytest.raises(WhenError):
        resolve_day(SUN)
    with pytest.raises(WhenError):
        resolve_day(SUN, weekday=1, days_ahead=2)
    with pytest.raises(WhenError):
        resolve_day(SUN, days_ahead=2, weeks_ahead=1)
    with pytest.raises(WhenError):
        resolve_day(SUN, iso="2026-02-30")
    assert resolve_day(SUN, iso="2026-12-05").day == date(2026, 12, 5)


# ------------------------------------------------------------------ khoảng ngày


def test_cuoi_tuan_va_ngay_lam_viec():
    wed = date(2026, 11, 25)
    assert (resolve_span(wed, "weekend").start, resolve_span(wed, "weekend").end) == (date(2026, 11, 28), date(2026, 11, 29))
    nxt = resolve_span(wed, "weekend", weeks_ahead=1)
    assert (nxt.start, nxt.end) == (date(2026, 12, 5), date(2026, 12, 6))
    # Chủ nhật, "cuối tuần này": chỉ còn hôm nay
    sun = resolve_span(SUN, "weekend", weeks_ahead=0)
    assert (sun.start, sun.end) == (SUN, SUN) and any("cắt" in n for n in sun.notes)
    work = resolve_span(SUN, "workdays", weeks_ahead=1)
    assert (work.start, work.end) == (date(2026, 11, 23), date(2026, 11, 27)) and any("Chủ nhật" in n for n in work.notes)
    over = resolve_span(date(2026, 11, 28), "workdays", weeks_ahead=0)
    assert any("đã qua hết" in n for n in over.notes)


def test_tuan_nay_cat_phan_da_qua_va_n_ngay():
    wed = date(2026, 11, 25)
    week = resolve_span(wed, "week")
    assert (week.start, week.end) == (wed, date(2026, 11, 29)) and len(week.days()) == 5
    three = resolve_span(SUN, "days", n_days=3)
    assert (three.start, three.end) == (SUN, date(2026, 11, 24))
    with pytest.raises(WhenError):
        resolve_span(SUN, "days")
    end_month = resolve_span(date(2026, 12, 30), "days", n_days=5)
    assert end_month.end == date(2027, 1, 3)


# ------------------------------------------------------------------ giờ


@pytest.mark.parametrize(
    ("value", "minutes"),
    [("19:30", 1170), ("8:45", 525), ("23:00", 1380), ("24:00", 1440), ("0:00", 0), ("9", 540), (600, 600)],
)
def test_parse_clock(value, minutes):
    assert parse_clock(value) == minutes


@pytest.mark.parametrize("bad", ["25:00", "9:75", "19h30", "", "24:01", -5, True])
def test_parse_clock_sai(bad):
    with pytest.raises(WhenError):
        parse_clock(bad)
    with pytest.raises(WhenError):
        parse_clock("24:00", allow_24=False)
