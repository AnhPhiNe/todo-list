"""Tính ngày giờ từ tham số CÓ CẤU TRÚC (từ v14).

Mô hình hiểu câu người dùng (kể cả gõ không dấu, cách nói thường như "10h khuya", "9h kém 15", "xế chiều") và điền
cấu trúc: thứ trong tuần + số tuần tới, số ngày tới, ngày trong tháng, ngày cụ thể, khoảng ngày, giờ HH:MM 24h.
Mã ở đây KHÔNG đọc câu chữ tiếng Việt: chỉ tính ngày cụ thể, kiểm hợp lệ và trả kết quả để mô hình đối chiếu.

Quy ước tuần: thứ 2 là ngày đầu tuần, Chủ nhật là ngày cuối. "Tuần này" là tuần (thứ 2–Chủ nhật) chứa hôm nay,
"tuần sau" là tuần kế tiếp, "tuần sau nữa" là tuần kế tiếp nữa. Hôm nay là Chủ nhật thì "tuần sau" bắt đầu từ mai;
kết quả ghi rõ điều này để mô hình hỏi lại khi câu của người dùng không tự phân định.
"""

from __future__ import annotations

import calendar
import re
import unicodedata
from dataclasses import dataclass, field
from datetime import date, timedelta
from typing import Literal

WEEKDAY_SHORT = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"]
WEEKDAY_LONG = ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ nhật"]
WEEK_NAMES = ["tuần này", "tuần sau", "tuần sau nữa"]

# buổi trong ngày (mô hình chọn khi người dùng nói buổi mà không nói giờ): khoảng phút [từ, đến)
PERIODS = {
    "sang": (480, 720),  # buổi sáng tính từ 8:00, 6:00 quá sớm với đa số
    "trua": (690, 810),
    "chieu": (780, 1080),
    "toi": (1080, 1320),
    "dem": (1260, 1440),  # đêm 21:00–24:00: người dùng nói "đêm" là chủ động chọn giờ muộn, tới cuối lưới Lịch
}
Period = Literal["sang", "trua", "chieu", "toi", "dem"]
Span = Literal["week", "workdays", "weekend", "days"]

MAX_WEEKS_AHEAD = 8
MAX_DAYS_AHEAD = 120


def fold(s: str) -> str:
    """Bỏ dấu, chữ thường: "Thứ Sáu" -> "thu sau". Dùng để so khớp tên việc, không dùng để hiểu câu."""
    s = s.lower().replace("đ", "d")
    s = unicodedata.normalize("NFD", s)
    return "".join(c for c in s if unicodedata.category(c) != "Mn")


def week_monday(d: date) -> date:
    return d - timedelta(days=d.weekday())


def week_range(today: date, weeks_ahead: int) -> tuple[date, date]:
    """Thứ 2 và Chủ nhật của tuần cách tuần này `weeks_ahead` tuần."""
    mon = week_monday(today) + timedelta(weeks=weeks_ahead)
    return mon, mon + timedelta(days=6)


def short_label(d: date) -> str:
    return f"{WEEKDAY_SHORT[d.weekday()]} {d.day}/{d.month}"


def long_label(d: date) -> str:
    return f"{WEEKDAY_LONG[d.weekday()]} {d.day}/{d.month}/{d.year}"


def relative_label(d: date, today: date) -> str:
    """Ngày này so với hôm nay, bằng lời: để mô hình đối chiếu với câu người dùng."""
    n = (d - today).days
    names = {0: "hôm nay", 1: "mai", 2: "ngày kia (mốt)", -1: "hôm qua", -2: "hôm kia"}
    day = names.get(n) or (f"{n} ngày nữa" if n > 0 else f"{-n} ngày trước")
    weeks = (week_monday(d) - week_monday(today)).days // 7
    week = WEEK_NAMES[weeks] if 0 <= weeks < len(WEEK_NAMES) else (f"{weeks} tuần nữa" if weeks > 0 else f"{-weeks} tuần trước")
    return f"{day}, {week}"


def sunday_note(today: date) -> str:
    if today.weekday() != 6:
        return ""
    mon, sun = week_range(today, 1)
    return (
        f"Hôm nay là Chủ nhật, ngày cuối của tuần này: 'tuần sau', 'tuần tới' là {short_label(mon)}–{short_label(sun)} "
        "(bắt đầu từ mai). Riêng 'thứ X tuần sau' nói vào Chủ nhật có người hiểu là tuần kế tiếp nữa (lệch 7 ngày): "
        "câu không tự phân định thì hỏi lại, nêu cả hai ngày."
    )


class WhenError(ValueError):
    """Tham số không tính được thành ngày hợp lệ; thông điệp nói rõ vì sao và cách sửa."""


def parse_clock(value: str | int, *, allow_24: bool = True) -> int:
    """'HH:MM' (24 giờ) hoặc số phút từ 0h -> phút. '24:00' là nửa đêm cuối ngày (chỉ hợp lệ làm giờ kết thúc)."""
    if isinstance(value, bool):
        raise WhenError("Giờ không hợp lệ.")
    if isinstance(value, int):
        minutes = value
    else:
        m = re.fullmatch(r"\s*(\d{1,2})(?::(\d{2}))?\s*", value)
        if not m:
            raise WhenError(f"Giờ '{value}' không hợp lệ: dùng dạng HH:MM 24 giờ, ví dụ '19:30'.")
        h, mins = int(m.group(1)), int(m.group(2) or 0)
        if mins > 59:
            raise WhenError(f"Giờ '{value}' không hợp lệ: phút phải từ 00 đến 59.")
        minutes = h * 60 + mins
    if minutes < 0 or minutes > 1440 or (minutes == 1440 and not allow_24):
        raise WhenError(f"Giờ '{value}' nằm ngoài 00:00–{'24:00' if allow_24 else '23:59'}.")
    return minutes


@dataclass
class DayResult:
    day: date
    notes: list[str] = field(default_factory=list)


def resolve_day(
    today: date,
    *,
    iso: str | None = None,
    weekday: int | None = None,
    weeks_ahead: int | None = None,
    days_ahead: int | None = None,
    day_of_month: int | None = None,
    month: int | None = None,
    month_offset: int | None = None,
) -> DayResult:
    """Một ngày cụ thể từ ĐÚNG MỘT cách chỉ ngày. Ngày đã qua vẫn trả (kèm ghi chú) để câu hỏi về quá khứ đọc được."""
    given = [x for x in (iso, weekday, days_ahead, day_of_month) if x is not None]
    if len(given) != 1:
        raise WhenError("Điền đúng một cách chỉ ngày: date, weekday (+ weeks_ahead), days_ahead hoặc day_of_month (+ month/month_offset).")
    if weeks_ahead is not None and weekday is None:
        raise WhenError("weeks_ahead chỉ dùng cùng weekday (hoặc với span).")
    if (month is not None or month_offset is not None) and day_of_month is None:
        raise WhenError("month và month_offset chỉ dùng cùng day_of_month.")
    notes: list[str] = []
    if iso is not None:
        try:
            d = date.fromisoformat(iso)
        except ValueError as e:
            raise WhenError(f"Ngày {iso} không hợp lệ (dạng năm-tháng-ngày, ví dụ 2026-12-05).") from e
    elif weekday is not None:
        if not 0 <= weekday <= 6:
            raise WhenError("weekday từ 0 (thứ 2) đến 6 (Chủ nhật).")
        if weeks_ahead is None:
            d = today + timedelta(days=(weekday - today.weekday()) % 7)
            notes.append(f"Không nói tuần: lấy {WEEKDAY_LONG[weekday]} gần nhất từ hôm nay ({relative_label(d, today)}).")
        else:
            if not 0 <= weeks_ahead <= MAX_WEEKS_AHEAD:
                raise WhenError(f"weeks_ahead từ 0 đến {MAX_WEEKS_AHEAD}.")
            mon, sun = week_range(today, weeks_ahead)
            d = mon + timedelta(days=weekday)
            name = WEEK_NAMES[weeks_ahead] if weeks_ahead < len(WEEK_NAMES) else f"{weeks_ahead} tuần nữa"
            notes.append(f"{name.capitalize()} là {short_label(mon)}–{short_label(sun)} (thứ 2 là đầu tuần).")
            if d < today:
                nxt = d + timedelta(days=7)
                notes.append(
                    f"{WEEKDAY_LONG[weekday]} {name} ({short_label(d)}) ĐÃ QUA. Lần tới là {short_label(nxt)}; hỏi lại nếu không chắc."
                )
            if today.weekday() == 6 and weeks_ahead >= 1:
                notes.append(sunday_note(today))
    elif days_ahead is not None:
        if not -MAX_DAYS_AHEAD <= days_ahead <= MAX_DAYS_AHEAD:
            raise WhenError(f"days_ahead từ -{MAX_DAYS_AHEAD} đến {MAX_DAYS_AHEAD}.")
        d = today + timedelta(days=days_ahead)
    else:
        assert day_of_month is not None
        if not 1 <= day_of_month <= 31:
            raise WhenError("day_of_month từ 1 đến 31.")
        if month is not None and month_offset is not None:
            raise WhenError("Chỉ dùng một trong month hoặc month_offset.")
        if month is not None:
            if not 1 <= month <= 12:
                raise WhenError("month từ 1 đến 12.")
            years = [today.year, today.year + 1]
            cands = [date(y, month, day_of_month) for y in years if day_of_month <= calendar.monthrange(y, month)[1]]
            if not cands:
                raise WhenError(f"Tháng {month} không có ngày {day_of_month}.")
            d = next((c for c in cands if c >= today), cands[-1])
            if d.year != today.year:
                notes.append(f"Ngày {day_of_month}/{month} năm nay đã qua: lấy năm {d.year}.")
        else:
            y, mo = today.year, today.month
            if month_offset is not None:
                if not 0 <= month_offset <= 12:
                    raise WhenError("month_offset từ 0 (tháng này) đến 12.")
                mo += month_offset
            elif day_of_month < today.day:
                mo += 1  # không nói tháng: ngày này của tháng này đã qua thì là tháng sau
                notes.append(f"Ngày {day_of_month} tháng này đã qua: lấy tháng sau.")
            y, mo = y + (mo - 1) // 12, (mo - 1) % 12 + 1
            last = calendar.monthrange(y, mo)[1]
            if day_of_month > last:
                raise WhenError(f"Tháng {mo}/{y} không có ngày {day_of_month} (chỉ tới {last}). Hỏi lại người dùng muốn ngày nào.")
            d = date(y, mo, day_of_month)
    if d < today:
        notes.append(f"Ngày này đã qua ({relative_label(d, today)}): chỉ dùng để đọc lịch, không xếp việc vào.")
    return DayResult(d, notes)


@dataclass
class SpanResult:
    start: date
    end: date
    notes: list[str] = field(default_factory=list)

    def days(self) -> list[date]:
        return [self.start + timedelta(days=i) for i in range((self.end - self.start).days + 1)]


def resolve_span(
    today: date, span: Span, *, weeks_ahead: int | None = None, n_days: int | None = None, start: date | None = None
) -> SpanResult:
    """Khoảng ngày: cả tuần, các ngày làm việc (thứ 2–6), cuối tuần (thứ 7–Chủ nhật), hoặc N ngày từ một ngày.
    Phần đã qua của tuần này được cắt bỏ (tính từ hôm nay) và ghi chú."""
    notes: list[str] = []
    if span == "days":
        if not n_days or not 1 <= n_days <= 31:
            raise WhenError("span 'days' cần n_days từ 1 đến 31.")
        s = start or today
        res = SpanResult(s, s + timedelta(days=n_days - 1), [f"{n_days} ngày tính cả ngày đầu {short_label(s)}."])
        if s < today:
            res.notes.append("Khoảng này bắt đầu trong quá khứ.")
        return res
    k = 0 if weeks_ahead is None else weeks_ahead
    if not 0 <= k <= MAX_WEEKS_AHEAD:
        raise WhenError(f"weeks_ahead từ 0 đến {MAX_WEEKS_AHEAD}.")
    mon, sun = week_range(today, k)
    if span == "week":
        s, e = mon, sun
    elif span == "workdays":
        s, e = mon, mon + timedelta(days=4)
    else:
        s, e = mon + timedelta(days=5), sun
    name = WEEK_NAMES[k] if k < len(WEEK_NAMES) else f"{k} tuần nữa"
    notes.append(f"{name.capitalize()}: {short_label(mon)}–{short_label(sun)} (thứ 2 là đầu tuần).")
    if e < today:
        notes.append(f"Khoảng {short_label(s)}–{short_label(e)} của {name} đã qua hết. Hỏi lại người dùng muốn khoảng nào.")
        return SpanResult(s, e, notes)
    if s < today:
        notes.append(f"Đã cắt phần đã qua: còn từ hôm nay {short_label(today)}.")
        s = today
    if today.weekday() == 6 and k >= 1:
        notes.append(sunday_note(today))
    return SpanResult(s, e, notes)
