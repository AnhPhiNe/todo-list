"""Tiện ích lịch dùng chung: việc trong ngày, giờ bận, kiểm khối giờ, cờ trên đề xuất, nhãn và tạo bản nháp."""

from __future__ import annotations

from dataclasses import replace
from datetime import date, timedelta
from typing import Any

from .. import memory
from ..defaults import DEFAULT_EARLIEST, HARD_DAY_CAP, LONG_DURATION
from ..recurrence import (
    MAX_EVERY_WEEKS,
    clean_month_day,
    occurs,
    series_occurs,
)
from ..scheduling import (
    DAY_END,
    GRID_END,
    GRID_START,
    SNAP,
    TIME_STEP,
    Ev,
    events_of,
    fmt_clock,
    overlaps,
)
from ..schemas import Op, Task, TaskSeries
from ..timeparse import (
    PERIODS,
    WEEKDAY_LONG,
    Period,
)
from .base import MAX_LABEL_NAME, Ctx, Reason, norm, valid_date

# ------------------------------------------------------------------ tiện ích


def day_label(iso: str, today: date) -> str:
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
    return f" ({day_label(t.date, today)}{clock})"


def _when_fields(t: Task) -> dict[str, Any]:
    """Ngày, giờ, hạn, cờ gấp của việc; mục nào trống thì bỏ."""
    v: dict[str, Any] = {}
    if t.date:
        v["date"] = t.date
    if t.start is not None:
        v["start"] = fmt_clock(t.start)
    if t.due:
        v["due"] = t.due
    if t.urgent:
        v["urgent"] = True
    return v


def task_view(ctx: Ctx, t: Task) -> dict[str, Any]:
    """Một việc trong get_day_brief."""
    v = {"id": t.id, "title": t.title, "label": ctx.label_name(t.label_id), "duration": t.duration, "status": t.status}
    v |= _when_fields(t)
    if t.repeat_series_id and t.repeat_on:
        v.update(series_id=t.repeat_series_id, occurrence_date=t.repeat_on)
    if t.remind_before is not None:
        v["remind_before"] = t.remind_before
    if t.created_at:
        v["created_at"] = t.created_at
    return v


def candidate_row(ctx: Ctx, t: Task, *, created: bool = False) -> dict[str, Any]:
    """Một ứng viên gọn của get_tasks để mô hình chọn đúng việc: id, tên, ngày giờ, thời lượng, trạng thái, nhãn, hạn.
    Buổi lặp có id dạng <series_id>:YYYY-MM-DD."""
    v = {"id": t.id, "title": t.title, "status": t.status, "duration": t.duration, "label": ctx.label_name(t.label_id)}
    v |= _when_fields(t)
    if t.repeat_series_id:
        v["series_id"] = t.repeat_series_id
    if t.remind_before is not None:
        v["remind_before"] = t.remind_before
    if created and t.created_at:
        v["created_at"] = t.created_at
    return v


# trường sửa việc đi kèm được một đề xuất xếp hay dời (args["edits"]); độ dài mới nằm ở args["set_duration"]
PLACE_EDITS = ("due", "label_id", "urgent", "title", "remind_before")


def place_changes(a: dict[str, Any]) -> dict[str, Any]:
    """Phần sửa việc nằm trong một đề xuất xếp hay dời, cùng dạng tham số với đề xuất sửa việc."""
    edits = a.get("edits") if isinstance(a.get("edits"), dict) else {}
    return edits | ({"duration": a["set_duration"]} if a.get("set_duration") is not None else {})


def placed_minutes(a: dict[str, Any]) -> int:
    """Độ dài việc sẽ có sau một đề xuất xếp hay dời."""
    return a["duration"] if a.get("set_duration") is None else a["set_duration"]


def edited_task(t: Task, a: dict[str, Any]) -> Task:
    """Việc sau khi sửa các trường này (khớp editedTask ở src/lib/agentOps.ts: đổi hạn giữ giờ hạn cũ, bỏ hạn bỏ cả giờ).
    Mọi phép kiểm giờ, hạn, luật đã nhớ của một đề xuất đều dùng việc này, không dùng việc trước khi sửa."""
    new = {k: a[k] for k in ("title", "duration", "label_id", "urgent") if a.get(k) is not None}
    if a.get("due") is not None:
        new |= {"due": a["due"]} if a["due"] else {"due": None, "due_time": None}
    if a.get("remind_before") is not None:
        new["remind_before"] = None if a["remind_before"] == -1 else a["remind_before"]
    return t.model_copy(update=new)


def session_key(ctx: Ctx, task_id: Any) -> tuple[str, str] | None:
    """(id chuỗi, ngày gốc) của một buổi lặp, có bản ghi hay chưa; None nếu là việc thường."""
    if not isinstance(task_id, str):
        return None
    if t := ctx.task_index.get(task_id):
        return (t.repeat_series_id, t.repeat_on) if t.repeat_series_id and t.repeat_on else None
    sid, _, day = task_id.rpartition(":")
    return (sid, day) if ctx.series(sid) and valid_date(day) else None


def _own_change(op: Op) -> bool:
    """Đề xuất làm một buổi lặp rời chỗ theo mẫu của chuỗi, nên đổi mẫu chuỗi không kéo buổi đó theo."""
    a = op.args
    return op.type in ("schedule", "move") or (
        op.type == "update_task" and any(a.get(k) is not None for k in ("discard", "status", "duration", "clear_time"))
    )


def _original_day(op: Op, day: str) -> str:
    """Ngày gốc của buổi mà đề xuất chuỗi đặt vào ngày này (dời nhánh chuỗi thì mọi buổi lệch cùng số ngày)."""
    a = op.args
    if op.type != "move_series" or a.get("monthly"):
        return day
    shift = date.fromisoformat(a["first_date"]) - date.fromisoformat(a["source_date"])
    return (date.fromisoformat(day) - shift).isoformat()


def _pending_events(ctx: Ctx, day: str, ignore_id: str | None = None) -> list[Ev]:
    """Khối mà các đề xuất đang chờ sẽ chiếm, để không đề xuất trùng nhau."""
    out: list[Ev] = []
    # buổi được sửa riêng (hay đang xét, ignore_id) không theo lịch mới của chuỗi, dù đề xuất nào được gọi trước
    alone: set[tuple[str, str] | None] = set()
    if any(op.type in ("move_series", "reschedule_series", "update_series") for op in ctx.ops):
        alone = {session_key(ctx, op.args.get("task_id")) for op in ctx.ops if _own_change(op)} | {session_key(ctx, ignore_id)}
    for op in ctx.ops:
        a = op.args
        if alone and (a.get("source_series_id") or a.get("series_id"), _original_day(op, day)) in alone and op.type.endswith("_series"):
            continue
        if op.type in SERIES_OPS:
            if (
                a["first_date"] <= day
                and (not a.get("until") or day <= a["until"])
                and _op_occurs(a, date.fromisoformat(day))
                and day not in (a.get("skipped") or [])
            ):
                out.append(Ev(op.id, a["title"], day, a["start"], a["duration"], False))
        elif op.type in ("schedule", "move", "add_task") and a.get("date") == day and a.get("start") is not None:
            title = place_changes(a).get("title") or a.get("title", "")
            out.append(Ev(a.get("task_id") or op.id, title, day, a["start"], placed_minutes(a), False))
        elif op.type == "update_series":
            s = ctx.series(a.get("series_id"))
            if s and not a.get("stop") and not a.get("skip_dates") and s.start is not None and update_occurs(ctx, a, s, day):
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


def op_rule(a: dict[str, Any]) -> tuple[list[int], int, int | None]:
    """(các thứ, số tuần, ngày trong tháng) của một đề xuất chuỗi."""
    month_day = clean_month_day(a.get("month_day")) if a.get("monthly") else None
    every = a.get("every_weeks")
    return a["weekdays"], every if isinstance(every, int) and 1 <= every <= MAX_EVERY_WEEKS else 1, month_day


def _op_occurs(a: dict[str, Any], d: date) -> bool:
    weekdays, every, month_day = op_rule(a)
    return occurs(date.fromisoformat(a["first_date"]), d, weekdays, every, month_day)


def follows_template(t: Task, s: TaskSeries) -> bool:
    """Bản ghi của buổi lặp còn đúng mẫu chuỗi (chưa sửa gì, chưa xong): đổi lịch chuỗi thì nó đi theo lịch mới. So đủ mọi trường
    như followsSeriesTemplate ở src/store/repeat.ts: buổi chỉ đổi độ dài, tên hay hạn cũng là buổi đã sửa riêng."""
    return (
        t.status == "scheduled"
        and t.date == t.repeat_on
        and (t.start, t.duration, t.title, t.label_id) == (s.start, s.duration, s.title, s.label_id)
        and t.due is None
        and not t.urgent
        and t.remind_before in (None, s.remind_before)
    )


def new_until(a: dict[str, Any], s: TaskSeries) -> str | None:
    """Ngày kết thúc của chuỗi sau đề xuất update_series ('' = bỏ ngày kết thúc)."""
    return s.until if a.get("until") is None else (a["until"] or None)


def _kept_occurrence(ctx: Ctx, s: TaskSeries, day: str) -> bool:
    """Kỳ này của chuỗi đã có bản ghi sửa riêng (dời, đổi giờ, xong): sửa cả chuỗi không đụng tới nó."""
    return any(t.repeat_series_id == s.id and t.repeat_on == day and not follows_template(t, s) for t in ctx.snap.tasks)


def update_occurs(ctx: Ctx, a: dict[str, Any], s: TaskSeries, day: str) -> bool:
    """Chuỗi có buổi theo mẫu mới vào ngày này sau đề xuất update_series (không tính kỳ đã sửa riêng)."""
    until = new_until(a, s)
    if day < a["from_date"] or (until and day > until) or _kept_occurrence(ctx, s, day):
        return False
    return series_occurs(s.model_copy(update={"until": None}), date.fromisoformat(day))


def _follows_rescheduled(ctx: Ctx, t: Task) -> bool:
    """Bản ghi buổi lặp nhường chỗ cũ vì đề xuất đổi lịch, dời, sửa hay dừng chuỗi. Dừng chuỗi bỏ cả buổi đã sửa riêng chưa xong
    (khớp stopSeriesFrom của app); các đề xuất kia giữ buổi đã sửa riêng."""
    if not t.repeat_on or (op := ctx.series_draft(t.repeat_series_id, t.repeat_on)) is None or op.args.get("skip_dates"):
        return False
    if op.args.get("stop"):
        return t.status != "done"
    s = ctx.series(t.repeat_series_id)
    return bool(s and follows_template(t, s)) or op.args.get("task_id") == t.id


def _skip_frees(ctx: Ctx, t: Task) -> bool:
    """Bản ghi buổi lặp mà đề xuất nghỉ đang chờ sẽ bỏ (khớp app: chưa xong, ngày gốc và ngày đang xếp đều trong khoảng nghỉ)."""
    return t.status == "scheduled" and ctx.skip_pending(t.repeat_series_id, t.repeat_on) and ctx.skip_pending(t.repeat_series_id, t.date)


def moved_ids(ctx: Ctx) -> set[str]:
    """Việc đã có đề xuất trong lượt này (để không đề xuất hai lần cho cùng một việc)."""
    return {op.args["task_id"] for op in ctx.ops if op.type in ("schedule", "move", "complete", "update_task", "move_series")}


def day_tasks(ctx: Ctx, day: str) -> list[Task]:
    """Việc của một ngày: bản ghi thật cộng các buổi lặp ảo chưa có bản ghi (id dạng series:YYYY-MM-DD).
    Mọi công cụ đọc lịch và tính tải dùng chung hàm này để thấy cùng một lịch như app."""
    return ctx.events_by_day.get(day, []) + ctx.virtual_on(day)


def day_events(ctx: Ctx, day: str) -> list[Ev]:
    """Khối đã có giờ trong ngày (gồm việc đã xong và buổi lặp ảo), sắp theo giờ."""
    return events_of(day_tasks(ctx, day), day)


def discarded_ids(ctx: Ctx) -> set[str]:
    """Việc (hay buổi lặp) đang có đề xuất xóa trong lượt."""
    return {op.args["task_id"] for op in ctx.ops if op.type == "update_task" and op.args.get("discard")}


def busy_events(ctx: Ctx, day: str, ignore_id: str | None = None) -> list[Ev]:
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
    moved |= discarded_ids(ctx)
    moved |= {t.id for t in ctx.snap.tasks if t.date == day and (_follows_rescheduled(ctx, t) or _skip_frees(ctx, t))}
    # việc vừa được đề xuất đổi tên: app so chỗ trùng theo tên lúc áp, tức tên mới
    renamed = {op.args["task_id"]: op.args["title"] for op in ctx.ops if op.type == "update_task" and op.args.get("title")}
    base = [
        replace(e, title=renamed[e.id]) if e.id in renamed else e for e in day_events(ctx, day) if e.id not in moved and e.id != ignore_id
    ]
    return base + [e for e in _pending_events(ctx, day, ignore_id) if e.id != ignore_id]


def _merge(intervals: list[tuple[int, int]]) -> list[tuple[int, int]]:
    out: list[tuple[int, int]] = []
    for s, e in sorted(intervals):
        if out and s <= out[-1][1]:
            out[-1] = (out[-1][0], max(out[-1][1], e))
        elif e > s:
            out.append((s, e))
    return out


def extra_minutes(ctx: Ctx, day: str, cover: list[Ev], lo: int = 0, hi: int = 1440) -> int:
    """Phút bận của phần lịch bổ sung trong [lo, hi) mà các khối `cover` chưa chiếm (để chỗ trùng không bị cộng hai lần)."""
    taken = _merge([(max(e.start, lo), min(e.start + e.duration, hi)) for e in cover])
    total = 0
    for s, e in _merge([(max(b.start, lo), min(b.start + b.duration, hi)) for b in extra_busy(ctx, day)]):
        total += e - s - sum(max(0, min(e, te) - max(s, ts)) for ts, te in taken)
    return total


def busy_total(ctx: Ctx, day: str, events: list[Ev]) -> int:
    """Số phút thật sự bận để NÓI với người dùng: chỗ chồng giờ tính một lần. Trần ngày bận thì đo bằng day_load."""
    return sum(e - s for s, e in _merge([(e.start, e.start + e.duration) for e in events])) + extra_minutes(ctx, day, events)


def day_load(ctx: Ctx, day: str, ignore_id: str | None = None) -> int:
    """Phút bận trong ngày: khối sẵn có (trừ việc đang được dời đi), các đề xuất đang chờ và phần lịch bổ sung.
    Trần HARD_DAY_CAP ở check_slot, guard và trần mềm của propose_week_plan đều đo bằng hàm này."""
    busy = busy_events(ctx, day, ignore_id)
    return sum(e.duration for e in busy) + extra_minutes(ctx, day, busy)


def search_busy(ctx: Ctx, day: str, ignore_id: str | None = None, label_id: str | None = None) -> list[Ev]:
    """Như busy_events, cộng các khoảng bị luật đã nhớ chặn. Chỉ dùng để TÌM giờ, không dùng để tính tải ngày."""
    extra = [Ev(f"rule:{m.id}", m.text, day, s, e - s, False) for s, e, m in memory.blocks(ctx.search_memories, day, label_id)]
    taken = busy_events(ctx, day, ignore_id) + extra_busy(ctx, day) + pending_card_events(ctx, day, ignore_id)
    return sorted(taken + extra, key=lambda e: (e.start, -e.duration))


def replanned_keys(ops: list[Op]) -> frozenset[str]:
    """Id việc và tên việc mới mà các đề xuất này nhắm tới (khớp entityKeys ở src/lib/agentOps.ts: mục cũ cùng việc bị thay)."""
    return frozenset(
        norm(op.args.get("title") or "") if op.type in ("add_task", "add_series") else str(op.args["task_id"])
        for op in ops
        if op.type in ("add_task", "add_series") or op.args.get("task_id")
    )


def pending_card_events(ctx: Ctx, day: str, ignore_id: str | None = None, title: str | None = None) -> list[Ev]:
    """Giờ các mục trên thẻ cũ chưa duyệt đang giữ. Chỉ để Trợ lý không TỰ chọn trùng; giờ người dùng nói thì không xét. Bỏ mục đã
    rút lại và mục của chính việc đang được đề xuất lại."""
    if not ctx.snap.pending_busy:
        return []
    mine = ctx.replanned | replanned_keys(ctx.ops) | {ignore_id} | ({norm(title)} if title else set())
    return [
        Ev(f"card:{b.key}", f"{b.title} (đề xuất chưa duyệt, mã {b.key})", day, b.start, b.duration, False)
        for b in ctx.snap.pending_busy
        if b.date == day and b.key not in ctx.withdrawn_ids and (b.task_id or norm(b.title)) not in mine
    ]


def extra_busy(ctx: Ctx, day: str) -> list[Ev]:
    """Khối bận của các việc Nhịp không gửi chi tiết (ảnh chụp bị giới hạn): chỉ có giờ, không có tên."""
    return [
        Ev(f"extra:{i}", "Bận (việc khác trong Nhịp)", day, block.start, block.duration, False)
        for i, block in enumerate(ctx.snap.additional_busy)
        if block.date == day
    ]


BREAKS_RULE_NOTE = (
    "Đề xuất này trái điều người dùng đã nhớ: giao diện để trống ô chọn, người dùng phải tự tích nếu đồng ý. "
    "Chỉ làm vậy khi chính người dùng chọn giờ này; nói rõ trong câu trả lời là trái điều đã nhớ và gợi ý một giờ hợp luật nếu có."
)


def breaks_rule(ctx: Ctx, day: str, start: int, duration: int, label_id: str | None = None) -> str:
    m = memory.violation(ctx.memories, day, start, duration, label_id)
    return m.text if m else ""


def earliest_today(ctx: Ctx, day: str) -> int:
    """Giờ bắt đầu sớm nhất còn đặt được, theo bước của Lịch (bây giờ 14:32 thì là 14:35)."""
    return max(GRID_START, -(-ctx.snap.now_minutes // TIME_STEP) * TIME_STEP) if day == ctx.snap.today else GRID_START


def passed_period_note(ctx: Ctx, window: tuple[int, int]) -> str:
    """Buổi người dùng nói đã hết trong hôm nay. Mã không tự đổi sang giờ khác: nói rõ rồi để người dùng chọn."""
    now = fmt_clock(ctx.snap.now_minutes)
    return (
        f"Buổi này hôm nay ({fmt_clock(window[0])}–{fmt_clock(window[1])}) đã qua, bây giờ {now}. Nói rõ điều đó; từ {now} tới 24:00 còn "
        "chỗ trống nào thì xem find_free_slots với earliest là bây giờ, rồi hỏi người dùng muốn khuya nay hay ngày khác."
    )


MIDNIGHT_START = (
    "Bắt đầu lúc 24:00 (12 giờ đêm) là 00:00 của NGÀY HÔM SAU: gọi lại với ngày hôm sau, start '00:00', và nói rõ ngày đó. "
    "24:00 chỉ dùng làm giờ kết thúc."
)


def slot_review(ctx: Ctx, day: str, start: int, duration: int, ignore_id: str | None = None) -> tuple[str | None, list[dict], int | None]:
    """Kiểm một khối giờ. Trả (lỗi cứng, các khối trùng giờ, tổng phút bận nếu vượt HARD_DAY_CAP).

    Lỗi cứng là vi phạm thật, không đề xuất được: ngày sai hay đã qua, giờ hôm nay đã qua, ngoài lưới Lịch. Trùng giờ và quá
    tải là chuyện người dùng có thể chủ động chọn: xem slot_flags.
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
    earliest = earliest_today(ctx, day)
    if start < earliest:
        if earliest > GRID_START:
            return f"Giờ này hôm nay đã qua: sớm nhất là {fmt_clock(earliest)}.", [], None
        return (
            f"Lịch chỉ hiển thị từ {fmt_clock(GRID_START)} đến 24:00: chọn giờ từ {fmt_clock(GRID_START)} và nói rõ với người dùng.",
            [],
            None,
        )
    if start >= GRID_END:
        return MIDNIGHT_START, [], None
    if start + duration > GRID_END:
        return f"Lịch chỉ hiển thị từ {fmt_clock(GRID_START)} đến 24:00: việc phải kết thúc trước nửa đêm. Nói rõ với người dùng.", [], None
    conflicts = clash_rows(busy_events(ctx, day, ignore_id) + extra_busy(ctx, day), start, duration)
    load = day_load(ctx, day, ignore_id) + duration
    return None, conflicts, (load if load > HARD_DAY_CAP else None)


def clash_rows(events: list[Ev], start: int, duration: int) -> list[dict[str, str]]:
    return [
        {"title": e.title, "time": f"{fmt_clock(e.start)}–{fmt_clock(e.start + e.duration)}"}
        for e in events
        if overlaps(e.start, e.duration, start, duration)
    ]


def check_slot(ctx: Ctx, day: str, start: int, duration: int, ignore_id: str | None = None, title: str | None = None) -> str | None:
    """Kiểm chặt cho giờ Trợ lý TỰ chọn: lý do sai (kể cả trùng giờ, quá tải), hoặc None nếu đặt được."""
    hard, conflicts, over = slot_review(ctx, day, start, duration, ignore_id)
    if hard:
        return hard
    if over:
        return f"Ngày này sẽ bận quá {HARD_DAY_CAP // 60} giờ. Chọn ngày khác, hoặc nói rõ với người dùng."
    conflicts = conflicts or clash_rows(pending_card_events(ctx, day, ignore_id, title), start, duration)
    if conflicts:
        return f"Trùng giờ với “{conflicts[0]['title']}” ({conflicts[0]['time']})."
    return None


MAX_FREE_STARTS = 4
SOFT_HINT = (
    " Giờ này do bạn tự chọn thì chọn giờ khác, không gọi lại giờ cũ. CHỈ khi chính người dùng đã nói đúng giờ bắt đầu này mới gọi lại "
    "với user_specified=true: đề xuất sẽ mang cờ thay vì bị chặn."
)


def common_free_starts(busy: list[list[Ev]], duration: int, near: int, lo: int = DEFAULT_EARLIEST, hi: int = DAY_END) -> list[int]:
    """Các giờ bắt đầu trống ở MỌI ngày trong busy, gần giờ `near` nhất đứng trước. Một ngày là trường hợp danh sách một phần tử."""
    first = -(-lo // SNAP) * SNAP
    starts = [
        s
        for s in range(first, hi - duration + 1, SNAP)
        if not any(overlaps(e.start, e.duration, s, duration) for events in busy for e in events)
    ]
    out: list[int] = []
    for s in sorted(starts, key=lambda s: (abs(s - near), s)):
        if len(out) < MAX_FREE_STARTS and all(abs(s - x) >= 60 for x in out):
            out.append(s)
    return out


def free_hint(ctx: Ctx, day: str, start: int, duration: int, ignore_id: str | None, task_period: Period | None) -> str:
    """Giờ còn trống trong ngày, kèm vào lỗi trùng giờ để mô hình chọn được ngay thay vì đè lên."""
    lo, hi = PERIODS[task_period] if task_period else (DEFAULT_EARLIEST, DAY_END)
    found = common_free_starts([search_busy(ctx, day, ignore_id)], duration, start, max(lo, earliest_today(ctx, day)), hi)
    if found:
        return f" Giờ bắt đầu còn trống: {', '.join(map(fmt_clock, found))}."
    return " Không còn giờ trống đủ dài trong khung này: nói rõ với người dùng và đưa lựa chọn ngày hay buổi khác."


MIN_ESTIMATE = 15  # rút ngắn độ dài ước lượng xuống dưới chừng này thì không còn hợp lý: để cờ trùng giờ cho người dùng quyết


def fit_estimate(events: list[Ev], start: int, duration: int) -> int:
    """Độ dài ƯỚC LƯỢNG rút ngắn để không lấn sang khối bắt đầu sau đó. Giờ bắt đầu nằm trong một khối khác, hay khoảng còn lại quá
    ngắn, thì giữ nguyên: đó là trùng giờ thật."""
    if any(e.start <= start < e.start + e.duration for e in events):
        return duration
    room = min((e.start - start for e in events if start < e.start < start + duration), default=duration)
    return room if room >= MIN_ESTIMATE else duration


def outside_period(start: int, duration: int, task_period: Period | None) -> str:
    """Buổi đã khai cho riêng việc (task_period) mà giờ này nằm ngoài; rỗng nếu nằm trong hoặc chưa khai. Giờ người dùng nói
    rõ không bị chặn vì buổi, nhưng nằm ngoài buổi họ vừa nói thì có thể là hiểu nhầm giờ: thẻ để trống ô chọn."""
    if task_period in PERIODS:
        lower, upper = PERIODS[task_period]
        if start < lower or start + duration > upper:
            return f"{fmt_clock(lower)}–{fmt_clock(upper)}"
    return ""


def slot_flags(
    ctx: Ctx,
    day: str,
    start: int,
    duration: int,
    ignore_id: str | None = None,
    user_specified: bool = False,
    task_period: Period | None = None,
    dense_ok: bool = False,
    title: str | None = None,
) -> tuple[str | None, dict[str, Any]]:
    """Một nguyên tắc cho lựa chọn chủ động của người dùng: giờ họ nói rõ thì đề xuất đúng như nói, kèm cờ
    (conflicts, over_capacity, off_hours, long_duration) để giao diện bỏ tích sẵn hoặc cảnh báo; giờ Trợ lý tự chọn thì
    trùng giờ hay quá tải là lỗi để nó chọn giờ khác. dense_ok: người dùng tự chọn ngày và muốn xếp dày (kế hoạch tuần với
    trần trên HARD_DAY_CAP), quá tải thành cờ. Vi phạm thật (slot_review) luôn là lỗi."""
    if task_period is not None:
        if not isinstance(task_period, str) or task_period not in PERIODS:
            return "Buổi của việc không hợp lệ.", {}
        lower, upper = PERIODS[task_period]
        if not user_specified and (start < lower or start + duration > upper):
            return f"Ngoài khung {fmt_clock(lower)}–{fmt_clock(upper)} đã yêu cầu cho riêng việc này.", {}
    hard, conflicts, over = slot_review(ctx, day, start, duration, ignore_id)
    if hard:
        return hard, {}
    outside = outside_period(start, duration, task_period) if user_specified else ""
    held = [] if user_specified else clash_rows(pending_card_events(ctx, day, ignore_id, title), start, duration)
    if not user_specified and (conflicts or held or (over and not dense_ok)):
        why = check_slot(ctx, day, start, duration, ignore_id, title) or ""
        hint = "" if over else free_hint(ctx, day, start, duration, ignore_id, task_period)
        return Reason(why + hint + SOFT_HINT, "TIME_CONFLICT"), {}
    flags: dict[str, Any] = {"task_period": task_period} if task_period else {}
    if outside:
        flags["outside_window"] = outside
    if conflicts:
        flags["conflicts"] = conflicts
    if over:
        flags["over_capacity"] = over
    if odd := off_hours(start, duration):
        flags["off_hours"] = odd
    if duration > LONG_DURATION:
        flags["long_duration"] = duration
    return None, flags


AFTER_DUE_NOTE = (
    "Đề xuất này sau hạn chót: giao diện để trống ô chọn, người dùng phải tự tích nếu đồng ý. "
    "Hãy nói rõ trong câu trả lời và gợi ý một giờ còn kịp hạn nếu có (gọi find_free_slots cho ngày hạn)."
)


def past_deadline(day: str, start: int | None, duration: int, due: str | None, due_time: int | None) -> bool:
    return bool(due and (day > due or (day == due and due_time is not None and start is not None and start + duration > due_time)))


def after_due_suffix(t: Task, day: str, start: int) -> str:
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
    "Đề xuất trùng giờ (conflicts): thẻ có nút để người dùng vẫn giữ hay bỏ, và nút dời sang giờ trống khi có. Chuỗi lặp thì quyết "
    "một lần cho cả chuỗi, không chọn từng buổi. Nói ngắn trùng với việc nào rồi hỏi họ muốn dời hay giữ; gợi ý giờ cho chuỗi thì chỉ "
    "nêu giờ trống ở mọi buổi. Không tự đổi giờ người dùng đã nói."
)
OVER_NOTE = f"Ngày này sẽ bận hơn {HARD_DAY_CAP // 60} giờ (over_capacity, phút): nhắc nhẹ, không hỏi chặn."
LONG_NOTE = f"Thời lượng trên {LONG_DURATION // 60} giờ (long_duration): giao diện nhắc người dùng kiểm lại; không hỏi chặn."
OUTSIDE_NOTE = "Giờ người dùng nói nằm ngoài khung họ đã khai (outside_window): thẻ để trống ô chọn; nghi hiểu nhầm giờ thì hỏi lại."
FLAG_NOTES = {
    "outside_window": OUTSIDE_NOTE,
    "conflicts": CONFLICT_NOTE,
    "over_capacity": OVER_NOTE,
    "off_hours": OFF_HOURS_NOTE,
    "long_duration": LONG_NOTE,
}
# cờ máy chủ gắn vào đề xuất: guard tính lại, không tin cờ có sẵn (khớp DISPLAY_ARGS ở src/lib/agentOps.ts)
FLAG_KEYS = ("deadline_minute", "after_due", "breaks_rule", "outside_window", "conflicts", "over_capacity", "off_hours", "long_duration")


def off_hours(start: int | None, duration: int) -> str:
    """'muộn' / 'sớm' khi khối nằm ngoài khung mặc định Trợ lý tự tìm giờ; rỗng nếu trong khung."""
    if start is None:
        return ""
    if start + duration > DAY_END:
        return "muộn"
    return "sớm" if start < DEFAULT_EARLIEST else ""


def op_reply(op: Op, after_due: str | None = None, broke: str = "", flags: dict[str, Any] | None = None) -> dict[str, Any]:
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


def duplicate_draft(ctx: Ctx, title: str, day: str | None, start: int | None) -> Op | None:
    """Bản nháp thêm việc cùng tên, cùng ngày và cùng giờ bắt đầu. Cùng tên khác giờ ("uống thuốc 8h và 20h") là hai việc."""
    key = norm(title)
    same = (op for op in ctx.ops if op.type == "add_task" and op.args.get("date") == day and op.args.get("start") == start)
    return next((op for op in same if norm(op.args.get("title") or "") == key), None)


OWN_DRAFTS_NOTE = (
    "Các bản nháp này đứng ở giờ BẠN tự chọn, đụng giờ người dùng vừa nói: dời chính chúng sang giờ trống (việc mới hay chuỗi mới thì "
    "withdraw_pending rồi đề xuất lại), đừng để người dùng phải tự gỡ."
)


def own_drafts_in_the_way(ctx: Ctx, op: Op) -> list[str]:
    """Bản nháp khác trong lượt, giờ do Trợ lý tự chọn, mà đề xuất ở giờ người dùng nói này đang đè lên."""
    hit = {(c.get("title"), c.get("time")) for c in op.args.get("conflicts") or []}
    out = []
    for o in ctx.ops:
        a = o.args
        if o is op or a.get("user_specified") or a.get("start") is None or o.type not in ("add_task", "schedule", "move", "add_series"):
            continue
        if (a.get("title"), f"{fmt_clock(a['start'])}–{fmt_clock(a['start'] + placed_minutes(a))}") in hit:
            out.append(o.id)
    return out


def settled_clashes(ctx: Ctx) -> list[str]:
    """Bản nháp từng báo trùng giờ mà chỗ đó nay trống vì một bản nháp khác dời hay xóa việc đang ở đấy ("đổi chỗ A với B")."""
    out = []
    for op in ctx.ops:
        if op.type not in ("schedule", "move", "add_task") or not op.args.get("conflicts"):
            continue
        rest = Ctx(snap=ctx.snap, ops=[o for o in ctx.ops if o is not op], forgotten=ctx.forgotten)
        if not slot_review(rest, op.args["date"], op.args["start"], placed_minutes(op.args), op.args.get("task_id"))[1]:
            out.append(op.id)
    return out


def existing_candidates(ctx: Ctx, title: str) -> list[Task]:
    """Việc chưa xong trùng hệt tên (bỏ dấu, hoa thường) với việc định thêm. Tên gần giống thì để mô hình phân định qua
    get_tasks; thẻ vẫn ghi rõ "Thêm". Việc đang được đề xuất xóa trong lượt thì không tính ("xóa họp cũ, thêm họp mới")."""
    key = norm(title)
    matches = []
    gone = discarded_ids(ctx)
    for task in ctx.snap.tasks:
        if task.id in gone or task.status == "done" or ctx.removed_by(task):
            continue
        if task.status == "scheduled" and task.date and task.date < ctx.snap.today:
            continue
        if norm(task.title) == key:
            matches.append(task)
    return matches


DEFAULT_LABEL = "canhan"  # nhãn Cá nhân, luôn có trong app


def label_args(ctx: Ctx, label_id: Any, new_label: Any) -> tuple[dict[str, Any], str | None]:
    """Nhãn của việc / chuỗi mới: {"label_id"} có sẵn (bỏ trống hay sai thì Cá nhân), hoặc {"new_label"} để app tạo khi áp.
    Nhãn mới trùng tên (bỏ dấu, hoa thường) với nhãn có sẵn thì dùng nhãn đó; trùng nhãn mới của đề xuất khác trong lượt thì
    lấy đúng tên đó, để app chỉ tạo MỘT nhãn. Dùng chung cho công cụ và guard_ops."""
    if new_label is None:
        ok = isinstance(label_id, str) and any(lb.id == label_id for lb in ctx.snap.labels)
        return {"label_id": label_id if ok else DEFAULT_LABEL}, None
    if label_id:
        return {}, "Chỉ truyền label_id (nhãn có sẵn) hoặc new_label (nhãn mới), không cả hai."
    if not ctx.snap.supports_new_label:
        return {}, "Phiên bản ứng dụng này chưa tạo được nhãn mới. Dùng nhãn có sẵn hoặc bỏ trống."
    name = " ".join(new_label.split()) if isinstance(new_label, str) else ""
    if not name or len(name) > MAX_LABEL_NAME or not norm(name):
        return {}, f"Tên nhãn mới từ 1 đến {MAX_LABEL_NAME} ký tự."
    key = norm(name)
    if existing := next((lb for lb in ctx.snap.labels if norm(lb.name) == key), None):
        return {"label_id": existing.id}, None
    same = next(
        (op.args["new_label"] for op in ctx.ops if isinstance(op.args.get("new_label"), str) and norm(op.args["new_label"]) == key), name
    )
    return {"new_label": same}, None


def new_label_text(args: dict[str, Any]) -> str:
    return f" · nhãn mới “{args['new_label']}”" if args.get("new_label") else ""


def new_op(ctx: Ctx, type_: str, args: dict[str, Any], preview: str, risk: str = "low") -> Op:
    ctx.last_draft_number = max(ctx.last_draft_number, len(ctx.ops)) + 1
    op = Op(id=f"op{ctx.last_draft_number}", type=type_, args=args, preview=preview, risk=risk)  # type: ignore[arg-type]
    ctx.ops.append(op)
    return op
