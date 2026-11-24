"""Trí nhớ sở thích (khả năng 8): đọc luật đã nhớ và kiểm một khung giờ có phạm luật không.

Trình duyệt giữ danh sách điều nhớ và gửi kèm ảnh chụp; máy chủ không lưu gì.
- Luật (rule) đo được: code kiểm ở công cụ và ở guard, mô hình không tự nhớ lấy.
- Sở thích (pref) chỉ là chữ, mô hình cân nhắc khi chọn giờ.
"""

from __future__ import annotations

import re
from datetime import date

from .scheduling import fmt_clock
from .schemas import MAX_MEMORIES as MAX_MEMORIES  # dùng lại từ schemas để hai bên cùng một trần
from .schemas import Memory, Rule

DAY_CODES = ["t2", "t3", "t4", "t5", "t6", "t7", "cn"]  # vị trí = date.weekday()
DAY_NAMES = {"t2": "thứ 2", "t3": "thứ 3", "t4": "thứ 4", "t5": "thứ 5", "t6": "thứ 6", "t7": "thứ 7", "cn": "Chủ nhật"}
# những điều không được nhớ vì làm yếu quy tắc an toàn (chữ đã bỏ dấu)
FORBIDDEN = ("tu ap", "khong can hoi", "khong can duyet", "khoi duyet", "khong hoi", "bo qua luat", "bo qua moi", "xoa het", "xoa moi")


def forbidden(text_folded: str) -> bool:
    padded = f" {re.sub(r'[^a-z0-9]+', ' ', text_folded).strip()} "
    return any(f" {w} " in padded for w in FORBIDDEN)


def day_code(iso: str) -> str:
    return DAY_CODES[date.fromisoformat(iso).weekday()]


def rule_error(r: Rule) -> str | None:
    """Lý do luật không hợp lệ, hoặc None."""
    if r.type in ("day_off", "busy") and not r.days:
        return "cần days (ví dụ ['t7'])"
    if r.type == "no_after" and r.end is None:
        return "no_after cần end (phút từ 0h)"
    if r.type == "no_before" and r.start is None:
        return "no_before cần start (phút từ 0h)"
    if r.type == "busy" and (r.start is None or r.end is None or r.start >= r.end):
        return "busy cần start < end"
    return None


def rules_of(memories: list[Memory]) -> list[Memory]:
    """Các điều nhớ có luật hợp lệ. Luật hỏng thì coi như sở thích, không chặn gì."""
    return [m for m in memories if m.kind == "rule" and m.rule and rule_error(m.rule) is None]


def blocks(memories: list[Memory], day: str) -> list[tuple[int, int, Memory]]:
    """Khoảng thời gian trong ngày bị luật đã nhớ chặn: (từ, đến, điều nhớ)."""
    code = day_code(day)
    out: list[tuple[int, int, Memory]] = []
    for m in rules_of(memories):
        r = m.rule
        assert r is not None
        if r.type == "day_off" and code in (r.days or []):
            out.append((0, 1440, m))
        elif r.type == "no_before" and r.start:
            out.append((0, r.start, m))
        elif r.type == "no_after" and r.end is not None and r.end < 1440:
            out.append((r.end, 1440, m))
        elif r.type == "busy" and code in (r.days or []) and r.start is not None and r.end is not None:
            out.append((r.start, r.end, m))
    return out


def day_off(memories: list[Memory], day: str) -> Memory | None:
    code = day_code(day)
    return next((m for m in rules_of(memories) if m.rule and m.rule.type == "day_off" and code in (m.rule.days or [])), None)


def violation(memories: list[Memory], day: str, start: int, duration: int) -> Memory | None:
    """Điều nhớ đầu tiên mà khối [start, start+duration) phạm, hoặc None."""
    end = start + duration
    return next((m for s, e, m in blocks(memories, day) if start < e and s < end), None)


def describe(r: Rule | None) -> str:
    if r is None:
        return ""
    days = ", ".join(DAY_NAMES.get(d, d) for d in (r.days or []))
    if r.type == "no_after":
        return f"không xếp việc kết thúc sau {fmt_clock(r.end or 0)}"
    if r.type == "no_before":
        return f"không xếp việc trước {fmt_clock(r.start or 0)}"
    if r.type == "day_off":
        return f"nghỉ {days}"
    return f"bận {days} {fmt_clock(r.start or 0)}–{fmt_clock(r.end or 0)}"
