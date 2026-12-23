"""Công cụ nhìn lại: số liệu tập trung, thói quen, mục tiêu và giờ vàng, cùng cách tính với các trang của app."""

from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta
from typing import Any, Literal

from pydantic import BaseModel, Field

from ..scheduling import fmt_clock
from ..schemas import GoalTask, Habit
from .base import Ctx


class ReviewArgs(BaseModel):
    """Nhìn lại: số liệu tập trung của N ngày gần nhất tính cả hôm nay (tổng, trung bình, nhãn, số ngày đạt mục tiêu), riêng
    this_week_minutes và last_week_minutes là tuần này, tuần trước tính từ thứ 2; thói quen (tuần này, chuỗi, tỉ lệ 30 ngày)
    và mục tiêu (tiến độ, chặng hiện tại). Cùng cách tính với các trang của app. Giờ vàng đã có trong bối cảnh."""

    days: Literal[7, 30] = Field(7, description="số ngày nhìn lại cho phần tập trung")


def golden_window(ctx: Ctx) -> tuple[int, int] | None:
    """Giờ vàng: khung 2 giờ tập trung tốt nhất trong 6:00–22:00 của 30 ngày qua; None nếu chưa đủ 2 giờ tập trung.
    Một định nghĩa duy nhất cho lời nhắc, get_review, get_week_load và propose_week_plan."""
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


def _focus_stats(ctx: Ctx, days: int) -> dict[str, Any]:
    start = ctx.today - timedelta(days=days - 1)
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
    monday = ctx.today - timedelta(days=ctx.today.weekday())
    in_week = lambda mon: sum(f.minutes for f in ctx.snap.focus if mon <= date.fromisoformat(f.date) <= min(ctx.today, mon + timedelta(6)))  # noqa: E731
    goal = ctx.snap.settings.focus_goal_minutes
    peak = max(range(24), key=lambda h: per_hour[h]) if total else None
    return {
        "days": days,
        "total_minutes": total,
        "this_week_minutes": in_week(monday),
        "last_week_minutes": in_week(monday - timedelta(days=7)),
        "avg_minutes_per_day": round(total / days),
        "goal_minutes_per_day": goal,
        "days_hit_goal": sum(1 for v in per_day.values() if v >= goal),
        "by_day": [
            {"date": (start + timedelta(days=i)).isoformat(), "minutes": per_day.get((start + timedelta(days=i)).isoformat(), 0)}
            for i in range(days)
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


def _habit_stats(ctx: Ctx) -> dict[str, Any]:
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


def _goal_stats(ctx: Ctx) -> dict[str, Any]:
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


def get_review(ctx: Ctx, a: ReviewArgs) -> dict[str, Any]:
    """Một lần gọi cho câu hỏi nhìn lại: tập trung, thói quen và mục tiêu."""
    return {
        "focus": _focus_stats(ctx, a.days),
        **_habit_stats(ctx),
        "goals": _goal_stats(ctx)["goals"],
    }
