"""Tính ngày giờ từ tham số CÓ CẤU TRÚC (từ v14).

Mô hình hiểu câu người dùng (kể cả gõ không dấu, cách nói thường như "10h khuya", "9h kém 15", "xế chiều") và điền
cấu trúc: thứ trong tuần + số tuần tới, số ngày tới, ngày trong tháng, ngày cụ thể, khoảng ngày, giờ HH:MM 24h.
Mã ở đây KHÔNG đọc câu chữ tiếng Việt: chỉ tính ngày cụ thể, kiểm hợp lệ và trả kết quả để mô hình đối chiếu.

Quy ước tuần: thứ 2 là ngày đầu tuần, Chủ nhật là ngày cuối. "Tuần này" là tuần (thứ 2–Chủ nhật) chứa hôm nay,
"tuần sau" là tuần kế tiếp, "tuần sau nữa" là tuần kế tiếp nữa. Hôm nay là Chủ nhật thì "tuần sau" bắt đầu từ mai;
"thứ 2 tuần sau" nói vào Chủ nhật cũng theo quy ước đó (là ngày mai); kết quả kèm ngày của tuần kế để mô hình nêu cho người dùng sửa.
"""

from __future__ import annotations

import calendar
import re
import unicodedata
from dataclasses import dataclass, field
from datetime import date, timedelta
from typing import Literal

from .defaults import PERIODS as PERIODS

WEEKDAY_SHORT = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"]
WEEKDAY_LONG = ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ nhật"]
WEEK_NAMES = ["tuần này", "tuần sau", "tuần sau nữa"]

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


def next_weekday(today: date, weekday: int, today_passed: bool = False) -> date:
    """Thứ nói không kèm tuần: lần gần nhất còn tới. Trùng hôm nay thì là hôm nay, trừ khi giờ hay buổi đã nói hôm nay đã qua."""
    n = (weekday - today.weekday()) % 7
    return today + timedelta(days=7 if n == 0 and today_passed else n)


def weekday_line(today: date) -> str:
    """Bảy thứ đã tính sẵn cho cách nói không kèm tuần: mô hình tra ở đây, câu dạng này không có gì để hỏi lại."""
    days = [next_weekday(today, wd) for wd in range(7)]
    shown = ", ".join(f"{short_label(d)}{' (hôm nay)' if d == today else ''} = {d.isoformat()}" for d in days)
    again = today + timedelta(days=7)
    return (
        f"Thứ nói không kèm tuần (kể cả 'thứ X này') là lần gần nhất còn tới, dùng luôn, không hỏi lại: {shown}. Nói đúng thứ của hôm "
        f"nay mà giờ hay buổi đó đã qua thì là {short_label(again)} = {again.isoformat()}. Hỏi chuyện đã qua thì là lần gần nhất trước "
        "hôm nay."
    )


def sunday_note(today: date) -> str:
    """Chủ nhật là ngày cuối tuần nên vài cách nói lệch nhau 7 ngày. Nêu đủ câu nào đã rõ, câu nào mới cần hỏi.
    "Thứ 3 tuần sau" theo đúng quy ước tuần của Lịch, không hỏi: thẻ ghi rõ ngày và câu trả lời nêu ngày kia để người dùng sửa."""
    if today.weekday() != 6:
        return ""
    mon, sun = week_range(today, 1)
    sat = mon + timedelta(days=5)
    return (
        f"Hôm nay là Chủ nhật, ngày cuối của tuần này. Câu đã rõ, KHÔNG hỏi lại: thứ không kèm tuần (dòng dưới); 'tuần sau', 'tuần tới' "
        f"không kèm thứ là {short_label(mon)}–{short_label(sun)}; 'đầu tuần sau' là {short_label(mon)}; 'cuối tuần sau' là "
        f"{short_label(sat)}–{short_label(sun)}; 'Chủ nhật tuần sau' là {short_label(sun)}; một thứ kèm 'tuần sau' hay 'tuần tới' "
        f"('thứ 2 tuần sau') là thứ đó trong tuần {short_label(mon)}–{short_label(sun)}: đề xuất ngày đó, "
        "rồi nêu thêm ngày cùng thứ của tuần kế để họ sửa (công cụ đề xuất trả sẵn câu này ở date_note). CHỈ hỏi lại về ngày khi "
        "muốn xếp việc 'trong tuần này', mà tuần này chỉ còn hôm nay: hỏi hôm nay hay tuần sau."
    )


def _sunday_weekday_note(d: date, weeks_ahead: int) -> str:
    """Kèm kết quả weekday + weeks_ahead tính vào Chủ nhật: "tuần sau" là tuần bắt đầu từ mai, nêu thêm ngày của tuần kế."""
    first = d - timedelta(weeks=weeks_ahead - 1)
    note = (
        f"Hôm nay là Chủ nhật: câu người dùng có chữ 'tuần sau' / 'tuần tới' kèm thứ này thì là {short_label(first)}, không hỏi; nói thêm "
        f"là nếu ý họ là {short_label(first + timedelta(days=7))} thì nhắn lại. Câu chỉ nói thứ, không nói tuần, thì là lần gần nhất."
    )
    return note + (f" Câu nói 'tuần sau nữa' thì là {short_label(d)}." if weeks_ahead == 2 else "")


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
    today_passed: bool = False,
) -> DayResult:
    """Một ngày cụ thể từ ĐÚNG MỘT cách chỉ ngày. Ngày đã qua vẫn trả (kèm ghi chú) để câu hỏi về quá khứ đọc được.
    today_passed: giờ hay buổi người dùng nói đã qua trong hôm nay (thứ không kèm tuần mà trùng hôm nay thì là tuần sau)."""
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
            d = next_weekday(today, weekday, today_passed)
            before = today - timedelta(days=(today.weekday() - weekday) % 7 or 7)
            why = "giờ hay buổi đó hôm nay đã qua nên là tuần sau" if today_passed and weekday == today.weekday() else "gần nhất còn tới"
            notes.append(
                f"Không nói tuần: {WEEKDAY_LONG[weekday]} {why} ({relative_label(d, today)}), không cần hỏi lại. "
                f"Hỏi chuyện đã qua thì là {short_label(before)}."
            )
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
            if today.weekday() == 6 and weeks_ahead in (1, 2) and weekday != 6:
                notes.append(_sunday_weekday_note(d, weeks_ahead))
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
                raise WhenError(f"Tháng {month} năm {years[0]} và {years[1]} không có ngày {day_of_month}: nói rõ và hỏi muốn ngày nào.")
            d = next((c for c in cands if c >= today), cands[-1])
            if d.year != today.year:
                had = day_of_month <= calendar.monthrange(today.year, month)[1]
                notes.append(f"Ngày {day_of_month}/{month} năm nay {'đã qua' if had else 'không có'}: lấy năm {d.year}.")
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
            if day_of_month > last and month_offset is None:
                # không nói tháng: lần tới gần nhất CÓ ngày này (không có hai tháng liền nhau cùng thiếu ngày 31, 30 hay 29)
                skipped, y, mo = mo, y + mo // 12, mo % 12 + 1
                notes.append(
                    f"Tháng {skipped} không có ngày {day_of_month}: lấy tháng {mo}, nói rõ ngày này. Người dùng nói 'cuối tháng' thì là "
                    f"ngày {last}/{skipped}, không phải ngày này."
                )
            elif day_of_month > last:
                raise WhenError(
                    f"Tháng {mo}/{y} chỉ tới ngày {last}, không có ngày {day_of_month}. Người dùng nói 'cuối tháng' thì gọi lại với "
                    f"day_of_month={last}, không hỏi; họ nói đúng 'ngày {day_of_month}' thì nói rõ tháng này không có và hỏi muốn ngày nào."
                )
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
    if weeks_ahead is None and span == "workdays" and today.weekday() >= 5:
        k = 1
        notes.append("Không nói tuần: các ngày làm việc tuần này đã qua, lấy tuần sau, không cần hỏi lại.")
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
        notes.append("Hôm nay là Chủ nhật nên tuần sau bắt đầu từ mai. Khoảng này đã rõ, không cần hỏi lại.")
    elif today.weekday() == 6 and span == "week":
        notes.append("Tuần này chỉ còn hôm nay: người dùng muốn XẾP việc 'trong tuần này' thì hỏi hôm nay hay tuần sau.")
    return SpanResult(s, e, notes)
