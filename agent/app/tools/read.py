"""Công cụ đọc lịch: tìm việc, xem lịch, tìm giờ trống, tóm tắt một ngày."""

from __future__ import annotations

from datetime import date, timedelta
from typing import Any, Literal

from pydantic import BaseModel, Field

from .. import memory
from ..defaults import DEFAULT_EARLIEST, HARD_DAY_CAP
from ..recurrence import rule_text, series_rule
from ..scheduling import (
    DAY_END,
    EARLY_MORNING,
    FALLBACK_WINDOWS,
    GRID_END,
    GRID_START,
    Ev,
    events_of,
    fmt_clock,
    free_slots,
    next_free_start,
    overlaps,
)
from ..schemas import Task, TaskSeries
from ..timeparse import (
    PERIODS,
    WEEKDAY_LONG,
    Period,
)
from .base import CLOCK_DESC, DURATION_DESC, MAX_FALLBACK, MAX_LIST, PERIOD_FIELD_DESC, Clock, Ctx, Duration, norm, tool_error
from .common import (
    busy_events,
    busy_total,
    candidate_row,
    day_events,
    day_label,
    day_load,
    day_tasks,
    earliest_today,
    extra_busy,
    off_hours,
    passed_period_note,
    search_busy,
    task_view,
)
from .selection import distinct_peers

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
    """Lịch theo ngày (tối đa 14 ngày), gồm buổi lặp. Tổng quan một ngày dùng get_day_brief, tải tuần dùng get_week_load."""

    date_from: str = Field(description="YYYY-MM-DD")
    date_to: str = Field(description="YYYY-MM-DD, cách date_from tối đa 13 ngày")


MAX_SLOT_DAYS = 14


class FindFreeSlotsArgs(BaseModel):
    """Tìm giờ trống trong một ngày, hoặc mọi ngày từ date tới date_to trong một lần gọi; đã né việc, luật đã nhớ, đề xuất
    của lượt này và thẻ cũ chưa duyệt. Dùng cho việc mới hoặc khi người dùng hỏi giờ rảnh; xếp việc có sẵn mà Trợ lý tự chọn giờ thì dùng
    propose_week_plan."""

    label_id: str | None = Field(None, description="nhãn của việc cần xếp: luật đã nhớ theo nhãn được áp")
    date: str = Field(description="YYYY-MM-DD")
    date_to: str | None = Field(
        None, description=f"ngày cuối YYYY-MM-DD khi xem nhiều ngày, tối đa {MAX_SLOT_DAYS} ngày; duration khi đó là của việc ngắn nhất"
    )
    duration: Duration = Field(description=DURATION_DESC)
    period: Period | None = Field(None, description=PERIOD_FIELD_DESC)
    earliest: Clock | None = Field(None, description=f"{CLOCK_DESC}; sớm nhất {fmt_clock(GRID_START)}")
    latest: Clock | None = Field(None, description="giờ kết thúc muộn nhất 'HH:MM'; mặc định 24:00")


class GetDayBriefArgs(BaseModel):
    """Xem một ngày: lịch, trùng giờ, hạn chót, thói quen, khoảng trống."""

    date: str = Field(description="YYYY-MM-DD (ví dụ ngày mai hoặc hôm nay)")


# ------------------------------------------------------------------ công cụ đọc


# từ chức năng không dùng để xếp hạng khi tìm việc ("việc gọi mẹ" -> "goi", "me")
_QUERY_STOP = {"viec", "cai", "cua", "voi", "cho", "va", "la", "nhe", "nha", "di", "the", "ma", "o", "vao", "trong"}


def match_score(query: str, title: str) -> float:
    """Độ khớp từ của query trong tên việc (0..1): tỉ lệ từ của query có trong tên, cộng thêm khi cụm liền khớp nguyên.
    Chỉ so chữ đã bỏ dấu, không từ đồng nghĩa: mô hình đọc câu và truyền đúng chữ có trong tên việc."""
    query_words = norm(query).split()
    q = [w for w in query_words if w not in _QUERY_STOP] or query_words
    if not q:
        return 0.0
    words = norm(title).split()
    hit = sum(1 for w in q if w in words or (len(w) >= 3 and any(x.startswith(w) for x in words)))
    score = hit / len(q)
    if " ".join(q) in " ".join(words):
        score += 0.25
    return round(min(score, 1.25), 2)


MIN_MATCH = 0.5


# hai tên cùng nói một việc khi gần hết chữ của tên này có trong tên kia
SIMILAR_TITLE = 0.75
MAX_SIMILAR = 3


def similar_tasks(ctx: Ctx, title: str) -> list[Task]:
    """Vài việc chưa xong có tên gần giống việc định thêm, giống nhất đứng trước. Chỉ để đưa mô hình đối chiếu với câu người dùng."""
    gone = {op.args.get("task_id") for op in ctx.ops}
    scored = [
        (max(match_score(title, t.title), match_score(t.title, title)), t)
        for t in ctx.snap.tasks
        if t.status != "done" and not t.repeat_series_id and t.id not in gone and not (t.date and t.date < ctx.snap.today)
    ]
    near = sorted((x for x in scored if x[0] >= SIMILAR_TITLE), key=lambda x: -x[0])
    return [t for _, t in near[:MAX_SIMILAR]]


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


def _name_score(query: str, name: str) -> float:
    """Độ khớp của query với tên việc: cụm con liền (bỏ dấu) hoặc tỉ lệ từ khớp (match_score)."""
    key = norm(query)
    return 1.25 if key and f" {key} " in f" {norm(name)} " else match_score(query, name)


def _fallback_order(ctx: Ctx, t: Task) -> tuple[int, int, int]:
    """Danh sách thay thế: việc chưa xếp giờ trước, rồi việc sắp tới theo ngày giờ, Để sau, cuối cùng việc đã qua ngày."""
    day = date.fromisoformat(t.date).toordinal() if t.date else 0
    if t.status == "later":
        return 2, 0, 0
    if t.date and t.date < ctx.snap.today:
        return 3, -day, -(t.start or 0)  # việc cũ: gần hôm nay trước
    return (0 if t.start is None else 1), day, t.start or 0


def get_tasks(ctx: Ctx, a: GetTasksArgs) -> dict[str, Any]:
    """Lọc việc theo trạng thái, ngày, nhãn; có query thì xếp ứng viên theo độ khớp để mô hình chọn."""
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
        score = _name_score(a.query, t.title) if a.query else 1.0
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
        other = [t for t in ctx.snap.tasks if t not in scope and _name_score(a.query, t.title) >= MIN_MATCH]
        if other:
            res["matches_outside_filters"] = [candidate_row(ctx, t) for t in other[:MAX_LIST]]
            notes.append(
                f"Không có việc khớp “{a.query}” trong bộ lọc đã chọn (trạng thái, ngày, nhãn), nhưng có ngoài bộ lọc "
                "(matches_outside_filters, vd. việc trong Hộp việc hay Để sau): dùng id đó nếu đúng việc người dùng nói."
            )
    goals = [g for g in ctx.snap.goals if a.query and not g.done and _name_score(a.query, g.title) >= MIN_MATCH]
    if goals:
        # tên người dùng nói có thể là một mục tiêu (trang Mục tiêu), không phải việc: đưa ra để mô hình tự quyết
        res["goal_matches"] = [{"id": g.id, "title": g.title, "due": g.due} for g in goals[:MAX_LIST]]
        notes.append("Có mục tiêu khớp tên (goal_matches): người dùng hỏi về mục tiêu (hạn, tiến độ, chặng) thì gọi get_review.")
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
        "days": rule_text(days, every, month_day),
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
        extra = extra_busy(ctx, iso)
        open_evs = [e for e in evs if not e.done]
        days.append(
            {
                "date": iso,
                "day": day_label(iso, ctx.today),
                # phút bận của việc chưa xong cộng phần lịch bổ sung không trùng với chúng
                "busy_minutes": busy_total(ctx, iso, open_evs),
                "blocks": [
                    {"id": e.id, "title": e.title, "start": fmt_clock(e.start), "end": fmt_clock(e.start + e.duration), "done": e.done}
                    for e in evs
                ],
                **({"other_busy": [{"start": fmt_clock(e.start), "end": fmt_clock(e.start + e.duration)} for e in extra]} if extra else {}),
            }
        )
    return {"days": days}


def _free_slots_by_day(ctx: Ctx, a: FindFreeSlotsArgs) -> dict[str, Any]:
    """Khoảng trống của từng ngày trong khung thường (hay buổi, khung người dùng nói), để ghép nhiều việc mới một lần."""
    try:
        first, last = date.fromisoformat(a.date), date.fromisoformat(a.date_to or a.date)
    except ValueError:
        return tool_error("INVALID_ARGUMENT", "Ngày không hợp lệ, dùng YYYY-MM-DD.")
    if last < first or last < ctx.today:
        return tool_error("INVALID_ARGUMENT", "date_to phải từ date trở đi và chưa qua.")
    if (last - first).days >= MAX_SLOT_DAYS:
        return tool_error("INVALID_ARGUMENT", f"Tối đa {MAX_SLOT_DAYS} ngày mỗi lần gọi.")
    window = (
        {}
        if a.period
        else {
            "earliest": DEFAULT_EARLIEST if a.earliest is None else a.earliest,
            "latest": DAY_END if a.latest is None else a.latest,
        }
    )
    days = []
    for i in range((last - first).days + 1):
        d = (first + timedelta(days=i)).isoformat()
        if d < ctx.snap.today:
            continue
        found = find_free_slots_tool(ctx, a.model_copy(update={"date": d, "date_to": None, **window}))
        day = {"date": d, "day": found["day"], "free_slots": [f"{s['from']}–{s['to']}" for s in found["free_slots"]]}
        days.append(day | {k: found[k] for k in ("note", "memory_rules_applied", "day_off") if found.get(k)})
    return {"days": days}


def find_free_slots_tool(ctx: Ctx, a: FindFreeSlotsArgs) -> dict[str, Any]:
    """Giờ trống của một ngày, kèm vài giờ gợi ý theo giờ ưu tiên và giờ vàng. Có date_to thì trả khoảng trống từng ngày."""
    if a.date_to and a.date_to != a.date:
        return _free_slots_by_day(ctx, a)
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
    off = memory.day_off(ctx.search_memories, a.date, a.label_id)
    rules_used = sorted({m.text for _, _, m in memory.blocks(ctx.search_memories, a.date, a.label_id)})
    load = day_load(ctx, a.date)
    busy = search_busy(ctx, a.date, label_id=a.label_id)
    if off:
        # Ngày nghỉ đã nhớ: chính người dùng chọn ngày này thì vẫn đề xuất được (cờ breaks_rule), nên vẫn trả giờ trống
        # (bỏ khối của luật ngày nghỉ) kèm ghi chú; Trợ lý tự chọn ngày thì phải chọn ngày khác.
        rules = [
            Ev(f"rule:{m.id}", m.text, a.date, s, e - s, False)
            for s, e, m in memory.blocks(ctx.search_memories, a.date, a.label_id)
            if m.id != off.id
        ]
        busy = sorted(busy_events(ctx, a.date) + extra_busy(ctx, a.date) + rules, key=lambda e: (e.start, -e.duration))
    slots = free_slots(busy, frm, to, min_len=a.duration)

    # giờ ưu tiên chỉ để xếp hạng, không loại giờ bắt đầu nằm vắt qua ranh giới ưu tiên
    def suggestions(gap: int, step: int) -> list[int]:
        bounds = [(frm, to)]
        if not a.period:
            preferred = memory.preferred_window(ctx.memories, a.date, a.label_id)
            # An explicit early start ("từ 6h30") is the user's own daytime; a cutoff alone still ranks 8:00 first.
            day_from = frm if earliest is not None else DEFAULT_EARLIEST
            tiers = ([preferred] if preferred else []) + [(day_from, DAY_END), *FALLBACK_WINDOWS]
            if (earliest is not None and earliest < EARLY_MORNING) or (latest is not None and latest - a.duration < EARLY_MORNING):
                tiers.append((GRID_START, GRID_END))  # chính người dùng nói giờ khuya: chỉ khi đó mới gợi ý 0:00–6:00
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
    if starts and earliest is None and latest is None and frm + a.duration <= DAY_END and off_hours(starts[0], a.duration):
        note = "Khung thường của ngày này đã kín, chỉ còn giờ ngoài khung: nói rõ điều đó và gợi ý cả ngày khác."
    elif not starts and slots and slots[0][0] < EARLY_MORNING:
        note = "Chỉ còn trống trong khoảng 0:00–6:00 nên không gợi ý giờ nào: nói rõ ngày này đã kín, gợi ý ngày khác."
    if a.date == ctx.snap.today and a.period and PERIODS[a.period][1] <= ctx.snap.now_minutes:
        note = passed_period_note(ctx, PERIODS[a.period])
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
    extra = extra_busy(ctx, a.date)
    open_evs = [e for e in evs if not e.done]
    busy_minutes = busy_total(ctx, a.date, open_evs)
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
    off = memory.day_off(ctx.memories, a.date)
    rules_used = sorted({m.text for _, _, m in memory.blocks(ctx.memories, a.date)})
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
        # cùng thước đo với trần HARD_DAY_CAP của check_slot: tính cả việc đã xong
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
    if extra:
        out["other_busy"] = [{"start": fmt_clock(e.start), "end": fmt_clock(e.start + e.duration)} for e in extra]
    if off:
        out["day_off"] = off.text
    if rules_used:
        out["memory_rules_applied"] = rules_used
    return out
