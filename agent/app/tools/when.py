"""Công cụ tính ngày giờ: mô hình hiểu câu người dùng rồi điền cấu trúc, mã tính ra ngày cụ thể."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, Field

from ..defaults import DEFAULT_EARLIEST, LONG_DURATION
from ..scheduling import DAY_END, GRID_END, GRID_START, TIME_STEP, fmt_clock
from ..schemas import IsoDate
from ..timeparse import (
    PERIODS,
    Period,
    Span,
    WhenError,
    long_label,
    relative_label,
    resolve_day,
    resolve_span,
    short_label,
    week_range,
)
from .base import CLOCK_DESC, PERIOD_FIELD_DESC, Clock, Ctx, tool_error
from .common import MIDNIGHT_START, off_hours, passed_period_note


class ResolveWhenArgs(BaseModel):
    """Tính ngày giờ cụ thể từ cấu trúc bạn điền sau khi hiểu câu người dùng. Dùng khi ngày không có trong Lịch ngày, hay là
    ngày trong tháng, "N ngày nữa", một khoảng ngày. Chỉ ngày bằng một cách: weekday (+ weeks_ahead), days_ahead, day_of_month
    (+ month hoặc month_offset), hoặc date; khoảng ngày dùng span. Ví dụ: "sáng thứ 5 tuần sau nữa" = weekday=3, weeks_ahead=2,
    period=sang; "cuối tuần sau" = span=weekend, weeks_ahead=1; "5 hôm nữa" = days_ahead=5; "mùng 10" = day_of_month=10.
    Kết quả nêu thứ, ngày, tuần nào và ghi chú (ngày đã qua, Chủ nhật…) để bạn đối chiếu với câu người dùng."""

    weekday: int | None = Field(None, ge=0, le=6, description="thứ trong tuần: 0 = thứ 2, …, 5 = thứ 7, 6 = Chủ nhật")
    weeks_ahead: int | None = Field(
        None,
        ge=0,
        le=8,
        description="0 = tuần này, 1 = tuần sau, 2 = tuần sau nữa (thứ 2 là đầu tuần); bỏ trống = thứ đó gần nhất từ hôm nay",
    )
    days_ahead: int | None = Field(
        None,
        ge=-120,
        le=120,
        description="số ngày tính từ hôm nay: 0 hôm nay, 1 mai, 2 mốt/ngày kia, 4 = '4 ngày nữa', -1 hôm qua, -2 hôm kia",
    )
    day_of_month: int | None = Field(None, ge=1, le=31, description="ngày trong tháng ('ngày 12'); không nói tháng thì là lần tới gần nhất")
    month: int | None = Field(None, ge=1, le=12, description="tháng (1–12) đi cùng day_of_month khi người dùng nói rõ tháng")
    month_offset: int | None = Field(None, ge=0, le=12, description="0 = tháng này, 1 = tháng sau, đi cùng day_of_month")
    date: IsoDate | None = Field(None, description="ngày cụ thể YYYY-MM-DD khi người dùng nói đủ ngày tháng năm")
    span: Span | None = Field(
        None,
        description="khoảng ngày: week = cả tuần, workdays = thứ 2–6, weekend = thứ 7–Chủ nhật (dùng weeks_ahead), days = n_days ngày",
    )
    n_days: int | None = Field(None, ge=1, le=31, description="số ngày của span days, tính cả ngày đầu (mặc định bắt đầu hôm nay)")
    period: Period | None = Field(None, description=PERIOD_FIELD_DESC)
    start: Clock | None = Field(None, description=CLOCK_DESC)
    end: Clock | None = Field(None, description="giờ kết thúc 'HH:MM'; nửa đêm cuối ngày là '24:00'")


def resolve_when_tool(ctx: Ctx, a: ResolveWhenArgs) -> dict[str, Any]:
    """Tính ngày và giờ cụ thể từ tham số có cấu trúc mà mô hình đã hiểu ra."""
    out: dict[str, Any] = {}
    notes: list[str] = []
    try:
        if a.span:
            first = None
            points = any(x is not None for x in (a.days_ahead, a.date, a.weekday, a.day_of_month))
            if points and a.span != "days":
                raise WhenError(
                    f"span {a.span} tính từ weeks_ahead, không đi cùng một ngày cụ thể. Muốn N ngày kể từ một ngày thì dùng span=days "
                    "với n_days và ngày đó; chỉ một ngày thì bỏ span."
                )
            if points:
                first = _day_from(ctx, a).day
            elif a.span == "days" and a.weeks_ahead:
                first = week_range(ctx.today, a.weeks_ahead)[0]
            sp = resolve_span(ctx.today, a.span, weeks_ahead=a.weeks_ahead, n_days=a.n_days, start=first)
            out |= {
                "date_from": sp.start.isoformat(),
                "date_to": sp.end.isoformat(),
                "days": [f"{short_label(d)} = {d.isoformat()}" for d in sp.days()][:31],
            }
            notes += sp.notes
        elif any(x is not None for x in (a.weekday, a.days_ahead, a.day_of_month, a.date)):
            res = _day_from(ctx, a)
            out |= {"date": res.day.isoformat(), "day": long_label(res.day), "relative": relative_label(res.day, ctx.today)}
            notes += res.notes
        start = a.start
        end = a.end
        if start is not None:
            if start >= 1440:
                raise WhenError(MIDNIGHT_START)
            out["start"] = fmt_clock(start)
            out["start_min"] = start
            if start % TIME_STEP:
                lo = start - start % TIME_STEP
                notes.append(
                    f"Lịch xếp theo bội {TIME_STEP} phút: {fmt_clock(start)} không chẵn, "
                    f"gần nhất là {fmt_clock(lo)} hoặc {fmt_clock(lo + TIME_STEP)}."
                )
        if end is not None:
            if start is None:
                raise WhenError("Có end thì cần start.")
            if end <= start:
                raise WhenError(
                    f"Giờ kết thúc {fmt_clock(end)} không sau giờ bắt đầu {fmt_clock(start)}: Lịch không có việc qua nửa đêm. "
                    "Kiểm lại cách hiểu (ví dụ '7-9' buổi tối là 19:00–21:00) hoặc hỏi lại."
                )
            out["end"] = "24:00" if end == GRID_END else fmt_clock(end)
            out["duration"] = end - start
        if start is not None:
            dur = out.get("duration", 0)
            if start < GRID_START or start + dur > GRID_END:
                notes.append(f"Ngoài lưới Lịch {fmt_clock(GRID_START)}–24:00: không đặt được, nói rõ với người dùng.")
            elif odd := off_hours(start, dur):
                frame = f"{fmt_clock(DEFAULT_EARLIEST)}–{fmt_clock(DAY_END)}"
                notes.append(f"Giờ {odd} hơn khung {frame} Trợ lý tự tìm; vẫn đặt được.")
            if out.get("duration", 0) > LONG_DURATION:
                notes.append(f"Thời lượng {out['duration']} phút (trên {LONG_DURATION // 60} giờ): vẫn đặt được, đề xuất sẽ có cờ nhắc.")
    except WhenError as e:
        return tool_error("INVALID_ARGUMENT", str(e))
    if a.period:
        if start is not None:
            notes.append("Đã có giờ cụ thể nên không áp khung buổi.")
        else:
            out["window"] = [fmt_clock(PERIODS[a.period][0]), fmt_clock(PERIODS[a.period][1])]
    if out.get("date") == ctx.snap.today:
        if start is not None and start < ctx.snap.now_minutes:
            notes.append(f"{fmt_clock(start)} hôm nay đã qua (bây giờ {fmt_clock(ctx.snap.now_minutes)}): không xếp vào giờ này được.")
        elif start is None and a.period and PERIODS[a.period][1] <= ctx.snap.now_minutes:
            notes.append(passed_period_note(ctx, PERIODS[a.period]))
    if not out:
        return tool_error("INVALID_ARGUMENT", "Chưa có gì để tính: điền ngày (weekday, days_ahead, day_of_month, date), span, hoặc giờ.")
    if notes:
        out["notes"] = notes
    return out


def _today_passed(ctx: Ctx, a: ResolveWhenArgs) -> bool:
    """Giờ (hay cả buổi) người dùng nói đã qua trong hôm nay."""
    if a.start is not None:
        return a.start < ctx.snap.now_minutes
    return a.period is not None and PERIODS[a.period][1] <= ctx.snap.now_minutes


def _day_from(ctx: Ctx, a: ResolveWhenArgs):  # noqa: ANN202
    return resolve_day(
        ctx.today,
        iso=a.date,
        weekday=a.weekday,
        weeks_ahead=a.weeks_ahead,
        days_ahead=a.days_ahead,
        day_of_month=a.day_of_month,
        month=a.month,
        month_offset=a.month_offset,
        today_passed=_today_passed(ctx, a),
    )
