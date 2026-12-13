"""Trí nhớ sở thích (khả năng 8): đọc luật đã nhớ và kiểm một khung giờ có phạm luật không.

Trình duyệt giữ danh sách điều nhớ và gửi kèm ảnh chụp; máy chủ không lưu gì.
- Luật (rule) đo được: code kiểm ở công cụ và ở guard, mô hình không tự nhớ lấy.
- Sở thích (pref) chỉ là chữ, mô hình cân nhắc khi chọn giờ.
"""

from __future__ import annotations

import re
import unicodedata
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


def quoted_rule_error(quote: str, rule: Rule) -> str | None:
    """Verify unambiguous weekday and clock literals in a normalized Vietnamese quote."""
    from .timeparse import fold

    words = fold(quote)
    weekdays = {"hai": "t2", "ba": "t3", "tu": "t4", "nam": "t5", "sau": "t6", "bay": "t7"}
    days = set()
    for match in re.finditer(r"\b(?:thu\s*|t)([2-7])\b|\bthu\s+(hai|ba|tu|nam|sau|bay)\b|\b(?:chu nhat|cn)\b", words):
        days.add("t" + match[1] if match[1] else weekdays.get(match[2], "cn"))
    # Shorthand lists such as "thứ 2, 4, 6". Keep following clock values out of the list.
    for group in re.finditer(r"\b(?:thu\s*|t)[2-7]((?:\s*(?:,|va|/)\s*[2-7]\b(?!\s*(?:h|gio|:)))+)", words):
        days.update("t" + d for d in re.findall(r"[2-7]", group[1]))
    # The same lists in words: "thứ hai và tư", "thứ ba, thứ năm". Read accented text first, where "tư" (Wednesday) and
    # "từ" (from) differ; unaccented input can't tell them apart, so there a name right before a number is skipped.
    accented = {"hai": "t2", "ba": "t3", "tư": "t4", "năm": "t5", "sáu": "t6", "bảy": "t7"}
    for text, names, sep, guard in (
        (unicodedata.normalize("NFC", quote.lower()), accented, r"(?:,|và|/)", ""),
        (words, weekdays, r"(?:,|va|/)", r"(?!\s*\d)"),
    ):
        alt = "|".join(names)
        lead = "thứ" if text is not words else "thu"
        for group in re.finditer(rf"(?<!\w){lead}\s+(?:{alt})((?:\s*{sep}\s*(?:{lead}\s+)?(?:{alt})(?!\w){guard})+)", text):
            days.update(names[d] for d in re.findall(rf"(?<!\w)(?:{alt})(?!\w)", group[1]))
    if days and rule.type in ("day_off", "busy") and days != set(rule.days or []):
        return "Các thứ của luật không khớp câu trích. Hãy xác nhận lại ngày."
    if rule.type in ("no_before", "no_after") and days:
        return "Câu trích chỉ nói những ngày cụ thể. Không thể lưu thành luật giờ chung cho mọi ngày."
    if (rule.type == "no_after" and re.search(r"\btruoc\s+\d", words)) or (rule.type == "no_before" and re.search(r"\bsau\s+\d", words)):
        return "Chiều giới hạn trước/sau không khớp câu trích; hãy xác nhận lại."
    clocks = []
    for match in re.finditer(
        r"(?<![\w:])([0-9]{1,2})\s*(?::\s*([0-9]{2})|(?:gio|h)\s*(?:([0-9]{1,2})|(?P<half>ruoi))?)(?:\s*(sang|trua|chieu|toi|dem))?(?!\w)",
        words,
    ):
        hour = int(match[1])
        minute = 30 if match["half"] else int(match[2] or match[3] or 0)
        period = match[5]
        if period in ("chieu", "toi", "trua") and 1 <= hour < 12:
            hour += 12
        if hour == 12 and period == "dem":
            hour = 0
        clocks.append(hour * 60 + minute)
    expected = {"no_after": [rule.end], "no_before": [rule.start], "busy": [rule.start, rule.end]}.get(rule.type, [])
    if clocks and expected and clocks != expected:
        return "Giờ của luật không khớp câu trích. Hãy xác nhận lại giờ trước khi ghi nhớ."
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
        elif r.type == "no_before" and r.start:
            out.append((0, r.start, m))
        elif r.type == "no_after" and r.end is not None and r.end < 1440:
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


def preferred_window(memories: list[Memory], day: str, label_id: str | None = None) -> tuple[int, int] | None:
    from .timeparse import PERIODS

    for item in reversed(memories):
        if item.source != "schedule_feedback" or item.kind != "pref" or not applies(item, day, label_id):
            continue
        for suffix, period in (("buổi sáng", "sang"), ("buổi chiều", "chieu"), ("buổi tối", "toi")):
            if item.text == f"Ưu tiên xếp việc vào {suffix}":
                return PERIODS[period]
    return None
