"""Khả năng 4: xếp nhiều việc qua nhiều ngày, và sắp xếp lại khi lỡ kế hoạch.

Mọi phép tính (tải ngày, hạn chót, giờ vàng, giờ trống) bằng mã. Mô hình chỉ chọn việc nào, những ngày nào, ràng buộc gì.
"""

from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta
from typing import Any, Literal

from pydantic import BaseModel, Field

from . import memory
from .scheduling import DAY_END, fmt_clock, free_slots, next_free_start
from .schemas import Task
from .timeparse import PERIODS
from .tools import (
    DEFAULT_EARLIEST,
    HARD_DAY_CAP,
    MAX_OPS,
    Ctx,
    _busy,
    _day_label,
    _earliest_today,
    _moved_ids,
    _new_op,
    _search_busy,
    check_slot,
)

FOCUS_LABELS = {"hoc", "viec"}
SOFT_DAY_CAP = 360  # mặc định không xếp quá 6 giờ bận mỗi ngày
# trần cứng 10 giờ bận mỗi ngày nằm ở tools.HARD_DAY_CAP (check_slot và guard cùng dùng)
MAX_PLAN_DAYS = 14


def day_load(ctx: Ctx, day: str, ignore_id: str | None = None) -> int:
    """Phút bận trong ngày: khối sẵn có (trừ việc đang được dời đi) cộng các đề xuất đang chờ."""
    return sum(e.duration for e in _busy(ctx, day, ignore_id))


def golden_window(ctx: Ctx) -> tuple[int, int] | None:
    """Khung 2 giờ tập trung tốt nhất trong 6:00–22:00 của 30 ngày qua; None nếu chưa đủ 2 giờ tập trung."""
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


def needs_focus(t: Task) -> bool:
    """Việc đáng dành giờ vàng: việc dài, hoặc việc học/công việc từ 30 phút. Việc vặt ngắn không giành giờ vàng."""
    return t.duration >= 45 or (t.label_id in FOCUS_LABELS and t.duration >= 30)


# ------------------------------------------------------------------ tham số


class WeekLoadArgs(BaseModel):
    """Tải từng ngày: phút đã bận, phút còn trống (8:00–22:00), số khối. Dùng để biết ngày nào thoáng trước khi xếp nhiều việc."""

    date_from: str = Field(description="YYYY-MM-DD")
    days: int = Field(7, ge=1, le=MAX_PLAN_DAYS)


class MissedArgs(BaseModel):
    """Các việc đã có giờ nhưng đã qua mà chưa xong (lỡ kế hoạch), trong `days` ngày gần nhất, kể cả hôm nay."""

    days: int = Field(7, ge=1, le=14)


class WeekPlanArgs(BaseModel):
    """Lập kế hoạch cho NHIỀU việc qua nhiều ngày trong một lần gọi, bằng mã: việc gấp và hạn gần trước,
    không xếp sau hạn chót, việc cần tập trung vào giờ vàng, cân tải giữa các ngày, không trùng giờ.
    Việc chưa có giờ được đề xuất xếp; việc đã có giờ (sắp xếp lại, việc lỡ) được đề xuất dời.
    Trả về việc đã xếp, việc chưa xếp được kèm lý do, và tải từng ngày. Dùng thay cho gọi propose_schedule nhiều lần."""

    date_from: str = Field(description="ngày đầu, YYYY-MM-DD")
    date_to: str = Field(description="ngày cuối, YYYY-MM-DD (tối đa 14 ngày)")
    task_ids: list[str] | None = Field(None, description="việc cần xếp; bỏ trống = mọi việc chưa có giờ (không gồm Để sau)")
    avoid_dates: list[str] = Field(default_factory=list, description="ngày không xếp gì")
    period: Literal["sang", "trua", "chieu", "toi"] | None = Field(None, description="chỉ xếp trong buổi này")
    today_after: int | None = Field(None, description="hôm nay chỉ xếp sau mốc này (phút từ 0h), ví dụ bây giờ + 60 khi trễ 1 tiếng")
    max_minutes_per_day: int = Field(SOFT_DAY_CAP, ge=60, le=HARD_DAY_CAP, description="trần phút bận mỗi ngày")
    use_golden: bool = Field(True, description="đặt việc cần tập trung vào giờ vàng nếu còn trống")


# ------------------------------------------------------------------ công cụ


def get_week_load(ctx: Ctx, a: WeekLoadArgs) -> dict[str, Any]:
    try:
        d0 = date.fromisoformat(a.date_from)
    except ValueError:
        return {"error": "Ngày không hợp lệ, dùng YYYY-MM-DD."}
    out = []
    for i in range(a.days):
        day = (d0 + timedelta(days=i)).isoformat()
        busy = _busy(ctx, day)
        # phần giao của mỗi khối với 8:00–22:00 (khối 7:00–9:00 vẫn chiếm 1 giờ trong khung)
        used = sum(max(0, min(e.start + e.duration, DAY_END) - max(e.start, DEFAULT_EARLIEST)) for e in busy)
        # giờ còn trống thực sự trong 8:00–22:00 sau khi trừ cả khối lịch lẫn luật đã nhớ (không trừ trùng phần giao)
        off = memory.day_off(ctx.snap.memories, day)
        free = 0 if off else sum(e - s for s, e in free_slots(_search_busy(ctx, day), DEFAULT_EARLIEST, DAY_END, min_len=1))
        out.append(
            {
                "date": day,
                "day": _day_label(day, ctx.today),
                "busy_minutes": used,
                "free_minutes": free,
                "blocks": len(busy),
            }
            | ({"day_off": True} if off else {})
        )
    gw = golden_window(ctx)
    return {"days": out, "golden_hours": f"{fmt_clock(gw[0])}–{fmt_clock(gw[1])}" if gw else None}


def get_missed(ctx: Ctx, a: MissedArgs) -> dict[str, Any]:
    start = (ctx.today - timedelta(days=a.days - 1)).isoformat()
    out = []
    for t in ctx.snap.tasks:
        if t.status != "scheduled" or t.date is None or t.start is None or t.date < start:
            continue
        if t.date < ctx.snap.today or (t.date == ctx.snap.today and t.start + t.duration <= ctx.snap.now_minutes):
            out.append({"id": t.id, "title": t.title, "date": t.date, "start": fmt_clock(t.start), "duration": t.duration, "due": t.due})
    out.sort(key=lambda x: (x["date"], x["start"]))
    return {"count": len(out), "missed": out}


def propose_week_plan(ctx: Ctx, a: WeekPlanArgs) -> dict[str, Any]:
    try:
        d0, d1 = date.fromisoformat(a.date_from), date.fromisoformat(a.date_to)
    except ValueError:
        return {"error": "Ngày không hợp lệ, dùng YYYY-MM-DD."}
    if d1 < d0 or (d1 - d0).days >= MAX_PLAN_DAYS:
        return {"error": f"Khoảng ngày phải từ 1 đến {MAX_PLAN_DAYS} ngày."}
    days = [(d0 + timedelta(days=i)).isoformat() for i in range((d1 - d0).days + 1)]
    days = [d for d in days if d >= ctx.snap.today and d not in set(a.avoid_dates)]
    if not days:
        return {"error": "Không còn ngày nào để xếp (đã qua hoặc bị tránh hết)."}

    taken = _moved_ids(ctx)
    errors: list[str] = []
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
            else:
                tasks.append(t)
    else:
        tasks = [
            t for t in ctx.snap.tasks
            if t.id not in taken and (t.status == "inbox" or (t.status == "scheduled" and t.start is None))
        ]  # fmt: skip
    if not tasks:
        return {"error": "Không có việc nào để xếp." + (" " + "; ".join(errors) if errors else "")}

    tasks.sort(key=lambda t: (0 if t.urgent else 1, t.due or "9999-12-31", t.date or "", t.start or 0, -t.duration))
    fixed = PERIODS[a.period] if a.period else None
    gw = golden_window(ctx) if a.use_golden else None

    placed: list[dict[str, Any]] = []
    unplaced: list[dict[str, Any]] = []
    for t in tasks:
        if len(ctx.ops) >= MAX_OPS:
            unplaced.append({"id": t.id, "title": t.title, "reason": f"đạt giới hạn {MAX_OPS} đề xuất mỗi lượt, để lượt sau"})
            continue
        cands: list[tuple[str, int, int, bool]] = []  # (ngày, giờ, tải, có trong giờ vàng)
        reasons: set[str] = set()
        for day in days:
            if t.due and day > t.due:
                reasons.add("sau hạn chót")
                continue
            if memory.day_off(ctx.snap.memories, day):
                reasons.add("ngày nghỉ theo điều đã nhớ")
                continue
            load = day_load(ctx, day, ignore_id=t.id)
            if load + t.duration > a.max_minutes_per_day:
                reasons.add("các ngày đã đủ tải")
                continue
            user_windows = [tuple(w) for w in ctx.windows.get(day, [])]
            if fixed:
                windows = [fixed]
            elif user_windows:
                windows = user_windows  # người dùng đã nói buổi cho ngày này ("tối mai"): chỉ tìm trong đó
            else:
                windows = ([gw] if gw and needs_focus(t) else []) + [(DEFAULT_EARLIEST, DAY_END)]
            for w0, w1 in windows:
                frm = max(w0, _earliest_today(ctx, day))
                if day == ctx.snap.today and a.today_after is not None:
                    frm = max(frm, a.today_after)
                s = next_free_start(_search_busy(ctx, day, ignore_id=t.id), frm, t.duration, to=w1)
                if (
                    s is not None
                    and check_slot(ctx, day, s, t.duration, ignore_id=t.id) is None
                    and memory.violation(ctx.snap.memories, day, s, t.duration) is None
                ):
                    cands.append((day, s, load, gw is not None and (w0, w1) == gw))
                    break
            else:
                reasons.add("không còn giờ trống phù hợp")
        if not cands:
            unplaced.append({"id": t.id, "title": t.title, "reason": ", ".join(sorted(reasons)) or "không còn chỗ"})
            continue
        if t.urgent:
            pick = cands[0]  # việc gấp: ngày sớm nhất còn chỗ
        elif t.due:
            # có hạn: ngày sớm nhất có giờ vàng trước hạn, không có thì ngày sớm nhất còn chỗ
            pick = next((c for c in cands if c[3]), cands[0])
        else:
            pick = min(cands, key=lambda c: (not c[3], c[2], c[0]))  # ưu tiên giờ vàng, rồi ngày nhẹ nhất
        day, s, _, golden = pick
        moving = t.status == "scheduled" and t.start is not None
        old = f" (đang ở {_day_label(t.date, ctx.today)} {fmt_clock(t.start)})" if moving and t.date and t.start is not None else ""
        op = _new_op(
            ctx,
            "move" if moving else "schedule",
            {"task_id": t.id, "title": t.title, "date": day, "start": s, "duration": t.duration},
            f"{'Dời' if moving else 'Xếp'} “{t.title}” {'sang' if moving else 'vào'} {_day_label(day, ctx.today)} "
            f"{fmt_clock(s)}–{fmt_clock(s + t.duration)}{old}",
            "medium" if moving else "low",
        )
        placed.append({"op_id": op.id, "id": t.id, "title": t.title, "date": day, "start": fmt_clock(s), "golden": golden})

    loads: dict[str, int] = defaultdict(int)
    for p in placed:
        loads[p["date"]] = day_load(ctx, p["date"])
    return {
        "placed": placed,
        "unplaced": unplaced,
        "day_load_minutes": dict(sorted(loads.items())),
        "notes": errors or None,
    }
