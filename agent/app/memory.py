"""Trí nhớ sở thích (khả năng 8): đọc luật đã nhớ và kiểm một khung giờ có phạm luật không.

Trình duyệt giữ danh sách điều nhớ và gửi kèm ảnh chụp; máy chủ không lưu gì.
- Luật (rule) đo được: code kiểm ở công cụ và ở guard, mô hình không tự nhớ lấy.
- Sở thích (pref) chỉ là chữ, mô hình cân nhắc khi chọn giờ.
"""

from __future__ import annotations

import re
from collections import Counter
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
        return "busy cần start < end"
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
USUAL_DAY = (480, 1320)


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


_DIGIT = re.compile(r"[0-9]+")
# giờ mô hình viết trong text: "21:00", "21h", "21h30" (chữ số, không đọc chữ)
_TEXT_CLOCK = re.compile(r"(?<![0-9])([0-9]{1,2})(?::([0-9]{2})|h([0-9]{2})?)(?![0-9])")


def digit_tokens(text: str) -> Counter[int]:
    """Các số người dùng viết bằng chữ số ("21h" -> 21, "19h30" -> 19 và 30, "thứ 2, 4" -> 2 và 4)."""
    return Counter(int(x) for x in _DIGIT.findall(text))


def hour_forms(clock: int) -> list[int]:
    """Cách viết giờ bằng số: 21:00 là "21" hoặc "9" (9 giờ tối); 24:00 / 0:00 là "24", "0" hoặc "12"."""
    h = clock // 60
    if h in (0, 24):
        return [h, 24 - h, 12]
    return [h, h - 12] if h > 12 else [h]


def take(pool: Counter[int], options: list[int]) -> bool:
    """Lấy một số trong pool khớp một trong options (mỗi chữ số người dùng viết chỉ làm bằng chứng một lần)."""
    hit = next((o for o in options if pool[o] > 0), None)
    if hit is None:
        return False
    pool[hit] -= 1
    return True


def rule_clocks(r: Rule) -> list[int]:
    if r.type == "no_before":
        return [r.start or 0]
    if r.type == "no_after":
        return [r.end or 0]
    if r.type == "busy":
        return [r.start or 0, r.end or 0]
    return []


def _weekday_digits(pool: Counter[int]) -> set[int]:
    return {n for n, c in pool.items() if c > 0 and 2 <= n <= 7}


def rule_digits_error(r: Rule, quote: str, message: str, text: str, dates: tuple[str | None, ...] = ()) -> str | None:
    """So luật với CHỮ SỐ người dùng viết (không đọc chữ tiếng Việt). Giờ hay thứ nói bằng chữ để sổ yêu cầu đối chiếu.

    - giờ của luật (h hoặc h-12) phải có trong lời người dùng khi lời đó có chữ số (ưu tiên đoạn trích, không có số thì cả câu);
    - giờ ghi trong text phải đúng giờ của luật;
    - thứ t2..t7 là số 2..7: các số 2..7 còn lại trong đoạn trích phải đúng các thứ của luật (luật không có days thì không
      được còn số thứ nào: "Thứ 7 … trước 10h" không bị nới thành mọi ngày); các thứ của luật phải có trong câu khi câu có số thứ.
    dates: valid_from / valid_until, ngày và tháng của chúng không bị tính là số thứ."""
    clocks = rule_clocks(r)
    for raw_h, colon_m, h_m in _TEXT_CLOCK.findall(text):
        shown = int(raw_h) * 60 + int(colon_m or h_m or 0)
        if not any(shown == c or (shown < 780 and shown + 720 == c) for c in clocks):
            return f"text ghi {fmt_clock(shown)} nhưng luật là {', '.join(fmt_clock(c) for c in clocks) or 'không có giờ'}"

    quoted, said = digit_tokens(quote), digit_tokens(message)
    source = (quoted if +quoted else said).copy()
    # Các số chỉ là thứ ("thứ 5") hay ngày hiệu lực thì người dùng nói giờ bằng chữ ("chiều"): để sổ yêu cầu đối chiếu.
    rest = source.copy()
    for code in r.days or []:
        if code != "cn":
            take(rest, [DAY_CODES.index(code) + 2])
    for iso in dates:
        if iso:
            d = date.fromisoformat(iso)
            take(rest, [d.day])
            take(rest, [d.month])
    if +rest:
        for c in clocks:
            if not take(source, hour_forms(c)):
                return f"giờ {fmt_clock(c)} của luật không có trong lời người dùng"
    for pool in (quoted, said):
        for c in clocks:
            take(pool, hour_forms(c))
        for iso in dates:
            if iso:
                d = date.fromisoformat(iso)
                take(pool, [d.day])
                take(pool, [d.month])
    want = {DAY_CODES.index(d) + 2 for d in (r.days or []) if d != "cn"}
    if (left := _weekday_digits(quoted)) and left != want:
        return "các thứ của luật không khớp các thứ người dùng nói"
    if not left and (said_days := _weekday_digits(said)) and want and not want <= said_days:
        return "các thứ của luật không khớp các thứ người dùng nói"
    return None


def preferred_window(memories: list[Memory], day: str, label_id: str | None = None) -> tuple[int, int] | None:
    from .timeparse import PERIODS

    for item in reversed(memories):
        if item.source != "schedule_feedback" or item.kind != "pref" or not applies(item, day, label_id):
            continue
        for suffix, period in (("buổi sáng", "sang"), ("buổi chiều", "chieu"), ("buổi tối", "toi")):
            if item.text == f"Ưu tiên xếp việc vào {suffix}":
                return PERIODS[period]
    return None
