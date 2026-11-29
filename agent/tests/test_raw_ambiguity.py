"""Mô hình tự thêm dấu cho cụm ngày giờ không được làm mất chỗ mơ hồ của chữ người dùng gõ không dấu."""

import json
from pathlib import Path

from app.schemas import Snapshot
from app.tools import Ctx, ResolveWhenArgs, resolve_when_tool

SNAP = Snapshot.model_validate(json.loads((Path(__file__).parent.parent / "fixtures" / "seed-snapshot.json").read_text(encoding="utf-8")))


def _amb(message: str, phrase: str):
    return resolve_when_tool(Ctx(snap=SNAP, user_message=message), ResolveWhenArgs(text=phrase)).get("ambiguous")


def test_toi_khong_dau_van_hoi_lai_khi_mo_hinh_them_dau():
    assert _amb("xep viec doc sach vao toi thu 2", "tối thứ 2")


def test_toi_truoc_mai_van_ro_nghia():
    assert _amb("xep viec doc sach vao toi mai", "tối mai") is None


def test_nguoi_dung_go_co_dau_thi_khong_hoi():
    assert _amb("Xếp việc đọc sách vào tối thứ 2", "tối thứ 2") is None


def test_cum_khong_chua_chu_mo_ho_thi_khong_keo_theo():
    assert _amb("xep viec doc sach vao toi thu 2", "thứ 3") is None


def test_gio_24h_thi_toi_hay_toi_deu_nhu_nhau():
    assert _amb("them viec goi dien cho me toi thu 5 luc 20h", "tối thứ 5 lúc 20h") is None


def test_gio_nho_van_mo_ho():
    # "tối thứ 5 lúc 8h" là 20:00, "tới thứ 5 lúc 8h" là 8:00
    assert _amb("them viec goi dien toi thu 5 luc 8h", "tối thứ 5 lúc 8h")
