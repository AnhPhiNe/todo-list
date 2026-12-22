"""Tiện ích dùng chung cho test."""

from app.timeparse import parse_clock


def mins(clocks: list[str]) -> list[int]:
    """Danh sách giờ 'HH:MM' của kết quả công cụ đổi ra phút để so trong test."""
    return [parse_clock(c) for c in clocks]


def model_text() -> str:
    """Mọi chữ cố định mô hình đọc mỗi lượt: lời nhắc và mô tả công cụ. Quy tắc riêng một công cụ nằm trong mô tả của nó (v31)."""
    import json

    from app.messages import bound_schemas
    from app.prompts import STATIC

    return STATIC + json.dumps(bound_schemas(), ensure_ascii=False)
