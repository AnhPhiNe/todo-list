from datetime import date

import pytest

from app.timeparse import fold, resolve_when

TODAY = date(2026, 11, 22)  # Chủ nhật


@pytest.mark.parametrize(
    ("text", "day", "start"),
    [
        ("hôm nay", "2026-11-22", None),
        ("ngày mai", "2026-11-23", None),
        ("mai 9h", "2026-11-23", 540),
        ("ngày kia", "2026-11-24", None),
        ("thứ 6", "2026-11-27", None),
        ("thứ sáu", "2026-11-27", None),
        ("T6 tuần sau", "2026-11-27", None),  # hôm nay là CN nên tuần sau bắt đầu từ T2 23/11
        ("thứ hai tuần sau", "2026-11-23", None),
        ("thứ 6 tuần sau", "2026-11-27", None),
        ("chủ nhật", "2026-11-22", None),
        ("CN tuần sau", "2026-11-29", None),
        ("chiều mai 3h", "2026-11-23", 900),
        ("tối nay 8h30", "2026-11-22", 1230),
        ("9h rưỡi sáng thứ 3", "2026-11-24", 570),
        ("14:30", None, 870),
        ("5/12", "2026-12-05", None),
        ("1/1", "2027-01-01", None),
        ("20/11", "2027-11-20", None),  # ngày đã qua trong năm thì hiểu là năm sau
    ],
)
def test_giai_ngay_gio(text, day, start):
    w = resolve_when(text, TODAY)
    assert w.date == day
    assert w.start == start


def test_buoi_khong_co_gio_thi_tra_khoang():
    w = resolve_when("chiều mai", TODAY)
    assert w.date == "2026-11-23"
    assert w.start is None
    assert w.window == (780, 1080)


def test_khong_hieu_thi_bao():
    d = resolve_when("lúc nào đó", TODAY).as_dict()
    assert d["date"] is None and "note" in d


def test_bo_dau():
    assert fold("Thứ Sáu Đẹp") == "thu sau dep"


def test_giua_tuan():
    wed = date(2026, 11, 25)
    assert resolve_when("thứ 2 tuần sau", wed).date == "2026-11-30"
    assert resolve_when("thứ 6", wed).date == "2026-11-27"
    assert resolve_when("thứ 2", wed).date == "2026-11-30"  # thứ đã qua trong tuần thì hiểu là lần tới
