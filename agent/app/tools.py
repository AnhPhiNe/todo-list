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
from typing import Any, Literal

from pydantic import BaseModel, Field, ValidationError

from . import memory
from .scheduling import DAY_END, GRID_END, GRID_START, Ev, ceil15, events_of, fmt_clock, free_slots, next_free_start, overlaps
from .schemas import IsoDate, Op, Rule, Snapshot, Task, TaskSeries
from .timeparse import WEEKDAY_LONG, fold, resolve_when

MAX_LIST = 40
MAX_OPS = 12
HARD_DAY_CAP = 600  # không ngày nào bận quá 10 giờ vì đề xuất của Trợ lý
DEFAULT_EARLIEST = 480  # Trợ lý TỰ tìm giờ trống từ 8:00; giờ người dùng nói rõ thì được sớm tới GRID_START
# Chuỗi lặp người dùng không nói ngày kết thúc: lặp 12 tuần rồi để họ đổi (khớp SERIES_DEFAULT_WEEKS ở src/store/repeat.ts)
SERIES_DEFAULT_WEEKS = 12


def default_series_until(first_date: str) -> str:
    """Ngày kết thúc mặc định: hết tuần thứ SERIES_DEFAULT_WEEKS tính từ first_date (gồm cả ngày này)."""
    return (date.fromisoformat(first_date) + timedelta(weeks=SERIES_DEFAULT_WEEKS, days=-1)).isoformat()


# mô tả tham số dùng chung (mô hình đọc các mô tả này để biết cách gọi công cụ)
TASK_ID_DESC = "id việc từ get_tasks; buổi lặp có id dạng <series_id>:YYYY-MM-DD"
START_DESC = "phút từ 0h (540 = 9:00), bội số của 15"


@dataclass
class Ctx:
    snap: Snapshot
    ops: list[Op] = field(default_factory=list)
    # khung giờ người dùng đã nói cho từng ngày ("tối mai" -> {"2026-11-23": [[1080, 1320]]})
    windows: dict[str, list[list[int]]] = field(default_factory=dict)
    # câu người dùng vừa gửi: điều được ghi nhớ phải trích từ chính câu này
    user_message: str = ""

    @property
    def today(self) -> date:
        return date.fromisoformat(self.snap.today)

    def task(self, task_id: str) -> Task | None:
        saved = next((t for t in self.snap.tasks if t.id == task_id), None)
        if saved or not isinstance(task_id, str):
            return saved
        _, _, day = task_id.rpartition(":")
        return next((t for t in self.virtual_on(day) if t.id == task_id), None)

    def virtual_on(self, day: str) -> list[Task]:
        try:
            weekday = date.fromisoformat(day).weekday()
        except ValueError:
            return []
        covered = {t.repeat_series_id for t in self.snap.tasks if t.repeat_on == day}
        out = []
        for s in self.snap.task_series:
            if s.id in covered or day < s.first_date or (s.until and day > s.until) or day in s.skipped:
                continue
            if (cut := self.rescheduled_from(s.id)) and day >= cut:
                continue  # chuỗi đang có đề xuất đổi lịch từ ngày này: các buổi theo lịch cũ nhường chỗ cho lịch mới
            if s.cadence == "weekly" and weekday not in (s.weekdays or [date.fromisoformat(s.first_date).weekday()]):
                continue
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
                )
            )
        return out

    def rescheduled_from(self, series_id: str | None) -> str | None:
        """Ngày bắt đầu lịch mới nếu chuỗi này đã có đề xuất reschedule_series trong lượt."""
        return next(
            (op.args["first_date"] for op in self.ops if op.type == "reschedule_series" and op.args.get("series_id") == series_id), None
        )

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
    if t.repeat_series_id and t.repeat_on:
        v.update(series_id=t.repeat_series_id, occurrence_date=t.repeat_on)
    return v


def _pending_events(ctx: Ctx, day: str) -> list[Ev]:
    """Khối mà các đề xuất đang chờ sẽ chiếm, để không đề xuất trùng nhau."""
    out: list[Ev] = []
    for op in ctx.ops:
        a = op.args
        if op.type in SERIES_OPS:
            if a["first_date"] <= day and (not a.get("until") or day <= a["until"]) and date.fromisoformat(day).weekday() in a["weekdays"]:
                out.append(Ev(op.id, a["title"], day, a["start"], a["duration"], False))
        elif op.type in ("schedule", "move", "add_task") and a.get("date") == day and a.get("start") is not None:
            out.append(Ev(a.get("task_id") or op.id, a.get("title", ""), day, a["start"], a["duration"], False))
        elif op.type == "update_task" and a.get("duration") is not None and a.get("status") not in ("later", "inbox"):
            t = ctx.task(a.get("task_id", ""))
            if t and t.status == "scheduled" and t.date == day and t.start is not None:
                out.append(Ev(t.id, a.get("title") or t.title, day, t.start, a["duration"], False))
    return out


SERIES_OPS = ("add_series", "move_series", "reschedule_series")


def _follows_template(t: Task, s: TaskSeries) -> bool:
    """Bản ghi của buổi lặp còn đúng mẫu chuỗi (chưa dời, chưa đổi giờ, chưa xong): đổi lịch chuỗi thì nó đi theo lịch mới."""
    return t.status == "scheduled" and t.date == t.repeat_on and t.start == s.start


def _follows_rescheduled(ctx: Ctx, t: Task) -> bool:
    cut = ctx.rescheduled_from(t.repeat_series_id) if t.repeat_series_id and t.repeat_on else None
    s = next((x for x in ctx.snap.task_series if x.id == t.repeat_series_id), None) if cut else None
    return bool(cut and s and t.repeat_on and t.repeat_on >= cut and _follows_template(t, s))


def _moved_ids(ctx: Ctx) -> set[str]:
    """Việc đã có đề xuất trong lượt này (để không đề xuất hai lần cho cùng một việc)."""
    return {op.args["task_id"] for op in ctx.ops if op.type in ("schedule", "move", "complete", "update_task", "move_series")}


def day_tasks(ctx: Ctx, day: str) -> list[Task]:
    """Việc của một ngày: bản ghi thật cộng các buổi lặp ảo chưa có bản ghi (id dạng series:YYYY-MM-DD).
    Mọi công cụ đọc lịch và tính tải dùng chung hàm này để thấy cùng một lịch như app."""
    return [t for t in ctx.snap.tasks if t.date == day] + ctx.virtual_on(day)


def day_events(ctx: Ctx, day: str) -> list[Ev]:
    """Khối đã có giờ trong ngày (gồm việc đã xong và buổi lặp ảo), sắp theo giờ."""
    return events_of(day_tasks(ctx, day), day)


def _busy(ctx: Ctx, day: str, ignore_id: str | None = None) -> list[Ev]:
    # chỉ việc được xếp, dời, đổi thời lượng hay gỡ khỏi lịch mới rời khối cũ; việc đánh dấu xong vẫn chiếm chỗ
    moved = {
        op.args["task_id"]
        for op in ctx.ops
        if op.type in ("schedule", "move")
        or (op.type == "update_task" and (op.args.get("status") in ("later", "inbox") or op.args.get("duration") is not None))
    }
    moved |= {t.id for t in ctx.snap.tasks if t.date == day and _follows_rescheduled(ctx, t)}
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


def _search_busy(ctx: Ctx, day: str, ignore_id: str | None = None) -> list[Ev]:
    """Như _busy, cộng các khoảng bị luật đã nhớ chặn. Chỉ dùng để TÌM giờ, không dùng để tính tải ngày."""
    extra = [Ev(f"rule:{m.id}", m.text, day, s, e - s, False) for s, e, m in memory.blocks(ctx.snap.memories, day)]
    return sorted(_busy(ctx, day, ignore_id) + _calendar_busy(ctx, day) + extra, key=lambda e: (e.start, -e.duration))


def _calendar_busy(ctx: Ctx, day: str) -> list[Ev]:
    return [
        Ev(f"google-busy:{i}", "Bận (Google Calendar)", day, block.start, block.duration, False)
        for i, block in enumerate(ctx.snap.external_busy)
        if block.date == day
    ]


BREAKS_RULE_NOTE = (
    "Đề xuất này trái điều người dùng đã nhớ: giao diện để trống ô chọn, người dùng phải tự tích nếu đồng ý. "
    "Chỉ làm vậy khi chính người dùng chọn giờ này; nói rõ trong câu trả lời là trái điều đã nhớ và gợi ý một giờ hợp luật nếu có."
)


def _breaks_rule(ctx: Ctx, day: str, start: int, duration: int) -> str:
    m = memory.violation(ctx.snap.memories, day, start, duration)
    return m.text if m else ""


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
    # Lưới Lịch của app (6:00–24:00) là giới hạn cứng; khung 8:00–22:00 chỉ là mặc định khi Trợ lý TỰ tìm giờ,
    # nên giờ người dùng nói rõ ngoài khung đó vẫn đặt được (xem OFF_HOURS_NOTE).
    if start < _earliest_today(ctx, day):
        earliest = _earliest_today(ctx, day)
        if earliest > GRID_START:
            return f"Giờ này hôm nay đã qua: sớm nhất là {fmt_clock(earliest)}."
        return (
            f"Lịch chỉ hiển thị từ {fmt_clock(GRID_START)} đến 24:00: chọn giờ từ {fmt_clock(GRID_START)} trở đi và nói rõ với người dùng."
        )
    if start + duration > GRID_END:
        return f"Lịch chỉ hiển thị từ {fmt_clock(GRID_START)} đến 24:00: việc phải kết thúc trước nửa đêm. Nói rõ với người dùng."
    # khung buổi người dùng nói ("tối mai") kết thúc ở mốc mặc định 22:00 chỉ giới hạn việc TỰ tìm giờ,
    # không chặn giờ muộn hơn mà người dùng chọn trong cùng buổi
    wins = [(w0, GRID_END if w1 >= DAY_END else w1) for w0, w1 in ctx.windows.get(day, [])]
    if wins and not any(w0 <= start and start + duration <= w1 for w0, w1 in wins):
        shown = ", ".join(f"{fmt_clock(w0)}–{fmt_clock(w1)}" for w0, w1 in wins)
        return (
            f"Ngoài khung người dùng yêu cầu ({shown}). Chọn giờ trong khung; "
            "nếu khung đã kín thì nói rõ và đề xuất khung khác hoặc hỏi lại, đừng tự chuyển sang buổi khác."
        )
    busy = _busy(ctx, day, ignore_id)
    if day_load(ctx, day, ignore_id) + duration > HARD_DAY_CAP:
        return f"Ngày này sẽ bận quá {HARD_DAY_CAP // 60} giờ (tính cả giờ bận Google). Chọn ngày khác, hoặc nói rõ với người dùng."
    for e in busy + _calendar_busy(ctx, day):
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


OFF_HOURS_NOTE = (
    f"Giờ này ngoài khung {fmt_clock(DEFAULT_EARLIEST).lstrip('0')}–{fmt_clock(DAY_END)} mà Trợ lý tự tìm. Chỉ dùng khi chính người dùng "
    "nói giờ này: đề xuất đúng như họ nói, nhắc nhẹ một câu (khá muộn hoặc khá sớm), không hỏi lại."
)


def off_hours(start: int | None, duration: int) -> str:
    """'muộn' / 'sớm' khi khối nằm ngoài khung mặc định Trợ lý tự tìm giờ; rỗng nếu trong khung."""
    if start is None:
        return ""
    if start + duration > DAY_END:
        return "muộn"
    return "sớm" if start < DEFAULT_EARLIEST else ""


def _op_reply(op: Op, after_due: str | None, broke: str, odd_hours: str = "") -> dict[str, Any]:
    out: dict[str, Any] = {"ok": True, "op_id": op.id, "preview": op.preview}
    notes = []
    if after_due:
        out["after_due"] = after_due
        notes.append(AFTER_DUE_NOTE)
    if broke:
        out["breaks_rule"] = broke
        notes.append(BREAKS_RULE_NOTE)
    if odd_hours:
        out["off_hours"] = odd_hours
        notes.append(OFF_HOURS_NOTE)
    return out | ({"note": " ".join(notes)} if notes else {})


def _new_op(ctx: Ctx, type_: str, args: dict[str, Any], preview: str, risk: str = "low") -> Op:
    op = Op(id=f"op{len(ctx.ops) + 1}", type=type_, args=args, preview=preview, risk=risk)  # type: ignore[arg-type]
    ctx.ops.append(op)
    return op


class AddSeriesArgs(BaseModel):
    """Đề xuất một chuỗi lịch lặp hằng tuần (một hay nhiều thứ, cùng giờ) từ first_date đến until: hoạt động có tên, có giờ,
    lặp lại và hiện trên lịch (lịch dạy, lịch học, tập luyện…). Người dùng sẽ duyệt."""

    title: str = Field(min_length=1, max_length=120, description="tên các buổi trong chuỗi")
    first_date: IsoDate = Field(description="ngày bắt đầu chuỗi, YYYY-MM-DD, không trước hôm nay")
    until: IsoDate | None = Field(
        None,
        description=(
            f"ngày kết thúc chuỗi (tính cả ngày này), YYYY-MM-DD; người dùng không nói thì bỏ trống: mặc định {SERIES_DEFAULT_WEEKS} tuần"
        ),
    )
    weekdays: list[int] = Field(min_length=1, max_length=7, description="các thứ lặp lại: 0 = thứ 2, 1 = thứ 3, …, 5 = thứ 7, 6 = Chủ nhật")
    start: int = Field(ge=0, le=1439, description=START_DESC)
    duration: int = Field(ge=5, le=480, description="thời lượng mỗi buổi, tính bằng phút")
    label_id: str | None = Field(None, description="id nhãn; bỏ trống thì là Cá nhân")


class MoveSeriesArgs(BaseModel):
    """Dời buổi được chỉ định VÀ các buổi cùng thứ sau đó (chuỗi hằng ngày thì mọi buổi sau đó).
    Chỉ dùng khi người dùng muốn đổi từ buổi này trở đi; dời riêng một buổi thì dùng propose_move."""

    task_id: str = Field(description="id buổi đầu tiên cần đổi, dạng <series_id>:YYYY-MM-DD (lấy từ get_tasks với date)")
    date: IsoDate = Field(description="ngày mới của buổi này, YYYY-MM-DD; các buổi sau theo thứ của ngày mới")
    start: int = Field(ge=0, le=1439, description=START_DESC)


class RescheduleSeriesArgs(BaseModel):
    """Đổi lịch CẢ một chuỗi lặp từ một ngày trở đi trong MỘT đề xuất: đổi tập thứ trong tuần và/hoặc giờ bắt đầu
    (ví dụ chuỗi thứ 3, 5, 7 đổi sang thứ 2, 4, 6). Buổi trước from_date và buổi đã sửa riêng giữ nguyên; tên, thời lượng,
    nhãn và ngày kết thúc giữ như cũ. Dời riêng một buổi dùng propose_move; chỉ dời các buổi của MỘT thứ từ một buổi
    trở đi dùng propose_move_series. Người dùng sẽ duyệt."""

    series_id: str = Field(description="id chuỗi: series_id trong kết quả get_tasks (mục series hoặc buổi lặp)")
    from_date: IsoDate | None = Field(None, description="áp lịch mới từ ngày này, YYYY-MM-DD; bỏ trống = từ hôm nay")
    weekdays: list[int] | None = Field(
        None, min_length=1, max_length=7, description="TOÀN BỘ các thứ mới: 0 = thứ 2, …, 6 = Chủ nhật; bỏ trống = giữ các thứ cũ"
    )
    start: int | None = Field(None, ge=0, le=1439, description=START_DESC + "; giờ bắt đầu mới, bỏ trống = giữ giờ cũ")


def _days_text(weekdays: list[int]) -> str:
    return ", ".join(WEEKDAY_LONG[d] for d in sorted(weekdays))


def _review_series(
    ctx: Ctx,
    args: dict[str, Any],
    source: TaskSeries | None = None,
    selected: Task | None = None,
    kind: str | None = None,
    action: str | None = None,
) -> dict[str, Any]:
    if not ctx.snap.supports_series:
        return {"error": "Phiên bản ứng dụng này chưa hỗ trợ duyệt chuỗi lịch. Hãy tải lại Nhịp."}
    first = date.fromisoformat(args["first_date"])
    end = date.fromisoformat(args["until"]) if args.get("until") else date.max
    weekdays = args["weekdays"]
    if first < ctx.today or end < first or any(d not in range(7) for d in weekdays):
        return {"error": "Kiểm tra lại ngày bắt đầu, ngày kết thúc và các thứ đã chọn."}
    # Weekly occupancy repeats between known changes. Check a full week on either side of
    # each boundary instead of iterating over every day in a potentially open-ended rule.
    anchors = {
        first,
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
    cutoff = date.fromisoformat(selected.repeat_on) if selected and selected.repeat_on else None
    delta = first - cutoff if cutoff else timedelta(0)
    exceptions = {}
    skipped = set()
    if selected and source:
        skipped = set(source.skipped)
        exceptions = {t.repeat_on: t for t in ctx.snap.tasks if t.repeat_series_id == source.id and t.repeat_on}
        anchors.update(
            date.fromordinal(d)
            for value in [*exceptions, *skipped]
            if 0 < (d := date.fromisoformat(value).toordinal() + delta.days) <= date.max.toordinal()
        )
    dates = set()
    work_per_day = 1 + len(ctx.snap.tasks) + len(ctx.snap.external_busy) + sum(1 + len(s.skipped) for s in ctx.snap.task_series)
    for anchor in anchors:
        for i in range(max(first.toordinal(), anchor.toordinal()), min(end.toordinal(), anchor.toordinal() + 7) + 1):
            candidate = date.fromordinal(i)
            if candidate.weekday() in weekdays:
                dates.add(candidate)
        if len(dates) * work_per_day > 500_000:
            return {"error": "Có quá nhiều buổi cần kiểm tra trùng giờ. Hãy chia chuỗi thành khoảng ngắn hơn."}
    rule = ""
    for day in sorted(dates):
        iso = day.isoformat()
        ignore = None
        if source and selected and cutoff:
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
            if day >= cutoff and (source.cadence == "daily" or day.weekday() == cutoff.weekday()):
                old = exceptions.get(iso)
                if old is None or old.id == selected.id or (old.status == "scheduled" and old.date == iso and old.start == source.start):
                    ignore = old.id if old else f"{source.id}:{iso}"
        if err := check_slot(ctx, iso, args["start"], args["duration"], ignore):
            return {"error": f"Buổi {iso}: {err}"}
        rule = rule or _breaks_rule(ctx, iso, args["start"], args["duration"])
    upcoming = [
        date.fromordinal(i).isoformat()
        for i in range(first.toordinal(), min(end.toordinal(), first.toordinal() + 27) + 1)
        if date.fromordinal(i).weekday() in weekdays
    ][:3]
    if not upcoming:
        return {"error": "Không có buổi nào trong khoảng ngày đã chọn."}
    if rule:
        args["breaks_rule"] = rule
    times = f"{fmt_clock(args['start'])}–{fmt_clock(args['start'] + args['duration'])}"
    ending = f" đến hết {end.isoformat()}" if args.get("until") else ""
    action = action or ("Dời từ buổi " + selected.repeat_on if selected else "Tạo chuỗi")
    preview = f"{action} · {args['title']} · {_days_text(weekdays)}, {times}{ending}. Các buổi đầu: {', '.join(upcoming)}."
    op = _new_op(ctx, kind or ("move_series" if source else "add_series"), args, preview, "medium" if rule else "low")
    return _op_reply(op, None, rule, off_hours(args["start"], args["duration"]))


def propose_add_series(ctx: Ctx, a: AddSeriesArgs) -> dict[str, Any]:
    args = a.model_dump()
    args["weekdays"] = sorted(set(a.weekdays))
    args["title"] = a.title.strip()
    if not args["title"]:
        return {"error": "Cần tên cho chuỗi lịch."}
    defaulted = a.until is None
    if defaulted:
        args["until"] = default_series_until(a.first_date)
    out = _review_series(ctx, args)
    if defaulted and out.get("ok"):
        until = date.fromisoformat(args["until"])
        out["until"] = args["until"]
        out["note"] = (
            f"Người dùng chưa nói ngày kết thúc: chuỗi lặp đến {until.day}/{until.month}/{until.year} "
            f"(mặc định {SERIES_DEFAULT_WEEKS} tuần). "
            "Nói rõ trong câu trả lời là lặp đến ngày này và họ đổi được. " + out.get("note", "")
        ).strip()
    return out


def _series_pending(ctx: Ctx, series_id: str) -> bool:
    """Chuỗi đã có đề xuất đổi mẫu lặp (dời nhánh, đổi lịch) trong lượt: đề xuất thứ hai sẽ lệch điều kiện khi app áp."""
    return any(
        op.type in ("move_series", "reschedule_series") and (op.args.get("source_series_id") or op.args.get("series_id")) == series_id
        for op in ctx.ops
    )


SERIES_ONCE = (
    "Chuỗi này đã có một đề xuất đổi lịch trong lượt; app chỉ áp được một thay đổi mẫu lặp cho mỗi chuỗi mỗi lần duyệt. "
    "Đổi thứ hoặc giờ của cả chuỗi thì dùng MỘT propose_reschedule_series (thay cho nhiều propose_move_series); "
    "các nhánh cần giờ khác nhau thì đề xuất một nhánh và nói phần còn lại để lượt sau."
)


def propose_move_series(ctx: Ctx, a: MoveSeriesArgs) -> dict[str, Any]:
    selected = ctx.task(a.task_id)
    if not selected or selected.status != "scheduled" or not selected.repeat_on or a.task_id in _moved_ids(ctx):
        return {"error": "Chọn một buổi đang xếp lịch trong chuỗi bằng get_tasks."}
    source = next((s for s in ctx.snap.task_series if s.id == selected.repeat_series_id), None)
    if not source:
        return {"error": "Chuỗi không còn trong lịch."}
    if _series_pending(ctx, source.id):
        return {"error": SERIES_ONCE}
    args = a.model_dump() | {
        "source_series_id": source.id,
        "source_date": selected.repeat_on,
        "first_date": a.date,
        "until": source.until,
        "weekdays": list(range(7)) if source.cadence == "daily" else [date.fromisoformat(a.date).weekday()],
        "duration": source.duration,
        "title": source.title,
        "original_date": selected.date,
        "original_start": selected.start,
        "source_weekdays": source.weekdays,
        "source_first_date": source.first_date,
        "source_start": source.start,
    }
    return _review_series(ctx, args, source, selected)


def _series_days(s: TaskSeries) -> list[int]:
    if s.cadence == "daily":
        return list(range(7))
    return sorted(set(s.weekdays or [date.fromisoformat(s.first_date).weekday()]))


def propose_reschedule_series(ctx: Ctx, a: RescheduleSeriesArgs) -> dict[str, Any]:
    if not ctx.snap.supports_series:
        return {"error": "Phiên bản ứng dụng này chưa hỗ trợ duyệt chuỗi lịch. Hãy tải lại Nhịp."}
    source = next((s for s in ctx.snap.task_series if s.id == a.series_id), None)
    if not source:
        return {"error": f"Không có chuỗi id {a.series_id}. Dùng get_tasks (mục series) để tìm id chuỗi."}
    if _series_pending(ctx, source.id):
        return {"error": SERIES_ONCE}
    # chuỗi chưa bắt đầu thì lịch mới cũng không bắt đầu sớm hơn chuỗi cũ
    frm = max(a.from_date or ctx.snap.today, source.first_date)
    if frm < ctx.snap.today:
        return {"error": "Không đổi lịch từ một ngày đã qua."}
    if source.until and frm > source.until:
        return {"error": f"Chuỗi đã kết thúc ngày {source.until}, không còn buổi nào để đổi."}
    old_days = _series_days(source)
    weekdays = sorted(set(a.weekdays)) if a.weekdays else old_days
    start = a.start if a.start is not None else source.start
    if start is None:
        return {"error": "Chuỗi này chưa có giờ; cần giờ bắt đầu mới (start)."}
    if any(d not in range(7) for d in weekdays):
        return {"error": "Các thứ phải từ 0 (thứ 2) đến 6 (Chủ nhật)."}
    if weekdays == old_days and start == source.start:
        return {"error": "Lịch mới giống hệt lịch cũ: cần đổi các thứ hoặc giờ bắt đầu."}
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
    )
    args = {
        "series_id": source.id,
        "from_date": frm,
        "first_date": frm,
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
    }
    before = f"{_days_text(old_days)}, {fmt_clock(source.start)}" if source.start is not None else _days_text(old_days)
    return _review_series(trial, args, kind="reschedule_series", action=f"Đổi lịch chuỗi từ {frm} (trước: {before})")


# ------------------------------------------------------------------ tham số


class GetTasksArgs(BaseModel):
    """Liệt kê việc (cả buổi lặp của ngày `date` nếu truyền). Dùng để tìm id việc trước khi đề xuất.
    Có chuỗi lặp khớp bộ lọc thì kèm mục series (series_id, các thứ, giờ, ngày kết thúc) để đổi lịch cả chuỗi."""

    status: Literal["inbox", "scheduled", "done", "later", "all", "unscheduled"] = Field(
        "all",
        description=(
            "inbox = Hộp việc; scheduled = đã có ngày (có hoặc chưa có giờ); done = đã xong; "
            "later = Để sau (không tự xếp); unscheduled = Hộp việc hoặc có ngày nhưng chưa có giờ; all = mọi trạng thái"
        ),
    )
    date: str | None = Field(None, description="Chỉ việc của ngày này, YYYY-MM-DD")
    query: str | None = Field(None, description="Lọc theo chữ trong tên việc (không cần đúng dấu)")
    label_id: str | None = Field(None, description="Chỉ việc có nhãn này (id trong danh sách Nhãn)")


class GetCalendarArgs(BaseModel):
    """Danh sách khối đã xếp giờ theo từng ngày (tối đa 14 ngày), gồm buổi lặp và giờ bận Google (external_busy).
    Dùng khi cần biết việc nào ở giờ nào trong một khoảng ngày. Cần tổng quan một ngày thì dùng get_day_brief;
    chỉ cần biết ngày nào thoáng để xếp nhiều việc thì dùng get_week_load."""

    date_from: str = Field(description="YYYY-MM-DD")
    date_to: str = Field(description="YYYY-MM-DD, cách date_from tối đa 13 ngày")


class FindFreeSlotsArgs(BaseModel):
    """Tìm giờ trống trong một ngày cho việc dài `duration` phút. Đã né lịch, giờ bận Google, luật đã nhớ và các đề xuất đang chờ.
    Nếu trước đó resolve_when đã trả về khung (sáng, chiều, tối) cho ngày này và bạn không truyền earliest/latest,
    công cụ tự tìm trong khung đó."""

    date: str = Field(description="YYYY-MM-DD")
    duration: int = Field(ge=5, le=480, description="thời lượng việc, tính bằng phút")
    earliest: int | None = Field(
        None,
        description=f"phút từ 0h, ví dụ 780 = 13:00; mặc định {DEFAULT_EARLIEST} (8:00), sớm nhất {GRID_START} (6:00) nếu người dùng muốn",
    )
    latest: int | None = Field(
        None,
        description=f"phút từ 0h, giờ kết thúc muộn nhất; mặc định {DAY_END} (22:00), muộn nhất {GRID_END} (24:00) nếu người dùng muốn",
    )


class StatsArgs(BaseModel):
    """Số liệu tập trung: tổng, trung bình mỗi ngày, theo nhãn, số ngày đạt mục tiêu.
    golden_hours là giờ vàng (khung 2 giờ tập trung tốt nhất 30 ngày qua), đúng khung propose_week_plan dùng;
    best_hour chỉ là giờ đỉnh trong `days` ngày."""

    days: Literal[7, 30] = Field(7, description="số ngày nhìn lại")


class EmptyArgs(BaseModel):
    pass


class ResolveWhenArgs(BaseModel):
    """Đổi cụm ngày giờ tiếng Việt ("thứ 6 tuần sau", "chiều mai 3h", "tối nay") thành ngày và phút cụ thể.
    Chỉ truyền cụm ngày giờ, không truyền cả câu. Luôn dùng công cụ này thay vì tự tính ngày."""

    text: str = Field(max_length=120)


class ProposeScheduleArgs(BaseModel):
    """Đề xuất xếp một việc CÓ SẴN (chưa có giờ) vào lịch. Người dùng sẽ duyệt."""

    task_id: str = Field(description=TASK_ID_DESC)
    date: str = Field(description="YYYY-MM-DD")
    start: int = Field(description=START_DESC)


class ProposeMoveArgs(BaseModel):
    """Đề xuất dời một việc đã có giờ sang ngày giờ khác; với buổi lặp thì chỉ dời riêng buổi đó. Người dùng sẽ duyệt."""

    task_id: str = Field(description=TASK_ID_DESC)
    date: str = Field(description="YYYY-MM-DD")
    start: int = Field(description=START_DESC)


class ProposeAddTaskArgs(BaseModel):
    """Đề xuất thêm một việc mới. Có date+start thì đặt lên lịch; chỉ có date thì việc thuộc ngày đó nhưng chưa có giờ
    (hiện ở Hôm nay/Lịch, không vào Hộp việc); không có date thì vào Hộp việc. Người dùng sẽ duyệt."""

    title: str = Field(min_length=1, max_length=120, description="tên việc ngắn gọn, giữ đúng dấu tiếng Việt")
    duration: int = Field(30, ge=5, le=480, description="thời lượng, tính bằng phút; mặc định 30")
    label_id: str | None = Field(None, description="id nhãn; bỏ trống thì là Cá nhân")
    date: str | None = Field(None, description="ngày làm việc, YYYY-MM-DD")
    start: int | None = Field(None, description=START_DESC + "; cần có date")
    due: str | None = Field(None, description="hạn chót YYYY-MM-DD")


class ProposeCompleteArgs(BaseModel):
    """Đề xuất đánh dấu một việc là đã xong. Người dùng sẽ duyệt."""

    task_id: str = Field(description=TASK_ID_DESC)


class GetDayBriefArgs(BaseModel):
    """Tổng quan MỘT ngày trong một lần gọi: lịch, trùng giờ (cả với giờ bận Google: google_conflicts), hạn chót,
    quá hạn, việc chưa có giờ, thói quen, khoảng trống và sức chứa còn lại. Dùng khi chuẩn bị hay hỏi về một ngày cụ thể."""

    date: str = Field(description="YYYY-MM-DD (ví dụ ngày mai hoặc hôm nay)")


class ProposeUpdateTaskArgs(BaseModel):
    """Đề xuất sửa thuộc tính an toàn của một việc CÓ SẴN (thời lượng, hạn chót, nhãn, độ gấp, tên, hoặc chuyển sang Để sau / Hộp việc)."""

    task_id: str = Field(description=TASK_ID_DESC)
    duration: int | None = Field(None, ge=5, le=480, description="Thời lượng mới tính bằng phút (5..480)")
    due: str | None = Field(None, description="Hạn chót mới YYYY-MM-DD, hoặc chuỗi rỗng '' để bỏ hạn")
    label_id: str | None = Field(None, description="id nhãn mới (trong danh sách Nhãn)")
    urgent: bool | None = Field(None, description="Đặt hoặc bỏ cờ gấp")
    status: Literal["later", "inbox"] | None = Field(None, description="'later' để chuyển sang Để sau, 'inbox' để đưa về Hộp việc")
    title: str | None = Field(None, min_length=1, max_length=120, description="Tên việc mới nếu cần sửa")


# ------------------------------------------------------------------ công cụ đọc


def get_tasks(ctx: Ctx, a: GetTasksArgs) -> dict[str, Any]:
    out = []
    for t in [*ctx.snap.tasks, *(ctx.virtual_on(a.date) if a.date else [])]:
        if a.status == "unscheduled":
            if not (t.status == "inbox" or (t.status == "scheduled" and t.start is None)):
                continue
        elif a.status != "all" and t.status != a.status:
            continue
        if a.date and t.date != a.date:
            continue
        if a.label_id and t.label_id != a.label_id:
            continue
        if a.query and fold(a.query) not in fold(t.title):
            continue
        out.append(_task_view(ctx, t))
    res: dict[str, Any] = {"count": len(out), "tasks": out[:MAX_LIST], "truncated": len(out) > MAX_LIST}
    if a.status in ("all", "scheduled"):
        series = [
            _series_view(s)
            for s in ctx.snap.task_series
            if (not s.until or s.until >= ctx.snap.today)
            and (not a.query or fold(a.query) in fold(s.title))
            and (not a.label_id or s.label_id == a.label_id)
        ]
        if series:
            res["series"] = series[:MAX_LIST]
    return res


def _series_view(s: TaskSeries) -> dict[str, Any]:
    v: dict[str, Any] = {
        "series_id": s.id,
        "title": s.title,
        "weekdays": _series_days(s),
        "days": _days_text(_series_days(s)),
        "duration": s.duration,
        "first_date": s.first_date,
        "until": s.until,
    }
    if s.start is not None:
        v["start"] = fmt_clock(s.start)
    return v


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
    # 22:00 chỉ là mặc định; khung người dùng nói (truyền latest hoặc buổi đêm) được tới cuối lưới Lịch
    to = DAY_END if latest is None else min(GRID_END, latest)
    off = memory.day_off(ctx.snap.memories, a.date)
    if off:
        return {"date": a.date, "day": _day_label(a.date, ctx.today), "free_slots": [], "suggested_starts_min": [],
                "note": f"Ngày nghỉ theo điều đã nhớ (“{off.text}”). Chọn ngày khác, trừ khi chính người dùng muốn ngày này."}  # fmt: skip
    rules_used = sorted({m.text for _, _, m in memory.blocks(ctx.snap.memories, a.date)})
    load = day_load(ctx, a.date)
    busy = _search_busy(ctx, a.date)
    slots = [(s, e) for s, e in free_slots(busy, frm, to) if e - s >= a.duration]
    if load + a.duration > HARD_DAY_CAP:
        # còn giờ trống trên lịch nhưng ngày đã đủ tải: không gợi ý để mô hình không đề xuất rồi bị từ chối
        return {"date": a.date, "day": _day_label(a.date, ctx.today), "free_slots": [], "suggested_starts_min": [],
                "note": f"Ngày này đã bận gần {HARD_DAY_CAP // 60} giờ (tính cả giờ bận Google), không nên xếp thêm."}  # fmt: skip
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
    } | ({"memory_rules_applied": rules_used} if rules_used else {})


def get_day_brief(ctx: Ctx, a: GetDayBriefArgs) -> dict[str, Any]:
    """Gom lịch, xung đột giờ, hạn chót, quá hạn, thói quen và khoảng trống của 1 ngày trong 1 lần gọi."""
    try:
        d = date.fromisoformat(a.date)
    except ValueError:
        return {"error": "Ngày không hợp lệ, dùng YYYY-MM-DD."}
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
    habits = [{"id": h.id, "name": h.name, "at": h.at, "done_on_day": bool(h.log.get(a.date))} for h in ctx.snap.habits]
    frm = max(_earliest_today(ctx, a.date), ceil15(DEFAULT_EARLIEST))
    off = memory.day_off(ctx.snap.memories, a.date)
    rules_used = sorted({m.text for _, _, m in memory.blocks(ctx.snap.memories, a.date)})
    if off or d < ctx.today:
        slots: list[dict[str, Any]] = []
    else:
        slots = [
            {"from": fmt_clock(x), "to": fmt_clock(y), "from_min": x, "minutes": y - x}
            for x, y in free_slots(_search_busy(ctx, a.date), frm, DAY_END)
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
        "habits": habits,
        "free_slots": slots,
        "inbox_count": sum(1 for t in ctx.snap.tasks if t.status == "inbox"),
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
    broke = _breaks_rule(ctx, a.date, a.start, t.duration)
    op = _new_op(
        ctx,
        "schedule",
        {"task_id": t.id, "title": t.title, "date": a.date, "start": a.start, "duration": t.duration}
        | ({"source_series_id": t.repeat_series_id, "source_date": t.repeat_on} if t.repeat_series_id and t.repeat_on else {})
        | ({"after_due": t.due} if late else {})
        | ({"breaks_rule": broke} if broke else {}),
        f"Xếp “{t.title}” vào {_day_label(a.date, ctx.today)} {fmt_clock(a.start)}–{fmt_clock(a.start + t.duration)}{late}",
        "medium" if late or broke else "low",
    )
    return _op_reply(op, t.due if late else None, broke, off_hours(a.start, t.duration))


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
    broke = _breaks_rule(ctx, a.date, a.start, t.duration)
    op = _new_op(
        ctx,
        "move",
        {"task_id": t.id, "title": t.title, "date": a.date, "start": a.start, "duration": t.duration}
        | ({"source_series_id": t.repeat_series_id, "source_date": t.repeat_on} if t.repeat_series_id and t.repeat_on else {})
        | ({"after_due": t.due} if late else {})
        | ({"breaks_rule": broke} if broke else {}),
        f"Dời “{t.title}” sang {_day_label(a.date, ctx.today)} {fmt_clock(a.start)}{old}{late}",
        "medium",
    )
    return _op_reply(op, t.due if late else None, broke, off_hours(a.start, t.duration))


def propose_add_task(ctx: Ctx, a: ProposeAddTaskArgs) -> dict[str, Any]:
    title = " ".join(a.title.split())
    if not title:
        return {"error": "Tên việc không được để trống."}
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
    elif a.date:
        # app đặt việc có ngày mà chưa có giờ là "scheduled" không có start (agentOps.ts): nằm trong ngày đó, không vào Hộp việc
        where = f"{_day_label(a.date, ctx.today)}, chưa có giờ"
    else:
        where = "Hộp việc"
    if a.due:
        try:
            date.fromisoformat(a.due)
        except ValueError:
            return {"error": "Hạn chót không hợp lệ, dùng YYYY-MM-DD."}
    args = {"title": title, "duration": a.duration, "label_id": label, "date": a.date, "start": a.start, "due": a.due}
    late = bool(a.due and a.date and a.date > a.due)
    if late:
        args["after_due"] = a.due  # giao diện để trống ô chọn, như xếp hay dời việc sau hạn
    broke = _breaks_rule(ctx, a.date, a.start, a.duration) if a.date and a.start is not None else ""
    if a.date and a.start is None and (off := memory.day_off(ctx.snap.memories, a.date)):
        broke = off.text  # thêm việc vào ngày nghỉ đã nhớ, dù chưa có giờ
    if broke:
        args["breaks_rule"] = broke
    op = _new_op(
        ctx,
        "add_task",
        args,
        f"Thêm “{title}” ({a.duration} phút) vào {where}" + (f", hạn {a.due}" if a.due else ""),
        "medium" if late or broke else "low",
    )
    return _op_reply(op, a.due if late else None, broke, off_hours(a.start, a.duration))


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


def update_task_error(ctx: Ctx, a: dict[str, Any]) -> tuple[str | None, Task | None]:
    """Kiểm tra hợp lệ cho đề xuất sửa việc; dùng chung giữa propose_update_task và guard_ops."""
    tid = a.get("task_id")
    t = ctx.task(tid if isinstance(tid, str) else "")
    if not t:
        return f"Không có việc id {tid}. Dùng get_tasks để tìm id.", None
    if t.status == "done":
        return "Việc đã xong, không sửa.", t
    if t.id in _moved_ids(ctx):
        return "Đã có đề xuất cho việc này trong lượt này.", t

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
        if not isinstance(dv, int) or isinstance(dv, bool) or not (5 <= dv <= 480):
            return "Thời lượng phải là số nguyên từ 5 đến 480 phút.", t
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

    new_status = a.get("status")
    if new_status is not None:
        if new_status not in ("later", "inbox"):
            return "Trạng thái mới chỉ có thể là 'later' hoặc 'inbox'.", t
        if new_status != t.status:
            changed = True

    if not changed:
        return "Chưa có thay đổi nào so với việc hiện tại.", t

    if "duration" in a and a["duration"] is not None and new_status not in ("later", "inbox"):
        if t.status == "scheduled" and t.date and t.start is not None and new_dur != t.duration:
            if t.start + new_dur > GRID_END:
                return "Lịch chỉ hiển thị tới 24:00: thời lượng mới làm việc kết thúc sau nửa đêm.", t
            busy = _busy(ctx, t.date, ignore_id=t.id)
            if day_load(ctx, t.date, ignore_id=t.id) + new_dur > HARD_DAY_CAP:
                return f"Ngày này sẽ bận quá {HARD_DAY_CAP // 60} giờ (tính cả giờ bận Google).", t
            for e in busy + _calendar_busy(ctx, t.date):
                if overlaps(e.start, e.duration, t.start, new_dur):
                    return (
                        f"Tăng thời lượng bị trùng giờ với “{e.title}” "
                        f"({fmt_clock(e.start)}–{fmt_clock(e.start + e.duration)}). Dùng propose_move để đổi giờ trước."
                    ), t

    return None, t


def propose_update_task(ctx: Ctx, a: ProposeUpdateTaskArgs) -> dict[str, Any]:
    t = ctx.task(a.task_id)
    if not t:
        return {"error": f"Không có việc id {a.task_id}. Dùng get_tasks để tìm id."}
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

    err, _ = update_task_error(ctx, args)
    if err:
        return {"error": err}

    parts: list[str] = []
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

    if len(parts) == 1 and "status" in args:
        preview = f"Chuyển “{t.title}” sang Để sau" if args["status"] == "later" else f"Đưa “{t.title}” về Hộp việc"
    else:
        preview = f"Sửa “{t.title}”: " + ", ".join(parts)

    broke = ""
    if t.status == "scheduled" and t.date and t.start is not None and "duration" in args and args.get("status") not in ("later", "inbox"):
        broke = _breaks_rule(ctx, t.date, t.start, args["duration"])
        if broke:
            args["breaks_rule"] = broke
    risk = "medium" if broke or any(k in args for k in ("status", "due", "title")) else "low"
    op = _new_op(ctx, "update_task", args, preview, risk)
    return _op_reply(op, None, broke)


# ------------------------------------------------------------------ trí nhớ


class ProposeRememberArgs(BaseModel):
    """Đề xuất ghi nhớ một điều LÂU DÀI chính người dùng vừa nói về bản thân hoặc cách muốn xếp lịch. Người dùng sẽ duyệt.
    Có giờ hoặc ngày đo được thì điền rule_type (no_after, no_before, day_off, busy) để app tự áp; còn lại để trống (sở thích)."""

    text: str = Field(min_length=3, max_length=160, description="câu ngắn, ngôi thứ ba, ví dụ 'Không xếp việc sau 21:00'")
    quote: str = Field(min_length=4, max_length=300, description="trích NGUYÊN VĂN đoạn trong câu người dùng vừa gửi")
    rule_type: Literal["no_after", "no_before", "day_off", "busy"] | None = Field(
        None, description="no_after: không kết thúc sau end; no_before: không bắt đầu trước start; day_off: nghỉ cả ngày; busy: bận lặp lại"
    )
    days: list[Literal["t2", "t3", "t4", "t5", "t6", "t7", "cn"]] | None = Field(None, description="cho day_off và busy, ví dụ ['t2','t4']")
    start: int | None = Field(None, ge=0, le=1440, description="phút từ 0h")
    end: int | None = Field(None, ge=0, le=1440, description="phút từ 0h")
    replaces: str | None = Field(None, description="id điều đã nhớ mà điều này thay thế")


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


def remember_error(ctx: Ctx, args: dict[str, Any], pending: list[Op]) -> str | None:
    """Lý do không ghi nhớ được, hoặc None. Dùng chung cho công cụ và guard."""
    quote, text, said = _norm(args.get("quote") or ""), _norm(args.get("text") or ""), _norm(ctx.user_message)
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
        if err := memory.rule_error(Rule.model_validate(rule)):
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
        if _norm(m.text) == text:
            return f"Đã nhớ điều này rồi (id {m.id})."
        if rule and rule["type"] in ("no_after", "no_before") and m.rule and m.rule.type == rule["type"] and m.id not in gone:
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
    if err := remember_error(ctx, args, ctx.ops):
        return {"error": err}
    old = _memory(ctx, a.replaces)
    rule_text = memory.describe(Rule.model_validate(rule)) if rule else ""
    # câu đã nói đủ luật thì không lặp lại phần diễn giải
    detail = f" ({rule_text})" if rule_text and _norm(rule_text) not in _norm(text) else ""
    op = _new_op(
        ctx, "remember", args, f"Ghi nhớ: “{text}”{detail}" + (f", thay cho “{old.text}”" if old else ""), "medium" if old else "low"
    )
    return {"ok": True, "op_id": op.id, "preview": op.preview}


def forget_error(ctx: Ctx, mid: str, pending: list[Op]) -> str | None:
    if not _memory(ctx, mid):
        return f"Không có điều đã nhớ id {mid}."
    if any(o.args.get("memory_id") == mid or o.args.get("replaces") == mid for o in pending if o.type in ("forget", "remember")):
        return "Điều này đã có đề xuất trong lượt này."
    return None


def propose_forget(ctx: Ctx, a: ProposeForgetArgs) -> dict[str, Any]:
    if err := forget_error(ctx, a.memory_id, ctx.ops):
        return {"error": err}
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
    ToolSpec("propose_add_task", ProposeAddTaskArgs, propose_add_task, True),
    ToolSpec("propose_complete", ProposeCompleteArgs, propose_complete, True),
    ToolSpec("propose_update_task", ProposeUpdateTaskArgs, propose_update_task, True),
    ToolSpec("propose_remember", ProposeRememberArgs, propose_remember, True),
    ToolSpec("propose_forget", ProposeForgetArgs, propose_forget, True),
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
        # "title" của từng tham số chỉ lặp lại tên tham số: bỏ cho gọn phần đầu lời gọi (được đệm nhưng vẫn tính token)
        for prop in schema.get("properties", {}).values():
            prop.pop("title", None)
        desc = inspect.cleandoc(t.args.__doc__ or t.name)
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
