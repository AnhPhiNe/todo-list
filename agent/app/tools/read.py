"""Công cụ đọc: tìm việc, lịch, giờ trống, tóm tắt ngày, số liệu tập trung, thói quen, mục tiêu, tính ngày giờ."""

from __future__ import annotations

import re
from collections import defaultdict
from datetime import date, timedelta
from typing import Any, Literal

from pydantic import BaseModel, Field

from .. import memory
from ..defaults import DEFAULT_EARLIEST, HARD_DAY_CAP, LONG_DURATION
from ..recurrence import (
    series_rule,
)
from ..scheduling import (
    DAY_END,
    FALLBACK_WINDOWS,
    GRID_END,
    GRID_START,
    TIME_STEP,
    Ev,
    events_of,
    fmt_clock,
    free_slots,
    next_free_start,
    overlaps,
)
from ..schemas import GoalTask, Habit, IsoDate, Task, TaskSeries
from ..timeparse import (
    PERIODS,
    WEEKDAY_LONG,
    Period,
    Span,
    WhenError,
    fold,
    long_label,
    relative_label,
    resolve_day,
    resolve_span,
    short_label,
)
from .base import CLOCK_DESC, DURATION_DESC, MAX_FALLBACK, MAX_LIST, Clock, Ctx, Duration, norm, tool_error
from .common import (
    busy_events,
    calendar_busy,
    candidate_row,
    day_events,
    day_label,
    day_load,
    day_tasks,
    earliest_today,
    external_minutes,
    off_hours,
    search_busy,
    task_view,
)
from .selection import distinct_peers
from .series import describe_repeat

# ------------------------------------------------------------------ tham số


class GetTasksArgs(BaseModel):
    """Liệt kê việc (cả buổi lặp của ngày `date` nếu truyền). Dùng để tìm id việc trước khi đề xuất.
    Có query thì trả ỨNG VIÊN khớp tên (không dấu, không phân biệt hoa thường): bạn chọn đúng việc, không chắc
    thì hỏi lại; không khớp gì thì có candidates (việc chưa xong). Có chuỗi lặp khớp thì kèm series (series_id, thứ, giờ)."""

    status: Literal["inbox", "scheduled", "done", "later", "all", "unscheduled"] = Field(
        "all",
        description=(
            "unscheduled = toàn bộ Hộp việc (việc chưa có ngày + việc có ngày mà chưa có giờ, đúng số app hiện); "
            "inbox = chỉ nhóm Chưa có ngày trong Hộp việc; scheduled = đã có ngày (có hoặc chưa có giờ); "
            "done = đã xong; later = Để sau (không tự xếp); all = mọi trạng thái. "
            "Hỏi về Hộp việc / việc chưa xếp giờ thì dùng unscheduled"
        ),
    )
    date: str | None = Field(None, description="Chỉ việc của ngày này, YYYY-MM-DD")
    query: str | None = Field(None, description="Vài từ chính trong tên việc người dùng nhắc tới (không cần đúng dấu hay đủ chữ)")
    label_id: str | None = Field(None, description="Chỉ việc có nhãn này (id trong danh sách Nhãn)")
    sort: Literal["match", "newest"] = Field(
        "match", description="newest = việc mới tạo gần đây trước (khi người dùng nói 'việc vừa thêm', 'việc mới nhất')"
    )
    series_only: bool = Field(False, description="true = chỉ liệt kê các chuỗi lặp còn chạy (gọn), để sửa hay dừng nhiều chuỗi")


class GetCalendarArgs(BaseModel):
    """Lịch theo ngày (tối đa 14 ngày), gồm buổi lặp và Google. Tổng quan một ngày dùng get_day_brief, tải tuần dùng get_week_load."""

    date_from: str = Field(description="YYYY-MM-DD")
    date_to: str = Field(description="YYYY-MM-DD, cách date_from tối đa 13 ngày")


PERIOD_FIELD_DESC = "buổi người dùng nói khi không nói giờ cụ thể (khung giờ ở mục Buổi của lời nhắc)"


class FindFreeSlotsArgs(BaseModel):
    """Tìm giờ trống trong một ngày, đã né việc, giờ bận Google, luật đã nhớ và các đề xuất của lượt này. Dùng cho việc mới
    hoặc khi người dùng hỏi giờ rảnh; xếp việc có sẵn mà Trợ lý tự chọn giờ thì dùng propose_week_plan."""

    label_id: str | None = Field(None, description="nhãn của việc cần xếp: luật đã nhớ theo nhãn được áp")
    date: str = Field(description="YYYY-MM-DD")
    duration: Duration = Field(description=DURATION_DESC)
    period: Period | None = Field(None, description=PERIOD_FIELD_DESC)
    earliest: Clock | None = Field(None, description=f"{CLOCK_DESC}; sớm nhất {fmt_clock(GRID_START)}")
    latest: Clock | None = Field(None, description="giờ kết thúc muộn nhất 'HH:MM'; mặc định 24:00")


class StatsArgs(BaseModel):
    days: Literal[7, 30] = Field(7, description="số ngày nhìn lại")


class EmptyArgs(BaseModel):
    pass


class ReviewArgs(BaseModel):
    """Nhìn lại: số liệu tập trung (tổng, trung bình, nhãn, số ngày đạt mục tiêu), thói quen (tuần này, chuỗi, tỉ lệ 30 ngày)
    và mục tiêu (tiến độ, chặng hiện tại). Cùng cách tính với các trang của app. Giờ vàng đã có trong bối cảnh."""

    days: Literal[7, 30] = Field(7, description="số ngày nhìn lại cho phần tập trung")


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


class GetDayBriefArgs(BaseModel):
    """Xem một ngày: lịch, trùng giờ, Google, hạn chót, thói quen, khoảng trống."""

    date: str = Field(description="YYYY-MM-DD (ví dụ ngày mai hoặc hôm nay)")


# ------------------------------------------------------------------ công cụ đọc


def _words(s: str) -> list[str]:
    return [w for w in re.sub(r"[^a-z0-9]+", " ", fold(s)).split() if w]


# từ chức năng không dùng để xếp hạng khi tìm việc ("việc gọi mẹ" -> "goi", "me")
_QUERY_STOP = {"viec", "cai", "cua", "voi", "cho", "va", "la", "nhe", "nha", "di", "the", "ma", "o", "vao", "trong"}


def match_score(query: str, title: str) -> float:
    """Độ khớp từ của query trong tên việc (0..1): tỉ lệ từ của query có trong tên, cộng thêm khi cụm liền khớp nguyên.
    Chỉ so chữ đã bỏ dấu, không từ đồng nghĩa: mô hình đọc câu và truyền đúng chữ có trong tên việc."""
    query_words = _words(query)
    q = [w for w in query_words if w not in _QUERY_STOP] or query_words
    if not q:
        return 0.0
    words = _words(title)
    hit = sum(1 for w in q if w in words or (len(w) >= 3 and any(x.startswith(w) for x in words)))
    score = hit / len(q)
    if " ".join(q) in " ".join(words):
        score += 0.25
    return round(min(score, 1.25), 2)


MIN_MATCH = 0.5
# Trước khi thêm việc: chỉ đưa việc trùng phần lớn chữ (tên ngắn chung một động từ như "Gọi cho mẹ" / "Gọi điện…" thì không),
# để không thêm một vòng gọi công cụ cho mọi việc mới
SIMILAR_ADD_MATCH = 0.75


def _active_series(ctx: Ctx, a: GetTasksArgs, query: str | None) -> list[dict[str, Any]]:
    """Chuỗi còn chạy, lọc theo nhãn và theo query khớp tên chuỗi HOẶC tên nhãn ("lịch dạy" là nhãn, tên chuỗi là mã lớp)."""
    return [
        _series_view(ctx, s)
        for s in ctx.snap.task_series
        if (not s.until or s.until >= ctx.snap.today)
        and (not query or max(match_score(query, s.title), match_score(query, ctx.label_name(s.label_id))) >= MIN_MATCH)
        and (not a.label_id or s.label_id == a.label_id)
    ]


def _series_for_query(ctx: Ctx, a: GetTasksArgs) -> tuple[list[dict[str, Any]], str]:
    """Chuỗi khớp query; không chuỗi nào khớp thì trả mọi chuỗi đang chạy kèm lời dặn. Người dùng hay gọi cả nhóm ("lịch dạy",
    "lịch học", "ca làm") trong khi tên chuỗi là mã lớp, tên môn: không được kết luận là không có."""
    series = _active_series(ctx, a, a.query)
    if series or not a.query:
        return series, ""
    series = _active_series(ctx, a, None)
    if not series:
        return [], ""
    return series, (
        f"Không chuỗi nào có tên hay nhãn khớp “{a.query}”; đây là mọi chuỗi đang chạy. Chọn các chuỗi thuộc yêu cầu theo nhãn, "
        "kiểu tên (mã lớp, tên môn) và ngày bắt đầu (nhập cùng lúc); chưa chắc thì liệt kê ứng viên và hỏi lại."
    )


def app_unscheduled_ids(ctx: Ctx) -> set[str] | None:
    """Id các việc trong khay "Chưa xếp giờ" do app gửi (views); None khi app cũ không gửi."""
    return set(ctx.snap.views.unscheduled_ids) if ctx.snap.views else None


def is_unscheduled(ctx: Ctx, t: Task, app_ids: set[str] | None) -> bool:
    """Việc nằm trong khay "Chưa xếp giờ": app liệt kê, hoặc tự xét thấy chưa có giờ (buổi lặp ảo, app cũ).
    Lấy hợp hai nguồn để không bao giờ bỏ sót việc; hai cách xét được giữ khớp nhau bằng contracts/views.json."""
    if app_ids is not None and t.id in app_ids:
        return True
    return t.status == "inbox" or (t.status == "scheduled" and t.start is None)


def _name_score(query: str, names: list[str]) -> float:
    """Độ khớp của query với tên việc: cụm con liền (bỏ dấu) hoặc tỉ lệ từ khớp (match_score)."""
    key = norm(query)
    return max((1.25 if key and f" {key} " in f" {norm(name)} " else match_score(query, name) for name in names), default=0.0)


def similar_open_tasks(ctx: Ctx, title: str) -> list[Task]:
    """Việc chưa xong (không tính việc có giờ đã qua) có tên khớp như get_tasks tìm: chỉ để mô hình xem và tự quyết khi
    định thêm việc mới, mã không tự cho là trùng."""
    scored = [
        (score, t)
        for t in ctx.snap.tasks
        if t.status != "done"
        and not (t.status == "scheduled" and t.date and t.date < ctx.snap.today)
        and (score := _name_score(title, [t.title])) >= SIMILAR_ADD_MATCH
    ]
    return [t for _, t in sorted(scored, key=lambda x: -x[0])]


def _fallback_order(ctx: Ctx, t: Task) -> tuple[int, int, int]:
    """Danh sách thay thế: việc chưa xếp giờ trước, rồi việc sắp tới theo ngày giờ, Để sau, cuối cùng việc đã qua ngày."""
    day = date.fromisoformat(t.date).toordinal() if t.date else 0
    if t.status == "later":
        return 2, 0, 0
    if t.date and t.date < ctx.snap.today:
        return 3, -day, -(t.start or 0)  # việc cũ: gần hôm nay trước
    return (0 if t.start is None else 1), day, t.start or 0


def get_tasks(ctx: Ctx, a: GetTasksArgs) -> dict[str, Any]:
    if a.series_only:
        series, note = _series_for_query(ctx, a)
        res: dict[str, Any] = {"count": len(series), "series": series[:MAX_LIST]} | ({"note": note} if note else {})
        if len(series) > MAX_LIST:
            res |= {"truncated": True, "note": "Còn chuỗi chưa liệt kê: lọc bằng query hoặc label_id."}
        return res
    scope: list[Task] = []
    found: list[tuple[float, Task]] = []
    app_ids = app_unscheduled_ids(ctx)
    for t in [*ctx.snap.tasks, *(ctx.virtual_on(a.date) if a.date else [])]:
        if a.status == "unscheduled":
            if not is_unscheduled(ctx, t, app_ids):
                continue
        elif a.status != "all" and t.status != a.status:
            continue
        if a.date and t.date != a.date:
            continue
        if a.label_id and t.label_id != a.label_id:
            continue
        scope.append(t)
        score = _name_score(a.query, [t.title]) if a.query else 1.0
        if score >= MIN_MATCH:
            found.append((score, t))
    if a.sort == "newest":
        found.sort(key=lambda x: (x[1].created_at or "", x[0]), reverse=True)
    elif a.query:
        found.sort(key=lambda x: (x[0], x[1].status != "done", x[1].created_at or ""), reverse=True)
    out = [candidate_row(ctx, t, created=a.sort == "newest") for _, t in found]
    grouped = _mark_same_title(ctx, [t for _, t in found[:MAX_LIST]], out)
    res: dict[str, Any] = {"count": len(out), "tasks": out[:MAX_LIST], "truncated": len(out) > MAX_LIST}
    series = _active_series(ctx, a, a.query) if a.status in ("all", "scheduled") else []
    if series:
        res["series"] = series[:MAX_LIST]
    notes: list[str] = []
    other: list[Task] = []
    if a.query and not out and (a.status != "all" or a.date or a.label_id):
        # bộ lọc (trạng thái, ngày, nhãn) che mất việc khớp tên, vd. tìm "hôm nay" mà việc còn trong Hộp việc, hay tìm
        # "unscheduled" mà việc nằm ở Để sau: đưa ra để mô hình tự quyết
        other = [t for t in ctx.snap.tasks if t not in scope and _name_score(a.query, [t.title]) >= MIN_MATCH]
        if other:
            res["matches_outside_filters"] = [candidate_row(ctx, t) for t in other[:MAX_LIST]]
            notes.append(
                f"Không có việc khớp “{a.query}” trong bộ lọc đã chọn (trạng thái, ngày, nhãn), nhưng có ngoài bộ lọc "
                "(matches_outside_filters, vd. việc trong Hộp việc hay Để sau): dùng id đó nếu đúng việc người dùng nói."
            )
    goals = [g for g in ctx.snap.goals if a.query and not g.done and _name_score(a.query, [g.title]) >= MIN_MATCH]
    if goals:
        # tên người dùng nói có thể là một mục tiêu (trang Mục tiêu), không phải việc: đưa ra để mô hình tự quyết
        res["goal_matches"] = [{"id": g.id, "title": g.title, "due": g.due} for g in goals[:MAX_LIST]]
        notes.append("Có mục tiêu khớp tên (goal_matches): người dùng hỏi về mục tiêu (hạn, tiến độ, chặng) thì gọi get_goals.")
    if a.query and not out and not other and not series:
        active = sorted((t for t in scope if t.status != "done"), key=lambda t: _fallback_order(ctx, t))
        if active:
            # không khớp tên nào: đưa các việc chưa xong trong phạm vi để mô hình chọn hoặc hỏi lại, không tự chọn
            res["candidates"] = [candidate_row(ctx, t) for t in active[:MAX_FALLBACK]]
            if len(active) > MAX_FALLBACK:
                res["candidates_total"] = len(active)
        notes.append(
            f"Không việc nào có tên khớp “{a.query}”."
            + (" candidates là các việc chưa xong trong phạm vi: chỉ dùng id khi rõ là đúng việc người dùng nói; " if active else " ")
            + "không chắc thì hỏi lại. Không tự tạo việc thay thế."
        )
    elif a.query and len(out) > 1:
        notes.append("Nhiều ứng viên: chọn việc khớp đúng ý người dùng; không chắc thì hỏi lại.")
    if grouped:
        notes.append(SAME_TITLE_NOTE)
    if a.query and not series and not out and a.status in ("all", "scheduled") and _active_series(ctx, a, None):
        # gọi cả nhóm ("lịch dạy") mà tên chuỗi là mã lớp: chỉ dặn, không đổ cả danh sách chuỗi vào mọi lượt tìm hụt
        notes.append("Nếu người dùng nói về cả một nhóm lịch lặp, gọi get_tasks(series_only=true) để xem mọi chuỗi.")
    if notes:
        res["note"] = " ".join(notes)
    return res


SAME_TITLE_NOTE = (
    "Việc cùng same_title_group trùng tên nhau: chọn đúng việc người dùng nói tới (ngày, giờ, thời lượng, nhãn, hạn); "
    "câu không chỉ ra việc nào thì hỏi lại, kèm ngày giờ từng việc."
)


def _mark_same_title(ctx: Ctx, tasks: list[Task], rows: list[dict[str, Any]]) -> bool:
    """Gắn same_title_group cho ứng viên có việc cùng tên khác ngày giờ, thời lượng hay nhãn."""
    groups: dict[str, str] = {}
    for t, row in zip(tasks, rows, strict=False):
        if t.status != "done" and distinct_peers(ctx, t):
            row["same_title_group"] = groups.setdefault(norm(t.title), f"g{len(groups) + 1}")
    return bool(groups)


def _series_view(ctx: Ctx, s: TaskSeries) -> dict[str, Any]:
    days, every, month_day = series_rule(s)
    v: dict[str, Any] = {
        "series_id": s.id,
        "title": s.title,
        "label": ctx.label_name(s.label_id),
        "weekdays": days,
        "days": describe_repeat(days, every, month_day),
        "duration": s.duration,
        "first_date": s.first_date,
        "until": s.until,
    }
    if every > 1:
        v["every_weeks"] = every
    if month_day:
        v["monthly"] = True
        v["month_day"] = month_day
        del v["weekdays"]  # chuỗi hằng tháng không theo thứ
    if s.start is not None:
        v["start"] = fmt_clock(s.start)
    if s.remind_before is not None:
        v["remind_before"] = s.remind_before
    return v


def get_calendar(ctx: Ctx, a: GetCalendarArgs) -> dict[str, Any]:
    try:
        d0, d1 = date.fromisoformat(a.date_from), date.fromisoformat(a.date_to)
    except ValueError:
        return tool_error("INVALID_ARGUMENT", "Ngày không hợp lệ, dùng YYYY-MM-DD.")
    if d1 < d0 or (d1 - d0).days > 13:
        return tool_error("INVALID_ARGUMENT", "Khoảng ngày phải từ 1 đến 14 ngày.")
    days = []
    for i in range((d1 - d0).days + 1):
        iso = (d0 + timedelta(days=i)).isoformat()
        evs = day_events(ctx, iso)
        external = calendar_busy(ctx, iso)
        open_evs = [e for e in evs if not e.done]
        days.append(
            {
                "date": iso,
                "day": day_label(iso, ctx.today),
                # phút bận của việc chưa xong cộng giờ bận Google không trùng với chúng
                "busy_minutes": sum(e.duration for e in open_evs) + external_minutes(ctx, iso, open_evs),
                "blocks": [
                    {"id": e.id, "title": e.title, "start": fmt_clock(e.start), "end": fmt_clock(e.start + e.duration), "done": e.done}
                    for e in evs
                ],
                **(
                    {"external_busy": [{"start": fmt_clock(e.start), "end": fmt_clock(e.start + e.duration)} for e in external]}
                    if external
                    else {}
                ),
            }
        )
    return {"days": days}


def find_free_slots_tool(ctx: Ctx, a: FindFreeSlotsArgs) -> dict[str, Any]:
    try:
        d = date.fromisoformat(a.date)
    except ValueError:
        return tool_error("INVALID_ARGUMENT", "Ngày không hợp lệ, dùng YYYY-MM-DD.")
    if d < ctx.today:
        return tool_error("INVALID_ARGUMENT", "Ngày đã qua.")
    earliest, latest = a.earliest, a.latest
    if a.period:
        lower, upper = PERIODS[a.period]
        earliest = max(lower, earliest) if earliest is not None else lower
        latest = min(upper, latest) if latest is not None else upper
    frm = max(earliest_today(ctx, a.date), earliest if earliest is not None else GRID_START)
    to = GRID_END if latest is None else min(GRID_END, latest)
    off = memory.day_off(ctx.snap.memories, a.date, a.label_id)
    rules_used = sorted({m.text for _, _, m in memory.blocks(ctx.snap.memories, a.date, a.label_id)})
    load = day_load(ctx, a.date)
    busy = search_busy(ctx, a.date, label_id=a.label_id)
    if off:
        # Ngày nghỉ đã nhớ: chính người dùng chọn ngày này thì vẫn đề xuất được (cờ breaks_rule), nên vẫn trả giờ trống
        # (bỏ khối của luật ngày nghỉ) kèm ghi chú; Trợ lý tự chọn ngày thì phải chọn ngày khác.
        rules = [
            Ev(f"rule:{m.id}", m.text, a.date, s, e - s, False)
            for s, e, m in memory.blocks(ctx.snap.memories, a.date, a.label_id)
            if m.id != off.id
        ]
        busy = sorted(busy_events(ctx, a.date) + calendar_busy(ctx, a.date) + rules, key=lambda e: (e.start, -e.duration))
    slots = free_slots(busy, frm, to, min_len=a.duration)

    # Rank preferred hours without excluding starts that cross a preference boundary.
    def suggestions(gap: int, step: int) -> list[int]:
        bounds = [(frm, to)]
        if not a.period:
            preferred = memory.preferred_window(ctx.snap.memories, a.date, a.label_id)
            # An explicit early start ("từ 6h30") is the user's own daytime; a cutoff alone still ranks 8:00 first.
            day_from = frm if earliest is not None else DEFAULT_EARLIEST
            tiers = ([preferred] if preferred else []) + [(day_from, DAY_END), *FALLBACK_WINDOWS]
            bounds = [(max(frm, lo), min(to, hi)) for lo, hi in tiers]
        for lo, hi in bounds:
            found = []
            start = next_free_start(busy, lo, a.duration, to=hi, gap=gap)
            while start is not None and len(found) < 6:
                found.append(start)
                start = next_free_start(busy, start + step, a.duration, to=hi, gap=gap)
            if found:
                return found
        return []

    full = load + a.duration > HARD_DAY_CAP
    starts = [] if full else suggestions(0, 60)
    spaced = [] if full else suggestions(15, max(90, a.duration + 30))
    note = None if starts else ("Không có giờ bắt đầu khớp lưới 5 phút." if slots else "Không còn chỗ trống đủ dài.")
    if full:
        note = f"Ngày này đã bận gần {HARD_DAY_CAP // 60} giờ, không nên xếp thêm."
    if off:
        note = (
            f"Ngày nghỉ theo điều đã nhớ (“{off.text}”). Chỉ dùng các giờ này khi CHÍNH người dùng chọn ngày này "
            "(đề xuất sẽ có cờ breaks_rule, nói rõ); bạn tự chọn ngày thì chọn ngày khác."
        )
    return (
        {
            "date": a.date,
            "day": day_label(a.date, ctx.today),
            "free_slots": [{"from": fmt_clock(x), "to": fmt_clock(y), "minutes": y - x} for x, y in slots],
            "suggested_starts": [fmt_clock(x) for x in starts],
            "spaced_starts": [fmt_clock(x) for x in spaced],
            "note": note,
        }
        | ({"memory_rules_applied": rules_used} if rules_used else {})
        | ({"day_off": off.text} if off else {})
    )


def get_day_brief(ctx: Ctx, a: GetDayBriefArgs) -> dict[str, Any]:
    """Gom lịch, xung đột giờ, hạn chót, quá hạn, thói quen và khoảng trống của 1 ngày trong 1 lần gọi."""
    try:
        d = date.fromisoformat(a.date)
    except ValueError:
        return tool_error("INVALID_ARGUMENT", "Ngày không hợp lệ, dùng YYYY-MM-DD.")
    on_day = day_tasks(ctx, a.date)
    evs = events_of(on_day, a.date)
    task_map = {t.id: t for t in on_day}
    blocks = [
        {
            "id": e.id,
            "title": e.title,
            "label": ctx.label_name(task_map[e.id].label_id) if e.id in task_map else "",
            "start": fmt_clock(e.start),
            "end": fmt_clock(e.start + e.duration),
            "duration": e.duration,
            "done": e.done,
        }
        for e in evs
    ]
    conflicts: list[dict[str, str]] = []
    for i, ea in enumerate(evs):
        if ea.done:
            continue
        for eb in evs[i + 1 :]:
            if not eb.done and overlaps(ea.start, ea.duration, eb.start, eb.duration):
                conflicts.append({"a": ea.title, "b": eb.title, "at": fmt_clock(max(ea.start, eb.start))})
    external = calendar_busy(ctx, a.date)
    # việc chưa xong trùng giờ bận Google (như lý do "google" khi Xếp lại trong app): nên dời
    open_evs = [e for e in evs if not e.done]
    google_conflicts: list[dict[str, str]] = []
    for e in open_evs:
        hit = next((b for b in external if overlaps(b.start, b.duration, e.start, e.duration)), None)
        if hit:
            google_conflicts.append(
                {
                    "id": e.id,
                    "title": e.title,
                    "start": fmt_clock(e.start),
                    "end": fmt_clock(e.start + e.duration),
                    "google_busy": f"{fmt_clock(hit.start)}–{fmt_clock(hit.start + hit.duration)}",
                }
            )
    busy_minutes = sum(e.duration for e in open_evs) + external_minutes(ctx, a.date, open_evs)
    due_on_day = [task_view(ctx, t) for t in ctx.snap.tasks if t.status != "done" and t.due == a.date]
    overdue_tasks = sorted(
        (t for t in ctx.snap.tasks if t.status != "done" and t.due and t.due < a.date),
        key=lambda x: x.due or "",
    )
    overdue = [task_view(ctx, t) for t in overdue_tasks[:10]]
    unscheduled_for_day = [task_view(ctx, t) for t in on_day if t.status != "done" and t.start is None]
    # việc của ngày đã qua mà chưa từng có giờ: app vẫn đếm trong "Chưa xếp giờ", nên brief từ hôm nay trở đi phải thấy
    # (không có mục này, trả lời "xếp việc còn trống" chỉ bằng get_day_brief sẽ báo nhầm là không còn việc nào)
    app_ids = app_unscheduled_ids(ctx)
    carried_tasks = (
        sorted(
            (
                t
                for t in ctx.snap.tasks
                if t.status == "scheduled" and t.date and t.date < ctx.snap.today and is_unscheduled(ctx, t, app_ids)
            ),
            key=lambda x: x.date or "",
        )
        if a.date >= ctx.snap.today
        else []
    )
    unscheduled_earlier = [task_view(ctx, t) for t in carried_tasks[:10]]
    habits = [{"id": h.id, "name": h.name, "at": h.at, "done_on_day": bool(h.log.get(a.date))} for h in ctx.snap.habits]
    frm = earliest_today(ctx, a.date)
    off = memory.day_off(ctx.snap.memories, a.date)
    rules_used = sorted({m.text for _, _, m in memory.blocks(ctx.snap.memories, a.date)})
    if off or d < ctx.today:
        slots: list[dict[str, Any]] = []
    else:
        slots = [
            {"from": fmt_clock(x), "to": fmt_clock(y), "from_min": x, "minutes": y - x}
            for x, y in free_slots(search_busy(ctx, a.date), frm, GRID_END)
            if y - x >= 30
        ]
    out: dict[str, Any] = {
        "date": a.date,
        "day": day_label(a.date, ctx.today),
        "weekday": WEEKDAY_LONG[d.weekday()],
        "blocks": blocks,
        "busy_minutes": busy_minutes,
        # cùng thước đo với trần HARD_DAY_CAP của check_slot: tính cả việc đã xong và giờ bận Google
        "remaining_capacity_minutes": max(0, HARD_DAY_CAP - day_load(ctx, a.date)),
        "conflicts": conflicts,
        "due_on_day": due_on_day,
        "overdue": overdue,
        "unscheduled_for_day": unscheduled_for_day,
        "unscheduled_earlier": unscheduled_earlier,
        "habits": habits,
        "free_slots": slots,
        # đúng số app hiện ở Hộp việc: việc chưa có ngày + việc có ngày mà chưa có giờ
        "unscheduled_count": sum(1 for t in ctx.snap.tasks if is_unscheduled(ctx, t, app_ids)),
    }
    if external:
        out["external_busy"] = [{"start": fmt_clock(e.start), "end": fmt_clock(e.start + e.duration)} for e in external]
    if google_conflicts:
        out["google_conflicts"] = google_conflicts
        out["google_note"] = "Các việc này trùng giờ bận Google Calendar: báo người dùng và gợi ý dời (propose_schedule)."
    if off:
        out["day_off"] = off.text
    if rules_used:
        out["memory_rules_applied"] = rules_used
    return out


def golden_window(ctx: Ctx) -> tuple[int, int] | None:
    """Giờ vàng: khung 2 giờ tập trung tốt nhất trong 6:00–22:00 của 30 ngày qua; None nếu chưa đủ 2 giờ tập trung.
    Một định nghĩa duy nhất cho get_focus_stats, get_week_load và propose_week_plan."""
    start = ctx.today - timedelta(days=29)
    per_hour = [0] * 24
    for f in ctx.snap.focus:
        if start <= date.fromisoformat(f.date) <= ctx.today:
            for m in range(f.start, min(f.start + f.minutes, 1440)):
                per_hour[m // 60] += 1
    if sum(per_hour[6:22]) < 120:
        return None
    best_h = max(range(6, 21), key=lambda h: per_hour[h] + per_hour[h + 1])
    return (best_h * 60, (best_h + 2) * 60)


def golden_label(ctx: Ctx) -> str | None:
    gw = golden_window(ctx)
    return f"{fmt_clock(gw[0])}–{fmt_clock(gw[1])}" if gw else None


def get_focus_stats(ctx: Ctx, a: StatsArgs) -> dict[str, Any]:
    start = ctx.today - timedelta(days=a.days - 1)
    per_day: dict[str, int] = defaultdict(int)
    per_label: dict[str, int] = defaultdict(int)
    per_hour = [0] * 24
    for f in ctx.snap.focus:
        d = date.fromisoformat(f.date)
        if not (start <= d <= ctx.today):
            continue
        per_day[f.date] += f.minutes
        per_label[ctx.label_name(f.label_id)] += f.minutes
        for m in range(f.start, min(f.start + f.minutes, 1440)):
            per_hour[m // 60] += 1
    total = sum(per_day.values())
    goal = ctx.snap.settings.focus_goal_minutes
    peak = max(range(24), key=lambda h: per_hour[h]) if total else None
    return {
        "days": a.days,
        "total_minutes": total,
        "avg_minutes_per_day": round(total / a.days),
        "goal_minutes_per_day": goal,
        "days_hit_goal": sum(1 for v in per_day.values() if v >= goal),
        "by_day": [
            {"date": (start + timedelta(days=i)).isoformat(), "minutes": per_day.get((start + timedelta(days=i)).isoformat(), 0)}
            for i in range(a.days)
        ],
        "by_label": dict(sorted(per_label.items(), key=lambda kv: -kv[1])),
        "best_hour": f"{peak}:00–{peak + 1}:00" if peak is not None else None,
        "golden_hours": golden_label(ctx),
    }


def _habit_done_days(h: Habit, today: date) -> set[date]:
    out: set[date] = set()
    for k, v in h.log.items():
        if not v:
            continue
        try:
            d = date.fromisoformat(k)
        except ValueError:
            continue
        if d <= today:
            out.add(d)
    return out


def _habit_streak(done: set[date], per_week: int, today: date) -> int:
    """Chuỗi ngày như app (src/lib/habits.ts streak): mỗi tuần thứ hai–chủ nhật được nghỉ 7 - per_week ngày;
    ngày nghỉ giữa hai ngày đã làm được tính, hôm nay chưa tick thì chưa đứt chuỗi."""
    if not done:
        return 0
    first, allow = min(done), 7 - per_week
    n = pend = used = 0
    seen = False
    wk: date | None = None
    d = today
    while d >= first:
        monday = d - timedelta(days=d.weekday())
        if monday != wk:
            wk, used = monday, 0
        if d in done:
            if seen:
                n += pend
            n, pend, seen = n + 1, 0, True
        elif d != today:
            used += 1
            if used > allow:
                break
            if seen:
                pend += 1
        d -= timedelta(days=1)
    return n


def get_habits(ctx: Ctx, _: EmptyArgs) -> dict[str, Any]:
    """Số liệu cùng cách tính với trang Thói quen của app: tuần tính từ thứ hai, chuỗi cho phép ngày nghỉ, tỉ lệ 30 ngày."""
    today = ctx.today
    monday = today - timedelta(days=today.weekday())
    app = {v.id: v for v in ctx.snap.views.habits} if ctx.snap.views else {}
    out = []
    for h in ctx.snap.habits:
        v = app.get(h.id)
        if v:  # đúng số app đang hiện
            last7 = sum(1 for i in range(7) if h.log.get((today - timedelta(days=i)).isoformat()))
            days_left = 6 - today.weekday() + (0 if v.done_today else 1)
            out.append(
                {
                    "id": h.id,
                    "name": h.name,
                    "per_week": v.per_week,
                    "done_today": v.done_today,
                    "this_week": v.this_week,
                    "rest_days_left_this_week": v.rest_left,
                    "streak_days": v.streak,
                    "rate_30_days_pct": v.rate30,
                    "last_7_days": last7,
                    "slipping": v.this_week + days_left < v.per_week,
                }
            )
            continue
        per = min(7, max(1, h.per_week))
        done = _habit_done_days(h, today)
        week = sum(1 for d in done if d >= monday)
        first = min(done) if done else None
        # như restLeft của app: ngày chưa làm từ thứ hai (hoặc lần làm đầu tiên) tới trước hôm nay
        frm_week = max(monday, first) if first else today
        missed_before_today = sum(1 for i in range((today - frm_week).days) if frm_week + timedelta(days=i) not in done)
        rate = 0
        if first:
            frm = max(first, today - timedelta(days=29))
            span = (today - frm).days + 1
            rate = min(100, round(100 * sum(1 for d in done if d >= frm) / (span * per / 7)))
        days_left = 6 - today.weekday() + (0 if today in done else 1)  # hôm nay chưa làm thì vẫn còn tính
        out.append(
            {
                "id": h.id,
                "name": h.name,
                "per_week": per,
                "done_today": today in done,
                "this_week": week,
                "rest_days_left_this_week": max(0, 7 - per - missed_before_today),
                "streak_days": _habit_streak(done, per, today),
                "rate_30_days_pct": rate,
                "last_7_days": sum(1 for d in done if d > today - timedelta(days=7)),
                # tuần này không còn đủ ngày để đạt mục tiêu buổi
                "slipping": week + days_left < per,
            }
        )
    return {"habits": out, "note": "this_week tính từ thứ hai như app; streak_days cho phép nghỉ 7 - per_week ngày mỗi tuần."}


def get_goals(ctx: Ctx, _: EmptyArgs) -> dict[str, Any]:
    """Cùng cách tính với trang Mục tiêu (src/lib/goals.ts): tính trung thực trên việc thật,
    chặng hiện tại là chặng đầu chưa xong, việc tiếp theo tìm từ chặng hiện tại."""
    tasks = {t.id: t for t in ctx.snap.tasks}

    def done(gt: GoalTask) -> bool:
        linked = tasks.get(gt.task_id) if gt.task_id else None
        return linked.status == "done" if linked else gt.done

    app = {v.id: v for v in ctx.snap.views.goals} if ctx.snap.views else {}
    out = []
    for g in ctx.snap.goals:
        v = app.get(g.id)
        if v:  # đúng số app đang hiện
            row_app: dict[str, Any] = {
                "id": g.id,
                "title": g.title,
                "due": g.due,
                "done": bool(g.done),
                "progress_pct": v.progress_pct,
                "tasks_done": v.tasks_done,
                "tasks_total": v.tasks_total,
                "stages_done": v.stages_done,
                "stages_total": v.stages_total,
                "empty_stages": v.empty_stages,
                "next_task": v.next_task,
            }
            if v.current_stage and 0 < v.current_stage <= len(g.milestones):
                row_app["current_stage"] = f"{v.current_stage}/{v.stages_total} · {g.milestones[v.current_stage - 1].title}"
            if v.pace:
                row_app["pace"] = v.pace
            out.append(row_app)
            continue
        reals = [[gt for gt in m.tasks if not gt.suggested] for m in g.milestones]
        total = sum(len(r) for r in reals)
        got = sum(1 for r in reals for gt in r if done(gt))
        stage_done = [bool(r) and all(done(gt) for gt in r) for r in reals]
        cur = next((i for i, ok in enumerate(stage_done) if not ok), len(reals))
        nxt = None
        if not g.done:
            nxt = next((gt.title for r in reals[cur:] for gt in r if not done(gt)), None)
        row: dict[str, Any] = {
            "id": g.id,
            "title": g.title,
            "due": g.due,
            "done": bool(g.done),
            "progress_pct": round(100 * got / total) if total else 0,
            "tasks_done": got,
            "tasks_total": sum(len(r) for r in reals),
            "stages_done": sum(stage_done),
            "stages_total": len(reals),
            "empty_stages": sum(1 for r in reals if not r),
            "next_task": nxt,
        }
        if g.milestones and not g.done and cur < len(reals):
            row["current_stage"] = f"{cur + 1}/{len(reals)} · {g.milestones[cur].title}"
        out.append(row)
    return {"goals": out}


def resolve_when_tool(ctx: Ctx, a: ResolveWhenArgs) -> dict[str, Any]:
    out: dict[str, Any] = {}
    notes: list[str] = []
    try:
        if a.span:
            first = None
            if a.span == "days" and (a.days_ahead is not None or a.date or a.weekday is not None or a.day_of_month):
                first = _day_from(ctx, a).day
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
                raise WhenError("Giờ bắt đầu 24:00 là nửa đêm, ngoài lưới Lịch (0:00–24:00). Nói rõ với người dùng.")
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
    if not out:
        return tool_error("INVALID_ARGUMENT", "Chưa có gì để tính: điền ngày (weekday, days_ahead, day_of_month, date), span, hoặc giờ.")
    if notes:
        out["notes"] = notes
    return out


def _day_from(ctx: Ctx, a: ResolveWhenArgs):  # noqa: ANN202
    return resolve_day(
        ctx.today,
        iso=a.date,
        weekday=a.weekday,
        weeks_ahead=a.weeks_ahead if a.weekday is not None else None,
        days_ahead=a.days_ahead,
        day_of_month=a.day_of_month,
        month=a.month,
        month_offset=a.month_offset,
    )


def get_review(ctx: Ctx, a: ReviewArgs) -> dict[str, Any]:
    """Một lần gọi cho câu hỏi nhìn lại: tập trung, thói quen và mục tiêu."""
    return {
        "focus": get_focus_stats(ctx, StatsArgs(days=a.days)),
        **get_habits(ctx, EmptyArgs()),
        "goals": get_goals(ctx, EmptyArgs())["goals"],
    }
