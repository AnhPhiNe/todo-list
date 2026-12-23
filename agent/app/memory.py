"""Trí nhớ sở thích (khả năng 8): đọc luật đã nhớ và kiểm một khung giờ có phạm luật không.

Trình duyệt giữ danh sách điều nhớ và gửi kèm ảnh chụp; máy chủ không lưu gì.
- Luật (rule) đo được: code kiểm ở công cụ và ở guard, mô hình không tự nhớ lấy.
- Sở thích (pref) chỉ là chữ, mô hình cân nhắc khi chọn giờ.
"""

from __future__ import annotations

import re
from datetime import date

from .defaults import DAY_END, DEFAULT_EARLIEST, PERIODS
from .scheduling import fmt_clock
from .schemas import Memory, Rule

DAY_CODES = ["t2", "t3", "t4", "t5", "t6", "t7", "cn"]  # vị trí = date.weekday()
DAY_NAMES = {"t2": "thứ 2", "t3": "thứ 3", "t4": "thứ 4", "t5": "thứ 5", "t6": "thứ 6", "t7": "thứ 7", "cn": "Chủ nhật"}


def day_code(iso: str) -> str:
    return DAY_CODES[date.fromisoformat(iso).weekday()]


def _on_day(r: Rule, code: str) -> bool:
    """Luật có days chỉ áp các thứ đó; no_before / no_after không có days (luật cũ) thì áp mọi ngày."""
    return not r.days or code in r.days


def rule_error(r: Rule) -> str | None:
    """Lý do luật không hợp lệ, hoặc None."""
    if r.type in ("day_off", "busy") and not r.days:
        return "cần days (ví dụ ['t7'])"
    if r.type == "no_after" and r.end is None:
        return "no_after cần end (phút từ 0h)"
    if r.type == "no_before" and r.start is None:
        return "no_before cần start (phút từ 0h)"
    if r.type == "busy" and (r.start is None or r.end is None or r.start >= r.end):
        return (
            "busy cần start < end trong một ngày; bận qua nửa đêm thì gọi hai lần: từ start tới 24:00 cho các thứ đó, và từ 00:00 tới end "
            "cho các thứ HÔM SAU, text mỗi luật ghi đúng giờ của nó"
        )
    return None


def rules_of(memories: list[Memory]) -> list[Memory]:
    """Các điều nhớ có luật hợp lệ. Luật hỏng thì coi như sở thích, không chặn gì."""
    return [m for m in memories if m.kind == "rule" and m.rule and rule_error(m.rule) is None]


def applies(m: Memory, day: str, label_id: str | None = None) -> bool:
    return (
        (not m.valid_from or day >= m.valid_from)
        and (not m.valid_until or day <= m.valid_until)
        and (not m.label_id or m.label_id == label_id)
    )


def blocks(memories: list[Memory], day: str, label_id: str | None = None) -> list[tuple[int, int, Memory]]:
    """Khoảng thời gian trong ngày bị luật đã nhớ chặn: (từ, đến, điều nhớ)."""
    code = day_code(day)
    out: list[tuple[int, int, Memory]] = []
    for m in rules_of(memories):
        if not applies(m, day, label_id):
            continue
        r = m.rule
        assert r is not None
        if r.type == "day_off" and code in (r.days or []):
            out.append((0, 1440, m))
        elif r.type == "no_before" and r.start and _on_day(r, code):
            out.append((0, r.start, m))
        elif r.type == "no_after" and r.end is not None and r.end < 1440 and _on_day(r, code):
            out.append((r.end, 1440, m))
        elif r.type == "busy" and code in (r.days or []) and r.start is not None and r.end is not None:
            out.append((r.start, r.end, m))
    return out


def day_off(memories: list[Memory], day: str, label_id: str | None = None) -> Memory | None:
    code = day_code(day)
    return next(
        (
            m
            for m in rules_of(memories)
            if applies(m, day, label_id) and m.rule and m.rule.type == "day_off" and code in (m.rule.days or [])
        ),
        None,
    )


def violation(memories: list[Memory], day: str, start: int, duration: int, label_id: str | None = None) -> Memory | None:
    """Điều nhớ đầu tiên mà khối [start, start+duration) phạm, hoặc None."""
    end = start + duration
    return next((m for s, e, m in blocks(memories, day, label_id) if start < e and s < end), None)


def describe(r: Rule | None) -> str:
    """Luật bằng lời, đủ loại, thứ và giờ đúng như sẽ áp: thẻ duyệt ghi nguyên câu này để người dùng bắt được luật sai."""
    if r is None:
        return ""
    days = ", ".join(DAY_NAMES.get(d, d) for d in DAY_CODES if d in (r.days or []))
    if r.type == "no_after":
        return f"không xếp việc kết thúc sau {fmt_clock(r.end or 0)}, {days or 'mọi ngày'}"
    if r.type == "no_before":
        return f"không xếp việc bắt đầu trước {fmt_clock(r.start or 0)}, {days or 'mọi ngày'}"
    if r.type == "day_off":
        return f"nghỉ cả ngày {days}"
    return f"bận {days}, {fmt_clock(r.start or 0)}–{fmt_clock(r.end or 0)}"


def blocked_span(r: Rule) -> tuple[int, int] | None:
    """Khoảng giờ luật chặn trong mỗi ngày nó áp (day_off: cả ngày)."""
    if r.type == "day_off":
        return 0, 1440
    if r.type == "no_before":
        return 0, r.start or 0
    if r.type == "no_after":
        return r.end or 0, 1440
    return r.start or 0, r.end or 0


# Khung giờ thường (08:00–22:00): luật giờ chặn quá nửa khung này thì thẻ duyệt cảnh báo.
USUAL_DAY = (DEFAULT_EARLIEST, DAY_END)


def blocks_most_of_day(r: Rule) -> bool:
    """Luật giờ (không phải ngày nghỉ) chặn hơn nửa khung 08:00–22:00: thường là đọc sai giờ hay đảo chiều."""
    if r.type == "day_off" or (span := blocked_span(r)) is None:
        return False
    lo, hi = USUAL_DAY
    return 2 * max(0, min(span[1], hi) - max(span[0], lo)) > hi - lo


def blocked_text(r: Rule) -> str:
    """'chặn 22:00–24:00 mọi ngày': khoảng giờ luật thật sự chặn, tính từ luật (không từ lời mô hình tóm)."""
    span = blocked_span(r)
    days = ", ".join(DAY_NAMES.get(d, d) for d in DAY_CODES if d in (r.days or [])) or "mọi ngày"
    if r.type == "day_off" or span is None:
        return f"chặn cả ngày {days}"
    return f"chặn {fmt_clock(span[0])}–{fmt_clock(span[1])} {days}"


# giờ mô hình viết trong text của luật: "21:00", "21h", "21h30"
_TEXT_CLOCK = re.compile(r"(?<![0-9])([0-9]{1,2})(?::([0-9]{2})|h([0-9]{2})?)(?![0-9])")


def rule_clocks(r: Rule) -> list[int]:
    if r.type == "no_before":
        return [r.start or 0]
    if r.type == "no_after":
        return [r.end or 0]
    if r.type == "busy":
        return [r.start or 0, r.end or 0]
    return []


def rule_text_error(r: Rule, text: str) -> str | None:
    """Giờ ghi trong text của luật phải đúng giờ của luật. Cả hai do mô hình viết: đây là kiểm nhất quán giữa hai trường,
    không đọc câu người dùng (thẻ hiện khoảng giờ bị chặn để người dùng tự kiểm)."""
    clocks = rule_clocks(r)
    for raw_h, colon_m, h_m in _TEXT_CLOCK.findall(text):
        shown = int(raw_h) * 60 + int(colon_m or h_m or 0)
        if not any(shown == c or (shown < 780 and shown + 720 == c) for c in clocks):
            return f"text ghi {fmt_clock(shown)} nhưng luật là {', '.join(fmt_clock(c) for c in clocks) or 'không có giờ'}"
    return None


def preferred_window(memories: list[Memory], day: str, label_id: str | None = None) -> tuple[int, int] | None:
    for item in reversed(memories):
        if item.source != "schedule_feedback" or item.kind != "pref" or not applies(item, day, label_id):
            continue
        if item.period:
            return PERIODS[item.period]
    return None
