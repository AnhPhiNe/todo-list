"""Khả năng 4: xếp nhiều việc qua nhiều ngày, và sắp xếp lại khi lỡ kế hoạch.

Mọi phép tính (tải ngày, hạn chót, giờ vàng, giờ trống) bằng mã. Mô hình chỉ chọn việc nào, những ngày nào, ràng buộc gì.
"""

from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta
from typing import Any, Literal, NamedTuple

from pydantic import BaseModel, Field

from .. import memory
from ..defaults import DAY_BANDS, DEFAULT_EARLIEST, HARD_DAY_CAP, PLAN_GAP, SOFT_DAY_CAP
from ..scheduling import (
    DAY_END,
    FALLBACK_WINDOWS,
    GRID_END,
    GRID_START,
    Ev,
    fmt_clock,
    free_slots,
    next_free_start,
    overlaps,
)
from ..schemas import Task
from ..timeparse import (
    PERIODS,
)
from .base import MAX_OPS, TASK_ID_DESC, Clock, Ctx, tool_error
from .common import (
    OFF_HOURS_NOTE,
    after_due_suffix,
    busy_events,
    check_slot,
    day_label,
    day_load,
    day_tasks,
    earliest_today,
    external_minutes,
    moved_ids,
    new_op,
    off_hours,
    search_busy,
)
from .read import app_unscheduled_ids, golden_label, golden_window, is_unscheduled
from .selection import peer_args, plan_group, task_detail

MAX_PLAN_DAYS = 14
USER_DATE_NOTE = (
    "Việc mang after_due hay breaks_rule nằm sau hạn chót hay vào ngày nghỉ đã nhớ vì người dùng chọn ngày đó: nói rõ cờ "
    "và gợi ý ngày khác nếu còn."
)
PERIOD_DESC = "chỉ xếp trong buổi này: " + ", ".join(f"{k} {fmt_clock(s)}–{fmt_clock(e)}" for k, (s, e) in PERIODS.items())


class _Placement(NamedTuple):
    day: str
    start: int
    load: int
    golden: bool
    tight: bool


def _band_load(busy: list[Ev], window: tuple[int, int]) -> int:
    start, end = window
    available = free_slots(busy, start, end, min_len=1)
    return end - start - sum(b - a for a, b in available)


def _window_attempts(
    busy: list[Ev],
    t: Task,
    gw: tuple[int, int] | None,
    fixed: tuple[int, int] | None,
    spread: bool,
) -> list[tuple[int, int, int, bool]]:
    """Danh sách (w0, w1, gap, in_golden): ưu tiên chừa 15 phút và rải đều sang buổi còn thoáng; lịch dày mới sát giờ."""
    if fixed:
        windows = [(fixed[0], fixed[1], False)]
    else:
        windows = [(gw[0], gw[1], True)] if gw and needs_focus(t) else []
        if spread and not t.urgent:
            windows.extend((start, end, False) for start, end in sorted(DAY_BANDS, key=lambda band: _band_load(busy, band)))
        windows.append((DEFAULT_EARLIEST, DAY_END, False))
    attempts = [(start, end, gap, golden) for gap in (PLAN_GAP, 0) for start, end, golden in windows]
    if not fixed:
        attempts.extend((lo, hi, 0, False) for lo, hi in FALLBACK_WINDOWS)
    return attempts


def needs_focus(t: Task) -> bool:
    """Việc đáng dành giờ vàng: việc từ 45 phút. Việc vặt ngắn không giành giờ vàng."""
    return t.duration >= 45


# ------------------------------------------------------------------ tham số


class WeekLoadArgs(BaseModel):
    """Chỉ số tải từng ngày (không liệt kê việc): phút bận (gồm giờ bận Google), phút trống trong 00:00–24:00, số khối,
    và giờ vàng. Dùng khi hỏi về cả tuần hoặc cần biết ngày nào thoáng trước khi xếp nhiều việc;
    muốn biết việc cụ thể thì dùng get_calendar, tổng quan một ngày thì dùng get_day_brief."""

    date_from: str = Field(description="YYYY-MM-DD")
    days: int = Field(7, ge=1, le=MAX_PLAN_DAYS, description="số ngày tính từ date_from")


class MissedArgs(BaseModel):
    """Việc lỡ kế hoạch trong `days` ngày gần nhất, kể cả hôm nay (như mục "bị lỡ" của app): việc (cả buổi lặp) có giờ đã qua
    mà chưa xong, và việc gắn ngày đã qua mà chưa từng có giờ (start = null, no_time = true). Không tính khối nhắc thói quen."""

    days: int = Field(7, ge=1, le=14, description="số ngày nhìn lại, kể cả hôm nay")


class WeekPlanArgs(BaseModel):
    """Xếp hay dời MỘT hoặc nhiều việc có sẵn khi Trợ lý tự chọn giờ (người dùng chỉ nói ngày, buổi, hoặc không nói), một lần gọi
    cho cả nhóm. Mã chọn giờ: việc gấp và hạn gần trước, không sau hạn chót hay vào ngày nghỉ (trừ user_dated_ids), việc cần
    tập trung vào giờ vàng, cân tải giữa các ngày, không trùng giờ. Việc chưa có giờ được đề xuất xếp; việc đã có giờ (sắp xếp
    lại, việc lỡ) được đề xuất dời.
    Trả về việc đã xếp, việc chưa xếp được kèm lý do, và tải từng ngày. Người dùng nói rõ giờ thì dùng propose_schedule."""

    date_from: str = Field(description="ngày đầu, YYYY-MM-DD")
    date_to: str = Field(description="ngày cuối, YYYY-MM-DD (tối đa 14 ngày)")
    task_ids: list[str] | None = Field(
        None, description=f"việc cần xếp ({TASK_ID_DESC}); bỏ trống = mọi việc chưa có giờ trừ Để sau (việc Để sau chỉ khi được gọi tên)"
    )
    avoid_dates: list[str] = Field(default_factory=list, description="ngày không xếp gì, YYYY-MM-DD")
    period: Literal["sang", "trua", "chieu", "toi", "dem"] | None = Field(None, description=PERIOD_DESC)
    late_minutes: int | None = Field(
        None, ge=0, le=720, description="người dùng đang trễ bao nhiêu phút: hôm nay chỉ xếp từ bây giờ + số phút này (mã tự cộng)"
    )
    max_minutes_per_day: int = Field(
        SOFT_DAY_CAP,
        ge=60,
        le=HARD_DAY_CAP,
        description=f"trần phút bận mỗi ngày (gồm giờ bận Google), mặc định {SOFT_DAY_CAP}; tới {HARD_DAY_CAP} khi người dùng muốn dày hơn",
    )
    use_golden: bool = Field(True, description="đặt việc cần tập trung vào giờ vàng nếu còn trống; false khi người dùng không cần giờ vàng")
    busy_today: tuple[Clock, Clock] | None = Field(
        None, description="Khoảng bận mới người dùng nêu rõ hôm nay, ['HH:MM' bắt đầu, 'HH:MM' kết thúc]; không ghi thêm việc lên lịch"
    )
    user_dated_ids: list[str] = Field(
        default_factory=list,
        description=(
            "id các việc người dùng gọi đích danh kèm ngày (vd. 'xếp X vào sáng mai'): không còn chỗ hợp lệ thì vẫn xếp việc đó "
            "trong ngày họ nói dù sau hạn chót hay vào ngày nghỉ đã nhớ, kèm cờ after_due / breaks_rule. "
            "Bỏ trống khi xếp chung (cả Hộp việc, 'các việc học') hay bạn tự chọn ngày"
        ),
    )


def _find_slots(
    ctx: Ctx,
    a: WeekPlanArgs,
    t: Task,
    days: list[str],
    gw: tuple[int, int] | None,
    fixed: tuple[int, int] | None,
    spread: bool,
    reasons: set[str],
    *,
    relax: bool,
) -> list[_Placement]:
    """Chỗ đầu tiên hợp lệ ở từng ngày. relax (người dùng tự chọn ngày, lượt đầu không còn chỗ): bỏ qua hạn chót và ngày nghỉ
    đã nhớ; luật giờ, trùng giờ và trần tải vẫn giữ. Lý do ngày bị loại ghi vào reasons."""
    cands: list[_Placement] = []
    for day in days:
        off = memory.day_off(ctx.snap.memories, day, t.label_id)
        if not relax:
            if t.due and day > t.due:
                reasons.add("sau hạn chót")
                continue
            if off:
                reasons.add("ngày nghỉ theo điều đã nhớ")
                continue
        load = day_load(ctx, day, ignore_id=t.id)
        if load + t.duration > a.max_minutes_per_day:
            reasons.add("các ngày đã đủ tải")
            continue
        busy = search_busy(ctx, day, ignore_id=t.id, label_id=t.label_id)
        if off and relax:
            busy = [e for e in busy if e.id != f"rule:{off.id}"]
        if day == ctx.snap.today and a.busy_today:
            start, end = a.busy_today
            busy.append(Ev("busy-today", "Bận theo yêu cầu", day, start, end - start, False))
        attempts = _window_attempts(busy, t, gw, fixed, spread)
        if not fixed:
            preferred = memory.preferred_window(ctx.snap.memories, day, t.label_id)
            if preferred:
                attempts.insert(0, (*preferred, PLAN_GAP, False))
        for w0, w1, gap, in_golden in attempts:
            frm = max(w0, earliest_today(ctx, day))
            if day == ctx.snap.today and a.late_minutes:
                frm = max(frm, ctx.snap.now_minutes + a.late_minutes)
            end = min(w1, t.due_time) if day == t.due and t.due_time is not None else w1
            s = next_free_start(busy, frm, t.duration, to=end, gap=gap)
            if s is None or check_slot(ctx, day, s, t.duration, ignore_id=t.id) is not None:
                continue
            broken = memory.violation(ctx.snap.memories, day, s, t.duration, t.label_id)
            if broken is None or (relax and off is not None and broken.id == off.id):
                cands.append(_Placement(day, s, load, in_golden, gap == 0))
                break
        else:
            reasons.add("không còn giờ trống phù hợp")
    return cands


# ------------------------------------------------------------------ công cụ


def get_week_load(ctx: Ctx, a: WeekLoadArgs) -> dict[str, Any]:
    try:
        d0 = date.fromisoformat(a.date_from)
    except ValueError:
        return tool_error("INVALID_ARGUMENT", "Ngày không hợp lệ, dùng YYYY-MM-DD.")
    out = []
    for i in range(a.days):
        day = (d0 + timedelta(days=i)).isoformat()
        busy = busy_events(ctx, day)
        # Union of occupied intervals over the whole day, even for overlapping tasks.
        used = GRID_END - sum(e - s for s, e in free_slots(busy, GRID_START, GRID_END, min_len=1))
        # giờ bận Google cả ngày, phần không trùng với khối của Nhịp
        google = external_minutes(ctx, day, busy, GRID_START, GRID_END)
        off = memory.day_off(ctx.snap.memories, day)
        free = 0 if off else sum(e - s for s, e in free_slots(search_busy(ctx, day), GRID_START, GRID_END, min_len=1))
        out.append(
            {
                "date": day,
                "day": day_label(day, ctx.today),
                "busy_minutes": used + google,
                "free_minutes": free,
                "restricted_minutes": GRID_END - used - google - free,
                "blocks": len(busy),
            }
            | ({"google_busy_minutes": google} if google else {})
            | ({"day_off": True} if off else {})
        )
    return {"days": out, "golden_hours": golden_label(ctx)}


def get_missed(ctx: Ctx, a: MissedArgs) -> dict[str, Any]:
    out: list[dict[str, Any]] = []
    real_ids = {t.id for t in ctx.snap.tasks}  # buổi lặp ảo không giờ không nằm trong "Chưa xếp giờ" hay "bị lỡ" của app
    first_day = (ctx.today - timedelta(days=a.days - 1)).isoformat()
    app_missed = ctx.snap.views.missed if ctx.snap.views else []
    taken: set[str] = set()
    if app_missed:  # việc thật: đúng danh sách "bị lỡ" app đang hiện
        for m in app_missed:
            mt = ctx.task(m.id)
            if not mt or m.date < first_day:
                continue
            start = fmt_clock(mt.start) if mt.start is not None else None
            row = {"id": mt.id, "title": mt.title, "date": m.date, "start": start, "duration": mt.duration, "due": mt.due}
            out.append(row | ({} if start else {"no_time": True}))
            taken.add(mt.id)
    for i in range(a.days - 1, -1, -1):
        day = (ctx.today - timedelta(days=i)).isoformat()
        for t in day_tasks(ctx, day):  # gồm cả buổi lặp ảo, như lịch của app
            if t.id in taken:
                continue  # đã lấy theo app ở trên; phần dưới bổ sung buổi lặp ảo (app không gửi) và giữ đúng khi app cũ
            # như missedTasks của app: khối nhắc thói quen có biểu đồ riêng, không tính là lỡ
            if t.status != "scheduled" or t.habit_id:
                continue
            if t.start is None:
                if day < ctx.snap.today and t.id in real_ids:  # ngày đã qua mà chưa từng xếp giờ
                    out.append(
                        {"id": t.id, "title": t.title, "date": day, "start": None, "no_time": True, "duration": t.duration, "due": t.due}
                    )
                continue
            if day < ctx.snap.today or t.start + t.duration <= ctx.snap.now_minutes:
                item = {"id": t.id, "title": t.title, "date": day, "start": fmt_clock(t.start), "duration": t.duration, "due": t.due}
                if t.repeat_series_id:
                    item["series_id"] = t.repeat_series_id
                out.append(item)
    out.sort(key=lambda x: (x["date"], x["start"] or ""))
    return {"count": len(out), "missed": out}


def propose_week_plan(ctx: Ctx, a: WeekPlanArgs) -> dict[str, Any]:
    if a.busy_today:
        start, end = a.busy_today
        if not 0 <= start < end <= 1440:
            return tool_error("INVALID_ARGUMENT", "Khoảng bận hôm nay phải có giờ đầu trước giờ cuối và nằm trong ngày.")
        if not a.task_ids:
            return tool_error("INVALID_ARGUMENT", "Chọn rõ các việc cần dời trong khoảng bận mới trước khi xếp.")
    try:
        d0, d1 = date.fromisoformat(a.date_from), date.fromisoformat(a.date_to)
    except ValueError:
        return tool_error("INVALID_ARGUMENT", "Ngày không hợp lệ, dùng YYYY-MM-DD.")
    if d1 < d0 or (d1 - d0).days >= MAX_PLAN_DAYS:
        return tool_error("INVALID_ARGUMENT", f"Khoảng ngày phải từ 1 đến {MAX_PLAN_DAYS} ngày.")
    days = [(d0 + timedelta(days=i)).isoformat() for i in range((d1 - d0).days + 1)]
    days = [d for d in days if d >= ctx.snap.today and d not in set(a.avoid_dates)]
    if not days:
        return tool_error("INVALID_ARGUMENT", "Không còn ngày nào để xếp (đã qua hoặc bị tránh hết).")

    taken = moved_ids(ctx)
    errors: list[str] = []
    chosen = set(a.task_ids) if a.task_ids else None
    if a.task_ids:
        tasks: list[Task] = []
        for tid in dict.fromkeys(a.task_ids):
            t = ctx.task(tid)
            if not t:
                errors.append(f"không có việc id {tid}")
            elif t.status == "done":
                errors.append(f"“{t.title}” đã xong")
            elif tid in taken:
                errors.append(f"“{t.title}” đã có đề xuất trong lượt này")
            elif a.busy_today and (
                t.status != "scheduled"
                or t.date != ctx.snap.today
                or t.start is None
                or not overlaps(t.start, t.duration, a.busy_today[0], a.busy_today[1] - a.busy_today[0])
            ):
                errors.append(f"“{t.title}” không trùng khoảng bận mới hôm nay")
            else:
                tasks.append(t)
    else:
        app_ids = app_unscheduled_ids(ctx)
        tasks = [t for t in ctx.snap.tasks if t.id not in taken and is_unscheduled(ctx, t, app_ids)]
    # Mô hình đã chọn các việc (cả nhóm như "xếp tất cả slide" thì truyền đủ id); mỗi dòng thẻ ghi ngày giờ gốc của việc.
    if not tasks:
        return tool_error("INVALID_ARGUMENT", "Không có việc nào để xếp." + (" " + "; ".join(errors) if errors else ""))

    tasks.sort(key=lambda t: (0 if t.urgent else 1, t.due or "9999-12-31", t.date or "", t.start or 0, -t.duration))
    fixed = PERIODS[a.period] if a.period else None
    gw = golden_window(ctx) if a.use_golden else None

    placed: list[dict[str, Any]] = []
    unplaced: list[dict[str, Any]] = []
    for t in tasks:
        if len(ctx.ops) >= MAX_OPS:
            unplaced.append({"id": t.id, "title": t.title, "reason": f"đạt giới hạn {MAX_OPS} đề xuất mỗi lượt, để lượt sau"})
            continue
        reasons: set[str] = set()
        cands = _find_slots(ctx, a, t, days, gw, fixed, len(tasks) > 1, reasons, relax=False)
        if not cands and t.id in a.user_dated_ids:
            # ngày người dùng nói là lựa chọn của họ: nới hạn chót và ngày nghỉ (luật giờ vẫn giữ), đề xuất mang cờ
            cands = _find_slots(ctx, a, t, days, gw, fixed, len(tasks) > 1, set(), relax=True)
        if not cands:
            unplaced.append({"id": t.id, "title": t.title, "reason": ", ".join(sorted(reasons)) or "không còn chỗ"})
            continue
        if a.busy_today or t.urgent:
            pick = cands[0]  # việc gấp: ngày sớm nhất còn chỗ
        elif t.due:
            # có hạn: ưu tiên giờ vàng (chừa khoảng thở trước), không có thì ngày sớm nhất có chỗ thoáng
            pick = min(cands, key=lambda c: (c.tight, not c.golden, c.day))
        else:
            pick = min(cands, key=lambda c: (c.tight, not c.golden, c.load, c.day))
        day, s, _, golden, _ = pick
        moving = t.status == "scheduled" and t.start is not None
        args = {"task_id": t.id, "title": t.title, "date": day, "start": s, "duration": t.duration}
        if moving:
            args |= {"original_date": t.date, "original_start": t.start}  # điều kiện tiên quyết như khi dời một việc
        elif t.date:
            args["original_date"] = t.date  # như propose_schedule: chỉ để thẻ ghi ngày việc đang nằm
        if t.repeat_series_id and t.repeat_on:
            # như khi dời một việc: app cần hai trường này để tạo bản ghi riêng cho buổi lặp trước khi dời
            args |= {"source_series_id": t.repeat_series_id, "source_date": t.repeat_on}
        # group: kế hoạch chọn cả nhóm việc cùng tên; guard_ops phát lại kiểm tra chọn việc theo cờ này
        group = plan_group(ctx, t, chosen)
        args |= peer_args(ctx, t, group=group) | {"group": group}
        if odd := off_hours(s, t.duration):
            args["off_hours"] = odd  # chỉ còn giờ ngoài khung thường (thường vì hạn chót): thẻ để trống ô chọn
        late = after_due_suffix(t, day, s)
        if late:
            args["after_due"] = t.due  # sau hạn chót: thẻ để trống ô chọn (guard_ops tính lại cờ này)
        broken = memory.violation(ctx.snap.memories, day, s, t.duration, t.label_id)
        if broken:
            args["breaks_rule"] = broken.text  # chỉ khi người dùng tự chọn ngày nghỉ đã nhớ (guard_ops tính lại cờ này)
        op = new_op(
            ctx,
            "move" if moving else "schedule",
            args,
            f"{'Dời' if moving else 'Xếp'} “{t.title}”{task_detail(ctx, t, args.get('peer_ids'))} "
            f"{'sang' if moving else 'vào'} {day_label(day, ctx.today)} "
            f"{fmt_clock(s)}–{fmt_clock(s + t.duration)}{late}",
            "medium" if moving or late or broken else "low",
        )
        placed.append(
            {
                "op_id": op.id,
                "id": t.id,
                "title": t.title,
                "date": day,
                "start": fmt_clock(s),
                "end": fmt_clock(s + t.duration),
                "golden": golden,
                **({"off_hours": args["off_hours"]} if "off_hours" in args else {}),
                **({"after_due": t.due} if late else {}),
                **({"breaks_rule": broken.text} if broken else {}),
            }
        )

    loads: dict[str, int] = defaultdict(int)
    for p in placed:
        loads[p["date"]] = day_load(ctx, p["date"])
    return {
        "placed": placed,
        "unplaced": unplaced,
        "day_load_minutes": dict(sorted(loads.items())),
        "notes": errors or None,
        **({"off_hours_note": OFF_HOURS_NOTE} if any("off_hours" in p for p in placed) else {}),
        **({"user_date_note": USER_DATE_NOTE} if any("after_due" in p or "breaks_rule" in p for p in placed) else {}),
    }
