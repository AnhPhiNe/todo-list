"""Tiện ích dùng chung cho test."""

from app.timeparse import parse_clock


def mins(clocks: list[str]) -> list[int]:
    """Danh sách giờ 'HH:MM' của kết quả công cụ đổi ra phút để so trong test."""
    return [parse_clock(c) for c in clocks]
