"""Khả năng 4: xếp nhiều việc qua nhiều ngày, và sắp xếp lại khi lỡ kế hoạch.

Mọi phép tính (tải ngày, hạn chót, giờ vàng, giờ trống) bằng mã. Mô hình chỉ chọn việc nào, những ngày nào, ràng buộc gì.
"""

from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta
from typing import Any, NamedTuple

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
from ..timeparse import PERIODS, Period
from .base import MAX_OPS, TASK_ID_DESC, Clock, Ctx, tool_error
from .common import (
    OFF_HOURS_NOTE,
    busy_events,
    day_label,
    day_load,
    day_tasks,
    earliest_today,
    edited_task,
    extra_minutes,
    moved_ids,
    new_op,
    off_hours,
    search_busy,
    slot_flags,
)
from .read import app_unscheduled_ids, is_unscheduled
from .review import golden_label, golden_window
from .selection import peer_args, plan_group
from .tasks import draft_changes, is_timed, mergeable_draft, place_args, place_name

MAX_PLAN_DAYS = 14
DAY_MINUTES = 1440  # trần tải cao nhất người dùng có thể chọn: cả ngày
USER_DATE_REASONS = {"sau hạn chót", "ngày nghỉ theo điều đã nhớ"}
FULL_REASON = "các ngày đã đủ tải"
FULL_NOTE = (
    "Việc chưa xếp vì các ngày đã đủ tải (trần max_minutes_per_day): người dùng tự chọn ngày, muốn dồn hay xếp dày thì gọi "
    f"lại với max_minutes_per_day={DAY_MINUTES}; ngày bận quá {HARD_DAY_CAP // 60} giờ thì đề xuất mang cờ over_capacity. "
    "Vẫn không còn giờ trống thì nói rõ ngày đã kín và gợi ý ngày khác."
)
USER_DATE_NOTE = (
    "Việc chưa xếp vì sau hạn chót hay ngày nghỉ đã nhớ: chỉ khi chính người dùng gọi đích danh việc đó kèm ngày này thì "
    "find_free_slots rồi propose_schedule vào ngày họ nói (đề xuất mang cờ after_due / breaks_rule); xếp chung nhiều việc "
    "thì nói rõ việc nào chưa xếp và vì sao."
)
UNCHANGED_NOTE = (
    "Các việc này đang ở đúng giờ phù hợp nhất trong khoảng đã chọn nên KHÔNG có đề xuất: nói rõ là giữ nguyên giờ nào. Người dùng "
    "muốn một giờ khác thì find_free_slots rồi propose_schedule vào giờ khác giờ đang có."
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
    """Chỉ số tải từng ngày (không liệt kê việc): phút bận, phút trống trong 00:00–24:00, số khối,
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
    cho cả nhóm. Mã chọn giờ: việc gấp và hạn gần trước, không sau hạn chót hay vào ngày nghỉ đã nhớ, việc cần
    tập trung vào giờ vàng, cân tải giữa các ngày, không trùng giờ. Việc chưa có giờ được đề xuất xếp; việc đã có giờ (sắp xếp
    lại, việc lỡ) được đề xuất dời.
    Trả về việc đã xếp, việc chưa xếp được kèm lý do, và tải từng ngày. Người dùng nói rõ giờ thì dùng propose_schedule."""

    date_from: str = Field(description="ngày đầu, YYYY-MM-DD")
    date_to: str = Field(description="ngày cuối, YYYY-MM-DD (tối đa 14 ngày)")
    task_ids: list[str] | None = Field(
        None, description=f"việc cần xếp ({TASK_ID_DESC}); bỏ trống = mọi việc chưa có giờ trừ Để sau (việc Để sau chỉ khi được gọi tên)"
    )
    avoid_dates: list[str] = Field(default_factory=list, description="ngày không xếp gì, YYYY-MM-DD")
    period: Period | None = Field(None, description=PERIOD_DESC)
    late_minutes: int | None = Field(
        None, ge=0, le=720, description="người dùng đang trễ bao nhiêu phút: hôm nay chỉ xếp từ bây giờ + số phút này (mã tự cộng)"
    )
    max_minutes_per_day: int = Field(
        SOFT_DAY_CAP,
        ge=60,
        le=DAY_MINUTES,
        description=(
            f"trần phút bận mỗi ngày, mặc định {SOFT_DAY_CAP} khi bạn tự rải việc; người dùng tự chọn ngày, muốn dồn hay xếp dày "
            f"thì đặt tới {DAY_MINUTES}: ngày bận quá {HARD_DAY_CAP // 60} giờ thì đề xuất mang cờ over_capacity, không bị chặn"
        ),
    )
    use_golden: bool = Field(True, description="đặt việc cần tập trung vào giờ vàng nếu còn trống; false khi người dùng không cần giờ vàng")
    busy_today: tuple[Clock, Clock] | None = Field(
        None, description="Khoảng bận mới người dùng nêu rõ hôm nay, ['HH:MM' bắt đầu, 'HH:MM' kết thúc]; không ghi thêm việc lên lịch"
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
) -> list[_Placement]:
    """Chỗ đầu tiên hợp lệ ở từng ngày: không sau hạn chót, không ngày nghỉ hay giờ trái điều đã nhớ, không trùng giờ, không
    quá trần tải. Lý do ngày bị loại ghi vào reasons."""
    cands: list[_Placement] = []
    for day in days:
        if t.due and day > t.due:
            reasons.add("sau hạn chót")
            continue
        if memory.day_off(ctx.search_memories, day, t.label_id):
            reasons.add("ngày nghỉ theo điều đã nhớ")
            continue
        load = day_load(ctx, day, ignore_id=t.id)
        if load + t.duration > a.max_minutes_per_day:
            reasons.add(FULL_REASON)
            continue
        busy = search_busy(ctx, day, ignore_id=t.id, label_id=t.label_id)
        if day == ctx.snap.today and a.busy_today:
            start, end = a.busy_today
            busy.append(Ev("busy-today", "Bận theo yêu cầu", day, start, end - start, False))
        attempts = _window_attempts(busy, t, gw, fixed, spread)
        if not fixed:
            preferred = memory.preferred_window(ctx.memories, day, t.label_id)
            if preferred:
                attempts.insert(0, (*preferred, PLAN_GAP, False))
        for w0, w1, gap, in_golden in attempts:
            frm = max(w0, earliest_today(ctx, day))
            if day == ctx.snap.today and a.late_minutes:
                frm = max(frm, ctx.snap.now_minutes + a.late_minutes)
            end = min(w1, t.due_time) if day == t.due and t.due_time is not None else w1
            s = next_free_start(busy, frm, t.duration, to=end, gap=gap)
            if s is None or slot_flags(ctx, day, s, t.duration, t.id, dense_ok=a.max_minutes_per_day > HARD_DAY_CAP)[0]:
                continue
            if memory.violation(ctx.search_memories, day, s, t.duration, t.label_id) is None:
                cands.append(_Placement(day, s, load, in_golden, gap == 0))
                break
        else:
            reasons.add("không còn giờ trống phù hợp")
    return cands


# ------------------------------------------------------------------ công cụ


def get_week_load(ctx: Ctx, a: WeekLoadArgs) -> dict[str, Any]:
    """Phút bận và sức chứa còn lại của từng ngày."""
    try:
        d0 = date.fromisoformat(a.date_from)
    except ValueError:
        return tool_error("INVALID_ARGUMENT", "Ngày không hợp lệ, dùng YYYY-MM-DD.")
    out = []
    for i in range(a.days):
        day = (d0 + timedelta(days=i)).isoformat()
        busy = busy_events(ctx, day)
        # tổng phút bận cả ngày, việc chồng nhau chỉ tính một lần
        used = GRID_END - sum(e - s for s, e in free_slots(busy, GRID_START, GRID_END, min_len=1))
        # phần lịch bổ sung cả ngày, phần không trùng với các khối đã có
        extra = extra_minutes(ctx, day, busy, GRID_START, GRID_END)
        off = memory.day_off(ctx.memories, day)
        free = 0 if off else sum(e - s for s, e in free_slots(search_busy(ctx, day), GRID_START, GRID_END, min_len=1))
        out.append(
            {
                "date": day,
                "day": day_label(day, ctx.today),
                "busy_minutes": used + extra,
                "free_minutes": free,
                "restricted_minutes": GRID_END - used - extra - free,
                "blocks": len(busy),
            }
            | ({"other_busy_minutes": extra} if extra else {})
            | ({"day_off": True} if off else {})
        )
    return {"days": out, "golden_hours": golden_label(ctx)}


def get_missed(ctx: Ctx, a: MissedArgs) -> dict[str, Any]:
    """Việc đã xếp mà lỡ, lấy theo danh sách app đang hiện, cộng buổi lặp đã qua."""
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


def _untouched_today(ctx: Ctx, t: Task, busy: tuple[int, int]) -> bool:
    """Việc đã có giờ mà khoảng bận mới không làm lỡ: ở ngày khác, hay còn ở phía trước và không vướng khoảng đó.
    Việc hôm nay đã qua giờ thì vẫn xếp lại và cũng phải tránh khoảng bận này."""
    if (t.date or "") > ctx.snap.today:
        return True
    if (t.date, t.start + t.duration) < (ctx.snap.today, ctx.snap.now_minutes):
        return False
    return not overlaps(t.start, t.duration, busy[0], busy[1] - busy[0])


def propose_week_plan(ctx: Ctx, a: WeekPlanArgs) -> dict[str, Any]:
    """Xếp nhiều việc vào nhiều ngày: theo hạn chót, giờ vàng, trần tải và luật đã nhớ."""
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

    # việc vừa được sửa trong lượt (độ dài, hạn, nhãn): chọn giờ theo việc SAU khi sửa rồi gộp phần sửa vào đề xuất xếp / dời
    # việc được gọi đích danh mà đã có bản nháp xếp giờ: người dùng đổi ý ("để buổi tối"), bản mới thay bản cũ
    chosen = set(a.task_ids) if a.task_ids else None
    edits = {
        op.args["task_id"]: op
        for op in ctx.ops
        if (op.type == "update_task" and mergeable_draft(op) and ctx.snap.supports_place_edits)
        or (op.type in ("schedule", "move") and op.args["task_id"] in (chosen or ()))
    }
    taken = moved_ids(ctx) - edits.keys()
    errors: list[str] = []
    if a.task_ids:
        # Báo bận để dời các việc bị ảnh hưởng thì việc chưa có giờ không được chen vào lấy chỗ của chúng; chỉ gọi toàn việc
        # chưa có giờ ("hôm nay bận 16–18h, xếp giúp việc này") thì xếp, tránh khoảng bận.
        only_untimed = not any(t and is_timed(t) for t in map(ctx.task, a.task_ids))
        tasks: list[Task] = []
        for tid in dict.fromkeys(a.task_ids):
            t = ctx.task(tid)
            if not t:
                errors.append(ctx.missing_task(tid))
            elif t.status == "done":
                errors.append(f"“{t.title}” đã xong")
            elif tid in taken:
                which = next(op for op in ctx.ops if op.args.get("task_id") == tid)
                errors.append(f"“{t.title}” đã có đề xuất {which.id} ({which.preview}): đổi ý thì withdraw_pending rồi gọi lại")
            elif a.busy_today and not is_timed(t):
                if only_untimed:
                    tasks.append(t)
                else:
                    errors.append(f"“{t.title}” chưa có giờ nên không bị khoảng bận làm lỡ; người dùng muốn xếp cả việc này thì gọi riêng")
            elif a.busy_today and _untouched_today(ctx, t, a.busy_today):
                errors.append(f"“{t.title}” không trùng khoảng bận mới hôm nay nên giữ nguyên giờ")
            else:
                tasks.append(t)
    else:
        app_ids = app_unscheduled_ids(ctx)
        tasks = [t for t in ctx.snap.tasks if t.id not in taken and is_unscheduled(ctx, t, app_ids)]
    # Mô hình đã chọn các việc (cả nhóm như "xếp tất cả slide" thì truyền đủ id); mỗi dòng thẻ ghi ngày giờ gốc của việc.
    if not tasks:
        return tool_error("INVALID_ARGUMENT", "Không có việc nào để xếp." + (" " + "; ".join(errors) if errors else ""))

    after = {t.id: edited_task(t, draft_changes(edits.get(t.id))) for t in tasks}
    tasks = [after[t.id] for t in tasks]
    # Đang trễ: các việc đã có giờ được dời trước, việc chưa có giờ (kể cả việc gấp) chỉ lấy chỗ còn lại.
    tasks.sort(
        key=lambda t: (
            bool(a.late_minutes) and not is_timed(t),
            0 if t.urgent else 1,
            t.due or "9999-12-31",
            t.date or "",
            t.start or 0,
            -t.duration,
        )
    )
    fixed = PERIODS[a.period] if a.period else None
    gw = golden_window(ctx) if a.use_golden else None

    placed: list[dict[str, Any]] = []
    unplaced: list[dict[str, Any]] = []
    unchanged: list[dict[str, Any]] = []  # giờ tốt nhất tìm được chính là giờ đang có: không tạo đề xuất
    replaced: list[str] = []
    blockers: set[str] = set()  # mọi lý do khiến có việc chưa xếp được
    for t in tasks:
        draft = edits.get(t.id)
        if len(ctx.ops) >= MAX_OPS and not draft:
            unplaced.append({"id": t.id, "title": t.title, "reason": f"đạt giới hạn {MAX_OPS} đề xuất mỗi lượt, để lượt sau"})
            continue
        reasons: set[str] = set()
        cands = _find_slots(ctx, a, t, days, gw, fixed, len(tasks) > 1, reasons)
        if not cands:
            blockers |= reasons
            unplaced.append(
                {"id": t.id, "title": t.title, "reason": ", ".join(sorted(reasons)) or "không còn chỗ"}
                | ({"kept_draft": draft.id} if draft else {})
            )
            continue
        if a.busy_today or t.urgent:
            pick = cands[0]  # việc gấp: ngày sớm nhất còn chỗ
        elif t.due:
            # có hạn: ưu tiên giờ vàng (chừa khoảng thở trước), không có thì ngày sớm nhất có chỗ thoáng
            pick = min(cands, key=lambda c: (c.tight, not c.golden, c.day))
        else:
            pick = min(cands, key=lambda c: (c.tight, not c.golden, c.load, c.day))
        day, s, _, golden, _ = pick
        moving = is_timed(t)
        changes = draft_changes(draft)
        if moving and (day, s) == (t.date, t.start):
            if draft and not changes:  # bản nháp dời đi không còn cần: chỗ tốt nhất là chỗ đang có
                ctx.ops.remove(draft)
                replaced.append(draft.id)
                draft = None
            unchanged.append(
                {"id": t.id, "title": t.title, "date": day, "start": fmt_clock(s)} | ({"kept_draft": draft.id} if draft else {})
            )
            continue
        source = ctx.task(t.id) or t  # việc như app đang có; t là việc sau khi sửa
        if draft:
            ctx.ops.remove(draft)
            replaced.append(draft.id)
        args = place_args(ctx, source, day, s, changes)
        # group: kế hoạch chọn cả nhóm việc cùng tên; guard_ops phát lại kiểm tra chọn việc theo cờ này
        group = plan_group(ctx, source, chosen)
        args |= peer_args(ctx, source, group) | {"group": group}
        if odd := off_hours(s, t.duration):
            args["off_hours"] = odd  # chỉ còn giờ ngoài khung thường (thường vì hạn chót): thẻ để trống ô chọn
        if a.max_minutes_per_day > HARD_DAY_CAP:
            args["dense_ok"] = True  # người dùng muốn xếp dày: guard_ops coi quá tải là cờ, không bỏ đề xuất
            if (over := day_load(ctx, day, ignore_id=t.id) + t.duration) > HARD_DAY_CAP:
                args["over_capacity"] = over
        op = new_op(
            ctx,
            "move" if moving else "schedule",
            args,
            f"{'Dời' if moving else 'Xếp'} {place_name(ctx, source, changes, args.get('peer_ids'))} "
            f"{'sang' if moving else 'vào'} {day_label(day, ctx.today)} "
            f"{fmt_clock(s)}–{fmt_clock(s + t.duration)}",
            "medium" if moving else "low",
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
                **({"over_capacity": args["over_capacity"]} if "over_capacity" in args else {}),
            }
        )

    loads: dict[str, int] = defaultdict(int)
    for p in placed:
        loads[p["date"]] = day_load(ctx, p["date"])
    return {
        "placed": placed,
        "unplaced": unplaced,
        **({"unchanged": unchanged, "unchanged_note": UNCHANGED_NOTE} if unchanged else {}),
        **({"replaced": replaced} if replaced else {}),
        "day_load_minutes": dict(sorted(loads.items())),
        "notes": errors or None,
        **({"off_hours_note": OFF_HOURS_NOTE} if any("off_hours" in p for p in placed) else {}),
        **({"user_date_note": USER_DATE_NOTE} if USER_DATE_REASONS & blockers else {}),
        **({"full_note": FULL_NOTE} if a.max_minutes_per_day < DAY_MINUTES and FULL_REASON in blockers else {}),
    }
