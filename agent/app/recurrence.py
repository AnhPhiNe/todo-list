"""Mẫu lặp của chuỗi lịch: hằng ngày, mỗi N tuần, hằng tháng. Khớp src/store/repeat.ts (seriesOccursOn, defaultSeriesUntil).

Dữ liệu (xem src/store/types.ts): KHÔNG có giá trị cadence mới, vì bản app cũ bỏ cả chuỗi có cadence lạ khi đọc.
- Mỗi N tuần: cadence "weekly", weekdays, interval = N. Tuần mốc là tuần (thứ 2–CN) chứa first_date; buổi chỉ rơi vào các
  tuần cách tuần mốc bội số của N.
- Hằng tháng: cadence "weekly", month_day = D (1..31). Mỗi tháng một buổi vào ngày D; tháng không có ngày D thì vào ngày cuối
  tháng. weekdays và interval bị bỏ qua.
Đề xuất của Trợ lý mang every_weeks (2..4) hoặc monthly + month_day; app đổi thành interval / monthDay.
"""

from __future__ import annotations

import calendar
from datetime import date, timedelta
from typing import Any

# Chuỗi không nói ngày kết thúc: 12 chu kỳ (12 tuần, 12 × N tuần, 12 tháng). Khớp SERIES_DEFAULT_WEEKS ở src/store/repeat.ts.
SERIES_DEFAULT_PERIODS = 12
MAX_EVERY_WEEKS = 4


def clean_interval(v: Any) -> int:
    """Số tuần giữa hai buổi (1 = mỗi tuần); giá trị lạ coi như mỗi tuần (khớp seriesInterval)."""
    return v if isinstance(v, int) and not isinstance(v, bool) and 1 < v <= 52 else 1


def clean_month_day(v: Any) -> int | None:
    return v if isinstance(v, int) and not isinstance(v, bool) and 1 <= v <= 31 else None


def week_index(d: date) -> int:
    return (d.toordinal() - d.weekday()) // 7


def same_week_phase(a: date, b: date, n: int) -> bool:
    return n <= 1 or (week_index(a) - week_index(b)) % n == 0


def month_index(d: date) -> int:
    return d.year * 12 + d.month - 1


def monthly_date(index: int, day: int) -> date:
    """Buổi hằng tháng của tháng có chỉ số index (năm * 12 + tháng - 1): ngày day, thiếu thì ngày cuối tháng."""
    year, month0 = divmod(index, 12)
    last = calendar.monthrange(year, month0 + 1)[1]
    return date(year, month0 + 1, min(day, last))


def moved_month_day(month_day: int, frm: date, to: date) -> int:
    """Ngày trong tháng của chuỗi hằng tháng sau khi dời từ buổi frm (ngày lặp gốc) sang to. Giữ month_day khi to vẫn là buổi
    của mẫu cũ trong tháng đó và hoặc ngày không đổi, hoặc buổi gốc là ngày cuối của tháng thiếu ngày (31 → 30/4); còn lại
    theo ngày của to. Khớp movedMonthDay ở src/store/repeat.ts."""
    on_pattern = to == monthly_date(month_index(to), month_day)
    return month_day if on_pattern and (to.day == frm.day or frm.day < month_day) else to.day


def occurs(anchor: date, d: date, weekdays: list[int], every_weeks: int = 1, month_day: int | None = None) -> bool:
    """Mẫu lặp có buổi vào ngày d (chưa xét ngày bắt đầu, kết thúc, ngày bỏ). anchor là ngày bắt đầu của chuỗi."""
    if month_day:
        return d == monthly_date(month_index(d), month_day)
    return d.weekday() in weekdays and same_week_phase(d, anchor, every_weeks)


def series_rule(s: Any) -> tuple[list[int], int, int | None]:
    """(các thứ, số tuần, ngày trong tháng) của một TaskSeries trong ảnh chụp."""
    month_day = clean_month_day(getattr(s, "month_day", None))
    if s.cadence == "daily" and not month_day:
        return list(range(7)), 1, None
    days = sorted(set(s.weekdays or [date.fromisoformat(s.first_date).weekday()]))
    return days, (clean_interval(getattr(s, "interval", None)) if s.cadence == "weekly" else 1), month_day


def series_occurs(s: Any, day: date) -> bool:
    """Chuỗi trong ảnh chụp có buổi vào ngày này (đã xét ngày bắt đầu, kết thúc, ngày bỏ)."""
    iso = day.isoformat()
    if iso < s.first_date or (s.until and iso > s.until) or iso in s.skipped:
        return False
    weekdays, every, month_day = series_rule(s)
    return occurs(date.fromisoformat(s.first_date), day, weekdays, every, month_day)


def next_occurrence(anchor: date, frm: date, weekdays: list[int], every_weeks: int = 1, month_day: int | None = None) -> date | None:
    """Buổi đầu tiên từ ngày frm trở đi (tìm trong hơn một chu kỳ), hoặc None."""
    span = 62 if month_day else 7 * max(1, every_weeks) + 1
    days = (frm + timedelta(days=i) for i in range(span))
    return next((d for d in days if occurs(anchor, d, weekdays, every_weeks, month_day)), None)


def phase_start(anchor: date, frm: date, every_weeks: int) -> date:
    """Ngày bắt đầu nhánh chuỗi mỗi N tuần tách ra từ frm: giữ pha (tuần nghỉ thì sang thứ 2 của tuần có buổi). Khớp phaseStart."""
    if every_weeks <= 1:
        return frm
    k = (week_index(frm) - week_index(anchor)) % every_weeks
    return frm if k == 0 else frm - timedelta(days=frm.weekday()) + timedelta(weeks=every_weeks - k)


def default_series_until(first_date: str, every_weeks: int = 1, monthly: bool = False) -> str:
    """Ngày kết thúc mặc định: hết chu kỳ thứ 12 tính từ first_date (gồm cả ngày này)."""
    first = date.fromisoformat(first_date)
    if monthly:
        return (monthly_date(month_index(first) + SERIES_DEFAULT_PERIODS, first.day) - timedelta(days=1)).isoformat()
    return (first + timedelta(weeks=SERIES_DEFAULT_PERIODS * max(1, every_weeks), days=-1)).isoformat()


def rule_text(weekdays: list[int], every_weeks: int = 1, month_day: int | None = None, long_names: list[str] | None = None) -> str:
    """'Thứ 2, Thứ 4', 'Thứ 3, cách tuần', 'Thứ 5, 3 tuần một lần', 'ngày 15 hằng tháng'."""
    if month_day:
        return f"ngày {month_day} hằng tháng" + (" (tháng thiếu ngày này thì ngày cuối tháng)" if month_day > 28 else "")
    names = long_names or ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ nhật"]
    days = ", ".join(names[d] for d in sorted(set(weekdays)))
    if every_weeks <= 1:
        return days
    return f"{days}, " + ("cách tuần" if every_weeks == 2 else f"{every_weeks} tuần một lần")
