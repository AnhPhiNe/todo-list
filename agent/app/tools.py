"""Công cụ của Agent: hàm thuần trên ảnh chụp dữ liệu.

- Công cụ đọc trả dữ liệu gọn.
- Công cụ ghi (propose_*) KHÔNG ghi gì: chúng kiểm tra rồi thêm một đề xuất (`Op`) vào danh sách chờ duyệt.
Sai thì trả `{"error": ...}` để mô hình tự sửa.
"""

from __future__ import annotations

import inspect
import re
from collections import defaultdict
from collections.abc import Callable
from dataclasses import dataclass, field
from datetime import date, timedelta
from decimal import Decimal
from functools import cached_property
from typing import Annotated, Any, Literal

from pydantic import BaseModel, BeforeValidator, ConfigDict, Field, ValidationError
from pydantic.json_schema import SkipJsonSchema, WithJsonSchema

from . import memory
from .recurrence import (
    MAX_EVERY_WEEKS,
    clean_month_day,
    default_series_until,
    month_index,
    monthly_date,
    moved_month_day,
    next_occurrence,
    occurs,
    phase_start,
    rule_text,
    series_occurs,
    series_rule,
)
from .scheduling import DAY_END, GRID_END, GRID_START, NIGHT_END, TIME_STEP, Ev, events_of, fmt_clock, free_slots, next_free_start, overlaps
from .schemas import ConfirmRecord, GoalTask, Habit, IsoDate, Op, Rule, Snapshot, Task, TaskSeries
from .timeparse import (
    PERIODS,
    WEEKDAY_LONG,
    Period,
    Span,
    WhenError,
    fold,
    long_label,
    parse_clock,
    relative_label,
    resolve_day,
    resolve_span,
    short_label,
)

MAX_LIST = 40
# get_tasks không khớp tên nào: trả tối đa chừng này việc chưa xong trong phạm vi để mô hình chọn hoặc hỏi lại
MAX_FALLBACK = 20
# Một thời khóa biểu cả tuần cần ~20 tiết; khớp trần 24 quyết định của /agent/resume.
MAX_OPS = 24
# Trần tải ngày khi Trợ lý TỰ chọn giờ. Giờ người dùng nói rõ thì không chặn: đề xuất mang cờ over_capacity.
HARD_DAY_CAP = 600
DEFAULT_EARLIEST = 480  # Trợ lý TỰ tìm giờ trống từ 8:00; giờ người dùng nói rõ thì được sớm tới GRID_START
# Chuỗi lặp người dùng không nói ngày kết thúc: lặp 12 chu kỳ (12 tuần; 12 × N tuần với chuỗi N tuần một lần; 12 tháng với
# chuỗi hằng tháng) rồi để họ đổi (khớp SERIES_DEFAULT_WEEKS ở src/store/repeat.ts, xem app/recurrence.py)
SERIES_DEFAULT_WEEKS = 12
# Thời lượng: việc người dùng chỉ định dài tới hết lưới Lịch (0:00–24:00, khớp MAX_DURATION ở src/lib/agentOps.ts);
# trên LONG_DURATION thì đề xuất mang cờ long_duration để giao diện nhắc.
MAX_DURATION = GRID_END - GRID_START
LONG_DURATION = 480


def _duration_minutes(value: Any) -> Any:
    """Normalize a tool argument, never infer units from the user's message or from a bare fraction."""
    if not isinstance(value, str):
        return value
    text = fold(value).strip()
    if text in ("nua gio", "nua tieng"):
        return 30
    if text in ("mot gio ruoi", "mot tieng ruoi"):
        return 90
    compound = re.fullmatch(r"([0-9]{1,4})\s*(?:h|gio|tieng)\s*(ruoi|[0-9]{1,2})(?:\s*(?:phut|min))?", text)
    if compound:
        tail = compound[2]
        minutes = 30 if tail == "ruoi" else int(tail)
        if minutes >= 60:
            raise ValueError("Phần phút sau giờ phải nhỏ hơn 60.")
        return int(compound[1]) * 60 + minutes
    amount = re.fullmatch(r"([0-9]{1,5}(?:[.,][0-9]{1,6})?)\s*(h|gio|tieng|phut|min)", text)
    if amount:
        minutes = Decimal(amount[1].replace(",", ".")) * (60 if amount[2] in ("h", "gio", "tieng") else 1)
        if minutes != minutes.to_integral_value():
            raise ValueError("Thời lượng phải quy đổi được thành số phút nguyên.")
        return int(minutes)
    return value


Duration = Annotated[Annotated[int, Field(ge=5, le=MAX_DURATION)], BeforeValidator(_duration_minutes, json_schema_input_type=int | str)]
DURATION_DESC = "Phút hoặc chuỗi có đơn vị: '1.5 tiếng', '1h30'"


def _clock_value(v: Any) -> Any:
    """Giờ dạng 'HH:MM' (mô hình đổi từ cách nói thường) hoặc số phút -> phút. Mã tính, mô hình không tự nhân 60."""
    if v is None or (isinstance(v, int) and not isinstance(v, bool)):
        return v
    if isinstance(v, str):
        try:
            return parse_clock(v)
        except WhenError as e:
            raise ValueError(str(e)) from e
    raise ValueError("Giờ phải là chuỗi 'HH:MM'.")


CLOCK_DESC = "HH:MM 24 giờ (10 giờ khuya là '22:00', 9 giờ kém 15 là '08:45')"
Clock = Annotated[int, BeforeValidator(_clock_value, json_schema_input_type=str)]
USER_SPECIFIED_DESC = (
    "true khi CHÍNH người dùng nói rõ giờ: trùng giờ, quá tải thành cờ cảnh báo thay vì chặn. Tự chọn giờ thì false, chọn giờ trống."
)


REMIND_DESC = "Chỉ khi yêu cầu nhắc: 0..1440 phút, 0 = đúng giờ."
REMIND_EDIT_DESC = "phút nhắc trước, -1 = theo cài đặt chung"


RemindArg = Annotated[int, Field(ge=0, le=1440)] | None
RemindEditArg = Annotated[int, Field(ge=-1, le=1440)] | None


NEW_LABEL_DESC = "tên nhãn MỚI (≤30 ký tự) cho cả nhóm khi không nhãn nào hợp; thay label_id"
MAX_LABEL_NAME = 30


# mô tả tham số dùng chung (mô hình đọc các mô tả này để biết cách gọi công cụ)
TASK_ID_DESC = "id từ get_tasks; buổi lặp dạng <series_id>:YYYY-MM-DD"
START_DESC = CLOCK_DESC + ", bước 5 phút, giữ đúng giờ người dùng nói"


# Mã lỗi công cụ gắn ngay tại chỗ phát sinh; lớp rà soát lượt (intent.py) đọc error_code/retryable thay vì đoán từ câu chữ.
ErrorCode = Literal["INVALID_ARGUMENT", "NOT_FOUND", "TIME_CONFLICT", "NEED_CONFIRMATION", "DUPLICATE", "DEADLINE", "TOOL_REJECTED"]
# gọi lại trong cùng lượt không giúp được: phải hỏi người dùng hoặc hoãn mục đó
FINAL_ERRORS = frozenset({"NEED_CONFIRMATION", "DUPLICATE"})


def _err(code: ErrorCode, message: str, retry: bool | None = None, **details: Any) -> dict[str, Any]:
    """Lỗi công cụ có mã. retry mặc định theo mã: NEED_CONFIRMATION và DUPLICATE không gọi lại được."""
    return {"error": message, "error_code": code, "retryable": code not in FINAL_ERRORS if retry is None else retry, **details}


@dataclass
class Ctx:
    snap: Snapshot
    ops: list[Op] = field(default_factory=list)
    # khung giờ người dùng đã nói cho từng ngày ("tối mai" -> {"2026-11-23": [[1080, 1320]]})
    windows: dict[str, list[list[int]]] = field(default_factory=dict)
    # câu người dùng vừa gửi: điều được ghi nhớ phải trích từ chính câu này
    user_message: str = ""
    # mô hình rút lại các đề xuất chưa duyệt của lượt trước (withdraw_pending): app đóng các thẻ cũ còn chờ
    withdraw_pending: bool = False
    withdrawn_drafts: list[str] = field(default_factory=list)
    follow_up: str | None = None
    last_draft_number: int = 0
    reviewed_slots: set[tuple[str, int, int]] | None = None
    # hành động mô hình đã khai báo trong sổ yêu cầu (intent.TurnReview) cho lời gọi đề xuất này; None khi không có sổ
    declared_action: str | None = None
    # mục sổ yêu cầu của lời gọi này là cả nhóm (scope=group hay action=plan): chọn theo tập, không gọi tên từng việc
    declared_group: bool = False
    # mục trên thẻ cũ chưa duyệt (mã "<lượt>.<op_id>" -> nội dung), đọc từ ghi chú "[Kết quả: … chưa duyệt …]" của lịch sử
    pending_cards: dict[str, str] = field(default_factory=dict)
    # mã các mục thẻ cũ mô hình đã rút lại (withdraw_pending.pending_ids): app chỉ đóng đúng các mục này
    withdrawn_ids: list[str] = field(default_factory=list)
    # câu hỏi chờ xác nhận của lượt (finalize_plan.confirm), đã kiểm cấu trúc
    confirm: dict[str, Any] | None = None

    @cached_property
    def task_index(self) -> dict[str, Task]:
        return {t.id: t for t in self.snap.tasks}

    @cached_property
    def series_index(self) -> dict[str, TaskSeries]:
        return {s.id: s for s in self.snap.task_series}

    @cached_property
    def events_by_day(self) -> dict[str, list[Task]]:
        days = defaultdict(list)
        for task in self.snap.tasks:
            if task.date:
                days[task.date].append(task)
        return days

    @cached_property
    def covered_by_day(self) -> dict[str, set[str]]:
        days = defaultdict(set)
        for task in self.snap.tasks:
            if task.repeat_on and task.repeat_series_id:
                days[task.repeat_on].add(task.repeat_series_id)
        return days

    @property
    def today(self) -> date:
        return date.fromisoformat(self.snap.today)

    def task(self, task_id: str) -> Task | None:
        if len(self.task_index) != len(self.snap.tasks):
            # Callers can append tasks while constructing a schedule.
            for key in ("task_index", "events_by_day", "covered_by_day"):
                self.__dict__.pop(key, None)
        saved = self.task_index.get(task_id) if isinstance(task_id, str) else None
        if saved or not isinstance(task_id, str):
            return saved
        _, _, day = task_id.rpartition(":")
        return next((t for t in self.virtual_on(day) if t.id == task_id), None)

    def virtual_on(self, day: str) -> list[Task]:
        try:
            d = date.fromisoformat(day)
        except ValueError:
            return []
        covered = self.covered_by_day.get(day, set())
        out = []
        for s in self.snap.task_series:
            if s.id in covered or not series_occurs(s, d):
                continue
            if (cut := self.rescheduled_from(s.id)) and day >= cut:
                continue  # chuỗi đang có đề xuất đổi lịch từ ngày này: các buổi theo lịch cũ nhường chỗ cho lịch mới
            if self.skip_pending(s.id, day):
                continue  # chuỗi đang có đề xuất nghỉ ngày này
            out.append(
                Task(
                    id=f"{s.id}:{day}",
                    title=s.title,
                    label_id=s.label_id,
                    duration=s.duration,
                    status="scheduled",
                    date=day,
                    start=s.start,
                    repeat_series_id=s.id,
                    repeat_on=day,
                    remind_before=s.remind_before,
                )
            )
        return out

    def rescheduled_from(self, series_id: str | None) -> str | None:
        """Ngày bắt đầu lịch mới nếu chuỗi này đã có đề xuất reschedule_series (hay update_series: từ from_date) trong lượt."""
        return next(
            (
                op.args["first_date"] if op.type == "reschedule_series" else op.args["from_date"]
                for op in self.ops
                if op.type in ("reschedule_series", "update_series")
                and op.args.get("series_id") == series_id
                and not op.args.get("skip_dates")
            ),
            None,
        )

    def skip_pending(self, series_id: str | None, day: str | None) -> bool:
        """Chuỗi đã có đề xuất nghỉ (update_series với skip_dates) phủ ngày này trong lượt."""
        return bool(series_id and day) and any(
            op.type == "update_series"
            and op.args.get("series_id") == series_id
            and _in_ranges(_stored_ranges(op.args.get("skip_dates")), day)
            for op in self.ops
        )

    def series(self, series_id: Any) -> TaskSeries | None:
        return self.series_index.get(series_id) if isinstance(series_id, str) else None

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


def task_at(t: Task, today: date) -> str:
    """Ngày giờ hiện có của việc, đặt ngay sau tên việc trên thẻ duyệt: mô hình chọn việc, người dùng nhìn đây để nhận ra
    việc được chọn có đúng không (nhất là khi nhiều việc cùng tên). Rỗng khi việc chưa có ngày."""
    if not t.date:
        return ""
    clock = f" {fmt_clock(t.start)}" if t.start is not None else ", chưa có giờ"
    return f" ({_day_label(t.date, today)}{clock})"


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
    if t.repeat_series_id and t.repeat_on:
        v.update(series_id=t.repeat_series_id, occurrence_date=t.repeat_on)
    if t.remind_before is not None:
        v["remind_before"] = t.remind_before
    if t.created_at:
        v["created_at"] = t.created_at
    return v


def _candidate(ctx: Ctx, t: Task, aliases: dict[str, list[str]], *, created: bool = False) -> dict[str, Any]:
    """Một ứng viên gọn của get_tasks để mô hình chọn đúng việc: id, tên, ngày giờ, thời lượng, trạng thái, nhãn, hạn,
    biệt danh đã xác nhận. Buổi lặp có id dạng <series_id>:YYYY-MM-DD."""
    v: dict[str, Any] = {"id": t.id, "title": t.title, "status": t.status, "duration": t.duration, "label": ctx.label_name(t.label_id)}
    if t.date:
        v["date"] = t.date
    if t.start is not None:
        v["start"] = fmt_clock(t.start)
    if t.due:
        v["due"] = t.due
    if t.urgent:
        v["urgent"] = True
    if t.repeat_series_id:
        v["series_id"] = t.repeat_series_id
    if t.remind_before is not None:
        v["remind_before"] = t.remind_before
    if names := aliases.get(t.id):
        v["alias"] = names
    if created and t.created_at:
        v["created_at"] = t.created_at
    return v


def _pending_events(ctx: Ctx, day: str) -> list[Ev]:
    """Khối mà các đề xuất đang chờ sẽ chiếm, để không đề xuất trùng nhau."""
    out: list[Ev] = []
    for op in ctx.ops:
        a = op.args
        if op.type in SERIES_OPS:
            if (
                a["first_date"] <= day
                and (not a.get("until") or day <= a["until"])
                and _op_occurs(a, date.fromisoformat(day))
                and day not in (a.get("skipped") or [])
            ):
                out.append(Ev(op.id, a["title"], day, a["start"], a["duration"], False))
        elif op.type in ("schedule", "move", "add_task") and a.get("date") == day and a.get("start") is not None:
            out.append(Ev(a.get("task_id") or op.id, a.get("title", ""), day, a["start"], a["duration"], False))
        elif op.type == "update_series":
            s = ctx.series(a.get("series_id"))
            if s and not a.get("stop") and not a.get("skip_dates") and s.start is not None and _update_occurs(ctx, a, s, day):
                out.append(Ev(f"{s.id}:{day}", a.get("title") or s.title, day, s.start, a.get("duration") or s.duration, False))
        elif (
            op.type == "update_task"
            and a.get("duration") is not None
            and not a.get("clear_time")
            and a.get("status") not in ("later", "inbox")
        ):
            t = ctx.task(a.get("task_id", ""))
            if t and t.status == "scheduled" and t.date == day and t.start is not None:
                out.append(Ev(t.id, a.get("title") or t.title, day, t.start, a["duration"], False))
    return out


SERIES_OPS = ("add_series", "move_series", "reschedule_series")


def _op_rule(a: dict[str, Any]) -> tuple[list[int], int, int | None]:
    """(các thứ, số tuần, ngày trong tháng) của một đề xuất chuỗi."""
    month_day = clean_month_day(a.get("month_day")) if a.get("monthly") else None
    every = a.get("every_weeks")
    return a["weekdays"], every if isinstance(every, int) and 1 <= every <= MAX_EVERY_WEEKS else 1, month_day


def _op_occurs(a: dict[str, Any], d: date) -> bool:
    weekdays, every, month_day = _op_rule(a)
    return occurs(date.fromisoformat(a["first_date"]), d, weekdays, every, month_day)


def _follows_template(t: Task, s: TaskSeries) -> bool:
    """Bản ghi của buổi lặp còn đúng mẫu chuỗi (chưa dời, chưa đổi giờ, chưa xong): đổi lịch chuỗi thì nó đi theo lịch mới."""
    return t.status == "scheduled" and t.date == t.repeat_on and t.start == s.start


def _new_until(a: dict[str, Any], s: TaskSeries) -> str | None:
    """Ngày kết thúc của chuỗi sau đề xuất update_series ('' = bỏ ngày kết thúc)."""
    return s.until if a.get("until") is None else (a["until"] or None)


def _kept_occurrence(ctx: Ctx, s: TaskSeries, day: str) -> bool:
    """Kỳ này của chuỗi đã có bản ghi sửa riêng (dời, đổi giờ, xong): sửa cả chuỗi không đụng tới nó."""
    return any(t.repeat_series_id == s.id and t.repeat_on == day and not _follows_template(t, s) for t in ctx.snap.tasks)


def _update_occurs(ctx: Ctx, a: dict[str, Any], s: TaskSeries, day: str) -> bool:
    """Chuỗi có buổi theo mẫu mới vào ngày này sau đề xuất update_series (không tính kỳ đã sửa riêng)."""
    until = _new_until(a, s)
    if day < a["from_date"] or (until and day > until) or _kept_occurrence(ctx, s, day):
        return False
    return series_occurs(s.model_copy(update={"until": None}), date.fromisoformat(day))


def _follows_rescheduled(ctx: Ctx, t: Task) -> bool:
    cut = ctx.rescheduled_from(t.repeat_series_id) if t.repeat_series_id and t.repeat_on else None
    s = next((x for x in ctx.snap.task_series if x.id == t.repeat_series_id), None) if cut else None
    return bool(cut and s and t.repeat_on and t.repeat_on >= cut and _follows_template(t, s))


def _skip_frees(ctx: Ctx, t: Task) -> bool:
    """Bản ghi buổi lặp mà đề xuất nghỉ đang chờ sẽ bỏ (khớp app: chưa xong, ngày gốc và ngày đang xếp đều trong khoảng nghỉ)."""
    return t.status == "scheduled" and ctx.skip_pending(t.repeat_series_id, t.repeat_on) and ctx.skip_pending(t.repeat_series_id, t.date)


def _moved_ids(ctx: Ctx) -> set[str]:
    """Việc đã có đề xuất trong lượt này (để không đề xuất hai lần cho cùng một việc)."""
    return {op.args["task_id"] for op in ctx.ops if op.type in ("schedule", "move", "complete", "update_task", "move_series")}


def day_tasks(ctx: Ctx, day: str) -> list[Task]:
    """Việc của một ngày: bản ghi thật cộng các buổi lặp ảo chưa có bản ghi (id dạng series:YYYY-MM-DD).
    Mọi công cụ đọc lịch và tính tải dùng chung hàm này để thấy cùng một lịch như app."""
    return ctx.events_by_day.get(day, []) + ctx.virtual_on(day)


def day_events(ctx: Ctx, day: str) -> list[Ev]:
    """Khối đã có giờ trong ngày (gồm việc đã xong và buổi lặp ảo), sắp theo giờ."""
    return events_of(day_tasks(ctx, day), day)


def _busy(ctx: Ctx, day: str, ignore_id: str | None = None) -> list[Ev]:
    # chỉ việc được xếp, dời, đổi thời lượng hay gỡ khỏi lịch mới rời khối cũ; việc đánh dấu xong vẫn chiếm chỗ
    moved = {
        op.args["task_id"]
        for op in ctx.ops
        if op.type in ("schedule", "move")
        or (
            op.type == "update_task"
            and (op.args.get("status") in ("later", "inbox") or op.args.get("duration") is not None or op.args.get("clear_time"))
        )
    }
    moved |= {t.id for t in ctx.snap.tasks if t.date == day and (_follows_rescheduled(ctx, t) or _skip_frees(ctx, t))}
    base = [e for e in day_events(ctx, day) if e.id not in moved and e.id != ignore_id]
    return base + [e for e in _pending_events(ctx, day) if e.id != ignore_id]


def _merge(intervals: list[tuple[int, int]]) -> list[tuple[int, int]]:
    out: list[tuple[int, int]] = []
    for s, e in sorted(intervals):
        if out and s <= out[-1][1]:
            out[-1] = (out[-1][0], max(out[-1][1], e))
        elif e > s:
            out.append((s, e))
    return out


def external_minutes(ctx: Ctx, day: str, cover: list[Ev], lo: int = 0, hi: int = 1440) -> int:
    """Phút bận Google Calendar trong [lo, hi) mà các khối `cover` chưa chiếm (để chỗ trùng không bị cộng hai lần)."""
    taken = _merge([(max(e.start, lo), min(e.start + e.duration, hi)) for e in cover])
    total = 0
    for s, e in _merge([(max(b.start, lo), min(b.start + b.duration, hi)) for b in _calendar_busy(ctx, day)]):
        total += e - s - sum(max(0, min(e, te) - max(s, ts)) for ts, te in taken)
    return total


def day_load(ctx: Ctx, day: str, ignore_id: str | None = None) -> int:
    """Phút bận trong ngày: khối sẵn có (trừ việc đang được dời đi), các đề xuất đang chờ và giờ bận Google.
    Trần HARD_DAY_CAP ở check_slot, guard và trần mềm của propose_week_plan đều đo bằng hàm này."""
    busy = _busy(ctx, day, ignore_id)
    return sum(e.duration for e in busy) + external_minutes(ctx, day, busy)


def _search_busy(ctx: Ctx, day: str, ignore_id: str | None = None, label_id: str | None = None) -> list[Ev]:
    """Như _busy, cộng các khoảng bị luật đã nhớ chặn. Chỉ dùng để TÌM giờ, không dùng để tính tải ngày."""
    extra = [Ev(f"rule:{m.id}", m.text, day, s, e - s, False) for s, e, m in memory.blocks(ctx.snap.memories, day, label_id)]
    return sorted(_busy(ctx, day, ignore_id) + _calendar_busy(ctx, day) + extra, key=lambda e: (e.start, -e.duration))


def _calendar_busy(ctx: Ctx, day: str) -> list[Ev]:
    return [
        Ev(f"google-busy:{i}", "Bận (Google Calendar)", day, block.start, block.duration, False)
        for i, block in enumerate(ctx.snap.external_busy)
        if block.date == day
    ] + [
        Ev(f"extra:{i}", "Bận (phần lịch bổ sung)", day, block.start, block.duration, False)
        for i, block in enumerate(ctx.snap.additional_busy)
        if block.date == day
    ]


BREAKS_RULE_NOTE = (
    "Đề xuất này trái điều người dùng đã nhớ: giao diện để trống ô chọn, người dùng phải tự tích nếu đồng ý. "
    "Chỉ làm vậy khi chính người dùng chọn giờ này; nói rõ trong câu trả lời là trái điều đã nhớ và gợi ý một giờ hợp luật nếu có."
)


def _breaks_rule(ctx: Ctx, day: str, start: int, duration: int, label_id: str | None = None) -> str:
    m = memory.violation(ctx.snap.memories, day, start, duration, label_id)
    return m.text if m else ""


def _earliest_today(ctx: Ctx, day: str) -> int:
    return max(GRID_START, ctx.snap.now_minutes) if day == ctx.snap.today else GRID_START


def slot_review(ctx: Ctx, day: str, start: int, duration: int, ignore_id: str | None = None) -> tuple[str | None, list[dict], int | None]:
    """Kiểm một khối giờ. Trả (lỗi cứng, các khối trùng giờ, tổng phút bận nếu vượt HARD_DAY_CAP).

    Lỗi cứng là vi phạm thật, không đề xuất được: ngày sai hay đã qua, giờ hôm nay đã qua, ngoài lưới Lịch, ngoài khung
    buổi người dùng nói. Trùng giờ và quá tải là chuyện người dùng có thể chủ động chọn: xem slot_flags.
    """
    try:
        d = date.fromisoformat(day)
    except ValueError:
        return f"Ngày {day} không hợp lệ, dùng YYYY-MM-DD.", [], None
    if day not in ctx.snap.covered_dates and (ctx.snap.incomplete_calendar or day in ctx.snap.incomplete_calendar_dates):
        return "Chưa có đủ lịch ngày này để kiểm tra giờ trống.", [], None
    if d < ctx.today:
        return "Không xếp vào ngày đã qua.", [], None
    if start % TIME_STEP:
        return f"Giờ bắt đầu phải chia hết cho {TIME_STEP} phút.", [], None
    # Lưới Lịch của app (0:00–24:00) là giới hạn cứng; khung 8:00–22:00 chỉ là mặc định khi Trợ lý TỰ tìm giờ.
    earliest = _earliest_today(ctx, day)
    if start < earliest:
        if earliest > GRID_START:
            return f"Giờ này hôm nay đã qua: sớm nhất là {fmt_clock(earliest)}.", [], None
        return (
            f"Lịch chỉ hiển thị từ {fmt_clock(GRID_START)} đến 24:00: chọn giờ từ {fmt_clock(GRID_START)} và nói rõ với người dùng.",
            [],
            None,
        )
    if start + duration > GRID_END:
        return f"Lịch chỉ hiển thị từ {fmt_clock(GRID_START)} đến 24:00: việc phải kết thúc trước nửa đêm. Nói rõ với người dùng.", [], None
    # khung buổi người dùng nói ("tối mai") kết thúc ở mốc mặc định 22:00 chỉ giới hạn việc TỰ tìm giờ
    wins = [(w0, GRID_END if w1 >= DAY_END else w1) for w0, w1 in ctx.windows.get(day, [])]
    if wins and not any(w0 <= start and start + duration <= w1 for w0, w1 in wins):
        shown = ", ".join(f"{fmt_clock(w0)}–{fmt_clock(w1)}" for w0, w1 in wins)
        return (
            f"Ngoài khung buổi người dùng nói ({shown}). Chọn giờ trong khung; "
            "nếu khung đã kín thì nói rõ và đề xuất khung khác hoặc hỏi lại, đừng tự chuyển sang buổi khác.",
            [],
            None,
        )
    conflicts = [
        {"title": e.title, "time": f"{fmt_clock(e.start)}–{fmt_clock(e.start + e.duration)}"}
        for e in _busy(ctx, day, ignore_id) + _calendar_busy(ctx, day)
        if overlaps(e.start, e.duration, start, duration)
    ]
    load = day_load(ctx, day, ignore_id) + duration
    return None, conflicts, (load if load > HARD_DAY_CAP else None)


def check_slot(ctx: Ctx, day: str, start: int, duration: int, ignore_id: str | None = None) -> str | None:
    """Kiểm chặt cho giờ Trợ lý TỰ chọn: lý do sai (kể cả trùng giờ, quá tải), hoặc None nếu đặt được."""
    hard, conflicts, over = slot_review(ctx, day, start, duration, ignore_id)
    if hard:
        return hard
    if over:
        return f"Ngày này sẽ bận quá {HARD_DAY_CAP // 60} giờ (tính cả giờ bận Google). Chọn ngày khác, hoặc nói rõ với người dùng."
    if conflicts:
        return f"Trùng giờ với “{conflicts[0]['title']}” ({conflicts[0]['time']})."
    return None


SOFT_HINT = " Nếu chính người dùng nói rõ giờ này thì gọi lại với user_specified=true: đề xuất sẽ mang cờ thay vì bị chặn."


def _slot_err(message: str) -> dict[str, Any]:
    """Lỗi của slot_flags: trùng giờ hay quá tải khi Trợ lý tự chọn giờ (kèm SOFT_HINT) là TIME_CONFLICT, còn lại là giờ sai."""
    return _err("TIME_CONFLICT" if message.endswith(SOFT_HINT) else "INVALID_ARGUMENT", message)


def slot_flags(
    ctx: Ctx,
    day: str,
    start: int,
    duration: int,
    ignore_id: str | None = None,
    user_specified: bool = False,
    task_period: Period | None = None,
) -> tuple[str | None, dict[str, Any]]:
    """Một nguyên tắc cho lựa chọn chủ động của người dùng: giờ họ nói rõ thì đề xuất đúng như nói, kèm cờ
    (conflicts, over_capacity, off_hours, long_duration) để giao diện bỏ tích sẵn hoặc cảnh báo; giờ Trợ lý tự chọn thì
    trùng giờ hay quá tải là lỗi để nó chọn giờ khác. Vi phạm thật (slot_review) luôn là lỗi."""
    if task_period is not None:
        if not isinstance(task_period, str) or task_period not in PERIODS:
            return "Buổi của việc không hợp lệ.", {}
        lower, upper = PERIODS[task_period]
        if start < lower or start + duration > upper:
            return f"Ngoài khung {fmt_clock(lower)}–{fmt_clock(upper)} đã yêu cầu cho riêng việc này.", {}
    hard, conflicts, over = slot_review(ctx, day, start, duration, ignore_id)
    if hard:
        return hard, {}
    if not user_specified and start < NIGHT_END:
        return NIGHT_NOTE, {}
    if not user_specified and (conflicts or over):
        return (check_slot(ctx, day, start, duration, ignore_id) or "") + SOFT_HINT, {}
    flags: dict[str, Any] = {"task_period": task_period} if task_period else {}
    if conflicts:
        flags["conflicts"] = conflicts
    if over:
        flags["over_capacity"] = over
    if odd := off_hours(start, duration):
        flags["off_hours"] = odd
    if duration > LONG_DURATION:
        flags["long_duration"] = duration
    return None, flags


NIGHT_NOTE = (
    f"Trợ lý không tự chọn giờ trước {fmt_clock(NIGHT_END)}. Chọn giờ khác (find_free_slots), hoặc nói rõ với người dùng. "
    "Nếu chính người dùng nói rõ giờ này thì gọi lại với user_specified=true."
)


AFTER_DUE_NOTE = (
    "Đề xuất này sau hạn chót: giao diện để trống ô chọn, người dùng phải tự tích nếu đồng ý. "
    "Hãy nói rõ trong câu trả lời và gợi ý một giờ còn kịp hạn nếu có (gọi find_free_slots cho ngày hạn)."
)


def past_deadline(day: str, start: int | None, duration: int, due: str | None, due_time: int | None) -> bool:
    return bool(due and (day > due or (day == due and due_time is not None and start is not None and start + duration > due_time)))


def _after_due(t: Task, day: str, start: int) -> str:
    """Cảnh báo gắn vào đề xuất khi xếp hay dời việc sang sau hạn chót (người dùng vẫn có thể muốn vậy)."""
    if t.due and past_deadline(day, start, t.duration, t.due, t.due_time):
        d = date.fromisoformat(t.due)
        return f" · sau hạn chót {d.day}/{d.month}"
    return ""


OFF_HOURS_NOTE = (
    f"Ngoài khung thường {fmt_clock(DEFAULT_EARLIEST).lstrip('0')}–{fmt_clock(DAY_END)}: giờ bạn tự chọn thì nói rõ; người dùng nói "
    "giờ này thì đề xuất đúng như nói, nhắc nhẹ, không hỏi lại."
)
CONFLICT_NOTE = (
    "Đề xuất trùng giờ (conflicts): giao diện để trống ô chọn, người dùng tự tích nếu vẫn muốn. "
    "Nói rõ trùng với việc nào và gợi ý một giờ trống nếu có; không tự đổi giờ người dùng đã nói."
)
OVER_NOTE = f"Ngày này sẽ bận hơn {HARD_DAY_CAP // 60} giờ (over_capacity, phút): nhắc nhẹ, không hỏi chặn."
LONG_NOTE = f"Thời lượng trên {LONG_DURATION // 60} giờ (long_duration): giao diện nhắc người dùng kiểm lại; không hỏi chặn."
FLAG_NOTES = {"conflicts": CONFLICT_NOTE, "over_capacity": OVER_NOTE, "off_hours": OFF_HOURS_NOTE, "long_duration": LONG_NOTE}
# cờ máy chủ gắn vào đề xuất: guard tính lại, không tin cờ có sẵn (khớp DISPLAY_ARGS ở src/lib/agentOps.ts)
FLAG_KEYS = ("deadline_minute", "after_due", "breaks_rule", "conflicts", "over_capacity", "off_hours", "long_duration", "recheck")


def off_hours(start: int | None, duration: int) -> str:
    """'muộn' / 'sớm' khi khối nằm ngoài khung mặc định Trợ lý tự tìm giờ; rỗng nếu trong khung."""
    if start is None:
        return ""
    if start + duration > DAY_END:
        return "muộn"
    return "sớm" if start < DEFAULT_EARLIEST else ""


def _op_reply(op: Op, after_due: str | None = None, broke: str = "", flags: dict[str, Any] | None = None) -> dict[str, Any]:
    out: dict[str, Any] = {"ok": True, "op_id": op.id, "preview": op.preview}
    notes = []
    if after_due:
        out["after_due"] = after_due
        notes.append(AFTER_DUE_NOTE)
    if broke:
        out["breaks_rule"] = broke
        notes.append(BREAKS_RULE_NOTE)
    for k, v in (flags or {}).items():
        out[k] = v
        if k in FLAG_NOTES:
            notes.append(FLAG_NOTES[k])
    return out | ({"note": " ".join(notes)} if notes else {})


def duplicate_draft(ctx: Ctx, title: str, day: str | None) -> Op | None:
    key = _norm(title)
    return next(
        (op for op in ctx.ops if op.type == "add_task" and op.args.get("date") == day and _norm(op.args.get("title") or "") == key), None
    )


def alias_targets(ctx: Ctx, query: str) -> set[str]:
    key = _norm(query)
    return {m.task_id for m in ctx.snap.memories if m.alias and m.task_id and _norm(m.alias) == key}


def aliases_by_task(ctx: Ctx) -> dict[str, list[str]]:
    """Biệt danh người dùng đã xác nhận (ghi nhớ có alias + task_id), theo id việc."""
    out: dict[str, list[str]] = defaultdict(list)
    for m in ctx.snap.memories:
        if m.alias and m.task_id:
            out[m.task_id].append(m.alias)
    return out


# ------------------------------------------------------------------ đúng việc: việc cùng tên, biệt danh
#
# Mô hình đọc câu tiếng Việt và điền evidence (đoạn người dùng nói + ngày/giờ/thời lượng/nhãn/hạn HIỆN CÓ của việc nguồn).
# Mã chỉ so cấu trúc: trường đã lưu bằng nhau, chữ số có trong lời người dùng, độ trùng từ của đoạn trích. Không đọc câu.

EVIDENCE_KEYS = ("date", "start", "duration", "label_id", "due")
TARGET_OPS = ("schedule", "move", "complete", "update_task")
# buổi lặp ảo cùng tên được tính là việc cùng tên trong khoảng này quanh hôm nay (và quanh ngày của việc được chọn)
PEER_PAST_DAYS = 7
PEER_AHEAD_DAYS = 21


def _peer_days(ctx: Ctx, t: Task) -> list[str]:
    days = {ctx.today + timedelta(days=i) for i in range(-PEER_PAST_DAYS, PEER_AHEAD_DAYS)}
    if t.date and _valid_date(t.date):
        d = date.fromisoformat(t.date)
        days |= {d + timedelta(days=i) for i in range(-7, 8)}
    return sorted(d.isoformat() for d in days)


def peers(ctx: Ctx, t: Task, kind: str | None = None) -> list[Task]:
    """Việc chưa xong (và buổi lặp ảo trong khoảng xét) cùng tên đã bỏ dấu với t, trừ chính t.
    kind="schedule": chỉ việc chưa có giờ (xếp giờ chỉ áp cho việc chưa có giờ); kind="plan": cùng trạng thái giờ với t."""
    key = _norm(t.title)
    # Các buổi của CÙNG một chuỗi lặp khác nhau ở ngày (thẻ nêu rõ ngày giờ gốc), không phải việc cùng tên khác nhau.
    own = t.repeat_series_id or (t.id.split(":", 1)[0] if ":" in t.id else None)

    def sibling(x: Task) -> bool:
        return own is not None and (x.repeat_series_id == own or x.id.startswith(f"{own}:"))

    out = [x for x in ctx.snap.tasks if x.id != t.id and x.status != "done" and _norm(x.title) == key and not sibling(x)]
    if any(_norm(s.title) == key for s in ctx.snap.task_series):
        seen = {x.id for x in out}
        for day in _peer_days(ctx, t):
            out += [v for v in ctx.virtual_on(day) if v.id != t.id and v.id not in seen and _norm(v.title) == key and not sibling(v)]
    timed = t.status == "scheduled" and t.start is not None
    if kind == "schedule" or (kind == "plan" and not timed):
        out = [x for x in out if not (x.status == "scheduled" and x.start is not None)]
    elif kind == "plan":
        out = [x for x in out if x.status == "scheduled" and x.start is not None]
    return out


def interchangeable(a: Task, b: Task) -> bool:
    """Hai bản cùng tên, cùng nhãn, thời lượng, hạn, cờ gấp và đều chưa có ngày giờ: chọn bản nào cũng như nhau."""
    same = (a.label_id, a.duration, a.due, bool(a.urgent)) == (b.label_id, b.duration, b.due, bool(b.urgent))
    return same and not (a.date or b.date) and a.start is None and b.start is None


def distinct_peers(ctx: Ctx, t: Task, kind: str | None = None) -> list[Task]:
    return [p for p in peers(ctx, t, kind) if not interchangeable(t, p)]


def _number_forms(key: str, value: Any) -> list[list[int]]:
    """Các cách người dùng viết trường này bằng chữ số; mỗi phần tử là một nhóm số phải cùng có mặt."""
    if key in ("date", "due"):
        d = date.fromisoformat(value)
        return [[d.day]] + ([[d.weekday() + 2]] if d.weekday() < 6 else [])  # ngày trong tháng, hoặc "thứ 2".."thứ 7"
    if key == "start":
        minute = value % 60
        return [[h] + ([minute] if minute else []) for h in memory.hour_forms(value)]
    if key == "duration":
        h, minute = divmod(value, 60)
        forms = [[value]]
        if h:
            forms.append([h, minute] if minute else [h])
            if minute == 30:
                forms.append([h, 5])  # "1,5 tiếng"
        return forms
    return []


def _take_forms(pool: Any, forms: list[list[int]]) -> bool:
    for form in forms:
        need = defaultdict(int)
        for n in form:
            need[n] += 1
        if all(pool[n] >= c for n, c in need.items()):
            for n, c in need.items():
                pool[n] -= c
            return True
    return False


def _evidence_problem(ctx: Ctx, t: Task, cands: list[Task], evidence: dict[str, Any] | None, destination: dict[str, Any]) -> str | None:
    """Lý do evidence chưa chỉ ra đúng việc t trong cands, hoặc None.
    (1) quote trùng đủ từ nội dung với lời người dùng; (2) các trường evidence bằng đúng trường đã lưu của MỘT việc và đó là t
    (trường bằng giá trị đích như ngày giờ mới không bao giờ dùng để chọn việc nguồn); (3) trường có số phải có số đó trong lời
    người dùng (sau khi trừ các số của đích). Lời người dùng không còn chữ số nào: ngày/giờ nói bằng chữ được nhận khi đoạn
    trích có thêm từ ngoài tên việc (sổ yêu cầu đối chiếu thêm source_date/source_start)."""
    from .intent import QUOTE_OVERLAP, content, overlap, words  # intent nhập tools: nhập muộn tránh vòng

    if not evidence:
        return (
            "Có việc cùng tên khác ngày giờ, thời lượng hay nhãn. Truyền evidence (quote + trường hiện có người dùng nói về việc đó) "
            "hoặc hỏi lại."
        )
    said = content(ctx.user_message)
    quote = content(str(evidence.get("quote") or ""))
    if overlap(quote, said) < QUOTE_OVERLAP:
        return "evidence.quote phải lấy từ lời người dùng."
    pool = memory.digit_tokens(ctx.user_message)
    for key, value in destination.items():
        if key in ("date", "due", "start", "duration") and value not in (None, ""):
            _take_forms(pool, _number_forms(key, value))
    numeric = +pool
    qualified = bool((quote & said) - words(t.title))
    usable: dict[str, Any] = {}
    for key in EVIDENCE_KEYS:
        value = evidence.get(key)
        if value is None or destination.get(key) == value:
            continue
        if getattr(t, key) != value:
            return f"evidence.{key} không khớp việc đã chọn (id {t.id}): evidence tả việc nguồn đúng như đang lưu."
        if key == "label_id":
            ok = overlap(content(ctx.label_name(value)), said) >= QUOTE_OVERLAP
        elif numeric:
            ok = _take_forms(pool, _number_forms(key, value))
        else:
            ok = key in ("date", "start") and qualified
        if ok:
            usable[key] = value
    if not usable:
        return "evidence chưa có trường nào người dùng thật sự nói về việc nguồn (ngày giờ đích không chỉ ra việc nguồn). Hỏi lại."
    if [c.id for c in cands if all(getattr(c, k) == v for k, v in usable.items())] != [t.id]:
        return "evidence chưa phân biệt được một việc duy nhất. Hỏi lại."
    return None


def _ask_which(ctx: Ctx, message: str, cands: list[Task], **details: Any) -> dict[str, Any]:
    aliases = aliases_by_task(ctx)
    return _err(
        "NEED_CONFIRMATION", message, candidates=[_candidate(ctx, c, aliases, created=True) for c in cands[:MAX_FALLBACK]], **details
    )


def _siblings(ctx: Ctx, t: Task) -> list[Task]:
    """Các buổi khác (chưa xong) của cùng chuỗi lặp với buổi t, trong khoảng ngày quanh t."""
    own = t.repeat_series_id or (t.id.split(":", 1)[0] if ":" in t.id else None)
    if own is None:
        return []
    out = {x.id: x for x in ctx.snap.tasks if x.id != t.id and x.status != "done" and x.repeat_series_id == own}
    for day in _peer_days(ctx, t):
        out.update({v.id: v for v in ctx.virtual_on(day) if v.id != t.id and v.id.startswith(f"{own}:")})
    return [x for x in out.values() if x.date]


def sibling_error(ctx: Ctx, t: Task, destination: dict[str, Any]) -> dict[str, Any] | None:
    """Buổi lặp khác nhau ở ngày (thẻ nêu ngày giờ gốc), nên không cần evidence như việc cùng tên. Nhưng nếu sau khi trừ số của
    đích và của chính buổi t, lời người dùng còn số ngày hay thứ của MỘT buổi khác cùng chuỗi ("dời buổi thứ 3 sang thứ 5"
    mà chọn buổi thứ 5) thì hỏi lại."""
    if not ctx.user_message or not t.date or not _valid_date(t.date):
        return None
    pool = memory.digit_tokens(ctx.user_message)
    for key, value in destination.items():
        if key in ("date", "start") and value not in (None, ""):
            _take_forms(pool, _number_forms(key, value))
    _take_forms(pool, _number_forms("date", t.date))
    named = [x for x in _siblings(ctx, t) if x.date != t.date and any(all(pool[n] > 0 for n in f) for f in _number_forms("date", x.date))]
    if not named:
        return None
    return _ask_which(ctx, "Người dùng nói ngày hay thứ của một buổi khác trong chuỗi này. Chọn đúng buổi đó hoặc hỏi lại.", [t, *named])


def selection_error(
    ctx: Ctx,
    task_id: Any,
    evidence: dict[str, Any] | None,
    group: bool = False,
    *,
    destination: dict[str, Any] | None = None,
    kind: str | None = None,
) -> dict[str, Any] | None:
    """Bất biến 1: không chọn giữa các việc cùng tên mà không có bằng chứng. Bản giống hệt (interchangeable) thì chọn bản nào
    cũng được; chọn cả nhóm (group) cũng được. Câu rỗng (gọi nội bộ, kiểm thử) thì bỏ qua: câu người dùng thật luôn có chữ."""
    if group or not ctx.user_message or not isinstance(task_id, str) or not (t := ctx.task(task_id)):
        return None
    others = distinct_peers(ctx, t, kind)
    if not others:
        return sibling_error(ctx, t, destination or {})
    if not (problem := _evidence_problem(ctx, t, [t, *others], evidence, destination or {})):
        return None
    return _ask_which(ctx, problem, [t, *others])


def _alias_state(ctx: Ctx, task_id: str) -> str:
    t = ctx.task(task_id)
    if t is None:
        return "omitted" if ctx.snap.omitted.get("tasks") else "missing"
    if t.status == "done":
        return "done"
    if t.status == "scheduled" and t.date and t.date < ctx.snap.today:
        return "past"
    return "live"


def alias_binding(ctx: Ctx, text: str | None = None) -> list[dict[str, Any]]:
    """Biệt danh đã lưu có mặt (nguyên cụm từ, bỏ dấu) trong lời người dùng: việc nó gắn và trạng thái việc đó
    (live, done, missing, omitted khi ảnh chụp thiếu việc, past khi việc đã qua ngày mà chưa xong)."""
    said = f" {_norm(ctx.user_message if text is None else text)} "
    out = []
    for m in ctx.snap.memories:
        key = _norm(m.alias or "")
        if key and m.task_id and f" {key} " in said:
            out.append({"memory_id": m.id, "alias": m.alias, "task_id": m.task_id, "state": _alias_state(ctx, m.task_id)})
    return out


ALIAS_STATE_NOTES = {
    "done": "Việc gắn biệt danh đã xong. Hỏi lại, không chọn việc khác.",
    "missing": "Việc gắn biệt danh không còn. Hỏi lại; có thể gợi ý quên biệt danh (propose_forget).",
    "omitted": "Việc gắn biệt danh có thể nằm ngoài ảnh chụp. Hỏi ngày cụ thể, không chọn việc khác.",
    "past": "Việc gắn biệt danh đã qua ngày mà chưa xong. Hỏi lại có đúng việc này không, không chọn việc khác.",
}


def alias_error(
    ctx: Ctx, task_id: Any, evidence: dict[str, Any] | None, destination: dict[str, Any] | None = None
) -> tuple[dict[str, Any] | None, bool]:
    """Bất biến 3: câu nhắc biệt danh gắn với X thì đề xuất phải nhắm X và X còn sống. Trả (lỗi, biệt danh đã chỉ đúng việc)."""
    from .intent import QUOTE_OVERLAP, content, overlap

    bound = alias_binding(ctx) if ctx.user_message else []
    if not bound or not isinstance(task_id, str):
        return None, False
    own = next((b for b in bound if b["task_id"] == task_id), None)
    if own:
        if own["state"] == "live":
            return None, True
        t = ctx.task(task_id)
        if own["state"] == "past" and t and not _evidence_problem(ctx, t, [t, *peers(ctx, t)], evidence, destination or {}):
            return None, True
        return _err("NEED_CONFIRMATION", ALIAS_STATE_NOTES[own["state"]], alias_target=own), False
    rest = f" {_norm(ctx.user_message)} "
    for b in bound:
        rest = rest.replace(f" {_norm(b['alias'])} ", " ")
    t = ctx.task(task_id)
    if t and overlap(content(t.title), content(rest)) >= QUOTE_OVERLAP:
        return None, False  # việc này được gọi bằng chính tên nó, ngoài cụm biệt danh
    states = {b["state"] for b in bound}
    note = " ".join(ALIAS_STATE_NOTES[s] for s in ("missing", "done", "omitted", "past") if s in states)
    names = ", ".join(f"“{b['alias']}” (id {b['task_id']})" for b in bound)
    return _err(
        "NEED_CONFIRMATION",
        f"Người dùng gọi biệt danh {names}, gắn với việc khác; không đổi sang việc này. {note}".strip(),
        alias_target=bound,
    ), False


def target_error(
    ctx: Ctx,
    kind: str,
    task_id: Any,
    evidence: dict[str, Any] | None,
    group: bool = False,
    destination: dict[str, Any] | None = None,
    bulk: bool = False,
) -> dict[str, Any] | None:
    """Chốt chặn chung (run_tool và guard_ops): biệt danh trước, rồi việc cùng tên, rồi việc khác tên cùng chủ đề.
    bulk: yêu cầu khai báo cả nhóm ("dời hết việc chiều nay"): người dùng chọn theo tập nên không đòi gọi tên từng việc;
    việc cùng tên vẫn cần bằng chứng như thường."""
    err, named = alias_error(ctx, task_id, evidence, destination)
    if err or named:
        return err
    return selection_error(ctx, task_id, evidence, group, destination=destination, kind=kind) or name_error(
        ctx, task_id, evidence, group or bulk, destination
    )


def _title_words(text: str) -> set[str]:
    from .intent import content

    return content(text)


def name_error(
    ctx: Ctx, task_id: Any, evidence: dict[str, Any] | None, group: bool = False, destination: dict[str, Any] | None = None
) -> dict[str, Any] | None:
    """Người dùng không gọi tên việc (tên việc không có chữ nào trong lời người dùng: gõ sai, từ đồng nghĩa) mà có việc chưa
    xong khác tên cùng họ (chung từ hai chữ trong tên, cũng không được gọi): chọn một là đoán trong cả họ -> hỏi lại, trừ khi
    evidence trỏ đúng việc (ngày giờ, thời lượng... đã lưu mà người dùng nói). Không có việc cùng họ thì chỉ gắn cờ
    (unnamed_rivals rỗng, xem rival_args). Biệt danh đã xử lý trước đó."""
    if group or not ctx.user_message or not (t := ctx.task(task_id)) or t.status == "done":
        return None
    said = _title_words(ctx.user_message)
    own = _title_words(t.title)
    if own & said:
        return None
    family = [
        u
        for u in ctx.snap.tasks
        if u.status != "done"
        and _norm(u.title) != _norm(t.title)
        and len(_title_words(u.title) & own) >= 2
        and not _title_words(u.title) & said
    ]
    if not family:
        return None
    if evidence and not _evidence_problem(ctx, t, [t, *family], evidence, destination or {}):
        return None
    aliases = aliases_by_task(ctx)
    return _err(
        "NEED_CONFIRMATION",
        "Lời người dùng không có chữ nào trong tên việc này mà có việc tên gần giống. Hỏi lại việc nào (hoặc truyền evidence).",
        candidates=[_candidate(ctx, x, aliases, created=True) for x in [t, *family[:4]]],
    )


def topic_rivals(ctx: Ctx, t: Task, evidence: dict[str, Any] | None = None, destination: dict[str, Any] | None = None) -> list[Task]:
    """Việc chưa xong khác tên mà lời người dùng khớp ngang việc được chọn (chỉ so chữ, không từ điển): cùng trúng một chữ,
    trúng ít nhất bằng ngần ấy chữ, và không phải việc được chọn được gọi đủ tên còn việc kia thì không. Việc được gọi đủ tên
    chỉ thua việc cũng được gọi đủ tên mà tên dài hơn và chứa nó. Đề xuất vẫn tạo nhưng thẻ để trống ô chọn (also_matches)."""
    if not ctx.user_message or any(b["task_id"] == t.id for b in alias_binding(ctx)):
        return []
    said = _title_words(ctx.user_message)
    own = _title_words(t.title)
    hit = own & said
    if not hit:
        return []
    rivals = []
    for u in ctx.snap.tasks:
        if u.status == "done" or _norm(u.title) == _norm(t.title):
            continue
        theirs = _title_words(u.title)
        other = theirs & said
        if not other & hit:
            continue
        if hit == own:
            if other == theirs and theirs > own:
                rivals.append(u)
        elif len(other) >= len(hit):
            rivals.append(u)
    if rivals and evidence and not _evidence_problem(ctx, t, [t, *rivals], evidence, destination or {}):
        return []
    return rivals


def rival_args(ctx: Ctx, t: Task, evidence: Any = None, destination: dict[str, Any] | None = None) -> dict[str, Any]:
    if ctx.declared_group:
        return {}  # chọn theo tập người dùng nói, không phải đoán một việc theo chữ
    ev = evidence.model_dump(exclude_none=True) if isinstance(evidence, BaseModel) else evidence
    rivals = topic_rivals(ctx, t, ev, destination)
    if rivals:
        return {"also_matches": [{"id": u.id, "title": u.title} for u in rivals[:3]]}
    return {"unnamed": True} if unnamed(ctx, t, ev, destination) else {}


def unnamed(ctx: Ctx, t: Task, evidence: dict[str, Any] | None = None, destination: dict[str, Any] | None = None) -> bool:
    """Người dùng không gọi tên việc (không chữ nào của tên, không biệt danh) và evidence không trỏ ra nó: thẻ để trống ô chọn.
    Chọn theo ngày giờ người dùng nói ("dời việc 9h") thì truyền evidence là đủ."""
    if not ctx.user_message or t.status == "done" or _title_words(t.title) & _title_words(ctx.user_message):
        return False
    if any(b["task_id"] == t.id for b in alias_binding(ctx)):
        return False
    return not (evidence and not _evidence_problem(ctx, t, [t], evidence, destination or {}))


def destination_of(kind: str, a: dict[str, Any]) -> dict[str, Any]:
    """Giá trị đích của đề xuất: không bao giờ được dùng làm bằng chứng cho việc nguồn."""
    if kind in ("schedule", "move"):
        return {"date": a.get("date"), "start": a.get("start")}
    if kind == "update_task":
        return {k: a[k] for k in ("duration", "due", "label_id") if a.get(k) not in (None, "")}
    return {}


def peer_args(ctx: Ctx, t: Task, evidence: Any = None, destination: dict[str, Any] | None = None, *, single: bool = True) -> dict[str, Any]:
    """peer_ids (việc cùng tên lúc đề xuất, chỉ khi có; app từ chối áp nếu tập này đã đổi), evidence lưu kèm đề xuất, và
    also_matches (việc khác tên lời người dùng khớp ngang, chỉ khi chọn một việc): thẻ để trống ô chọn."""
    ev = evidence.model_dump(exclude_none=True) if isinstance(evidence, BaseModel) else evidence
    ids = [p.id for p in peers(ctx, t)]
    out = ({"peer_ids": ids} if ids else {}) | ({"evidence": ev} if ev else {})
    return out | (rival_args(ctx, t, ev, destination) if single else {})


def task_detail(ctx: Ctx, t: Task, peer_ids: list[str] | None = None) -> str:
    """Phần sau tên việc trên thẻ: ngày giờ gốc; có việc cùng tên thì thêm thời lượng, nhãn, hạn, ngày tạo, buổi lặp."""
    if not peer_ids:
        return task_at(t, ctx.today)
    parts = [
        (_day_label(t.date, ctx.today) + (f" {fmt_clock(t.start)}" if t.start is not None else ", chưa có giờ"))
        if t.date
        else "chưa có ngày"
    ]
    parts += [f"{t.duration} phút", ctx.label_name(t.label_id)]
    if t.due and _valid_date(t.due):
        parts.append(f"hạn {_short_date(t.due)}")
    if t.created_at and _valid_date(t.created_at[:10]):
        parts.append(f"tạo {_short_date(t.created_at[:10])}")
    if t.repeat_series_id:
        parts.append("buổi lặp")
    return f" ({' · '.join(parts)})"


def _existing_candidates(ctx: Ctx, title: str) -> list[Task]:
    """Việc chưa xong có thể chính là việc định thêm, so trên chữ đã bỏ dấu (không từ đồng nghĩa): biệt danh đã lưu, trùng
    hệt tên, hoặc một cụm liền từ ba từ trở lên mà tên kia chỉ dài hơn một hai từ. Bỏ sót thì thẻ vẫn ghi rõ "Thêm"."""
    key = _norm(title)
    aliases = alias_targets(ctx, title)
    matches = []
    for task in ctx.snap.tasks:
        if task.status == "done" or (task.status == "scheduled" and task.date and task.date < ctx.snap.today):
            continue
        name = _norm(task.title)
        short, long = sorted((key, name), key=len)
        size = len(short.split())
        if task.id in aliases or key == name or (size >= 3 and len(long.split()) - size <= 2 and f" {short} " in f" {long} "):
            matches.append(task)
    return matches


def label_args(ctx: Ctx, label_id: Any, new_label: Any) -> tuple[dict[str, Any], str | None]:
    """Nhãn của việc / chuỗi mới: {"label_id"} có sẵn (bỏ trống hay sai thì Cá nhân), hoặc {"new_label"} để app tạo khi áp.
    Nhãn mới trùng tên (bỏ dấu, hoa thường) với nhãn có sẵn thì dùng nhãn đó; trùng nhãn mới của đề xuất khác trong lượt thì
    lấy đúng tên đó, để app chỉ tạo MỘT nhãn. Dùng chung cho công cụ và guard_ops."""
    if new_label is None:
        ok = isinstance(label_id, str) and any(lb.id == label_id for lb in ctx.snap.labels)
        return {"label_id": label_id if ok else "canhan"}, None
    if label_id:
        return {}, "Chỉ truyền label_id (nhãn có sẵn) hoặc new_label (nhãn mới), không cả hai."
    if not ctx.snap.supports_new_label:
        return {}, "Phiên bản ứng dụng này chưa tạo được nhãn mới. Dùng nhãn có sẵn hoặc bỏ trống."
    name = " ".join(new_label.split()) if isinstance(new_label, str) else ""
    if not name or len(name) > MAX_LABEL_NAME or not _norm(name):
        return {}, f"Tên nhãn mới từ 1 đến {MAX_LABEL_NAME} ký tự."
    key = _norm(name)
    if existing := next((lb for lb in ctx.snap.labels if _norm(lb.name) == key), None):
        return {"label_id": existing.id}, None
    same = next(
        (op.args["new_label"] for op in ctx.ops if isinstance(op.args.get("new_label"), str) and _norm(op.args["new_label"]) == key), name
    )
    return {"new_label": same}, None


def _new_label_text(args: dict[str, Any]) -> str:
    return f" · nhãn mới “{args['new_label']}”" if args.get("new_label") else ""


def _new_op(ctx: Ctx, type_: str, args: dict[str, Any], preview: str, risk: str = "low") -> Op:
    ctx.last_draft_number = max(ctx.last_draft_number, len(ctx.ops)) + 1
    if ctx.declared_group and type_ in ("schedule", "move", "complete", "update_task"):
        args = {**args, "declared_group": True}  # guard_ops phát lại kiểm tra gọi tên đúng như lúc soạn
    op = Op(id=f"op{ctx.last_draft_number}", type=type_, args=args, preview=preview, risk=risk)  # type: ignore[arg-type]
    ctx.ops.append(op)
    return op


class AddSeriesArgs(BaseModel):
    """Đề xuất một chuỗi lịch lặp (cùng giờ) từ first_date đến until: hoạt động có tên, có giờ, lặp lại và hiện trên lịch
    (lịch dạy, lịch học, đi làm, tập luyện, họp định kỳ…). Hằng tuần: một hay nhiều thứ; hằng ngày = cả 7 thứ. Trùng giờ
    không chặn: đề xuất liệt kê các buổi trùng (conflicts). Người dùng sẽ duyệt."""

    title: str = Field(min_length=1, max_length=120, description="tên các buổi trong chuỗi")
    first_date: IsoDate = Field(description="ngày bắt đầu chuỗi (buổi đầu tiên), YYYY-MM-DD, không trước hôm nay")
    until: IsoDate | None = Field(
        None,
        description=(
            "ngày kết thúc chuỗi (tính cả ngày này), YYYY-MM-DD; người dùng không nói thì bỏ trống: mặc định "
            f"{SERIES_DEFAULT_WEEKS} lần lặp"
        ),
    )
    weekdays: list[int] | SkipJsonSchema[None] = Field(
        None, min_length=1, max_length=7, description="các thứ lặp lại: 0 = thứ 2, …, 6 = Chủ nhật; bỏ trống khi monthly"
    )
    every_weeks: int = Field(1, ge=1, le=MAX_EVERY_WEEKS, description="2 = cách tuần, 3, 4 = N tuần một lần")
    monthly: bool = Field(False, description="lặp hằng tháng vào ngày của first_date")
    month_day: SkipJsonSchema[int | None] = Field(None, ge=1, le=31)  # chỉ để guard_ops dựng lại đề xuất; mô hình không thấy
    remind_before: RemindArg = Field(None, description=REMIND_DESC)
    start: Clock = Field(description=START_DESC)
    end: Clock | None = Field(None, description="giờ kết thúc 'HH:MM' nếu người dùng nói khoảng giờ (mã tự tính thời lượng)")
    duration: Duration | None = Field(None, description=DURATION_DESC)
    label_id: str | None = Field(None, description="id nhãn; bỏ trống thì là Cá nhân")
    new_label: str | SkipJsonSchema[None] = Field(None, description=NEW_LABEL_DESC)
    skip_conflicts: bool = Field(False, description="true CHỈ khi người dùng muốn bỏ qua các buổi trùng giờ việc khác")


class MoveSeriesArgs(BaseModel):
    """Dời buổi được chỉ định VÀ các buổi cùng thứ sau đó (chuỗi hằng ngày, hằng tháng thì mọi buổi sau đó).
    Chỉ dùng khi người dùng muốn đổi từ buổi này trở đi; dời riêng một buổi thì dùng propose_move."""

    task_id: str = Field(description="id buổi đầu tiên cần đổi, dạng <series_id>:YYYY-MM-DD (lấy từ get_tasks với date)")
    date: IsoDate = Field(description="ngày mới của buổi này, YYYY-MM-DD; các buổi sau theo thứ của ngày mới")
    start: Clock = Field(description=START_DESC)


class RescheduleSeriesArgs(BaseModel):
    """Đổi lịch CẢ một chuỗi lặp từ một ngày trở đi trong MỘT đề xuất: đổi tập thứ trong tuần và/hoặc giờ bắt đầu
    (ví dụ chuỗi thứ 3, 5, 7 đổi sang thứ 2, 4, 6) và/hoặc nhắc. Buổi trước from_date và buổi đã sửa riêng giữ nguyên; tên,
    thời lượng, nhãn, ngày kết thúc, kiểu lặp giữ như cũ. Dời riêng một buổi dùng propose_move; chỉ dời các buổi của MỘT thứ từ một buổi
    trở đi dùng propose_move_series. Người dùng sẽ duyệt."""

    series_id: str = Field(description="id chuỗi: series_id trong kết quả get_tasks (mục series hoặc buổi lặp)")
    from_date: IsoDate | None = Field(None, description="áp lịch mới từ ngày này, YYYY-MM-DD; bỏ trống = từ hôm nay")
    weekdays: list[int] | None = Field(
        None, min_length=1, max_length=7, description="TOÀN BỘ các thứ mới: 0 = thứ 2, …, 6 = Chủ nhật; bỏ trống = giữ các thứ cũ"
    )
    start: Clock | None = Field(None, description=START_DESC + "; giờ bắt đầu mới, bỏ trống = giữ giờ cũ")
    all_weekdays: bool = Field(
        False,
        description=(
            "chỉ đổi giờ (giữ các thứ) cho chuỗi có nhiều thứ: true khi người dùng muốn đổi MỌI thứ (cả lớp, cả chuỗi, mọi buổi); "
            "họ chỉ nói một thứ thì dùng propose_move_series cho buổi đầu tiên của thứ đó"
        ),
    )
    remind_before: RemindEditArg = Field(None, description=REMIND_EDIT_DESC)


def _days_text(weekdays: list[int]) -> str:
    return ", ".join(WEEKDAY_LONG[d] for d in sorted(weekdays))


def _rule_text(weekdays: list[int], every_weeks: int = 1, month_day: int | None = None) -> str:
    return rule_text(weekdays, every_weeks, month_day, list(WEEKDAY_LONG))


def _remind_text(minutes: int | None) -> str:
    if minutes is None:
        return ""
    if minutes == -1:
        return " · nhắc theo cài đặt chung"
    if minutes == 0:
        return " · nhắc đúng giờ"
    return f" · nhắc trước {minutes} phút" if minutes < 60 or minutes % 60 else f" · nhắc trước {minutes // 60} giờ"


def _repeat_support_error(ctx: Ctx, args: dict[str, Any]) -> str | None:
    """App cũ không hiểu cách tuần / hằng tháng / nhắc riêng: nó sẽ tạo chuỗi hằng tuần hoặc lặng lẽ bỏ nhắc. Không đề xuất."""
    if (args.get("every_weeks", 1) > 1 or args.get("monthly")) and not ctx.snap.supports_repeat_every:
        return "Phiên bản ứng dụng này chưa hỗ trợ lặp cách tuần hay hằng tháng. Hãy nhờ người dùng tải lại Nhịp."
    if args.get("remind_before") is not None and not ctx.snap.supports_remind_before:
        return "Phiên bản ứng dụng này chưa hỗ trợ nhắc riêng từng việc. Hãy nhờ người dùng tải lại Nhịp, hoặc chỉnh nhắc chung."
    return None


FULL_SCAN_DAYS = 371  # chuỗi tới khoảng một năm: kiểm từng buổi để liệt kê đủ ngày trùng
MAX_LISTED_CONFLICTS = 100


Occurs = Callable[[date], bool]
SPECIAL_SCAN_DAYS = 800  # chuỗi cách tuần / hằng tháng không lặp lại kiểu trùng sau mỗi tuần: quét trọn chừng này ngày đầu
SPECIAL_WINDOW_DAYS = 84  # 12 tuần: bội chung của chu kỳ 1..4 tuần


def _first_after_passed(ctx: Ctx, first: date, occ: Occurs, start: int, special: bool = False) -> tuple[date, str]:
    """Chuỗi bắt đầu hôm nay mà giờ hôm nay đã qua: bắt đầu từ buổi hợp lệ kế tiếp và nói rõ (không lỗi).
    Chuỗi cách tuần / hằng tháng bắt đầu đúng ngày của buổi kế tiếp để giữ tuần mốc và ngày trong tháng."""
    if first == ctx.today and occ(first) and start < _earliest_today(ctx, first.isoformat()):
        nxt = first + timedelta(days=1)
        nxt_occ = next((nxt + timedelta(days=i) for i in range(62) if occ(nxt + timedelta(days=i))), nxt)
        return nxt_occ if special else nxt, (
            f"Giờ {fmt_clock(start)} hôm nay đã qua nên chuỗi bắt đầu từ buổi kế tiếp {short_label(nxt_occ)}. "
            "Nói rõ điều này với người dùng."
        )
    return first, ""


def _series_dates(ctx: Ctx, first: date, end: date, occ: Occurs, extra_anchors: list[date], special: bool = False) -> set[date] | None:
    """Các buổi cần kiểm trùng giờ. Chuỗi tới khoảng một năm: mọi buổi. Dài hơn: giữa các mốc thay đổi, mỗi tuần lặp lại
    cùng kiểu trùng giờ nên chỉ kiểm một tuần quanh mỗi mốc. Có chuỗi cách tuần / hằng tháng (chuỗi này hay chuỗi đã có) thì
    quét trọn SPECIAL_SCAN_DAYS ngày đầu và 12 tuần quanh mỗi mốc. None nếu quá nhiều việc để kiểm."""
    if end != date.max and (end - first).days <= FULL_SCAN_DAYS:
        return {first + timedelta(days=i) for i in range((end - first).days + 1) if occ(first + timedelta(days=i))}
    special = special or any(series_rule(s)[1] > 1 or series_rule(s)[2] for s in ctx.snap.task_series)
    window = SPECIAL_WINDOW_DAYS if special else 7
    dates: set[date] = set()
    if special:
        last = min(end.toordinal(), first.toordinal() + SPECIAL_SCAN_DAYS)
        dates.update(d for i in range(first.toordinal(), last + 1) if occ(d := date.fromordinal(i)))
    anchors = {
        first,
        *extra_anchors,
        *(date.fromisoformat(t.date) for t in ctx.snap.tasks if t.date),
        *(date.fromisoformat(b.date) for b in ctx.snap.external_busy),
    }
    for series in ctx.snap.task_series:
        anchors.add(date.fromisoformat(series.first_date))
        anchors.update(date.fromisoformat(value) for value in series.skipped)
        if series.until:
            anchors.add(date.fromisoformat(series.until))
    anchors.update(date.fromisoformat(t.repeat_on) for t in ctx.snap.tasks if t.repeat_on)
    for op in ctx.ops:
        for key in ("date", "first_date", "until"):
            if op.args.get(key):
                anchors.add(date.fromisoformat(op.args[key]))
    work_per_day = 1 + len(ctx.snap.tasks) + len(ctx.snap.external_busy) + sum(1 + len(s.skipped) for s in ctx.snap.task_series)
    for anchor in anchors:
        for i in range(max(first.toordinal(), anchor.toordinal()), min(end.toordinal(), anchor.toordinal() + window) + 1):
            candidate = date.fromordinal(i)
            if occ(candidate):
                dates.add(candidate)
        if len(dates) * work_per_day > 500_000:
            return None
    return dates


def _review_series(
    ctx: Ctx,
    args: dict[str, Any],
    source: TaskSeries | None = None,
    selected: Task | None = None,
    kind: str | None = None,
    action: str | None = None,
) -> dict[str, Any]:
    """Kiểm một chuỗi như sau khi áp. Vi phạm thật (ngày đã qua, ngoài lưới Lịch) là lỗi; trùng giờ và quá tải thành cờ
    (người dùng chủ động chọn lịch lặp nên không chặn cả chuỗi vì vài buổi trùng)."""
    if not ctx.snap.supports_series:
        return _err("TOOL_REJECTED", "Phiên bản ứng dụng này chưa hỗ trợ duyệt chuỗi lịch. Hãy tải lại Nhịp.", retry=False)
    if err := _repeat_support_error(ctx, args):
        return {"error": err}
    first = date.fromisoformat(args["first_date"])
    end = date.fromisoformat(args["until"]) if args.get("until") else date.max
    weekdays, every, month_day = _op_rule(args)
    if first < ctx.today or end < first or any(d not in range(7) for d in weekdays):
        return {"error": "Kiểm tra lại ngày bắt đầu, ngày kết thúc và các thứ đã chọn."}
    if args["start"] < GRID_START or args["start"] + args["duration"] > GRID_END or args["start"] % TIME_STEP:
        grid = f"{fmt_clock(GRID_START)}–24:00"
        return {"error": f"Giờ mỗi buổi phải nằm trong lưới Lịch {grid} và chia hết cho {TIME_STEP} phút. Nói rõ với người dùng."}
    anchor = first
    special = every > 1 or bool(month_day)

    def occ(d: date) -> bool:
        return occurs(anchor, d, weekdays, every, month_day)

    shift_note = ""
    if not selected:
        first, shift_note = _first_after_passed(ctx, first, occ, args["start"], special)
        if shift_note:
            if first > end:
                return {"error": "Giờ hôm nay đã qua và chuỗi không còn buổi nào trước ngày kết thúc."}
            args["first_date"] = first.isoformat()
            if "from_date" in args:
                args["from_date"] = first.isoformat()
    cutoff = date.fromisoformat(selected.repeat_on) if selected and selected.repeat_on else None
    delta = first - cutoff if cutoff else timedelta(0)
    exceptions: dict[str, Task] = {}
    skipped: set[str] = set()
    if selected and source:
        skipped = set(source.skipped)
        exceptions = {t.repeat_on: t for t in ctx.snap.tasks if t.repeat_series_id == source.id and t.repeat_on}
    extra = [
        date.fromordinal(d)
        for value in [*exceptions, *skipped]
        if 0 < (d := date.fromisoformat(value).toordinal() + delta.days) <= date.max.toordinal()
    ]
    dates = _series_dates(ctx, first, end, occ, extra, special)
    if dates is None:
        return {"error": "Có quá nhiều buổi cần kiểm tra trùng giờ. Hãy chia chuỗi thành khoảng ngắn hơn."}
    # chuỗi gốc hằng tháng: buổi thứ k của chuỗi mới ứng với buổi thứ k (theo tháng) của chuỗi gốc, không theo số ngày
    source_month_day = series_rule(source)[2] if source else None
    month_shift = month_index(first) - month_index(cutoff) if cutoff else 0
    rule = ""
    conflicts: list[dict[str, str]] = []
    over_dates: list[str] = []
    for day in sorted(dates):
        iso = day.isoformat()
        ignore = None
        if source and selected and cutoff:
            if source_month_day:
                nominal = monthly_date(month_index(day) - month_shift, source_month_day).isoformat()
            else:
                nominal_day = day.toordinal() - delta.days
                if not 1 <= nominal_day <= date.max.toordinal():
                    continue
                nominal = date.fromordinal(nominal_day).isoformat()
            previous = exceptions.get(nominal)
            if nominal in skipped or (
                previous
                and previous.id != selected.id
                and (previous.status != "scheduled" or previous.date != nominal or previous.start != source.start)
            ):
                continue
            if day >= cutoff and (source.cadence == "daily" or source_month_day or day.weekday() == cutoff.weekday()):
                old = exceptions.get(iso)
                if old is None or old.id == selected.id or (old.status == "scheduled" and old.date == iso and old.start == source.start):
                    ignore = old.id if old else f"{source.id}:{iso}"
        hard, clash, over = slot_review(ctx, iso, args["start"], args["duration"], ignore)
        if hard:
            return {"error": f"Buổi {iso}: {hard}"}
        conflicts += [{"date": iso, **c} for c in clash]
        if over:
            over_dates.append(iso)
        if ctx.reviewed_slots is not None and not (clash and args.get("skip_conflicts")):
            ctx.reviewed_slots.add((iso, args["start"], args["duration"]))
        rule = rule or _breaks_rule(ctx, iso, args["start"], args["duration"], args.get("label_id") or args.get("source_label_id"))
    for k in (*FLAG_KEYS, "conflicts_all", "skipped"):
        args.pop(k, None)
    if args.get("skip_conflicts") and conflicts:
        args["skipped"] = sorted({c["date"] for c in conflicts})
        conflicts = []
    horizon = 27 if not special else 7 * every * 3 + 6 if not month_day else 100
    upcoming = [
        date.fromordinal(i).isoformat()
        for i in range(first.toordinal(), min(end.toordinal(), first.toordinal() + horizon) + 1)
        if occ(date.fromordinal(i)) and date.fromordinal(i).isoformat() not in (args.get("skipped") or [])
    ][:3]
    if not upcoming:
        return {"error": "Không có buổi nào trong khoảng ngày đã chọn."}
    if rule:
        args["breaks_rule"] = rule
    if conflicts:
        args["conflicts"] = conflicts[:MAX_LISTED_CONFLICTS]
        if len(conflicts) > MAX_LISTED_CONFLICTS or end == date.max or (end - first).days > FULL_SCAN_DAYS:
            args["conflicts_all"] = True  # danh sách không đủ mọi buổi: app cho phép mọi buổi trùng của đề xuất này
    if over_dates:
        args["over_capacity"] = over_dates
    if odd := off_hours(args["start"], args["duration"]):
        args["off_hours"] = odd
    if args["duration"] > LONG_DURATION:
        args["long_duration"] = args["duration"]
    times = f"{fmt_clock(args['start'])}–{fmt_clock(args['start'] + args['duration'])}"
    ending = f" đến hết {end.isoformat()}" if args.get("until") else ""
    action = action or ("Dời từ buổi " + selected.repeat_on if selected and selected.repeat_on else "Tạo chuỗi")
    tail = ""
    if conflicts:
        tail += f" Trùng giờ {len({c['date'] for c in conflicts})} buổi."
    if args.get("skipped"):
        tail += f" Bỏ {len(args['skipped'])} buổi trùng giờ."
    remind = _remind_text(args.get("remind_before"))
    preview = (
        f"{action} · {args['title']} · {_rule_text(weekdays, every, month_day)}, {times}{ending}{remind}{_new_label_text(args)}. "
        f"Các buổi đầu: {', '.join(upcoming)}.{tail}"
    )
    op = _new_op(ctx, kind or ("move_series" if source else "add_series"), args, preview, "medium" if rule or conflicts else "low")
    flags: dict[str, Any] = {}
    if conflicts:
        flags["conflicts"] = _conflict_groups(conflicts)
    for k in ("over_capacity", "off_hours", "long_duration"):
        if k in args:
            flags[k] = args[k]
    out = _op_reply(op, None, rule, flags)
    if args.get("skipped"):
        out["skipped"] = args["skipped"]
    if shift_note:
        out["first_date"] = args["first_date"]
        out["note"] = (shift_note + " " + out.get("note", "")).strip()
    return out


def _conflict_groups(conflicts: list[dict[str, str]]) -> list[str]:
    """Gom chỗ trùng theo việc bị trùng: chuỗi dài thường trùng cùng một việc lặp ở mọi buổi, kể từng ngày chỉ làm phình kết quả
    (24 chuỗi trong một lượt thì bị cắt bớt). Mỗi việc: số buổi và buổi đầu, đủ để nói rõ với người dùng."""
    groups: dict[tuple[str, str], list[str]] = {}
    for c in conflicts:
        groups.setdefault((c["title"], c.get("time", "")), []).append(c["date"])
    shown = [
        f"{title} {time}".strip() + f": {len(days)} buổi, từ {short_label(date.fromisoformat(min(days)))}"
        for (title, time), days in sorted(groups.items(), key=lambda kv: (-len(kv[1]), min(kv[1])))[:5]
    ]
    return shown + ([f"… và {len(groups) - 5} việc trùng khác"] if len(groups) > 5 else [])


def propose_add_series(ctx: Ctx, a: AddSeriesArgs) -> dict[str, Any]:
    args = a.model_dump(exclude={"end"})
    first = date.fromisoformat(a.first_date)
    if a.monthly:
        # hằng tháng: thứ chỉ để bản app cũ còn đọc được chuỗi (hiểu thành hằng tuần); ngày trong tháng ghi rõ để giữ 31 khi
        # buổi đầu rơi vào ngày cuối của tháng ngắn hơn
        args["weekdays"] = [first.weekday()]
        args["month_day"] = a.month_day or first.day
        args.pop("every_weeks")
        if monthly_date(month_index(first), args["month_day"]) != first:
            return {"error": f"Chuỗi hằng tháng ngày {args['month_day']}: first_date phải là đúng ngày đó trong tháng."}
    else:
        if not a.weekdays:
            return {"error": "Cần weekdays (các thứ lặp lại), trừ khi lặp hằng tháng (monthly=true)."}
        args["weekdays"] = sorted(set(a.weekdays))
        for k in ("monthly", "month_day"):
            args.pop(k)
        if a.every_weeks == 1:
            args.pop("every_weeks")
    if a.remind_before is None:
        args.pop("remind_before")
    args["title"] = " ".join(a.title.split())
    if not args["title"]:
        return {"error": "Cần tên cho chuỗi lịch."}
    label, err = label_args(ctx, a.label_id, a.new_label)
    if err:
        return {"error": err}
    args.pop("new_label")
    args |= {"label_id": None} | label
    # cùng tên mà khác giờ là hai chuỗi thật (lớp 11A15 dạy thứ 2 lúc 14:50 và thứ 6 lúc 13:00); chỉ chặn bản trùng giờ
    # và trùng thứ (cùng ngày trong tháng với chuỗi hằng tháng), tức gọi lại đúng chuỗi đó lần hai
    for dup in ctx.ops:
        if dup.type != "add_series" or _norm(dup.args["title"]) != _norm(args["title"]):
            continue
        if (
            dup.args.get("start") == args["start"]
            and bool(dup.args.get("monthly")) == a.monthly
            and (
                dup.args.get("month_day") == args["month_day"] if a.monthly else set(dup.args.get("weekdays") or []) & set(args["weekdays"])
            )
        ):
            return _err("DUPLICATE", f"Đã có đề xuất chuỗi “{dup.args['title']}” trong lượt này ({dup.id}); không đề xuất lại lần hai.")
    if a.end is not None:
        if a.end <= a.start:
            return {"error": "Giờ kết thúc phải sau giờ bắt đầu trong cùng ngày (Lịch chỉ tới 24:00)."}
        if a.duration is not None and a.duration != a.end - a.start:
            return {"error": "duration không khớp với start–end; chỉ truyền một trong hai."}
        args["duration"] = a.end - a.start
    elif a.duration is None:
        return {"error": "Cần end (giờ kết thúc) hoặc duration (phút)."}
    if not 5 <= args["duration"] <= MAX_DURATION:
        return {"error": f"Thời lượng mỗi buổi từ 5 đến {MAX_DURATION} phút."}
    if not args["skip_conflicts"]:
        args.pop("skip_conflicts")
    defaulted = a.until is None
    if defaulted:
        args["until"] = default_series_until(a.first_date, args.get("every_weeks", 1), a.monthly)
    out = _review_series(ctx, args)
    if defaulted and out.get("ok"):
        until = date.fromisoformat(args["until"])
        out["until"] = args["until"]
        periods = f"{SERIES_DEFAULT_WEEKS} tháng" if a.monthly else f"{SERIES_DEFAULT_WEEKS * args.get('every_weeks', 1)} tuần"
        out["note"] = (
            f"Người dùng chưa nói ngày kết thúc: chuỗi lặp đến {until.day}/{until.month}/{until.year} "
            f"(mặc định {periods}). "
            "Nói rõ trong câu trả lời là lặp đến ngày này và họ đổi được. " + out.get("note", "")
        ).strip()
    return out


def _series_pending(ctx: Ctx, series_id: str) -> bool:
    """Chuỗi đã có đề xuất đổi mẫu lặp (dời nhánh, đổi lịch) trong lượt: đề xuất thứ hai sẽ lệch điều kiện khi app áp."""
    return any(
        op.type in ("move_series", "reschedule_series", "update_series")
        and (op.args.get("source_series_id") or op.args.get("series_id")) == series_id
        for op in ctx.ops
    )


SERIES_ONCE = (
    "Chuỗi này đã có một đề xuất đổi lịch hay sửa chuỗi trong lượt; app chỉ áp được một thay đổi mẫu lặp cho mỗi chuỗi mỗi lần duyệt. "
    "Đổi thứ hoặc giờ của cả chuỗi thì dùng MỘT propose_reschedule_series (thay cho nhiều propose_move_series); "
    "các nhánh cần giờ khác nhau thì đề xuất một nhánh và nói phần còn lại để lượt sau."
)


def propose_move_series(ctx: Ctx, a: MoveSeriesArgs) -> dict[str, Any]:
    selected = ctx.task(a.task_id)
    if not selected or selected.status != "scheduled" or not selected.repeat_on or a.task_id in _moved_ids(ctx):
        return {"error": "Chọn một buổi đang xếp lịch trong chuỗi bằng get_tasks."}
    source = next((s for s in ctx.snap.task_series if s.id == selected.repeat_series_id), None)
    if not source:
        return _err("TOOL_REJECTED", "Chuỗi không còn trong lịch.", retry=False)
    if _series_pending(ctx, source.id):
        return _err("DUPLICATE", SERIES_ONCE)
    _, every, month_day = series_rule(source)
    new_day = date.fromisoformat(a.date)
    if month_day and month_index(new_day) < month_index(date.fromisoformat(selected.repeat_on)):
        return {"error": "Chuỗi hằng tháng không dời lùi sang tháng trước được (tháng đó đã có buổi). Hãy dời riêng buổi này."}
    args = a.model_dump() | {
        "source_series_id": source.id,
        "source_date": selected.repeat_on,
        "first_date": a.date,
        "until": source.until,
        "weekdays": list(range(7)) if source.cadence == "daily" and not month_day else [new_day.weekday()],
        "duration": source.duration,
        "title": source.title,
        "original_date": selected.date,
        "original_start": selected.start,
        "source_weekdays": source.weekdays,
        "source_first_date": source.first_date,
        "source_start": source.start,
    }
    # mẫu cách tuần / hằng tháng đi theo nhánh mới (hằng tháng: ngày trong tháng theo moved_month_day, khớp app); app so lại mẫu cũ
    if every > 1:
        args |= {"every_weeks": every, "source_every_weeks": every}
    if month_day:
        moved_day = moved_month_day(month_day, date.fromisoformat(selected.repeat_on), new_day)
        args |= {"monthly": True, "month_day": moved_day, "source_month_day": month_day}
    return _review_series(ctx, args, source, selected)


def _series_days(s: TaskSeries) -> list[int]:
    return series_rule(s)[0]


def propose_reschedule_series(ctx: Ctx, a: RescheduleSeriesArgs) -> dict[str, Any]:
    if not ctx.snap.supports_series:
        return _err("TOOL_REJECTED", "Phiên bản ứng dụng này chưa hỗ trợ duyệt chuỗi lịch. Hãy tải lại Nhịp.", retry=False)
    source = next((s for s in ctx.snap.task_series if s.id == a.series_id), None)
    if not source:
        return _err("NOT_FOUND", f"Không có chuỗi id {a.series_id}. Dùng get_tasks (mục series) để tìm id chuỗi.")
    if _series_pending(ctx, source.id):
        return _err("DUPLICATE", SERIES_ONCE)
    # chuỗi chưa bắt đầu thì lịch mới cũng không bắt đầu sớm hơn chuỗi cũ
    frm = max(a.from_date or ctx.snap.today, source.first_date)
    if frm < ctx.snap.today:
        return {"error": "Không đổi lịch từ một ngày đã qua."}
    if source.until and frm > source.until:
        return _err("TOOL_REJECTED", f"Chuỗi đã kết thúc ngày {source.until}, không còn buổi nào để đổi.", retry=False)
    old_days, every, month_day = series_rule(source)
    weekdays = sorted(set(a.weekdays)) if a.weekdays else old_days
    start = a.start if a.start is not None else source.start
    if start is None:
        return {"error": "Chuỗi này chưa có giờ; cần giờ bắt đầu mới (start)."}
    if any(d not in range(7) for d in weekdays):
        return {"error": "Các thứ phải từ 0 (thứ 2) đến 6 (Chủ nhật)."}
    if month_day and weekdays != old_days:
        return {"error": "Chuỗi hằng tháng chỉ đổi được giờ hay nhắc ở đây; đổi ngày thì dùng propose_move_series trên buổi kế tiếp."}
    new_remind = None if a.remind_before == -1 else a.remind_before
    remind_changed = a.remind_before is not None and new_remind != source.remind_before
    if weekdays == old_days and start == source.start and not remind_changed:
        return _err("DUPLICATE", "Lịch mới giống hệt lịch cũ: cần đổi các thứ, giờ bắt đầu hoặc nhắc riêng.")
    if len(old_days) > 1 and weekdays == old_days and start != source.start and not a.all_weekdays:
        # Chỉ đổi giờ của chuỗi nhiều thứ: phạm vi là quyết định của mô hình (mọi thứ hay một thứ), mã bắt nó nói rõ.
        return {
            "error": (
                f"Chuỗi “{source.title}” lặp {_days_text(old_days)}; đề xuất này sẽ đổi giờ của MỌI thứ đó. "
                "Người dùng muốn đổi cả chuỗi (mọi buổi) thì gọi lại với all_weekdays=true; họ chỉ nói một thứ thì dùng "
                "propose_move_series trên buổi đầu tiên cần đổi của thứ đó (id series:ngày, tìm bằng get_tasks với date)."
            )
        }
    # Kiểm trùng giờ trên lịch như sau khi áp: chuỗi cũ dừng trước frm, các buổi còn đúng mẫu của nó từ frm nhường chỗ;
    # buổi đã sửa riêng vẫn giữ chỗ. Đề xuất ghi vào cùng danh sách ops của lượt.
    closed = (
        [source.model_copy(update={"until": (date.fromisoformat(frm) - timedelta(days=1)).isoformat()})] if frm > source.first_date else []
    )
    trial = Ctx(
        snap=ctx.snap.model_copy(
            update={
                "task_series": [x for s in ctx.snap.task_series for x in (closed if s.id == source.id else [s])],
                "tasks": [
                    t
                    for t in ctx.snap.tasks
                    if not (t.repeat_series_id == source.id and t.repeat_on and t.repeat_on >= frm and _follows_template(t, source))
                ],
            }
        ),
        ops=ctx.ops,
        windows=ctx.windows,
        user_message=ctx.user_message,
        reviewed_slots=ctx.reviewed_slots,
    )
    args = {
        "series_id": source.id,
        "from_date": frm,
        # chuỗi cách tuần giữ pha: from_date rơi vào tuần nghỉ thì lịch mới bắt đầu từ tuần có buổi (khớp phaseStart của app)
        "first_date": phase_start(date.fromisoformat(source.first_date), date.fromisoformat(frm), every).isoformat(),
        "until": source.until,
        "weekdays": weekdays,
        "start": start,
        "duration": source.duration,
        "title": source.title,
        "label_id": source.label_id,
        # điều kiện tiên quyết: app từ chối nếu chuỗi đã đổi từ lúc Trợ lý đọc
        "source_weekdays": source.weekdays,
        "source_start": source.start,
        "source_first_date": source.first_date,
        "source_until": source.until,
        "source_cadence": source.cadence,
        "source_duration": source.duration,
    } | ({"all_weekdays": True} if a.all_weekdays else {})
    if every > 1:
        args |= {"every_weeks": every, "source_every_weeks": every}
    if month_day:
        args |= {"monthly": True, "month_day": month_day, "source_month_day": month_day}
    if remind_changed:
        args["remind_before"] = a.remind_before
    old_rule = _rule_text(old_days, every, month_day)
    before = f"{old_rule}, {fmt_clock(source.start)}" if source.start is not None else old_rule
    return _review_series(trial, args, kind="reschedule_series", action=f"Đổi lịch chuỗi từ {frm} (trước: {before})")


class UpdateSeriesArgs(BaseModel):
    """Sửa CẢ một chuỗi lặp từ from_date trở đi: tên, thời lượng, nhãn, ngày kết thúc, nhắc; hoặc stop=true để dừng lặp (chuỗi
    chưa có buổi nào đã qua thì bị xóa hẳn). Buổi trước from_date và buổi đã sửa riêng giữ nguyên. Hoặc skip_dates để nghỉ mọi
    buổi trong những ngày người dùng nói (lễ, Tết, tuần nghỉ), chuỗi vẫn chạy tiếp sau đó."""

    series_id: str = Field(description="series_id từ get_tasks")
    from_date: IsoDate | None = Field(None, description="từ ngày này, YYYY-MM-DD; bỏ trống = hôm nay")
    title: str | SkipJsonSchema[None] = Field(None, min_length=1, max_length=120)
    duration: Duration | SkipJsonSchema[None] = Field(None, description=DURATION_DESC)
    label_id: str | SkipJsonSchema[None] = None
    until: str | SkipJsonSchema[None] = Field(None, description="ngày kết thúc YYYY-MM-DD, '' = lặp không ngày kết thúc")
    remind_before: RemindEditArg = Field(None, description=REMIND_EDIT_DESC)
    include_finished_today: bool = Field(False, description="chỉ true khi người dùng yêu cầu rõ bỏ cả buổi hôm nay đã kết thúc")
    stop: bool = Field(False, description="dừng lặp từ from_date; chỉ khi người dùng yêu cầu rõ")
    skip_dates: list[str] | SkipJsonSchema[None] = Field(
        None, description="nghỉ các buổi trong các ngày này (mỗi mục YYYY-MM-DD hoặc khoảng YYYY-MM-DD/YYYY-MM-DD); không kèm sửa khác"
    )


def _short_date(iso: str) -> str:
    d = date.fromisoformat(iso)
    return f"{d.day}/{d.month}"


def _valid_date(v: str) -> bool:
    try:
        return bool(re.fullmatch(r"\d{4}-\d{2}-\d{2}", v)) and bool(date.fromisoformat(v))
    except ValueError:
        return False


def _has_past(s: TaskSeries, frm: str) -> bool:
    """Chuỗi đã có buổi theo mẫu trước frm (khớp seriesHasOccurrenceBefore của app): dừng thì chỉ kết thúc, không xóa hẳn."""
    first, end = date.fromisoformat(s.first_date), date.fromisoformat(frm)
    if s.until:
        end = min(end, date.fromisoformat(s.until) + timedelta(days=1))
    return any(series_occurs(s, first + timedelta(days=i)) for i in range(max(0, (end - first).days)))


def _update_conflicts(ctx: Ctx, args: dict[str, Any], s: TaskSeries) -> tuple[list[dict[str, str]], bool, str]:
    """Buổi kéo dài (thời lượng mới) trùng giờ việc khác: (chỗ trùng, danh sách chưa đủ mọi buổi, điều đã nhớ bị trái)."""
    assert s.start is not None
    dur, frm = args["duration"], date.fromisoformat(args["from_date"])
    until = _new_until(args, s)
    end = date.fromisoformat(until) if until else date.max
    last = min(end, frm + timedelta(days=FULL_SCAN_DAYS))
    out: list[dict[str, str]] = []
    rule = ""
    for i in range((last - frm).days + 1):
        iso = (frm + timedelta(days=i)).isoformat()
        if not _update_occurs(ctx, args, s, iso):
            continue
        own = next((t.id for t in ctx.snap.tasks if t.repeat_series_id == s.id and t.repeat_on == iso), f"{s.id}:{iso}")
        out += [
            {"date": iso, "title": e.title, "time": f"{fmt_clock(e.start)}–{fmt_clock(e.start + e.duration)}"}
            for e in _busy(ctx, iso, own) + _calendar_busy(ctx, iso)
            if overlaps(e.start, e.duration, s.start, dur)
        ]
        if ctx.reviewed_slots is not None:
            ctx.reviewed_slots.add((iso, s.start, dur))
        rule = rule or _breaks_rule(ctx, iso, s.start, dur, args.get("label_id") or s.label_id)
    return out, bool(out) and (len(out) > MAX_LISTED_CONFLICTS or last < end), rule


# ------------------------------------------------------------------ nghỉ các buổi của chuỗi (lễ, Tết, tuần nghỉ)

MAX_SKIP_ITEMS = 8
MAX_SKIP_DAYS = 120
MAX_SKIPPED = 512  # trần skipped của một chuỗi (schemas.TaskSeries), app cũng từ chối quá trần
_ISO_RE = re.compile(r"\d{4}-\d{2}-\d{2}")
_RANGE_SEP = re.compile(r"\s*(?:/|\.\.|–|—|-|đến|to)?\s*")


def _skip_ranges(items: list[str]) -> list[tuple[str, str]] | str:
    """Các khoảng nghỉ người dùng nói (gộp khoảng chồng hay liền nhau), hoặc lỗi. Mỗi mục là một ngày hay một khoảng gồm hai đầu."""
    if not items:
        return "skip_dates trống: cần ít nhất một ngày nghỉ."
    if len(items) > MAX_SKIP_ITEMS:
        return f"Tối đa {MAX_SKIP_ITEMS} mục skip_dates; ngày liền nhau thì gộp thành một khoảng."
    ranges: list[tuple[date, date]] = []
    for raw in items:
        found = _ISO_RE.findall(raw) if isinstance(raw, str) else []
        if not 1 <= len(found) <= 2 or not _RANGE_SEP.fullmatch(_ISO_RE.sub("", raw)) or not all(_valid_date(d) for d in found):
            return f"skip_dates “{raw}”: mỗi mục là YYYY-MM-DD hoặc khoảng YYYY-MM-DD/YYYY-MM-DD."
        a, b = date.fromisoformat(found[0]), date.fromisoformat(found[-1])
        if b < a:
            return f"skip_dates “{raw}”: ngày cuối trước ngày đầu."
        ranges.append((a, b))
    merged: list[list[date]] = []
    for a, b in sorted(ranges):
        if merged and a <= merged[-1][1] + timedelta(days=1):
            merged[-1][1] = max(merged[-1][1], b)
        else:
            merged.append([a, b])
    if sum((b - a).days + 1 for a, b in merged) > MAX_SKIP_DAYS:
        return (
            f"Nghỉ quá {MAX_SKIP_DAYS} ngày: muốn bỏ hẳn thì dừng chuỗi (stop=true) hay đổi ngày kết thúc (until); "
            "chưa rõ thì hỏi lại người dùng."
        )
    return [(a.isoformat(), b.isoformat()) for a, b in merged]


def _stored_ranges(items: Any) -> list[tuple[str, str]]:
    """Khoảng nghỉ đã chuẩn hóa trong đề xuất ("YYYY-MM-DD" hoặc "YYYY-MM-DD/YYYY-MM-DD")."""
    out = []
    for item in items if isinstance(items, list) else []:
        a, _, b = str(item).partition("/")
        out.append((a, b or a))
    return out


def _in_ranges(ranges: list[tuple[str, str]], day: str | None) -> bool:
    return day is not None and any(a <= day <= b for a, b in ranges)


def _range_text(ranges: list[tuple[str, str]]) -> str:
    return ", ".join(_short_date(a) if a == b else f"{_short_date(a)}–{_short_date(b)}" for a, b in ranges)


def _skip_days(ctx: Ctx, s: TaskSeries, ranges: list[tuple[str, str]]) -> list[str]:
    """Buổi của chuỗi sẽ nghỉ (khớp app, skipSeriesDates): ngày chuỗi có buổi theo mẫu, cộng buổi đã sửa riêng vẫn nằm trong
    khoảng nghỉ; trừ buổi đã xong hay đã dời ra ngoài khoảng (hoặc gỡ khỏi lịch), vì người dùng đã tự xử lý buổi đó."""
    records = [t for t in ctx.snap.tasks if t.repeat_series_id == s.id and t.repeat_on and _in_ranges(ranges, t.repeat_on)]
    removed = {str(t.repeat_on) for t in records if t.status == "scheduled" and _in_ranges(ranges, t.date)}
    kept = {str(t.repeat_on) for t in records} - removed
    template: set[str] = set()
    for a, b in ranges:
        first, last = date.fromisoformat(a), date.fromisoformat(b)
        template |= {d.isoformat() for i in range((last - first).days + 1) if series_occurs(s, d := first + timedelta(days=i))}
    return sorted((template | removed) - kept)


def _echoed_edits(a: UpdateSeriesArgs, s: TaskSeries) -> list[str]:
    """Trường sửa THẬT gửi kèm (khác giá trị hiện tại); giá trị hiện tại được gửi lại thì bỏ qua."""
    out = []
    if a.title is not None and " ".join(a.title.split()) != s.title:
        out.append("tên")
    if a.duration is not None and a.duration != s.duration:
        out.append("thời lượng")
    if a.label_id is not None and a.label_id != s.label_id:
        out.append("nhãn")
    if a.until is not None and (a.until or None) != s.until:
        out.append("ngày kết thúc")
    if a.remind_before is not None and (None if a.remind_before == -1 else a.remind_before) != s.remind_before:
        out.append("nhắc")
    return out


def _propose_skip(ctx: Ctx, a: UpdateSeriesArgs, source: TaskSeries) -> dict[str, Any]:
    if not ctx.snap.supports_series_skip:
        return _err(
            "TOOL_REJECTED", "Phiên bản ứng dụng này chưa hỗ trợ nghỉ nhiều buổi của chuỗi. Hãy nhờ người dùng tải lại Nhịp.", retry=False
        )
    ranges = _skip_ranges(a.skip_dates or [])
    if isinstance(ranges, str):
        return {"error": ranges}
    if a.stop:
        return {"error": "Nghỉ vài buổi (skip_dates) và dừng chuỗi (stop) không đi cùng nhau: chọn đúng ý người dùng."}
    if edits := _echoed_edits(a, source):
        return {"error": f"Nghỉ các buổi là một đề xuất riêng, không kèm sửa {', '.join(edits)}; phần sửa nói để lượt sau."}
    today = ctx.snap.today
    ranges = [(max(x, today), y) for x, y in ranges if y >= today]  # phần đã qua giữ nguyên
    if not ranges:
        return _err("TOOL_REJECTED", "Những ngày nghỉ này đã qua.", retry=False)
    off = _skip_days(ctx, source, ranges)
    if not off:
        days, every, month_day = series_rule(source)
        end = f", đến {_short_date(source.until)}" if source.until else ""
        return {
            "error": (
                f"Chuỗi “{source.title}” ({_rule_text(days, every, month_day)}, từ {_short_date(source.first_date)}{end}) "
                f"không có buổi nào trong {_range_text(ranges)}: bỏ qua chuỗi này."
            )
        }
    if len(set(source.skipped) | set(off)) > MAX_SKIPPED:
        return _err(
            "TOOL_REJECTED", f"Chuỗi “{source.title}” đã bỏ quá nhiều buổi; muốn bỏ hẳn thì dừng chuỗi hay đổi ngày kết thúc.", retry=False
        )
    args: dict[str, Any] = {"series_id": source.id, "skip_dates": [x if x == y else f"{x}/{y}" for x, y in ranges]}
    args |= _series_source(source)
    op = _new_op(ctx, "update_series", args, f"Nghỉ “{source.title}” {_range_text(ranges)} ({len(off)} buổi)", "medium")
    return _op_reply(op)


def _series_source(source: TaskSeries) -> dict[str, Any]:
    """Điều kiện tiên quyết của update_series: app từ chối nếu chuỗi đã đổi từ lúc Trợ lý đọc."""
    _, every, month_day = series_rule(source)
    out: dict[str, Any] = {
        "source_title": source.title,
        "source_duration": source.duration,
        "source_label_id": source.label_id,
        "source_first_date": source.first_date,
        "source_until": source.until,
        "source_start": source.start,
        "source_weekdays": source.weekdays,
        "source_remind_before": source.remind_before,
    }
    if every > 1:
        out["source_every_weeks"] = every
    if month_day:
        out["source_month_day"] = month_day
    return out


def propose_update_series(ctx: Ctx, a: UpdateSeriesArgs) -> dict[str, Any]:
    if not ctx.snap.supports_series_update:
        return _err(
            "TOOL_REJECTED", "Phiên bản ứng dụng này chưa hỗ trợ sửa hay dừng cả chuỗi. Hãy nhờ người dùng tải lại Nhịp.", retry=False
        )
    source = ctx.series(a.series_id)
    if not source:
        return _err("NOT_FOUND", f"Không có chuỗi id {a.series_id}. Dùng get_tasks(series_only=true) để tìm id chuỗi.")
    if _series_pending(ctx, source.id):
        return _err("DUPLICATE", SERIES_ONCE)
    if a.skip_dates is not None:
        return _propose_skip(ctx, a, source)
    frm = a.from_date or ctx.snap.today
    if frm < ctx.snap.today:
        return {"error": "Không sửa chuỗi từ một ngày đã qua."}
    frm = max(frm, source.first_date)
    if a.stop and not a.include_finished_today and frm == ctx.snap.today and series_occurs(source, ctx.today):
        task = next((t for t in ctx.snap.tasks if t.repeat_series_id == source.id and t.repeat_on == frm), None)
        start = task.start if task else source.start
        if (
            (not task or task.date == frm)
            and start is not None
            and start + (task.duration if task else source.duration) <= ctx.snap.now_minutes
        ):
            frm = (ctx.today + timedelta(days=1)).isoformat()
    if source.until and frm > source.until:
        return _err("TOOL_REJECTED", f"Chuỗi đã kết thúc ngày {source.until}, không còn buổi nào để sửa.", retry=False)
    args: dict[str, Any] = {"series_id": source.id, "from_date": frm}
    parts: list[str] = []
    if a.stop:
        # Dừng lặp bỏ qua mọi trường sửa khác: model hay gửi kèm giá trị hiện tại (tên, nhắc, ngày kết thúc) cho "đủ";
        # dừng thì các trường đó không còn ý nghĩa, nên không báo lỗi làm hỏng cả lượt xóa hàng loạt.
        args["stop"] = True
        if a.include_finished_today:
            args["include_finished_today"] = True
    else:
        title = " ".join(a.title.split()) if a.title is not None else source.title
        if not title:
            return {"error": "Tên chuỗi không được để trống."}
        if title != source.title:
            args["title"] = title
            parts.append(f"tên “{title}”")
        if a.duration is not None and a.duration != source.duration:
            if source.start is not None and source.start + a.duration > GRID_END:
                return {"error": "Lịch chỉ hiển thị tới 24:00: thời lượng mới làm các buổi kết thúc sau nửa đêm. Nói rõ với người dùng."}
            args["duration"] = a.duration
            parts.append(f"{source.duration}′ → {a.duration}′")
        if a.label_id is not None and a.label_id != source.label_id:
            if not any(lb.id == a.label_id for lb in ctx.snap.labels):
                return {"error": f"Không có nhãn id {a.label_id}."}
            args["label_id"] = a.label_id
            parts.append(f"nhãn {ctx.label_name(a.label_id)}")
        if a.until == "" and source.until:
            args["until"] = ""
            parts.append("bỏ ngày kết thúc")
        elif a.until:
            if not _valid_date(a.until):
                return {"error": "until phải là ngày YYYY-MM-DD, hoặc '' để bỏ ngày kết thúc."}
            if a.until < frm:
                return {"error": f"Ngày kết thúc phải từ {frm} trở đi."}
            if a.until != source.until:
                args["until"] = a.until
                parts.append(f"đến {_short_date(a.until)}")
        if a.remind_before is not None:
            if not ctx.snap.supports_remind_before:
                return _err("TOOL_REJECTED", "Phiên bản ứng dụng này chưa hỗ trợ nhắc riêng. Hãy nhờ người dùng tải lại Nhịp.", retry=False)
            if (None if a.remind_before == -1 else a.remind_before) != source.remind_before:
                args["remind_before"] = a.remind_before
                parts.append(_remind_text(a.remind_before).removeprefix(" · "))
        if not parts:
            return _err("DUPLICATE", "Chưa có thay đổi nào so với chuỗi hiện tại.")
    args |= _series_source(source)
    if a.stop:
        preview = f"Dừng lặp “{source.title}” từ {_short_date(frm)}" if _has_past(source, frm) else f"Xóa chuỗi “{source.title}”"
    else:
        preview = f"Cả chuỗi “{source.title}” từ {_short_date(frm)}: " + ", ".join(parts)
    flags: dict[str, Any] = {}
    if a.stop:
        days, every, month_day = series_rule(source)
        args["repeat_summary"] = _rule_text(days, every, month_day)
        if source.start is not None:
            args["repeat_summary"] += f" · {fmt_clock(source.start)}–{fmt_clock(source.start + source.duration)}"
        candidates = [
            t.date
            for t in ctx.snap.tasks
            if t.repeat_series_id == source.id and t.repeat_on and t.repeat_on >= frm and t.date and t.status != "done"
        ]
        covered = {t.repeat_on for t in ctx.snap.tasks if t.repeat_series_id == source.id}
        cursor = date.fromisoformat(frm)
        while True:
            first = next_occurrence(date.fromisoformat(source.first_date), cursor, days, every, month_day)
            if first is None or (source.until and first.isoformat() > source.until):
                break
            if first.isoformat() not in covered and first.isoformat() not in source.skipped:
                candidates.append(first.isoformat())
                break
            cursor = first + timedelta(days=1)
        if candidates:
            args["first_affected"] = min(candidates)
        preview += f" · {args['repeat_summary']}"
        if candidates:
            preview += f" · buổi đầu bị bỏ: {_short_date(min(candidates))}"
    rule = ""
    if "duration" in args and args["duration"] > source.duration and source.start is not None:
        conflicts, partial, rule = _update_conflicts(ctx, args, source)
        if conflicts:
            args["conflicts"] = conflicts[:MAX_LISTED_CONFLICTS]
            if partial:
                args["conflicts_all"] = True  # danh sách không đủ mọi buổi: app cho phép mọi buổi trùng của đề xuất này
            flags["conflicts"] = _conflict_groups(conflicts)
        if rule:
            args["breaks_rule"] = rule
    if args.get("duration", 0) > LONG_DURATION:
        args["long_duration"] = flags["long_duration"] = args["duration"]
    op = _new_op(ctx, "update_series", args, preview, "medium" if a.stop or rule or flags.get("conflicts") else "low")
    return _op_reply(op, None, rule, flags)


# ------------------------------------------------------------------ tham số


class GetTasksArgs(BaseModel):
    """Liệt kê việc (cả buổi lặp của ngày `date` nếu truyền). Dùng để tìm id việc trước khi đề xuất.
    Có query thì trả ỨNG VIÊN khớp tên hoặc biệt danh (không dấu, không phân biệt hoa thường): bạn chọn đúng việc, không chắc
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


PERIOD_FIELD_DESC = "buổi người dùng nói khi KHÔNG nói giờ cụ thể: " + ", ".join(
    f"{k} {fmt_clock(s)}–{fmt_clock(e)}" for k, (s, e) in PERIODS.items()
)


class FindFreeSlotsArgs(BaseModel):
    """Tìm giờ trống, né việc, Google, luật và nháp. period chỉ lọc lần tìm này. Dùng task_period để ràng buộc khi đề xuất."""

    label_id: str | None = None
    date: str = Field(description="YYYY-MM-DD")
    duration: Duration = Field(description=DURATION_DESC)
    period: Period | None = Field(None, description=PERIOD_FIELD_DESC)
    earliest: Clock | None = Field(None, description=f"{CLOCK_DESC}; sớm nhất {fmt_clock(NIGHT_END)}")
    latest: Clock | None = Field(None, description="giờ kết thúc muộn nhất 'HH:MM'; mặc định 24:00")


class StatsArgs(BaseModel):
    """Tổng, trung bình, nhãn, số ngày đạt mục tiêu tập trung. Giờ vàng đã có trong bối cảnh."""

    days: Literal[7, 30] = Field(7, description="số ngày nhìn lại")


class EmptyArgs(BaseModel):
    pass


class ResolveWhenArgs(BaseModel):
    """Mã tính ngày giờ từ cấu trúc BẠN điền sau khi hiểu câu người dùng (bạn không tự đếm ngày, không tự đổi giờ ra phút).
    Chỉ ngày bằng MỘT cách: weekday (+ weeks_ahead), days_ahead, day_of_month (+ month hoặc month_offset), hoặc date.
    Khoảng ngày (cuối tuần, cả tuần sau, N ngày tới) dùng span. Giờ dạng 'HH:MM' 24 giờ; có start và end thì mã tính
    thời lượng. Kết quả nêu thứ, ngày, tuần nào, và ghi chú (ngày đã qua, Chủ nhật…) để bạn đối chiếu với câu người dùng."""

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
    apply_to_day: bool = Field(False, description="Chỉ bật khi người dùng giới hạn mọi việc của ngày vào buổi này")
    period: Period | None = Field(None, description=PERIOD_FIELD_DESC)
    start: Clock | None = Field(None, description=CLOCK_DESC)
    end: Clock | None = Field(None, description="giờ kết thúc 'HH:MM'; nửa đêm cuối ngày là '24:00'")


class Evidence(BaseModel):
    """khi same_title_group: quote + trường hiện có người dùng nói"""

    model_config = ConfigDict(json_schema_extra=lambda schema: schema.pop("required", None))

    quote: Annotated[str, Field(min_length=1, max_length=300), WithJsonSchema({"type": "string"})]
    date: IsoDate | None = None
    start: Clock | None = None
    duration: Annotated[Duration, WithJsonSchema({"type": "integer"})] | None = None
    label_id: str | None = None
    due: IsoDate | None = None


class ProposeScheduleArgs(BaseModel):
    """Đề xuất xếp một việc CÓ SẴN (chưa có giờ) vào lịch. Người dùng sẽ duyệt."""

    task_id: str = Field(description=TASK_ID_DESC)
    evidence: Evidence | None = None
    date: IsoDate = Field(description="YYYY-MM-DD")
    start: Clock = Field(description=START_DESC)
    task_period: Period | None = Field(None, description="Buổi bắt buộc của riêng việc này; bỏ trống nếu chỉ là sở thích")
    user_specified: bool = Field(False, description=USER_SPECIFIED_DESC)


class ProposeMoveArgs(BaseModel):
    """Đề xuất dời một việc đã có giờ sang ngày giờ khác; với buổi lặp thì chỉ dời riêng buổi đó. Người dùng sẽ duyệt."""

    task_id: str = Field(description=TASK_ID_DESC)
    evidence: Evidence | None = None
    date: IsoDate = Field(description="YYYY-MM-DD")
    start: Clock = Field(description=START_DESC)
    task_period: Period | None = Field(None, description="Buổi bắt buộc của riêng việc này; bỏ trống nếu chỉ là sở thích")
    user_specified: bool = Field(False, description=USER_SPECIFIED_DESC)


class ProposeAddTaskArgs(BaseModel):
    """Thêm việc MỚI. date+start đặt lên lịch; chỉ date là thuộc ngày đó nhưng chưa có giờ; thiếu cả hai vào Hộp việc."""

    title: str = Field(min_length=1, max_length=120, description="tên việc ngắn gọn, giữ đúng dấu tiếng Việt")
    duration: Duration | None = Field(None, description=DURATION_DESC + "; mặc định 30 phút")
    label_id: str | None = Field(None, description="id nhãn; bỏ trống thì là Cá nhân")
    new_label: str | SkipJsonSchema[None] = Field(None, description=NEW_LABEL_DESC)
    date: IsoDate | None = Field(None, description="ngày làm việc, YYYY-MM-DD")
    start: Clock | None = Field(None, description=START_DESC + "; cần có date")
    end: Clock | None = Field(None, description="giờ kết thúc 'HH:MM' khi người dùng nói khoảng giờ (mã tự tính thời lượng)")
    due: IsoDate | None = Field(None, description="hạn chót YYYY-MM-DD")
    remind_before: RemindArg = Field(None, description=REMIND_DESC)
    task_period: Period | None = Field(None, description="Buổi bắt buộc của riêng việc này; bỏ trống nếu chỉ là sở thích")
    user_specified: bool = Field(False, description=USER_SPECIFIED_DESC)
    duplicate_ok: bool = Field(False, description="true chỉ khi người dùng thật sự muốn thêm việc mới trùng tên một việc chưa xong")


class ProposeCompleteArgs(BaseModel):
    """Đề xuất đánh dấu một việc là đã xong. Người dùng sẽ duyệt."""

    task_id: str = Field(description=TASK_ID_DESC)
    evidence: Evidence | None = None


class GetDayBriefArgs(BaseModel):
    """Xem một ngày: lịch, trùng giờ, Google, hạn chót, thói quen, khoảng trống."""

    date: str = Field(description="YYYY-MM-DD (ví dụ ngày mai hoặc hôm nay)")


class ProposeUpdateTaskArgs(BaseModel):
    """Sửa việc CÓ SẴN (thời lượng, hạn chót, nhãn, độ gấp, tên, Để sau / Hộp việc).
    clear_time bỏ giờ; discard xóa một việc hay bỏ một buổi chỉ khi người dùng yêu cầu rõ."""

    task_id: str = Field(description=TASK_ID_DESC)
    evidence: Evidence | None = None
    duration: Duration | None = Field(None, description=DURATION_DESC)
    due: str | None = Field(None, description="Hạn chót mới YYYY-MM-DD, hoặc chuỗi rỗng '' để bỏ hạn")
    label_id: str | None = Field(None, description="id nhãn mới (trong danh sách Nhãn)")
    urgent: bool | None = Field(None, description="Đặt hoặc bỏ cờ gấp")
    status: Literal["later", "inbox"] | None = Field(None, description="'later' để chuyển sang Để sau, 'inbox' để đưa về Hộp việc")
    clear_time: bool = Field(False, description="Bỏ giờ, giữ ngày. Chỉ dùng khi người dùng yêu cầu rõ và việc không thuộc lịch lặp.")
    discard: Literal["task", "occurrence"] | None = Field(
        None, description="Đề xuất xóa đúng một việc thường (task) hoặc bỏ đúng một buổi lặp (occurrence), khi được yêu cầu rõ."
    )
    title: str | None = Field(None, min_length=1, max_length=120, description="Tên việc mới nếu cần sửa")
    remind_before: RemindEditArg = Field(None, description=REMIND_EDIT_DESC)


# Lý do hoãn là mã; câu tiếng Việt do mã viết để lỗi nội bộ (tên công cụ, mã lỗi, kiểm tra) không bao giờ tới người dùng.
DEFERRED_REASONS = {
    "needs_time": "cần bạn chọn giờ",
    "needs_date": "cần bạn chọn ngày",
    "needs_target": "cần bạn xác nhận đúng việc",
    "needs_confirm": "cần bạn xác nhận trước",
    "needs_details": "cần thêm thông tin",
    "no_slot": "chưa còn giờ trống phù hợp",
    "deadline": "vướng hạn chót",
    "memory_full": "đã đủ số điều ghi nhớ tối đa",
    "user_choice": "chờ bạn chọn phương án",
}
DeferredReason = Literal[
    "needs_time", "needs_date", "needs_target", "needs_confirm", "needs_details", "no_slot", "deadline", "memory_full", "user_choice"
]


def _reason_code(value: Any) -> Any:
    """Mô hình viết lý do tự do thì quy về needs_details, không tốn thêm một lượt gọi để sửa."""
    if isinstance(value, str):
        code = value.strip().lower()
        return code if code in DEFERRED_REASONS else "needs_details"
    return value


class DeferredItem(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    reason: Annotated[DeferredReason, BeforeValidator(_reason_code)]
    question: str | None = Field(None, max_length=160, description="Câu hỏi ngắn cho người dùng")
    draft_id: str | None = Field(None, description="op_id nếu có nháp")


class FinalPlanArgs(BaseModel):
    """Chốt lượt: ready_ids là op_id duyệt được ngay; mọi mục khác vào deferred."""

    ready_ids: list[str] = Field(max_length=MAX_OPS)
    save_without_time_ids: list[str] = Field(
        default_factory=list, max_length=MAX_OPS, description="Chỉ khi người dùng muốn lưu việc chưa có giờ"
    )
    deferred: list[DeferredItem] = Field(default_factory=list, max_length=MAX_OPS)
    follow_up: str = Field("", max_length=800, description="Câu hỏi về phần còn lại, không tóm tắt thẻ")
    confirm: ConfirmRecord | None = Field(None, description="Một việc chờ đồng ý (confirm) hay chọn (choose); mã viết câu hỏi")
    # other.not_doing của sổ yêu cầu: mã ghi vào "Chưa chốt:" (không phải tham số cho mô hình)
    skipped: SkipJsonSchema[list[str]] = Field(default_factory=list, max_length=MAX_OPS)


def deferred_line(title: str, reason: str, question: str | None = None) -> str:
    text = DEFERRED_REASONS.get(reason, DEFERRED_REASONS["needs_details"])
    line = f"• {title}: {text[0].upper()}{text[1:]}."
    return f"{line} {question.strip()}" if question and question.strip() else line


def _plan_error(message: str, **details: Any) -> dict[str, Any]:
    return {"error": message, "error_code": "INVALID_ARGUMENT", **details}


CONFIRM_VERBS = {
    "add_task": "thêm", "schedule": "xếp", "move": "dời", "update_task": "sửa", "complete": "đánh dấu xong", "discard": "bỏ",
    "remember": "ghi nhớ", "forget": "quên", "add_series": "thêm lịch lặp", "move_series": "dời các buổi lặp",
    "reschedule_series": "đổi lịch lặp", "update_series": "sửa lịch lặp", "stop_series": "dừng lịch lặp",
    "skip_series": "nghỉ buổi lặp", "plan": "xếp",
}  # fmt: skip
PERIOD_WORDS = {"sang": "buổi sáng", "trua": "buổi trưa", "chieu": "buổi chiều", "toi": "buổi tối", "dem": "buổi đêm"}


def confirm_question(ctx: Ctx, record: dict[str, Any]) -> str:
    """Câu hỏi xác nhận viết từ chính bản ghi: lời và cấu trúc khớp nhau, lượt sau "Có" chỉ gắn với đúng việc này."""
    it = record["intent"]
    target = it.get("target_id") or ""
    task, series, mem = ctx.task(target), ctx.series_index.get(target), _memory(ctx, target)
    name = task.title if task else series.title if series else mem.text if mem else it["quote"]
    parts = [CONFIRM_VERBS[it["action"]], f"“{name[:120]}”"]
    if task and it.get("source_date"):
        parts.append(
            f"(đang ở {_date_words(it['source_date'], ctx.today)}"
            + (f" {fmt_clock(it['source_start'])})" if it.get("source_start") is not None else ")")
        )
    if it["action"] == "remember":
        if it.get("rule_type"):
            rule = Rule.model_validate({"type": it["rule_type"], **{k: it[k] for k in ("days", "start", "end") if k in it}})
            parts.append("— luật: " + memory.describe(rule))
        if it.get("date"):
            parts.append(f"từ {_date_words(it['date'], ctx.today)}")
        if it.get("through"):
            parts.append(f"đến hết {_date_words(it['through'], ctx.today)}")
        elif not it.get("temporary"):
            parts.append("· lâu dài")
    else:
        if it.get("date"):
            parts.append(("từ " if it.get("through") else "vào ") + _date_words(it["date"], ctx.today))
        if it.get("through"):
            parts.append(f"đến {_date_words(it['through'], ctx.today)}")
        if it.get("start") is not None:
            parts.append(f"lúc {fmt_clock(it['start'])}" + (f"–{fmt_clock(it['end'])}" if it.get("end") is not None else ""))
        elif it.get("end") is not None:
            parts.append(f"xong trước {fmt_clock(it['end'])}")
        if it.get("period"):
            parts.append(PERIOD_WORDS[it["period"]])
        if it.get("duration"):
            parts.append(f"trong {it['duration']} phút")
    text = " ".join(parts)
    if record["kind"] == "choose":
        options = " hay ".join(o.strip() for o in record.get("options") or [])
        return f"Bạn chọn giúp mình để {text}: {options}?" if options else f"Bạn chọn giúp mình để {text}?"
    return f"Bạn có muốn mình {text} không?"


def finalize_plan(ctx: Ctx, a: FinalPlanArgs) -> dict[str, Any]:
    ready = set(a.ready_ids)
    untimed = {op.id for op in ctx.ops if op.type == "add_task" and op.args.get("start") is None}
    save = set(a.save_without_time_ids)
    if save - untimed:
        return _plan_error("save_without_time_ids chỉ nhận id đề xuất thêm việc chưa có giờ.")
    if (ready & untimed) - save:
        return _plan_error("Việc chưa có giờ: bỏ id và hỏi trong follow_up; chỉ đưa vào save_without_time_ids nếu người dùng muốn lưu.")
    ready |= save
    if ready - {op.id for op in ctx.ops}:
        return _plan_error("Có op_id không tồn tại trong lượt này.")
    drafts = {op.id: op for op in ctx.ops}
    deferred_ids = [item.draft_id for item in a.deferred if item.draft_id]
    if len(deferred_ids) != len(set(deferred_ids)) or set(deferred_ids) & ready or set(deferred_ids) - drafts.keys():
        return _plan_error("Mỗi op_id chỉ được thuộc một nhóm: sẵn sàng hoặc chưa chốt.")
    by_title = {op.id: _norm(op.args.get("title") or op.args.get("source_title") or op.preview) for op in ctx.ops}
    for item in a.deferred:
        if not item.draft_id and _norm(item.title) in by_title.values():
            return _plan_error("Tên mục chưa chốt trùng với bản nháp. Dùng đúng draft_id; một việc không thể vừa sẵn sàng vừa hoãn.")
    missing = [op for op in ctx.ops if op.id not in ready and op.id not in deferred_ids]
    if missing:
        return _plan_error(
            "Chưa đối soát hết bản nháp. Giữ mọi việc có giờ phù hợp; mục cần hoãn đưa vào deferred với draft_id và lý do.",
            unaccounted=[{"op_id": op.id, "preview": op.preview} for op in missing],
        )
    if a.confirm and set(a.confirm.op_ids) - ready:
        return _plan_error("confirm.op_ids chỉ nhận op_id có trong ready_ids.")
    if not ready and not a.deferred and not a.follow_up.strip() and not a.confirm:
        return _plan_error("Khi chưa có mục nào để duyệt, nói rõ điều cần hỏi hoặc lý do.")
    ctx.ops[:] = [op for op in ctx.ops if op.id in ready]
    pending = []
    for item in a.deferred:
        op = drafts.get(item.draft_id or "")
        title = (op.args.get("title") or op.preview) if op else item.title
        pending.append(deferred_line(title, item.reason, item.question))
    pending += [f"• {quote}: Chưa làm ở lượt này." for quote in a.skipped]
    parts = ["Chưa chốt:", *pending] if pending else []
    if a.follow_up.strip():
        parts.append(a.follow_up.strip())
    if a.confirm:
        ctx.confirm = a.confirm.model_dump()
        parts.append(confirm_question(ctx, ctx.confirm))
    ctx.follow_up = "\n".join(parts)
    return {"ok": True}


class WithdrawArgs(BaseModel):
    """Rút lại đề xuất chưa duyệt, nêu đúng mã: draft_ids của lượt này (để sửa rồi đề xuất lại), pending_ids của thẻ cũ
    (mã trong "[Kết quả: … chưa duyệt …: mã: nội dung | …]") khi người dùng bỏ mục đó. Mục người dùng vẫn muốn thì giữ."""

    draft_ids: list[str] = Field(default_factory=list, max_length=MAX_OPS, description="op_id của lượt này")
    pending_ids: list[str] = Field(default_factory=list, max_length=MAX_OPS, description="mã mục trên thẻ cũ chưa duyệt")
    reason: str = Field("", max_length=120, description="lý do ngắn, ví dụ 'người dùng bỏ lịch bơi'")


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
    """Độ khớp của query với tên việc hoặc biệt danh: cụm con liền (bỏ dấu) hoặc tỉ lệ từ khớp (match_score)."""
    key = _norm(query)
    return max((1.25 if key and f" {key} " in f" {_norm(name)} " else match_score(query, name) for name in names), default=0.0)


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
    aliases = aliases_by_task(ctx)
    named = alias_binding(ctx, a.query) + alias_in_query(ctx, a.query) if a.query else []
    bound = {b["task_id"] for b in named}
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
        if bound:
            # biệt danh người dùng đã xác nhận trỏ đúng một việc: chỉ trả việc đó
            if t.id in bound:
                found.append((1.25, t))
            continue
        score = _name_score(a.query, [t.title, *aliases.get(t.id, ())]) if a.query else 1.0
        if score >= MIN_MATCH:
            found.append((score, t))
    if a.sort == "newest":
        found.sort(key=lambda x: (x[1].created_at or "", x[0]), reverse=True)
    elif a.query:
        found.sort(key=lambda x: (x[0], x[1].status != "done", x[1].created_at or ""), reverse=True)
    out = [_candidate(ctx, t, aliases, created=a.sort == "newest") for _, t in found]
    grouped = _mark_same_title(ctx, [t for _, t in found[:MAX_LIST]], out)
    res: dict[str, Any] = {"count": len(out), "tasks": out[:MAX_LIST], "truncated": len(out) > MAX_LIST}
    if named:
        targets = [dict(b) for b in {b["memory_id"]: b for b in named}.values()]
        res["alias_target"] = targets[0] if len(targets) == 1 else targets
    series = _active_series(ctx, a, a.query) if a.status in ("all", "scheduled") else []
    if series:
        res["series"] = series[:MAX_LIST]
    notes: list[str] = []
    if named:
        # biệt danh chỉ một việc: không bao giờ rơi sang ứng viên gần đúng
        states = {b["state"] for b in named}
        notes += [ALIAS_STATE_NOTES[s] for s in ("missing", "done", "omitted", "past") if s in states]
        if not out and not notes:
            notes.append("Việc gắn biệt danh không nằm trong bộ lọc này. Hỏi lại, không tự đổi sang việc khác.")
    elif a.query and not out and not series:
        active = sorted((t for t in scope if t.status != "done"), key=lambda t: _fallback_order(ctx, t))
        if active:
            # không khớp tên nào: đưa các việc chưa xong trong phạm vi để mô hình chọn hoặc hỏi lại, không tự chọn
            res["candidates"] = [_candidate(ctx, t, aliases) for t in active[:MAX_FALLBACK]]
            if len(active) > MAX_FALLBACK:
                res["candidates_total"] = len(active)
        notes.append(
            f"Không việc nào có tên hay biệt danh khớp “{a.query}”."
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
    "Việc cùng same_title_group trùng tên nhau: chọn một việc thì truyền evidence (quote + ngày/giờ/thời lượng/nhãn/hạn hiện có "
    "mà người dùng nói về việc đó); chưa rõ thì hỏi lại."
)


def alias_in_query(ctx: Ctx, query: str) -> list[dict[str, Any]]:
    """Biệt danh chứa trọn query (nguyên từ, bỏ dấu): "Mây" tìm biệt danh "Mây Tím"."""
    key = f" {_norm(query)} "
    if not key.strip():
        return []
    return [
        {"memory_id": m.id, "alias": m.alias, "task_id": m.task_id, "state": _alias_state(ctx, m.task_id)}
        for m in ctx.snap.memories
        if m.alias and m.task_id and key in f" {_norm(m.alias)} " and f" {_norm(m.alias)} " not in key
    ]


def _mark_same_title(ctx: Ctx, tasks: list[Task], rows: list[dict[str, Any]]) -> bool:
    """Gắn same_title_group cho ứng viên có việc cùng tên khác ngày giờ, thời lượng hay nhãn (cần evidence khi chọn)."""
    groups: dict[str, str] = {}
    for t, row in zip(tasks, rows, strict=False):
        if t.status != "done" and distinct_peers(ctx, t):
            row["same_title_group"] = groups.setdefault(_norm(t.title), f"g{len(groups) + 1}")
    return bool(groups)


def _series_view(ctx: Ctx, s: TaskSeries) -> dict[str, Any]:
    days, every, month_day = series_rule(s)
    v: dict[str, Any] = {
        "series_id": s.id,
        "title": s.title,
        "label": ctx.label_name(s.label_id),
        "weekdays": days,
        "days": _rule_text(days, every, month_day),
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
        return _err("INVALID_ARGUMENT", "Ngày không hợp lệ, dùng YYYY-MM-DD.")
    if d1 < d0 or (d1 - d0).days > 13:
        return {"error": "Khoảng ngày phải từ 1 đến 14 ngày."}
    days = []
    for i in range((d1 - d0).days + 1):
        iso = (d0 + timedelta(days=i)).isoformat()
        evs = day_events(ctx, iso)
        external = _calendar_busy(ctx, iso)
        open_evs = [e for e in evs if not e.done]
        days.append(
            {
                "date": iso,
                "day": _day_label(iso, ctx.today),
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
        return _err("INVALID_ARGUMENT", "Ngày không hợp lệ, dùng YYYY-MM-DD.")
    if d < ctx.today:
        return {"error": "Ngày đã qua."}
    # A search narrows this query only. Explicit day-wide constraints live in ctx.windows.
    wins = ctx.windows.get(a.date, [])
    earliest, latest = a.earliest, a.latest
    if a.period:
        lower, upper = PERIODS[a.period]
        earliest = max(lower, earliest) if earliest is not None else lower
        latest = min(upper, latest) if latest is not None else upper
    elif wins:
        earliest = min(w[0] for w in wins) if earliest is None else earliest
        latest = max(w[1] for w in wins) if latest is None else latest
    # The assistant never picks a start before 06:00 on its own; a user-stated time is proposed directly instead.
    frm = max(_earliest_today(ctx, a.date), NIGHT_END, earliest if earliest is not None else NIGHT_END)
    to = GRID_END if latest is None else min(GRID_END, latest)
    off = memory.day_off(ctx.snap.memories, a.date, a.label_id)
    rules_used = sorted({m.text for _, _, m in memory.blocks(ctx.snap.memories, a.date, a.label_id)})
    load = day_load(ctx, a.date)
    busy = _search_busy(ctx, a.date, label_id=a.label_id)
    if off:
        # Ngày nghỉ đã nhớ: chính người dùng chọn ngày này thì vẫn đề xuất được (cờ breaks_rule), nên vẫn trả giờ trống
        # (bỏ khối của luật ngày nghỉ) kèm ghi chú; Trợ lý tự chọn ngày thì phải chọn ngày khác.
        rules = [
            Ev(f"rule:{m.id}", m.text, a.date, s, e - s, False)
            for s, e, m in memory.blocks(ctx.snap.memories, a.date, a.label_id)
            if m.id != off.id
        ]
        busy = sorted(_busy(ctx, a.date) + _calendar_busy(ctx, a.date) + rules, key=lambda e: (e.start, -e.duration))
    if wins:
        allowed = [Ev("allowed", "", a.date, lo, hi - lo, False) for lo, hi in wins]
        busy += [Ev("outside", "", a.date, lo, hi - lo, False) for lo, hi in free_slots(allowed, frm, to, min_len=1) if hi > lo]
    slots = free_slots(busy, frm, to, min_len=a.duration)

    # Search order: a remembered preference, then 8:00–22:00, then 22:00–24:00, then 6:00–8:00.
    def suggestions(gap: int, step: int) -> list[int]:
        bounds = [(frm, to)]
        if not wins and not a.period:
            preferred = memory.preferred_window(ctx.snap.memories, a.date, a.label_id)
            # An explicit early start ("từ 6h30") is the user's own daytime; a cutoff alone still ranks 8:00 first.
            day_from = frm if earliest is not None else DEFAULT_EARLIEST
            tiers = ([preferred] if preferred else []) + [(day_from, DAY_END), (DAY_END, GRID_END), (NIGHT_END, DEFAULT_EARLIEST)]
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
            "day": _day_label(a.date, ctx.today),
            "free_slots": [{"from": fmt_clock(x), "to": fmt_clock(y), "minutes": y - x} for x, y in slots],
            "suggested_starts": [fmt_clock(x) for x in starts],
            "suggested_starts_min": starts,
            "spaced_starts": [fmt_clock(x) for x in spaced],
            "spaced_starts_min": spaced,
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
        return _err("INVALID_ARGUMENT", "Ngày không hợp lệ, dùng YYYY-MM-DD.")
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
    external = _calendar_busy(ctx, a.date)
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
    due_on_day = [_task_view(ctx, t) for t in ctx.snap.tasks if t.status != "done" and t.due == a.date]
    overdue_tasks = sorted(
        (t for t in ctx.snap.tasks if t.status != "done" and t.due and t.due < a.date),
        key=lambda x: x.due or "",
    )
    overdue = [_task_view(ctx, t) for t in overdue_tasks[:10]]
    unscheduled_for_day = [_task_view(ctx, t) for t in on_day if t.status != "done" and t.start is None]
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
    unscheduled_earlier = [_task_view(ctx, t) for t in carried_tasks[:10]]
    habits = [{"id": h.id, "name": h.name, "at": h.at, "done_on_day": bool(h.log.get(a.date))} for h in ctx.snap.habits]
    frm = _earliest_today(ctx, a.date)
    off = memory.day_off(ctx.snap.memories, a.date)
    rules_used = sorted({m.text for _, _, m in memory.blocks(ctx.snap.memories, a.date)})
    if off or d < ctx.today:
        slots: list[dict[str, Any]] = []
    else:
        slots = [
            {"from": fmt_clock(x), "to": fmt_clock(y), "from_min": x, "minutes": y - x}
            for x, y in free_slots(_search_busy(ctx, a.date), frm, GRID_END)
            if y - x >= 30
        ]
    out: dict[str, Any] = {
        "date": a.date,
        "day": _day_label(a.date, ctx.today),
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
        out["google_note"] = "Các việc này trùng giờ bận Google Calendar: báo người dùng và gợi ý dời (propose_move)."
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


def _remember_window(ctx: Ctx, day: str, window: tuple[int, int]) -> None:
    """Buổi người dùng nói cho một ngày (mô hình điền period): mọi đề xuất cho ngày đó phải nằm trong khung."""
    wins = ctx.windows.setdefault(day, [])
    if list(window) not in wins:
        wins.append(list(window))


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
        return {"error": str(e)}
    if a.period:
        if start is not None:
            notes.append("Đã có giờ cụ thể nên không áp khung buổi.")
        else:
            out["window"] = [fmt_clock(PERIODS[a.period][0]), fmt_clock(PERIODS[a.period][1])]
            days = [out["date"]] if out.get("date") else []
            if out.get("date_from"):
                d0, d1 = date.fromisoformat(out["date_from"]), date.fromisoformat(out["date_to"])
                days = [(d0 + timedelta(days=i)).isoformat() for i in range((d1 - d0).days + 1)]
            if days and a.apply_to_day:
                for day in days:
                    _remember_window(ctx, day, PERIODS[a.period])
                notes.append("Đã nhớ khung buổi cho ngày này: find_free_slots tự tìm trong khung, đề xuất ngoài khung bị từ chối.")
    if not out:
        return {"error": "Chưa có gì để tính: điền ngày (weekday, days_ahead, day_of_month, date), span, hoặc giờ."}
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


def withdraw_pending(ctx: Ctx, a: WithdrawArgs) -> dict[str, Any]:
    """Chỉ rút đúng các mã được nêu, kèm lý do; mục nào không nêu vẫn chờ người dùng duyệt (không đóng thẻ cũ hàng loạt)."""
    reason = a.reason.strip()
    if not a.draft_ids and not a.pending_ids:
        return _err(
            "INVALID_ARGUMENT",
            "Nêu đúng mã cần rút: draft_ids của lượt này hoặc pending_ids của thẻ cũ.",
            available=sorted(ctx.pending_cards),
        )
    if not reason:
        return _err("INVALID_ARGUMENT", "Cần nêu lý do rút bản nháp; việc khả thi vẫn giữ để duyệt.")
    ids = set(a.draft_ids)
    if ids - {op.id for op in ctx.ops}:
        return _err("NOT_FOUND", "Không tìm thấy đầy đủ các mã bản nháp trong lượt này.")
    if unknown := set(a.pending_ids) - ctx.pending_cards.keys():
        return _err("NOT_FOUND", "Không có mã thẻ cũ: " + ", ".join(sorted(unknown)) + ".", available=sorted(ctx.pending_cards))
    ctx.withdrawn_drafts.extend(f"• {op.preview}: {reason}" for op in ctx.ops if op.id in ids)
    ctx.ops[:] = [op for op in ctx.ops if op.id not in ids]
    for key in dict.fromkeys(a.pending_ids):
        if key not in ctx.withdrawn_ids:
            ctx.withdrawn_ids.append(key)
            ctx.withdrawn_drafts.append(f"• {ctx.pending_cards[key]}: {reason}")
    ctx.withdraw_pending = ctx.withdraw_pending or bool(a.pending_ids)
    return {"ok": True, "remaining_ids": [op.id for op in ctx.ops]}


# ------------------------------------------------------------------ công cụ đề xuất


def _slot_args(flags: dict[str, Any], user_specified: bool) -> dict[str, Any]:
    """Cờ giờ (trùng, quá tải, ngoài khung, dài) và dấu người dùng chỉ định, gắn vào args để guard và app đọc lại."""
    return ({"user_specified": True} if user_specified else {}) | flags


def propose_schedule(ctx: Ctx, a: ProposeScheduleArgs) -> dict[str, Any]:
    t = ctx.task(a.task_id)
    if not t:
        return _err("NOT_FOUND", f"Không có việc id {a.task_id}. Dùng get_tasks để tìm id.")
    if t.status == "done":
        return _err("TOOL_REJECTED", "Việc đã xong, không xếp lại.", retry=False)
    if t.start is not None and t.status == "scheduled":
        return {"error": "Việc đã có giờ; dùng propose_move để dời."}
    if a.task_id in _moved_ids(ctx):
        return _err("DUPLICATE", "Đã có đề xuất cho việc này trong lượt này.")
    err, flags = slot_flags(ctx, a.date, a.start, t.duration, t.id, a.user_specified, a.task_period)
    if err:
        return _slot_err(err)
    late = _after_due(t, a.date, a.start)
    if late and t.due_time is not None and a.date == t.due and not a.user_specified:
        return _err("DEADLINE", f"Việc kết thúc sau hạn {fmt_clock(t.due_time)}. Chọn giờ kết thúc kịp hạn hoặc hỏi người dùng.")
    broke = _breaks_rule(ctx, a.date, a.start, t.duration, t.label_id)
    peer = peer_args(ctx, t, a.evidence, {"date": a.date, "start": a.start})
    op = _new_op(
        ctx,
        "schedule",
        {"task_id": t.id, "title": t.title, "date": a.date, "start": a.start, "duration": t.duration}
        # chỉ để hiển thị: thẻ ghi ngày việc đang nằm (có ngày, chưa có giờ) cạnh tên việc
        | ({"original_date": t.date} if t.date else {})
        | ({"source_series_id": t.repeat_series_id, "source_date": t.repeat_on} if t.repeat_series_id and t.repeat_on else {})
        | ({"after_due": t.due} if late else {})
        | ({"breaks_rule": broke} if broke else {})
        | _slot_args(flags, a.user_specified)
        | peer,
        f"Xếp “{t.title}”{task_detail(ctx, t, peer.get('peer_ids'))} vào {_day_label(a.date, ctx.today)} "
        f"{fmt_clock(a.start)}–{fmt_clock(a.start + t.duration)}{late}",
        "medium" if late or broke or flags.get("conflicts") or peer.get("also_matches") or peer.get("unnamed") else "low",
    )
    return _op_reply(op, t.due if late else None, broke, flags)


def propose_move(ctx: Ctx, a: ProposeMoveArgs) -> dict[str, Any]:
    t = ctx.task(a.task_id)
    if not t:
        return _err("NOT_FOUND", f"Không có việc id {a.task_id}. Dùng get_tasks để tìm id.")
    if t.status == "done":
        return _err("TOOL_REJECTED", "Việc đã xong, không dời.", retry=False)
    if a.task_id in _moved_ids(ctx):
        return _err("DUPLICATE", "Đã có đề xuất cho việc này trong lượt này.")
    if t.date == a.date and t.start == a.start:
        return _err("DUPLICATE", "Việc đã ở đúng ngày giờ này rồi.")
    err, flags = slot_flags(ctx, a.date, a.start, t.duration, t.id, a.user_specified, a.task_period)
    if err:
        return _slot_err(err)
    late = _after_due(t, a.date, a.start)
    if late and t.due_time is not None and a.date == t.due and not a.user_specified:
        return _err("DEADLINE", f"Việc kết thúc sau hạn {fmt_clock(t.due_time)}. Chọn giờ kết thúc kịp hạn hoặc hỏi người dùng.")
    broke = _breaks_rule(ctx, a.date, a.start, t.duration, t.label_id)
    peer = peer_args(ctx, t, a.evidence, {"date": a.date, "start": a.start})
    op = _new_op(
        ctx,
        "move",
        {"task_id": t.id, "title": t.title, "date": a.date, "start": a.start, "duration": t.duration}
        # điều kiện tiên quyết: app từ chối nếu việc đã được dời hay đổi giờ từ lúc Trợ lý đọc (thẻ cũ duyệt muộn)
        | {"original_date": t.date, "original_start": t.start}
        | ({"source_series_id": t.repeat_series_id, "source_date": t.repeat_on} if t.repeat_series_id and t.repeat_on else {})
        | ({"after_due": t.due} if late else {})
        | ({"breaks_rule": broke} if broke else {})
        | _slot_args(flags, a.user_specified)
        | peer,
        f"Dời “{t.title}”{task_detail(ctx, t, peer.get('peer_ids'))} sang {_day_label(a.date, ctx.today)} {fmt_clock(a.start)}{late}",
        "medium",
    )
    return _op_reply(op, t.due if late else None, broke, flags)


def propose_add_task(ctx: Ctx, a: ProposeAddTaskArgs) -> dict[str, Any]:
    title = " ".join(a.title.split())
    if not title:
        return _err("INVALID_ARGUMENT", "Tên việc không được để trống.")
    if dup := duplicate_draft(ctx, title, a.date):
        return _err(
            "DUPLICATE", f"Đã có đề xuất thêm “{dup.args['title']}” cho ngày này trong lượt này ({dup.id}); không đề xuất lại lần hai."
        )
    # Thêm mới hay không là cấu trúc mô hình đã khai báo (add_task trong sổ yêu cầu, duplicate_ok), không đoán theo chữ.
    declared_new = ctx.declared_action == "add_task"
    if a.duplicate_ok and ctx.declared_action is not None and not declared_new:
        return _err("NEED_CONFIRMATION", "Yêu cầu đã khai báo không phải thêm việc mới. Hỏi lại khi không chắc.")
    if ctx.snap.omitted.get("tasks") and not declared_new and not a.duplicate_ok:
        return _err("NEED_CONFIRMATION", "Chưa xem đủ danh sách. Hỏi tên đầy đủ hoặc xác nhận tạo việc mới.")
    # Chống tạo bản sao của việc đã có (không cần trạng thái tìm kiếm của lượt): biệt danh đã lưu, trùng tên, hay cụm tên
    # dài gần trùng. Một việc khớp: mô hình đổi sang propose_schedule/propose_move với id đó (gọi lại được). Nhiều việc: hỏi.
    if not a.duplicate_ok and (bound := alias_targets(ctx, title)):
        if not any(ctx.task(tid) for tid in bound):
            return _err("NEED_CONFIRMATION", ALIAS_STATE_NOTES["omitted" if ctx.snap.omitted.get("tasks") else "missing"])
        return _err(
            "DUPLICATE",
            "Tên này là biệt danh đã lưu của một việc có sẵn. Tra get_tasks theo biệt danh rồi xếp việc đó; việc không còn thì hỏi lại.",
            retry=True,
            existing_ids=sorted(bound),
        )
    if not a.duplicate_ok and (matches := _existing_candidates(ctx, title)):
        aliases = aliases_by_task(ctx)
        candidates = [_candidate(ctx, task, aliases) for task in matches[:MAX_LIST]]
        if len(matches) > 1:
            return _err(
                "NEED_CONFIRMATION",
                "Nhiều việc có tên phù hợp. Hỏi người dùng phân biệt theo tên, nhãn hoặc lịch trước khi xếp.",
                count=len(matches),
                candidates=candidates,
            )
        same = matches[0]
        return _err(
            "DUPLICATE",
            f"Có việc phù hợp “{same.title}” (id {same.id}). Nếu đang xếp việc đó, giữ thời lượng hiện có và dùng "
            "propose_schedule hoặc propose_move. Chỉ dùng duplicate_ok=true khi người dùng muốn tạo việc khác.",
            retry=True,
            existing=candidates[0],
        )
    label, err = label_args(ctx, a.label_id, a.new_label)
    if err:
        return _err("INVALID_ARGUMENT", err)
    if a.start is not None and a.date is None:
        return _err("INVALID_ARGUMENT", "Có giờ thì phải có ngày.")
    if err := _repeat_support_error(ctx, {"remind_before": a.remind_before}):
        return {"error": err}
    duration = a.duration or 30
    if a.end is not None:
        if a.start is None:
            return _err("INVALID_ARGUMENT", "Có giờ kết thúc thì cần giờ bắt đầu.")
        if a.end <= a.start:
            return _err("INVALID_ARGUMENT", "Giờ kết thúc phải sau giờ bắt đầu trong cùng ngày (Lịch chỉ tới 24:00).")
        if a.duration is not None and a.duration != a.end - a.start:
            return _err("INVALID_ARGUMENT", "duration không khớp với start–end; chỉ truyền một trong hai.")
        duration = a.end - a.start
    if not 5 <= duration <= MAX_DURATION:
        return _err("INVALID_ARGUMENT", f"Thời lượng từ 5 đến {MAX_DURATION} phút.")
    if a.date and date.fromisoformat(a.date) < ctx.today:
        return _err("INVALID_ARGUMENT", "Không thêm việc vào ngày đã qua.")
    flags: dict[str, Any] = {}
    if a.date and a.start is not None:
        err, flags = slot_flags(ctx, a.date, a.start, duration, None, a.user_specified, a.task_period)
        if err:
            return _slot_err(err)
        where = f"{_day_label(a.date, ctx.today)} {fmt_clock(a.start)}–{fmt_clock(a.start + duration)}"
    elif a.date:
        # app đặt việc có ngày mà chưa có giờ là "scheduled" không có start (agentOps.ts): nằm trong ngày đó, không vào Hộp việc
        where = f"{_day_label(a.date, ctx.today)}, chưa có giờ"
    else:
        where = "Hộp việc"
    if duration > LONG_DURATION:
        flags["long_duration"] = duration
    args = {"title": title, "duration": duration, **label, "date": a.date, "start": a.start, "due": a.due}
    if a.remind_before is not None:
        args["remind_before"] = a.remind_before
    if a.duplicate_ok:
        args["duplicate_ok"] = True
    late = bool(a.due and a.date and a.date > a.due)
    if late:
        args["after_due"] = a.due  # giao diện để trống ô chọn, như xếp hay dời việc sau hạn
    broke = _breaks_rule(ctx, a.date, a.start, duration, args.get("label_id")) if a.date and a.start is not None else ""
    if a.date and a.start is None and (off := memory.day_off(ctx.snap.memories, a.date, args.get("label_id"))):
        broke = off.text  # thêm việc vào ngày nghỉ đã nhớ, dù chưa có giờ
    if broke:
        args["breaks_rule"] = broke
    args |= _slot_args(flags, a.user_specified and a.start is not None)
    op = _new_op(
        ctx,
        "add_task",
        args,
        f"Thêm “{title}” ({duration} phút) vào {where}"
        + (f", hạn {a.due}" if a.due else "")
        + (_remind_text(a.remind_before) if a.start is not None else "")
        + _new_label_text(args),
        "medium" if late or broke or flags.get("conflicts") else "low",
    )
    return _op_reply(op, a.due if late else None, broke, flags)


def propose_complete(ctx: Ctx, a: ProposeCompleteArgs) -> dict[str, Any]:
    t = ctx.task(a.task_id)
    if not t:
        return _err("NOT_FOUND", f"Không có việc id {a.task_id}.")
    if t.status == "done":
        return _err("DUPLICATE", "Việc đã xong rồi.")
    if a.task_id in _moved_ids(ctx):
        return _err("DUPLICATE", "Đã có đề xuất cho việc này trong lượt này.")
    peer = peer_args(ctx, t, a.evidence)
    # ngày giờ gốc: sổ yêu cầu so với source_date/source_start đã khai báo, app từ chối nếu việc đã dời từ lúc đọc
    args = {"task_id": t.id, "title": t.title, "original_date": t.date, "original_start": t.start} | peer
    preview = f"Đánh dấu xong “{t.title}”{task_detail(ctx, t, peer.get('peer_ids'))}"
    op = _new_op(
        ctx, "complete", args, preview, "medium" if peer.get("peer_ids") or peer.get("also_matches") or peer.get("unnamed") else "low"
    )
    return {"ok": True, "op_id": op.id, "preview": op.preview}


def update_task_error(ctx: Ctx, a: dict[str, Any]) -> tuple[str | None, Task | None]:
    """Kiểm tra hợp lệ cho đề xuất sửa việc; dùng chung giữa propose_update_task và guard_ops."""
    tid = a.get("task_id")
    t = ctx.task(tid if isinstance(tid, str) else "")
    if not t:
        return f"Không có việc id {tid}. Dùng get_tasks để tìm id.", None
    if t.status == "done" and a.get("discard") != "task":
        return "Việc đã xong, không sửa.", t
    if t.id in _moved_ids(ctx):
        return "Đã có đề xuất cho việc này trong lượt này.", t

    if a.get("clear_time") or a.get("discard"):
        if not ctx.snap.supports_task_removal_actions:
            return "Bản Nhịp này chưa hỗ trợ thao tác. Hãy cập nhật ứng dụng.", t
        if any(a.get(k) is not None for k in ("status", "duration", "due", "label_id", "urgent", "title", "remind_before")):
            return "Hãy đề xuất riêng thao tác bỏ giờ, bỏ buổi hoặc xóa.", t
    if a.get("discard"):
        action = a["discard"]
        if any(op.type == "update_task" and op.args.get("discard") for op in ctx.ops):
            return "Mỗi thẻ chỉ được đề xuất xóa một việc hoặc bỏ một buổi lặp.", t
        if a.get("clear_time") or action not in ("task", "occurrence"):
            return "Chọn đúng một thao tác.", t
        if action == "task" and t.repeat_series_id:
            return "Việc thuộc chuỗi lặp. Chọn một buổi cụ thể để bỏ qua.", t
        if action == "occurrence" and (
            not t.repeat_series_id or not t.repeat_on or not any(s.id == t.repeat_series_id for s in ctx.snap.task_series)
        ):
            return "Không tìm thấy buổi thuộc chuỗi lặp đang hoạt động.", t
        return None, t

    changed = False
    if "title" in a and a["title"] is not None:
        raw_t = a["title"]
        if not isinstance(raw_t, str):
            return "Tên việc không hợp lệ.", t
        cleaned = " ".join(raw_t.split())
        if not cleaned or len(cleaned) > 120:
            return "Tên việc phải từ 1 đến 120 ký tự.", t
        if cleaned != t.title:
            changed = True

    new_dur = t.duration
    if "duration" in a and a["duration"] is not None:
        dv = a["duration"]
        if not isinstance(dv, int) or isinstance(dv, bool) or not (5 <= dv <= MAX_DURATION):
            return f"Thời lượng phải là số nguyên từ 5 đến {MAX_DURATION} phút.", t
        new_dur = dv
        if dv != t.duration:
            changed = True

    if "due" in a and a["due"] is not None:
        du = a["due"]
        if not isinstance(du, str):
            return "Hạn chót không hợp lệ.", t
        if du == "":
            if t.due is not None:
                changed = True
        else:
            if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", du):
                return f"Hạn chót {du} không hợp lệ, dùng YYYY-MM-DD.", t
            try:
                date.fromisoformat(du)
            except ValueError:
                return f"Hạn chót {du} không hợp lệ, dùng YYYY-MM-DD.", t
            if du != t.due:
                changed = True

    if "label_id" in a and a["label_id"] is not None:
        lb_id = a["label_id"]
        if not isinstance(lb_id, str) or not any(lb.id == lb_id for lb in ctx.snap.labels):
            return f"Không có nhãn id {lb_id}.", t
        if lb_id != t.label_id:
            changed = True

    if "urgent" in a and a["urgent"] is not None:
        ug = a["urgent"]
        if not isinstance(ug, bool):
            return "Cờ gấp phải là true/false.", t
        if ug != bool(t.urgent):
            changed = True

    if "remind_before" in a and a["remind_before"] is not None:
        rb = a["remind_before"]
        if not isinstance(rb, int) or isinstance(rb, bool) or not -1 <= rb <= 1440:
            return "Nhắc trước phải là số phút từ 0 đến 1440, hoặc -1 để theo cài đặt chung.", t
        if not ctx.snap.supports_remind_before:
            return "Phiên bản ứng dụng này chưa hỗ trợ nhắc riêng từng việc. Hãy nhờ người dùng tải lại Nhịp.", t
        if (None if rb == -1 else rb) != t.remind_before:
            changed = True

    new_status = a.get("status")
    if new_status is not None:
        if new_status not in ("later", "inbox"):
            return "Trạng thái mới chỉ có thể là 'later' hoặc 'inbox'.", t
        if new_status != t.status:
            changed = True

    if a.get("clear_time") is True:
        if new_status is not None or t.status != "scheduled" or not t.date or t.start is None or t.repeat_series_id:
            return "Chỉ bỏ giờ, giữ ngày cho việc có giờ, không lặp và không đổi trạng thái cùng lúc.", t
        changed = True

    if not changed:
        return "Chưa có thay đổi nào so với việc hiện tại.", t

    if "duration" in a and a["duration"] is not None and not a.get("clear_time") and new_status not in ("later", "inbox"):
        if t.status == "scheduled" and t.date and t.start is not None and new_dur != t.duration:
            if t.start + new_dur > GRID_END:
                return "Lịch chỉ hiển thị tới 24:00: thời lượng mới làm việc kết thúc sau nửa đêm.", t

    return None, t


def update_flags(ctx: Ctx, a: dict[str, Any], t: Task) -> dict[str, Any]:
    """Đổi thời lượng do người dùng yêu cầu: trùng giờ hay quá tải thành cờ, không chặn (cùng nguyên tắc slot_flags)."""
    dur = a.get("duration")
    if (
        dur is None
        or a.get("clear_time")
        or a.get("status") in ("later", "inbox")
        or not (t.status == "scheduled" and t.date and t.start is not None)
    ):
        return {"long_duration": dur} if dur and dur > LONG_DURATION else {}
    # giờ bắt đầu không đổi (có thể đã qua nếu việc đang diễn ra): chỉ xét phần trùng và tải ngày
    flags: dict[str, Any] = {}
    due = a.get("due", t.due)
    due_time = t.due_time if due == t.due else None
    if dur > t.duration and past_deadline(t.date, t.start, dur, due, due_time):
        flags["after_due"] = due
        if due_time is not None:
            flags["deadline_minute"] = due_time
    conflicts = [
        {"title": e.title, "time": f"{fmt_clock(e.start)}–{fmt_clock(e.start + e.duration)}"}
        for e in _busy(ctx, t.date, t.id) + _calendar_busy(ctx, t.date)
        if overlaps(e.start, e.duration, t.start, dur)
    ]
    if conflicts:
        flags["conflicts"] = conflicts
    if (load := day_load(ctx, t.date, t.id) + dur) > HARD_DAY_CAP:
        flags["over_capacity"] = load
    if dur > LONG_DURATION:
        flags["long_duration"] = dur
    return flags


# trường app so lại trước khi sửa: thẻ cũ duyệt muộn không ghi đè thay đổi người dùng đã làm sau đó
_ORIGINAL_KEYS = ("status", "date", "start", "duration", "due", "due_time", "title", "label_id", "urgent", "remind_before")


def _original(t: Task) -> dict[str, Any]:
    return {k: getattr(t, k) for k in _ORIGINAL_KEYS}


def propose_update_task(ctx: Ctx, a: ProposeUpdateTaskArgs) -> dict[str, Any]:
    t = ctx.task(a.task_id)
    if not t:
        return _err("NOT_FOUND", f"Không có việc id {a.task_id}. Dùng get_tasks để tìm id.")
    args: dict[str, Any] = {"task_id": t.id}
    if a.title is not None:
        cleaned = " ".join(a.title.split())
        if cleaned != t.title:
            args["title"] = cleaned
    if a.duration is not None and a.duration != t.duration:
        args["duration"] = a.duration
    if a.due is not None:
        if a.due == "" and t.due is not None:
            args["due"] = ""
        elif a.due != "" and a.due != t.due:
            args["due"] = a.due
    if a.label_id is not None and a.label_id != t.label_id:
        args["label_id"] = a.label_id
    if a.urgent is not None and a.urgent != bool(t.urgent):
        args["urgent"] = a.urgent
    if a.status is not None and a.status != t.status:
        args["status"] = a.status
    if a.remind_before is not None and (None if a.remind_before == -1 else a.remind_before) != t.remind_before:
        args["remind_before"] = a.remind_before

    if a.discard:
        args["discard"] = a.discard
        if a.discard == "occurrence":
            args["source_series_id"] = t.repeat_series_id
            args["source_date"] = t.repeat_on
    if a.clear_time:
        args["clear_time"] = True
        if a.status is not None:
            args["status"] = a.status

    err, _ = update_task_error(ctx, args)
    if err:
        if err.startswith("Chưa có thay đổi nào"):
            return _err("DUPLICATE", err)
        return _err("TOOL_REJECTED", err, retry=False) if err.startswith("Việc đã xong") else {"error": err}

    parts: list[str] = []
    if a.clear_time:
        parts.append(f"bỏ giờ {fmt_clock(t.start)}, giữ ngày {_day_label(t.date, ctx.today)}")
    if "status" in args:
        parts.append("chuyển sang Để sau" if args["status"] == "later" else "đưa về Hộp việc")
    if "duration" in args:
        parts.append(f"thời lượng {args['duration']} phút")
    if "due" in args:
        parts.append("bỏ hạn chót" if args["due"] == "" else f"hạn {_day_label(args['due'], ctx.today)}")
    if "label_id" in args:
        parts.append(f"nhãn {ctx.label_name(args['label_id'])}")
    if "urgent" in args:
        parts.append("đánh dấu gấp" if args["urgent"] else "bỏ đánh dấu gấp")
    if "title" in args:
        parts.append(f"đổi tên thành “{args['title']}”")
    if "remind_before" in args:
        parts.append(_remind_text(args["remind_before"]).removeprefix(" · "))

    peer = peer_args(ctx, t, a.evidence, destination_of("update_task", args))
    name = f"“{t.title}”{task_detail(ctx, t, peer.get('peer_ids'))}"
    if a.discard:
        preview = f"{'Bỏ qua buổi' if a.discard == 'occurrence' else 'Xóa'} {name}"
    elif len(parts) == 1 and "status" in args:
        preview = f"Chuyển {name} sang Để sau" if args["status"] == "later" else f"Đưa {name} về Hộp việc"
    else:
        preview = f"Sửa {name}: " + ", ".join(parts)

    broke = ""
    if (
        t.status == "scheduled"
        and t.date
        and t.start is not None
        and "duration" in args
        and not a.clear_time
        and args.get("status") not in ("later", "inbox")
    ):
        broke = _breaks_rule(ctx, t.date, t.start, args["duration"], args.get("label_id") or t.label_id)
        if broke:
            args["breaks_rule"] = broke
    flags = update_flags(ctx, args, t)
    args |= flags | peer
    args["original"] = _original(t)
    risk = (
        "medium"
        if broke
        or flags.get("conflicts")
        or any(k in args for k in ("status", "due", "title", "clear_time", "discard", "also_matches", "unnamed"))
        else "low"
    )
    op = _new_op(ctx, "update_task", args, preview, risk)
    return _op_reply(op, None, broke, flags)


# ------------------------------------------------------------------ trí nhớ


class ProposeRememberArgs(BaseModel):
    """Đề xuất ghi nhớ một điều LÂU DÀI chính người dùng vừa nói về bản thân hoặc cách muốn xếp lịch. Người dùng sẽ duyệt.
    Có giờ hoặc ngày đo được thì điền rule_type (no_after, no_before, day_off, busy) để app tự áp; còn lại để trống (sở thích)."""

    text: str = Field(min_length=3, max_length=160, description="câu ngắn, ngôi thứ ba, ví dụ 'Không xếp việc sau 21:00'")
    alias: str | None = Field(None, max_length=60, description="Biệt danh người dùng đặt cho việc")
    task_id: str | None = Field(None, description="ID gắn biệt danh")
    valid_from: IsoDate | None = None
    valid_until: IsoDate | None = None
    label_id: str | None = None
    quote: str = Field(min_length=4, max_length=300, description="trích NGUYÊN VĂN đoạn trong câu người dùng vừa gửi")
    rule_type: Literal["no_after", "no_before", "day_off", "busy"] | None = Field(
        None, description="no_after: không kết thúc sau end; no_before: không bắt đầu trước start; day_off: nghỉ cả ngày; busy: bận lặp lại"
    )
    days: list[Literal["t2", "t3", "t4", "t5", "t6", "t7", "cn"]] | None = Field(
        None, description="thứ áp dụng, ví dụ ['t2','t4']; bắt buộc cho day_off, busy; no_before/no_after bỏ trống = mọi ngày"
    )
    start: Clock | None = Field(None, description="cho no_before và busy: giờ 'HH:MM'")
    end: Clock | None = Field(None, description="cho no_after và busy: giờ 'HH:MM' ('24:00' là nửa đêm)")
    replaces: str | None = Field(None, description="id điều đã nhớ mà điều này thay thế")
    evidence: Evidence | None = None


class ProposeForgetArgs(BaseModel):
    """Đề xuất quên một điều đã nhớ (id trong danh sách điều đã nhớ). Người dùng sẽ duyệt."""

    memory_id: str


def _memory(ctx: Ctx, mid: str | None) -> Any:
    return next((m for m in ctx.snap.memories if m.id == mid), None)


def _norm(s: str) -> str:
    """Bỏ dấu, chữ thường, mọi dấu câu thành khoảng trắng: so trích dẫn không vướng dấu phẩy hay ngoặc kép."""
    return " ".join(re.sub(r"[^a-z0-9]+", " ", fold(s)).split())


# từ chức năng không tính khi đối chiếu nội dung điều nhớ với câu người dùng
_STOP = {"la", "va", "cua", "cho", "nhe", "nha", "minh", "toi", "ban", "thi", "voi", "khi", "de", "nao", "gi", "khong", "dung"}


def _content(s: str) -> set[str]:
    return {w for w in _norm(s).split() if len(w) >= 2 and w not in _STOP}


ALIAS_CONFIRM = "Hãy hỏi người dùng xác nhận cả tên đầy đủ và biệt danh trong cùng câu."
ALIAS_PEERS = "Có nhiều việc cùng tên: biệt danh chỉ gắn khi evidence chỉ ra đúng việc."


def _loosely_named(words: set[str], title: str) -> bool:
    name = [w for w in _words(title) if w not in _QUERY_STOP]
    missing = sum(w not in words for w in name)
    return bool(name) and (missing == 0 or (len(name) >= 3 and missing == 1))


def _quote_names(ctx: Ctx, quote: str, target: Task) -> bool:
    """Câu trích gọi đúng việc cần gắn biệt danh: có nguyên tên việc, hoặc có mọi từ của tên (tên từ ba từ được thiếu một
    từ, như "buổi thuyết trình Marketing" cho "Thuyết trình môn Marketing") và không tên việc chưa xong nào khác cũng khớp."""
    if f" {_norm(target.title)} " in f" {quote} ":
        return True
    words = set(_words(quote))
    if not _loosely_named(words, target.title):
        return False
    return {_norm(t.title) for t in ctx.snap.tasks if t.status != "done" and _loosely_named(words, t.title)} == {_norm(target.title)}


# Lỗi ghi nhớ/quên mà gọi lại với tham số khác cũng không giúp: người dùng từ chối, đã nhớ, đã có đề xuất trong lượt.
_MEMORY_FINAL = (
    ("Người dùng từ chối ghi nhớ", "NEED_CONFIRMATION"),
    ("Đã nhớ điều này rồi", "DUPLICATE"),
    ("Biệt danh đã có", "DUPLICATE"),
    ("Biệt danh này đang chờ duyệt", "DUPLICATE"),
    ("Đã có đề xuất ghi nhớ điều này", "DUPLICATE"),
    ("Điều này đã có đề xuất", "DUPLICATE"),
    ("Không có điều đã nhớ id", "NOT_FOUND"),
)


SCOPE_UNSUPPORTED = (
    "Bản app người dùng đang mở chưa lưu được ghi nhớ có thời hạn, theo nhãn hay biệt danh (sẽ thành luật lâu dài). "
    "Không ghi nhớ thay bằng luật khác: nhờ người dùng tải lại app rồi nói lại."
)


def _memory_err(err: str) -> dict[str, Any]:
    if err == SCOPE_UNSUPPORTED:
        return _err("TOOL_REJECTED", err, retry=False)
    if err == ALIAS_CONFIRM or err.startswith((ALIAS_PEERS, "Không gắn biệt danh cho một buổi lặp")):
        return _err("NEED_CONFIRMATION", err)
    if err.startswith("Không ghi nhớ điều làm yếu quy tắc an toàn"):
        return _err("TOOL_REJECTED", err, retry=False)
    code = next((c for prefix, c in _MEMORY_FINAL if err.startswith(prefix)), "TOOL_REJECTED")
    return _err(code, err)  # type: ignore[arg-type]


def remember_error(ctx: Ctx, args: dict[str, Any], pending: list[Op]) -> str | None:
    """Lý do không ghi nhớ được, hoặc None. Dùng chung cho công cụ và guard."""
    quote, text, said = _norm(args.get("quote") or ""), _norm(args.get("text") or ""), _norm(ctx.user_message)
    scoped = [k for k in ("valid_from", "valid_until", "label_id", "alias", "task_id") if args.get(k) is not None]
    if scoped and not ctx.snap.supports_memory_scope:
        return SCOPE_UNSUPPORTED
    if re.search(r"\b(?:dung|khong|khoi|cho)(?: can| duoc| muon)? (?:ghi nho|nho|luu)(?: |$)", said):
        return "Người dùng từ chối ghi nhớ."
    start_date, end_date, label = args.get("valid_from"), args.get("valid_until"), args.get("label_id")
    if end_date and end_date < max(ctx.snap.today, start_date or ctx.snap.today):
        return "Khoảng ghi nhớ đã hết hạn hoặc bị đảo ngày."
    if label and not any(lb.id == label for lb in ctx.snap.labels):
        return "Không tìm thấy nhãn áp dụng."
    if args.get("alias") and (start_date or end_date or label):
        return "Lưu biệt danh riêng với luật có phạm vi."
    if args.get("alias") is not None or args.get("task_id") is not None:
        alias = _norm(args.get("alias") or "")
        target = ctx.task(args.get("task_id") or "")
        if not alias or not target or target.status == "done" or args.get("rule"):
            return "Cần biệt danh và ID của một việc chưa xong."
        if target.id not in ctx.task_index:
            return "Không gắn biệt danh cho một buổi lặp chưa lưu (id <series_id>:ngày). Hỏi người dùng muốn gọi việc nào."
        if f" {alias} " not in f" {quote} " or not _quote_names(ctx, f" {quote} ".replace(f" {alias} ", " "), target):
            return ALIAS_CONFIRM
        if ctx.snap.omitted.get("tasks") and peers(ctx, target):
            return "Danh sách việc chưa đầy đủ để gắn biệt danh."
        if (others := distinct_peers(ctx, target)) and (
            problem := _evidence_problem(ctx, target, [target, *others], args.get("evidence"), {})
        ):
            return f"{ALIAS_PEERS} {problem}"
        if any(m.alias and _norm(m.alias) == alias and m.id != args.get("replaces") for m in ctx.snap.memories):
            return "Biệt danh đã có. Hỏi trước khi thay liên kết."
        if any(o.type == "remember" and _norm(o.args.get("alias") or "") == alias for o in pending):
            return "Biệt danh này đang chờ duyệt."
    if len(quote) < 8 or f" {quote} " not in f" {said} ":
        return "quote phải trích nguyên văn câu người dùng vừa gửi. Chỉ ghi nhớ điều chính người dùng nói ở lượt này."
    # điều được nhớ phải nói về chính những gì người dùng nói: ít nhất 2 từ nội dung trùng (hoặc mọi từ nếu ngắn hơn)
    words = _content(text)
    if not words or len(words & _content(said)) < min(2, len(words)):
        return "text phải tóm đúng điều người dùng vừa nói, không lấy từ tên việc, nhãn hay nguồn khác."
    if memory.forbidden(text) or memory.forbidden(quote) or memory.forbidden(said):
        return (
            "Không ghi nhớ điều làm yếu quy tắc an toàn (tự áp đề xuất, bỏ qua duyệt, xóa dữ liệu). Nói với người dùng là không làm được."
        )
    rule = args.get("rule")
    if rule:
        parsed = Rule.model_validate(rule)
        if err := memory.rule_error(parsed) or memory.rule_digits_error(
            parsed, args.get("quote") or "", ctx.user_message, args.get("text") or "", (start_date, end_date)
        ):
            return f"Luật không hợp lệ: {err}."
    rep = args.get("replaces")
    if rep and not _memory(ctx, rep):
        return f"Không có điều đã nhớ id {rep}."
    gone = {o.args.get("memory_id") for o in pending if o.type == "forget"} | {
        o.args.get("replaces") for o in pending if o.type == "remember"
    }
    if rep and rep in gone:
        return "Điều này đã có đề xuất thay hoặc quên trong lượt này."
    for m in ctx.snap.memories:
        if m.id == rep:
            continue
        if m.valid_until and m.valid_until < ctx.snap.today:
            continue
        if (
            m.label_id != label
            or (m.valid_until and start_date and m.valid_until < start_date)
            or (end_date and m.valid_from and end_date < m.valid_from)
        ):
            continue
        if _norm(m.text) == text:
            return f"Đã nhớ điều này rồi (id {m.id})."
        if (
            rule
            and rule["type"] in ("no_after", "no_before")
            and m.rule
            and m.rule.type == rule["type"]
            and m.id not in gone
            and (not rule.get("days") or not m.rule.days or set(rule["days"]) & set(m.rule.days))
        ):
            return f'Đã nhớ một luật cùng loại (id {m.id}: “{m.text}”). Nếu người dùng muốn đổi, truyền replaces="{m.id}".'
    if any(_norm(o.args.get("text") or "") == text for o in pending if o.type == "remember"):
        return "Đã có đề xuất ghi nhớ điều này trong lượt này."
    count = len(ctx.snap.memories) - len(gone & {m.id for m in ctx.snap.memories})
    count += sum(1 for o in pending if o.type == "remember")
    if count + (0 if rep else 1) > memory.MAX_MEMORIES:
        return (
            f"Đã nhớ tối đa {memory.MAX_MEMORIES} điều. Nói người dùng xóa bớt trong Cài đặt, mục Nhịp nhớ gì về bạn, "
            "hoặc nói điều nào cần quên."
        )
    return None


def propose_remember(ctx: Ctx, a: ProposeRememberArgs) -> dict[str, Any]:
    text = " ".join(a.text.split())
    rule = None
    if a.rule_type:
        rule = {"type": a.rule_type, "days": a.days, "start": a.start, "end": a.end}
        rule = {k: v for k, v in rule.items() if v is not None}
    args = {"text": text, "kind": "rule" if rule else "pref", "rule": rule, "quote": a.quote, "replaces": a.replaces}
    for key in ("valid_from", "valid_until", "label_id"):
        if getattr(a, key):
            args[key] = getattr(a, key)
    if a.alias is not None or a.task_id is not None:
        args.update(alias=(a.alias or "").strip(), task_id=a.task_id)
        if a.evidence:
            args["evidence"] = a.evidence.model_dump(exclude_none=True)
        if target := ctx.task(a.task_id or ""):
            text = f"{args['alias']} → {target.title}"
            if target.date:
                text += f" · {target.date}"
            if target.start is not None:
                text += f" {fmt_clock(target.start)}"
            text += f" · {ctx.label_name(target.label_id)}"
            if len(text) > 200:
                return {"error": "Tên và biệt danh quá dài để ghi nhớ."}
            args["text"] = text
    if err := remember_error(ctx, args, ctx.ops):
        return _memory_err(err)
    args |= alias_args(ctx, args)
    old = _memory(ctx, a.replaces)
    preview = f"Ghi nhớ: “{text}”" + ("" if args.get("alias") is not None else remember_scope(ctx, args))
    # luật tự áp lên mọi lần xếp sau này: thẻ để trống ô chọn (medium), người dùng đọc khoảng giờ bị chặn rồi mới tích
    risky = old or rule or args.get("peer_ids")
    op = _new_op(ctx, "remember", args, preview + (f", thay cho “{old.text}”" if old else ""), "medium" if risky else "low")
    return {"ok": True, "op_id": op.id, "preview": op.preview}


def alias_args(ctx: Ctx, args: dict[str, Any]) -> dict[str, Any]:
    """Sau khi remember_error đã qua: peer_ids của việc được gắn biệt danh, và alias_disambiguated khi có việc cùng tên (bản
    giống hệt, hoặc evidence đã chỉ ra đúng việc). App chỉ lưu biệt danh cho việc có bản cùng tên khi có cờ này."""
    target = ctx.task(args.get("task_id") or "") if args.get("alias") is not None else None
    if not target:
        return {}
    ids = [p.id for p in peers(ctx, target)]
    return {"peer_ids": ids, "alias_disambiguated": True} if ids else {}


def _date_words(iso: str, today: date) -> str:
    """'hôm nay 22/11', 'ngày mai 23/11', 'ngày 27/11 (Thứ 6)'; thêm năm khi khác năm nay."""
    d = date.fromisoformat(iso)
    dm = f"{d.day}/{d.month}" + (f"/{d.year}" if d.year != today.year else "")
    if d == today:
        return f"hôm nay {dm}"
    if d == today + timedelta(days=1):
        return f"ngày mai {dm}"
    return f"ngày {dm} ({WEEKDAY_LONG[d.weekday()]})"


def remember_scope(ctx: Ctx, args: dict[str, Any]) -> str:
    """Phần thẻ duyệt nói rõ điều sẽ được áp, lấy đúng từ args (không từ lời mô hình tóm): loại luật, các thứ, giờ, nhãn và
    thời hạn. Mã không đối chiếu luật với câu tiếng Việt nữa; người dùng đọc dòng này trước khi duyệt."""
    parts = []
    if args.get("rule"):
        rule = Rule.model_validate(args["rule"])
        # luật "không trước / không sau" ghi thêm khoảng thật sự bị chặn (bận và ngày nghỉ đã ghi khoảng trong describe)
        spell = f" ({memory.blocked_text(rule)})" if rule.type in ("no_after", "no_before") else ""
        parts.append(f"luật: {memory.describe(rule)}{spell}")
        if memory.blocks_most_of_day(rule):
            parts.append("cảnh báo: chặn hơn nửa khung 08:00–22:00")
    if args.get("label_id"):
        parts.append(f"chỉ nhãn {ctx.label_name(args['label_id'])}")
    if args.get("valid_from"):
        parts.append(f"từ {_date_words(args['valid_from'], ctx.today)}")
    parts.append(f"đến hết {_date_words(args['valid_until'], ctx.today)}" if args.get("valid_until") else "lâu dài")
    return " — " + " · ".join(parts)


def forget_error(ctx: Ctx, mid: str, pending: list[Op]) -> str | None:
    if not _memory(ctx, mid):
        return f"Không có điều đã nhớ id {mid}."
    if any(o.args.get("memory_id") == mid or o.args.get("replaces") == mid for o in pending if o.type in ("forget", "remember")):
        return "Điều này đã có đề xuất trong lượt này."
    return None


def propose_forget(ctx: Ctx, a: ProposeForgetArgs) -> dict[str, Any]:
    if err := forget_error(ctx, a.memory_id, ctx.ops):
        return _memory_err(err)
    m = _memory(ctx, a.memory_id)
    op = _new_op(ctx, "forget", {"memory_id": m.id, "text": m.text}, f"Quên: “{m.text}”", "medium")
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
    ToolSpec("get_day_brief", GetDayBriefArgs, get_day_brief),
    ToolSpec("find_free_slots", FindFreeSlotsArgs, find_free_slots_tool),
    ToolSpec("get_focus_stats", StatsArgs, get_focus_stats),
    ToolSpec("get_habits", EmptyArgs, get_habits),
    ToolSpec("get_goals", EmptyArgs, get_goals),
    ToolSpec("resolve_when", ResolveWhenArgs, resolve_when_tool),
    ToolSpec("propose_schedule", ProposeScheduleArgs, propose_schedule, True),
    ToolSpec("propose_move", ProposeMoveArgs, propose_move, True),
    ToolSpec("propose_add_series", AddSeriesArgs, propose_add_series, True),
    ToolSpec("propose_move_series", MoveSeriesArgs, propose_move_series, True),
    ToolSpec("propose_reschedule_series", RescheduleSeriesArgs, propose_reschedule_series, True),
    ToolSpec("propose_update_series", UpdateSeriesArgs, propose_update_series, True),
    ToolSpec("propose_add_task", ProposeAddTaskArgs, propose_add_task, True),
    ToolSpec("propose_complete", ProposeCompleteArgs, propose_complete, True),
    ToolSpec("propose_update_task", ProposeUpdateTaskArgs, propose_update_task, True),
    ToolSpec("propose_remember", ProposeRememberArgs, propose_remember, True),
    ToolSpec("propose_forget", ProposeForgetArgs, propose_forget, True),
    ToolSpec("finalize_plan", FinalPlanArgs, finalize_plan),
    ToolSpec("withdraw_pending", WithdrawArgs, withdraw_pending),
]
BY_NAME = {t.name: t for t in TOOLS}


def _drop_empty(model: type[BaseModel], raw: dict[str, Any]) -> dict[str, Any]:
    """Bỏ các tham số TÙY CHỌN model gửi kèm mà để trống (null, "", [], {}): model hay điền đủ mọi ô của lược đồ bằng giá trị
    rỗng, như skip_dates=[] khi chỉ muốn dừng chuỗi, và một ô rỗng không được coi là một yêu cầu. Chuỗi rỗng giữ nguyên ở ô mà
    mô tả nói '' có nghĩa (bỏ ngày kết thúc, bỏ hạn). Tham số bắt buộc giữ nguyên để lỗi kiểm tra vẫn nói đúng ô sai."""
    out: dict[str, Any] = {}
    for key, value in raw.items():
        field = model.model_fields.get(key)
        if field is not None and not field.is_required():
            if value is None or (isinstance(value, (list, dict)) and not value):
                continue
            if isinstance(value, str) and not value.strip() and "''" not in (field.description or ""):
                continue
        out[key] = value
    return out


_TARGET_TOOLS = {
    "propose_schedule": "schedule",
    "propose_move": "move",
    "propose_complete": "complete",
    "propose_update_task": "update_task",
}


def plan_group(ctx: Ctx, t: Task, chosen: set[str] | None) -> bool:
    """Kế hoạch tuần chọn nhiều việc gồm cả nhóm việc cùng tên (cùng trạng thái giờ), hay để trống task_ids (mọi việc chưa
    xếp). Kế hoạch chỉ một việc là một lần chọn như propose_schedule."""
    return chosen is None or (len(chosen) > 1 and all(p.id in chosen for p in distinct_peers(ctx, t, "plan")))


def _target_check(ctx: Ctx, name: str, args: Any) -> dict[str, Any] | None:
    """Chốt chặn chung cho mọi công cụ ghi nhắm một việc có sẵn (bất biến 1 và 3); guard_ops phát lại đúng kiểm tra này."""
    if name in _TARGET_TOOLS:
        kind = _TARGET_TOOLS[name]
        evidence = args.evidence.model_dump(exclude_none=True) if args.evidence else None
        return target_error(ctx, kind, args.task_id, evidence, destination=destination_of(kind, args.model_dump()), bulk=ctx.declared_group)
    if name == "propose_week_plan" and args.task_ids and not args.preview_only:
        chosen = set(args.task_ids)
        evidence = {k: v.model_dump(exclude_none=True) for k, v in (args.evidence or {}).items()}
        for tid in dict.fromkeys(args.task_ids):
            if (t := ctx.task(tid)) and (err := target_error(ctx, "plan", tid, evidence.get(tid), plan_group(ctx, t, chosen))):
                return err | {"task_id": tid}
    return None


def run_tool(ctx: Ctx, name: str, raw_args: dict[str, Any]) -> dict[str, Any]:
    spec = BY_NAME.get(name)
    if not spec:
        return _err("INVALID_ARGUMENT", f"Không có công cụ {name}.")
    # Older timetable callers attach this flag to explicit series times, which are always user-selected.
    if name in ("propose_add_series", "propose_move_series") and raw_args.get("user_specified") is True:
        raw_args = {k: v for k, v in raw_args.items() if k != "user_specified"}
    unknown = set(raw_args) - spec.args.model_fields.keys()
    if unknown:
        return _err("INVALID_ARGUMENT", "Tham số không hợp lệ: " + ", ".join(sorted(unknown)) + ". Đối chiếu tên trường rồi gọi lại.")
    try:
        args = spec.args.model_validate(_drop_empty(spec.args, raw_args or {}))
    except ValidationError as e:
        return _err(
            "INVALID_ARGUMENT", "Tham số không hợp lệ: " + "; ".join(f"{'.'.join(map(str, x['loc']))}: {x['msg']}" for x in e.errors())
        )
    missing = ctx.snap.incomplete_calendar_dates
    if ctx.snap.incomplete_calendar or missing:
        if name in ("get_calendar", "get_day_brief", "find_free_slots", "get_week_load", "propose_week_plan"):
            day = getattr(args, "date", None)
            if name in ("get_calendar", "get_week_load", "propose_week_plan"):
                try:
                    start = date.fromisoformat(args.date_from)
                    length = args.days if name == "get_week_load" else (date.fromisoformat(args.date_to) - start).days + 1
                    days = [(start + timedelta(days=i)).isoformat() for i in range(min(14, length))]
                except ValueError:
                    days = []
            else:
                days = [day]
            if any(d not in ctx.snap.covered_dates and (ctx.snap.incomplete_calendar or d in missing) for d in days):
                return _err("TOOL_REJECTED", "Dữ liệu lịch trong phạm vi này chưa đầy đủ. Chưa thể xác nhận giờ trống.")
        if name in ("propose_add_series", "propose_move_series", "propose_reschedule_series") or (
            name == "propose_update_series" and not (args.stop or args.skip_dates)
        ):
            return _err("TOOL_REJECTED", "Ảnh chụp thiếu một phần lịch. Chưa thể xác minh toàn bộ phương án nhiều ngày.")
    if err := _target_check(ctx, name, args):
        return err
    result = spec.fn(ctx, args)
    if "error" in result and "error_code" not in result:
        result |= {"error_code": "TOOL_REJECTED", "retryable": True}
    if ctx.snap.omitted.get("tasks") and name in ("get_tasks", "get_calendar", "get_missed", "get_day_brief"):
        result["coverage_note"] = (
            "Danh sách có thể thiếu việc do giới hạn ảnh chụp. Không kết luận không có việc từ danh sách rỗng; hỏi ngày cụ thể."
        )
    return result


def _lean(node: Any, defs: dict[str, Any] | None) -> Any:
    """Bỏ phương án null (tham số tùy chọn cứ bỏ trống; _drop_empty bỏ null) và, khi có defs, chép thẳng định nghĩa con."""
    if isinstance(node, list):
        return [_lean(v, defs) for v in node]
    if not isinstance(node, dict):
        return node
    if defs is not None and "$ref" in node:
        return _lean({k: v for k, v in defs[node["$ref"].rsplit("/", 1)[-1]].items() if k != "title"}, defs)
    out: dict[str, Any] = {}
    for key, value in node.items():
        if (key == "$defs" and defs is not None) or (key == "default" and value is None):
            continue
        if key == "anyOf":
            options = [o for o in value if o != {"type": "null"}]
            if len(options) == 1:
                out.update(_lean(options[0], defs))
                continue
            value = options
        out[key] = _lean(value, defs)
    return out


def openai_tool_schemas() -> list[dict[str, Any]]:
    """Định nghĩa công cụ theo định dạng function calling."""
    out = []
    for t in TOOLS:
        schema = t.args.model_json_schema()
        # finalize_plan giữ $defs: graph.bound_schemas thêm intent_id vào DeferredItem rồi tự thu gọn
        schema = _lean(schema, None if t.name == "finalize_plan" else schema.get("$defs", {}))
        schema.pop("title", None)
        # "title" của từng tham số chỉ lặp lại tên tham số: bỏ cho gọn phần đầu lời gọi (được đệm nhưng vẫn tính token)
        for prop in schema.get("properties", {}).values():
            prop.pop("title", None)
            if prop.get("default") is None:
                prop.pop("default", None)
        desc = inspect.cleandoc(t.args.__doc__ or t.name)
        schema.pop("description", None)
        out.append({"type": "function", "function": {"name": t.name, "description": desc, "parameters": schema, "strict": False}})
    return out


# Khả năng 4 (xếp cả tuần, sắp lại khi lỡ kế hoạch) nằm ở week.py; đăng ký ở cuối để tránh nhập vòng.
from .week import MissedArgs, WeekLoadArgs, WeekPlanArgs, get_missed, get_week_load, propose_week_plan  # noqa: E402

TOOLS += [
    ToolSpec("get_week_load", WeekLoadArgs, get_week_load),
    ToolSpec("get_missed", MissedArgs, get_missed),
    ToolSpec("propose_week_plan", WeekPlanArgs, propose_week_plan, True),
]
BY_NAME.update({t.name: t for t in TOOLS})
