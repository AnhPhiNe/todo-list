"""Công cụ của Agent: hàm thuần trên ảnh chụp dữ liệu.

- Công cụ đọc trả dữ liệu gọn.
- Công cụ ghi (propose_*) KHÔNG ghi gì: chúng kiểm tra rồi thêm một đề xuất (`Op`) vào danh sách chờ duyệt.
Sai thì trả `{"error": ...}` để mô hình tự sửa.
"""

from __future__ import annotations

from collections import defaultdict
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date, timedelta
from typing import Any, Literal

from pydantic import BaseModel, Field, ValidationError

from .scheduling import DAY_END, GRID_START, Ev, ceil15, events_of, fmt_clock, free_slots, next_free_start, overlaps
from .schemas import Op, Snapshot, Task
from .timeparse import WEEKDAY_LONG, fold, resolve_when

MAX_LIST = 40
HARD_DAY_CAP = 600  # không ngày nào bận quá 10 giờ vì đề xuất của Trợ lý
DEFAULT_EARLIEST = 480  # tìm giờ trống từ 8:00 nếu người dùng không nói khác; 6:00 quá sớm với đa số


@dataclass
class Ctx:
    snap: Snapshot
    ops: list[Op] = field(default_factory=list)
    # khung giờ người dùng đã nói cho từng ngày ("tối mai" -> {"2026-11-23": [[1080, 1320]]})
    windows: dict[str, list[list[int]]] = field(default_factory=dict)

    @property
    def today(self) -> date:
        return date.fromisoformat(self.snap.today)

    def task(self, task_id: str) -> Task | None:
        return next((t for t in self.snap.tasks if t.id == task_id), None)

    def label_name(self, label_id: str) -> str:
        return next((lb.name for lb in self.snap.labels if lb.id == label_id), label_id)


# ------------------------------------------------------------------ tiện ích


def _day_label(iso: str, today: date) -> str:
    d = date.fromisoformat(iso)
    if d == today:
        return "hôm nay"
    if d == today + timedelta(days=1):
        return "ngày mai"
    return f"{WEEKDAY_LONG[d.weekday()]} {d.day}/{d.month}"


def _task_view(ctx: Ctx, t: Task) -> dict[str, Any]:
    v: dict[str, Any] = {"id": t.id, "title": t.title, "label": ctx.label_name(t.label_id), "duration": t.duration, "status": t.status}
    if t.date:
        v["date"] = t.date
    if t.start is not None:
        v["start"] = fmt_clock(t.start)
    if t.due:
        v["due"] = t.due
    if t.urgent:
        v["urgent"] = True
    return v


def _pending_events(ctx: Ctx, day: str) -> list[Ev]:
    """Khối mà các đề xuất đang chờ sẽ chiếm, để không đề xuất trùng nhau."""
    out: list[Ev] = []
    for op in ctx.ops:
        a = op.args
        if op.type in ("schedule", "move", "add_task") and a.get("date") == day and a.get("start") is not None:
            out.append(Ev(a.get("task_id") or op.id, a.get("title", ""), day, a["start"], a["duration"], False))
    return out


def _moved_ids(ctx: Ctx) -> set[str]:
    """Việc đã có đề xuất trong lượt này (để không đề xuất hai lần cho cùng một việc)."""
    return {op.args["task_id"] for op in ctx.ops if op.type in ("schedule", "move", "complete")}


def _busy(ctx: Ctx, day: str, ignore_id: str | None = None) -> list[Ev]:
    # chỉ việc được xếp hay dời mới rời chỗ cũ; việc đánh dấu xong vẫn là một khối trên lịch (như eventsOf của app)
    moved = {op.args["task_id"] for op in ctx.ops if op.type in ("schedule", "move")}
    base = [e for e in events_of(ctx.snap.tasks, day) if e.id not in moved and e.id != ignore_id]
    return base + [e for e in _pending_events(ctx, day) if e.id != ignore_id]


def _earliest_today(ctx: Ctx, day: str) -> int:
    return max(GRID_START, ceil15(ctx.snap.now_minutes)) if day == ctx.snap.today else GRID_START


def check_slot(ctx: Ctx, day: str, start: int, duration: int, ignore_id: str | None = None) -> str | None:
    """Trả về lý do sai, hoặc None nếu đặt được."""
    try:
        d = date.fromisoformat(day)
    except ValueError:
        return f"Ngày {day} không hợp lệ, dùng YYYY-MM-DD."
    if d < ctx.today:
        return "Không xếp vào ngày đã qua."
    if start % 15:
        return "Giờ bắt đầu phải là bội số của 15 phút."
    if start < _earliest_today(ctx, day):
        return f"Quá sớm: sớm nhất là {fmt_clock(_earliest_today(ctx, day))}."
    if start + duration > DAY_END:
        return f"Kết thúc sau {fmt_clock(DAY_END)}, quá muộn."
    wins = ctx.windows.get(day)
    if wins and not any(w0 <= start and start + duration <= w1 for w0, w1 in wins):
        shown = ", ".join(f"{fmt_clock(w0)}–{fmt_clock(w1)}" for w0, w1 in wins)
        return (
            f"Ngoài khung người dùng yêu cầu ({shown}). Chọn giờ trong khung; "
            "nếu khung đã kín thì nói rõ và đề xuất khung khác hoặc hỏi lại, đừng tự chuyển sang buổi khác."
        )
    busy = _busy(ctx, day, ignore_id)
    if sum(e.duration for e in busy) + duration > HARD_DAY_CAP:
        return f"Ngày này sẽ bận quá {HARD_DAY_CAP // 60} giờ. Chọn ngày khác, hoặc nói rõ với người dùng."
    for e in busy:
        if overlaps(e.start, e.duration, start, duration):
            return f"Trùng giờ với “{e.title}” ({fmt_clock(e.start)}–{fmt_clock(e.start + e.duration)})."
    return None


AFTER_DUE_NOTE = (
    "Đề xuất này sau hạn chót: giao diện để trống ô chọn, người dùng phải tự tích nếu đồng ý. "
    "Hãy nói rõ trong câu trả lời và gợi ý một giờ còn kịp hạn nếu có (gọi find_free_slots cho ngày hạn)."
)


def _after_due(t: Task, day: str) -> str:
    """Cảnh báo gắn vào đề xuất khi xếp hay dời việc sang sau hạn chót (người dùng vẫn có thể muốn vậy)."""
    if t.due and day > t.due:
        d = date.fromisoformat(t.due)
        return f" · sau hạn chót {d.day}/{d.month}"
    return ""


def _new_op(ctx: Ctx, type_: str, args: dict[str, Any], preview: str, risk: str = "low") -> Op:
    op = Op(id=f"op{len(ctx.ops) + 1}", type=type_, args=args, preview=preview, risk=risk)  # type: ignore[arg-type]
    ctx.ops.append(op)
    return op


# ------------------------------------------------------------------ tham số


class GetTasksArgs(BaseModel):
    """Liệt kê việc. Dùng để tìm id việc trước khi đề xuất."""

    status: Literal["inbox", "scheduled", "done", "later", "all", "unscheduled"] = Field(
        "all", description="unscheduled = trong Hộp việc hoặc có ngày nhưng chưa có giờ"
    )
    date: str | None = Field(None, description="Chỉ việc của ngày này, YYYY-MM-DD")
    query: str | None = Field(None, description="Lọc theo chữ trong tên việc")


class GetCalendarArgs(BaseModel):
    """Các khối đã xếp trên lịch theo ngày (tối đa 14 ngày)."""

    date_from: str = Field(description="YYYY-MM-DD")
    date_to: str = Field(description="YYYY-MM-DD")


class FindFreeSlotsArgs(BaseModel):
    """Tìm giờ trống trong một ngày cho việc dài `duration` phút. Đã tính các đề xuất đang chờ.
    Nếu trước đó resolve_when đã trả về khung (sáng, chiều, tối) cho ngày này và bạn không truyền earliest/latest,
    công cụ tự tìm trong khung đó."""

    date: str = Field(description="YYYY-MM-DD")
    duration: int = Field(ge=5, le=480)
    earliest: int | None = Field(None, description="phút từ 0h, ví dụ 780 = 13:00; mặc định 480 (8:00)")
    latest: int | None = Field(None, description="phút từ 0h, giờ kết thúc muộn nhất")


class StatsArgs(BaseModel):
    """Số liệu tập trung: tổng, trung bình mỗi ngày, theo nhãn, giờ vàng, số ngày đạt mục tiêu."""

    days: Literal[7, 30] = 7


class EmptyArgs(BaseModel):
    pass


class ResolveWhenArgs(BaseModel):
    """Đổi cụm ngày giờ tiếng Việt ("thứ 6 tuần sau", "chiều mai 3h", "tối nay") thành ngày và phút cụ thể.
    Chỉ truyền cụm ngày giờ, không truyền cả câu. Luôn dùng công cụ này thay vì tự tính ngày."""

    text: str = Field(max_length=120)


class ProposeScheduleArgs(BaseModel):
    """Đề xuất xếp một việc CÓ SẴN (chưa có giờ) vào lịch. Người dùng sẽ duyệt."""

    task_id: str
    date: str = Field(description="YYYY-MM-DD")
    start: int = Field(description="phút từ 0h, bội số của 15")


class ProposeMoveArgs(BaseModel):
    """Đề xuất dời một việc đã có giờ sang ngày giờ khác. Người dùng sẽ duyệt."""

    task_id: str
    date: str = Field(description="YYYY-MM-DD")
    start: int = Field(description="phút từ 0h, bội số của 15")


class ProposeAddTaskArgs(BaseModel):
    """Đề xuất thêm một việc mới. Có date+start thì đặt lên lịch, không thì vào Hộp việc. Người dùng sẽ duyệt."""

    title: str = Field(min_length=1, max_length=120)
    duration: int = Field(30, ge=5, le=480)
    label_id: str | None = Field(None, description="id nhãn; bỏ trống thì là Cá nhân")
    date: str | None = None
    start: int | None = None
    due: str | None = Field(None, description="hạn chót YYYY-MM-DD")


class ProposeCompleteArgs(BaseModel):
    """Đề xuất đánh dấu một việc là đã xong. Người dùng sẽ duyệt."""

    task_id: str


# ------------------------------------------------------------------ công cụ đọc


def get_tasks(ctx: Ctx, a: GetTasksArgs) -> dict[str, Any]:
    out = []
    for t in ctx.snap.tasks:
        if a.status == "unscheduled":
            if not (t.status == "inbox" or (t.status == "scheduled" and t.start is None)):
                continue
        elif a.status != "all" and t.status != a.status:
            continue
        if a.date and t.date != a.date:
            continue
        if a.query and fold(a.query) not in fold(t.title):
            continue
        out.append(_task_view(ctx, t))
    return {"count": len(out), "tasks": out[:MAX_LIST], "truncated": len(out) > MAX_LIST}


def get_calendar(ctx: Ctx, a: GetCalendarArgs) -> dict[str, Any]:
    try:
        d0, d1 = date.fromisoformat(a.date_from), date.fromisoformat(a.date_to)
    except ValueError:
        return {"error": "Ngày không hợp lệ, dùng YYYY-MM-DD."}
    if d1 < d0 or (d1 - d0).days > 13:
        return {"error": "Khoảng ngày phải từ 1 đến 14 ngày."}
    days = []
    for i in range((d1 - d0).days + 1):
        iso = (d0 + timedelta(days=i)).isoformat()
        evs = events_of(ctx.snap.tasks, iso)
        days.append(
            {
                "date": iso,
                "day": _day_label(iso, ctx.today),
                "busy_minutes": sum(e.duration for e in evs if not e.done),
                "blocks": [
                    {"id": e.id, "title": e.title, "start": fmt_clock(e.start), "end": fmt_clock(e.start + e.duration), "done": e.done}
                    for e in evs
                ],
            }
        )
    return {"days": days}


def find_free_slots_tool(ctx: Ctx, a: FindFreeSlotsArgs) -> dict[str, Any]:
    try:
        d = date.fromisoformat(a.date)
    except ValueError:
        return {"error": "Ngày không hợp lệ, dùng YYYY-MM-DD."}
    if d < ctx.today:
        return {"error": "Ngày đã qua."}
    wins = ctx.windows.get(a.date)
    window_used = None
    earliest, latest = a.earliest, a.latest
    if earliest is None and latest is None and wins:
        # người dùng đã nói buổi cho ngày này: tìm trong khung đó
        window_used = [min(w[0] for w in wins), max(w[1] for w in wins)]
        earliest, latest = window_used
    frm = max(_earliest_today(ctx, a.date), ceil15(DEFAULT_EARLIEST if earliest is None else earliest))
    to = min(DAY_END, latest or DAY_END)
    busy = _busy(ctx, a.date)
    slots = [(s, e) for s, e in free_slots(busy, frm, to) if e - s >= a.duration]
    if sum(e.duration for e in busy) + a.duration > HARD_DAY_CAP:
        # còn giờ trống trên lịch nhưng ngày đã đủ tải: không gợi ý để mô hình không đề xuất rồi bị từ chối
        return {"date": a.date, "day": _day_label(a.date, ctx.today), "free_slots": [], "suggested_starts_min": [],
                "note": f"Ngày này đã bận gần {HARD_DAY_CAP // 60} giờ, không nên xếp thêm."}  # fmt: skip
    starts: list[int] = []
    s = next_free_start(busy, frm, a.duration, to=to)
    while s is not None and len(starts) < 6:
        starts.append(s)
        s = next_free_start(busy, s + 60, a.duration, to=to)
    return {
        "date": a.date,
        "day": _day_label(a.date, ctx.today),
        "free_slots": [{"from": fmt_clock(x), "to": fmt_clock(y), "from_min": x, "minutes": y - x} for x, y in slots],
        "suggested_starts_min": starts,
        "note": "Không còn chỗ trống đủ dài." if not starts else None,
    }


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
    }


def get_habits(ctx: Ctx, _: EmptyArgs) -> dict[str, Any]:
    out = []
    for h in ctx.snap.habits:
        last7 = sum(1 for i in range(7) if h.log.get((ctx.today - timedelta(days=i)).isoformat()))
        last28 = sum(1 for i in range(28) if h.log.get((ctx.today - timedelta(days=i)).isoformat()))
        rate = round(100 * last28 / max(1, 4 * h.per_week))
        out.append(
            {
                "id": h.id,
                "name": h.name,
                "per_week": h.per_week,
                "done_today": bool(h.log.get(ctx.snap.today)),
                "last_7_days": last7,
                "rate_28_days_pct": min(100, rate),
                "slipping": last7 < h.per_week - 1,
            }
        )
    return {"habits": out}


def get_goals(ctx: Ctx, _: EmptyArgs) -> dict[str, Any]:
    tasks = {t.id: t for t in ctx.snap.tasks}

    def done(gt) -> bool:  # type: ignore[no-untyped-def]
        linked = tasks.get(gt.task_id) if gt.task_id else None
        return linked.status == "done" if linked else gt.done

    out = []
    for g in ctx.snap.goals:
        real = [gt for m in g.milestones for gt in m.tasks if not gt.suggested]
        nxt = next((gt.title for gt in real if not done(gt)), None)
        out.append(
            {
                "id": g.id,
                "title": g.title,
                "due": g.due,
                "done": bool(g.done),
                "progress_pct": round(100 * sum(done(x) for x in real) / len(real)) if real else 0,
                "next_task": nxt,
            }
        )
    return {"goals": out}


def resolve_when_tool(ctx: Ctx, a: ResolveWhenArgs) -> dict[str, Any]:
    w = resolve_when(a.text, ctx.today)
    if w.date and w.window:
        day = ctx.windows.setdefault(w.date, [])
        if list(w.window) not in day:
            day.append(list(w.window))
    out = w.as_dict()
    if w.window:
        out["hint"] = "find_free_slots cho ngày này sẽ tự tìm trong khung; đề xuất ngoài khung sẽ bị từ chối."
    return out


# ------------------------------------------------------------------ công cụ đề xuất


def propose_schedule(ctx: Ctx, a: ProposeScheduleArgs) -> dict[str, Any]:
    t = ctx.task(a.task_id)
    if not t:
        return {"error": f"Không có việc id {a.task_id}. Dùng get_tasks để tìm id."}
    if t.status == "done":
        return {"error": "Việc đã xong, không xếp lại."}
    if t.start is not None and t.status == "scheduled":
        return {"error": "Việc đã có giờ; dùng propose_move để dời."}
    if a.task_id in _moved_ids(ctx):
        return {"error": "Đã có đề xuất cho việc này trong lượt này."}
    if err := check_slot(ctx, a.date, a.start, t.duration, ignore_id=t.id):
        return {"error": err}
    late = _after_due(t, a.date)
    op = _new_op(
        ctx,
        "schedule",
        {"task_id": t.id, "title": t.title, "date": a.date, "start": a.start, "duration": t.duration}
        | ({"after_due": t.due} if late else {}),
        f"Xếp “{t.title}” vào {_day_label(a.date, ctx.today)} {fmt_clock(a.start)}–{fmt_clock(a.start + t.duration)}{late}",
        "medium" if late else "low",
    )
    return {"ok": True, "op_id": op.id, "preview": op.preview} | ({"after_due": t.due, "note": AFTER_DUE_NOTE} if late else {})


def propose_move(ctx: Ctx, a: ProposeMoveArgs) -> dict[str, Any]:
    t = ctx.task(a.task_id)
    if not t:
        return {"error": f"Không có việc id {a.task_id}. Dùng get_tasks để tìm id."}
    if t.status == "done":
        return {"error": "Việc đã xong, không dời."}
    if a.task_id in _moved_ids(ctx):
        return {"error": "Đã có đề xuất cho việc này trong lượt này."}
    if err := check_slot(ctx, a.date, a.start, t.duration, ignore_id=t.id):
        return {"error": err}
    old = f" (đang ở {_day_label(t.date, ctx.today)} {fmt_clock(t.start)})" if t.date and t.start is not None else ""
    late = _after_due(t, a.date)
    op = _new_op(
        ctx,
        "move",
        {"task_id": t.id, "title": t.title, "date": a.date, "start": a.start, "duration": t.duration}
        | ({"after_due": t.due} if late else {}),
        f"Dời “{t.title}” sang {_day_label(a.date, ctx.today)} {fmt_clock(a.start)}{old}{late}",
        "medium",
    )
    return {"ok": True, "op_id": op.id, "preview": op.preview} | ({"after_due": t.due, "note": AFTER_DUE_NOTE} if late else {})


def propose_add_task(ctx: Ctx, a: ProposeAddTaskArgs) -> dict[str, Any]:
    title = " ".join(a.title.split())
    label = a.label_id if a.label_id and any(lb.id == a.label_id for lb in ctx.snap.labels) else "canhan"
    if a.start is not None and a.date is None:
        return {"error": "Có giờ thì phải có ngày."}
    if a.date:
        try:
            if date.fromisoformat(a.date) < ctx.today:
                return {"error": "Không thêm việc vào ngày đã qua."}
        except ValueError:
            return {"error": f"Ngày {a.date} không hợp lệ, dùng YYYY-MM-DD."}
    if a.date and a.start is not None:
        if err := check_slot(ctx, a.date, a.start, a.duration):
            return {"error": err}
        where = f"{_day_label(a.date, ctx.today)} {fmt_clock(a.start)}"
    else:
        where = "Hộp việc" + (f", ngày {_day_label(a.date, ctx.today)}" if a.date else "")
    if a.due:
        try:
            date.fromisoformat(a.due)
        except ValueError:
            return {"error": "Hạn chót không hợp lệ, dùng YYYY-MM-DD."}
    args = {"title": title, "duration": a.duration, "label_id": label, "date": a.date, "start": a.start, "due": a.due}
    late = bool(a.due and a.date and a.date > a.due)
    if late:
        args["after_due"] = a.due  # giao diện để trống ô chọn, như xếp hay dời việc sau hạn
    op = _new_op(ctx, "add_task", args, f"Thêm “{title}” ({a.duration} phút) vào {where}" + (f", hạn {a.due}" if a.due else ""))
    return {"ok": True, "op_id": op.id, "preview": op.preview}


def propose_complete(ctx: Ctx, a: ProposeCompleteArgs) -> dict[str, Any]:
    t = ctx.task(a.task_id)
    if not t:
        return {"error": f"Không có việc id {a.task_id}."}
    if t.status == "done":
        return {"error": "Việc đã xong rồi."}
    if a.task_id in _moved_ids(ctx):
        return {"error": "Đã có đề xuất cho việc này trong lượt này."}
    op = _new_op(ctx, "complete", {"task_id": t.id, "title": t.title}, f"Đánh dấu xong “{t.title}”")
    return {"ok": True, "op_id": op.id, "preview": op.preview}


# ------------------------------------------------------------------ đăng ký


@dataclass(frozen=True)
class ToolSpec:
    name: str
    args: type[BaseModel]
    fn: Callable[[Ctx, Any], dict[str, Any]]
    writes: bool = False


TOOLS: list[ToolSpec] = [
    ToolSpec("get_tasks", GetTasksArgs, get_tasks),
    ToolSpec("get_calendar", GetCalendarArgs, get_calendar),
    ToolSpec("find_free_slots", FindFreeSlotsArgs, find_free_slots_tool),
    ToolSpec("get_focus_stats", StatsArgs, get_focus_stats),
    ToolSpec("get_habits", EmptyArgs, get_habits),
    ToolSpec("get_goals", EmptyArgs, get_goals),
    ToolSpec("resolve_when", ResolveWhenArgs, resolve_when_tool),
    ToolSpec("propose_schedule", ProposeScheduleArgs, propose_schedule, True),
    ToolSpec("propose_move", ProposeMoveArgs, propose_move, True),
    ToolSpec("propose_add_task", ProposeAddTaskArgs, propose_add_task, True),
    ToolSpec("propose_complete", ProposeCompleteArgs, propose_complete, True),
]
BY_NAME = {t.name: t for t in TOOLS}


def run_tool(ctx: Ctx, name: str, raw_args: dict[str, Any]) -> dict[str, Any]:
    spec = BY_NAME.get(name)
    if not spec:
        return {"error": f"Không có công cụ {name}."}
    try:
        args = spec.args.model_validate(raw_args or {})
    except ValidationError as e:
        return {"error": "Tham số không hợp lệ: " + "; ".join(f"{'.'.join(map(str, x['loc']))}: {x['msg']}" for x in e.errors())}
    return spec.fn(ctx, args)


def openai_tool_schemas() -> list[dict[str, Any]]:
    """Định nghĩa công cụ theo định dạng function calling."""
    out = []
    for t in TOOLS:
        schema = t.args.model_json_schema()
        schema.pop("title", None)
        desc = (t.args.__doc__ or t.name).strip()
        schema.pop("description", None)
        out.append({"type": "function", "function": {"name": t.name, "description": desc, "parameters": schema}})
    return out


# Khả năng 4 (xếp cả tuần, sắp lại khi lỡ kế hoạch) nằm ở week.py; đăng ký ở cuối để tránh nhập vòng.
from .week import MissedArgs, WeekLoadArgs, WeekPlanArgs, get_missed, get_week_load, propose_week_plan  # noqa: E402

TOOLS += [
    ToolSpec("get_week_load", WeekLoadArgs, get_week_load),
    ToolSpec("get_missed", MissedArgs, get_missed),
    ToolSpec("propose_week_plan", WeekPlanArgs, propose_week_plan, True),
]
BY_NAME.update({t.name: t for t in TOOLS})
