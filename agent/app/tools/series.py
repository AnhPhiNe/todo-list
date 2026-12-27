"""Công cụ chuỗi lịch lặp: thêm, dời một buổi, đổi lịch, sửa, dừng và nghỉ các buổi."""

from __future__ import annotations

import re
from collections.abc import Callable
from dataclasses import replace
from datetime import date, timedelta
from typing import Any

from pydantic import BaseModel, Field
from pydantic.json_schema import SkipJsonSchema

from ..defaults import DEFAULT_EARLIEST, LONG_DURATION
from ..recurrence import (
    MAX_EVERY_WEEKS,
    default_series_until,
    month_index,
    monthly_date,
    moved_month_day,
    next_occurrence,
    occurs,
    phase_start,
    rule_text,
    same_week_phase,
    series_occurs,
    series_rule,
)
from ..scheduling import (
    GRID_END,
    GRID_START,
    TIME_STEP,
    fmt_clock,
    overlaps,
)
from ..schemas import IsoDate, Op, Task, TaskSeries
from ..timeparse import (
    WEEKDAY_LONG,
    short_label,
)
from .base import (
    DURATION_DESC,
    ESTIMATE_DESC,
    MAX_DURATION,
    NEW_LABEL_DESC,
    REMIND_DESC,
    REMIND_EDIT_DESC,
    SERIES_DEFAULT_WEEKS,
    START_DESC,
    USER_SPECIFIED_DESC,
    Clock,
    Ctx,
    Duration,
    Reason,
    RemindArg,
    RemindEditArg,
    in_ranges,
    norm,
    rejected,
    short_date,
    tool_error,
    unchanged,
    valid_date,
)
from .common import (
    FLAG_KEYS,
    MIDNIGHT_START,
    breaks_rule,
    busy_events,
    clash_rows,
    common_free_starts,
    earliest_today,
    extra_busy,
    fit_estimate,
    follows_template,
    label_args,
    new_label_text,
    new_op,
    new_until,
    off_hours,
    op_reply,
    op_rule,
    pending_card_events,
    search_busy,
    slot_review,
    update_occurs,
)


class AddSeriesArgs(BaseModel):
    """Đề xuất một chuỗi lịch lặp (cùng giờ) từ first_date đến until: hoạt động có tên, có giờ, lặp lại và hiện trên lịch
    (lịch dạy, lịch học, đi làm, tập luyện, họp định kỳ…). Hằng tuần: một hay nhiều thứ; hằng ngày = cả 7 thứ. Người
    dùng nói rõ giờ thì user_specified=true: trùng giờ không chặn, đề xuất liệt kê các buổi trùng (conflicts). Họ không nói giờ thì bạn
    chọn và nói rõ là giờ bạn chọn: trùng thì bị từ chối kèm các giờ trống ở mọi buổi. Người dùng sẽ duyệt."""

    title: str = Field(min_length=1, max_length=120, description="tên các buổi trong chuỗi")
    first_date: IsoDate | None = Field(
        None,
        description=("ngày bắt đầu, YYYY-MM-DD, chỉ khi người dùng nói (bắt buộc với monthly); bỏ trống thì mã lấy buổi kế tiếp còn tới"),
    )
    until: IsoDate | None = Field(
        None,
        description=(
            "ngày kết thúc chuỗi (tính cả ngày này), YYYY-MM-DD; người dùng không nói thì bỏ trống: mặc định "
            f"{SERIES_DEFAULT_WEEKS} tuần (cách tuần thì gấp đôi), monthly thì {SERIES_DEFAULT_WEEKS} tháng"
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
    duration: Duration | None = Field(None, description=f"{DURATION_DESC} mỗi buổi, chỉ khi người dùng nói độ dài")
    estimate: Duration | None = Field(None, description=ESTIMATE_DESC)
    user_specified: bool = Field(False, description=USER_SPECIFIED_DESC)
    label_id: str | None = Field(None, description="id nhãn; bỏ trống thì là Cá nhân")
    new_label: str | SkipJsonSchema[None] = Field(None, description=NEW_LABEL_DESC)
    skip_conflicts: bool = Field(False, description="true CHỈ khi người dùng muốn bỏ qua các buổi trùng giờ việc khác")
    skip_dates: list[str] | SkipJsonSchema[None] = Field(
        None,
        description="CHỈ khi người dùng bảo nghỉ (lễ, Tết, tuần nghỉ): các ngày nghỉ, mỗi mục YYYY-MM-DD hoặc khoảng YYYY-MM-DD/YYYY-MM-DD",
    )


class MoveSeriesArgs(BaseModel):
    """Dời buổi được chỉ định VÀ các buổi cùng thứ sau đó (chuỗi hằng ngày, hằng tháng thì mọi buổi sau đó).
    Chỉ dùng khi người dùng muốn đổi từ buổi này trở đi; dời riêng một buổi thì dùng propose_schedule."""

    task_id: str = Field(description="id buổi đầu tiên cần đổi, dạng <series_id>:YYYY-MM-DD (lấy từ get_tasks với date)")
    date: IsoDate = Field(description="ngày mới của buổi này, YYYY-MM-DD; các buổi sau theo thứ của ngày mới")
    start: Clock = Field(description=START_DESC)


class RescheduleSeriesArgs(BaseModel):
    """Đổi lịch CẢ một chuỗi lặp từ một ngày trở đi trong MỘT đề xuất: đổi tập thứ trong tuần và/hoặc giờ bắt đầu
    (ví dụ chuỗi thứ 3, 5, 7 đổi sang thứ 2, 4, 6) và/hoặc nhắc. Buổi trước from_date và buổi đã sửa riêng giữ nguyên; tên,
    thời lượng, nhãn, ngày kết thúc, kiểu lặp giữ như cũ. Dời riêng một buổi dùng propose_schedule; chỉ dời các buổi của MỘT thứ từ một buổi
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


def remind_text(minutes: int | None) -> str:
    if minutes is None:
        return ""
    if minutes == -1:
        return " · nhắc theo cài đặt chung"
    if minutes == 0:
        return " · nhắc đúng giờ"
    return f" · nhắc trước {minutes} phút" if minutes < 60 or minutes % 60 else f" · nhắc trước {minutes // 60} giờ"


def repeat_support_error(ctx: Ctx, args: dict[str, Any]) -> str | None:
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
    if first == ctx.today and occ(first) and start < earliest_today(ctx, first.isoformat()):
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
    work_per_day = 1 + len(ctx.snap.tasks) + sum(1 + len(s.skipped) for s in ctx.snap.task_series)
    for anchor in anchors:
        for i in range(max(first.toordinal(), anchor.toordinal()), min(end.toordinal(), anchor.toordinal() + window) + 1):
            candidate = date.fromordinal(i)
            if occ(candidate):
                dates.add(candidate)
        if len(dates) * work_per_day > 500_000:
            return None
    return dates


def _series_error(ctx: Ctx, args: dict[str, Any], first: date, end: date) -> str | None:
    """Vi phạm thật của cả chuỗi: app chưa hỗ trợ, khoảng ngày hay thứ sai, giờ ngoài lưới Lịch."""
    if not ctx.snap.supports_series:
        return Reason("Phiên bản ứng dụng này chưa hỗ trợ duyệt chuỗi lịch. Hãy tải lại Nhịp.", "TOOL_REJECTED", retry=False)
    if err := repeat_support_error(ctx, args):
        return err
    if first < ctx.today or end < first or any(d not in range(7) for d in op_rule(args)[0]):
        return "Kiểm tra lại ngày bắt đầu, ngày kết thúc và các thứ đã chọn."
    if args["start"] >= GRID_END:
        return f"{MIDNIGHT_START} Chuỗi hằng tuần thì thứ lặp lại cũng lùi sang hôm sau."
    if args["start"] < GRID_START or args["start"] + args["duration"] > GRID_END or args["start"] % TIME_STEP:
        grid = f"{fmt_clock(GRID_START)}–24:00"
        return f"Giờ mỗi buổi phải nằm trong lưới Lịch {grid} và chia hết cho {TIME_STEP} phút. Nói rõ với người dùng."
    return None


def _joins_own_weekday(source: TaskSeries, selected: Task, first: date) -> bool:
    """Ngày mới rơi vào một thứ khác mà chuỗi hằng tuần vốn đã có buổi (cùng pha với chuỗi cách tuần)."""
    days, every, month_day = series_rule(source)
    cutoff = date.fromisoformat(selected.repeat_on or "")
    weekly = source.cadence == "weekly" and not month_day
    return weekly and first.weekday() != cutoff.weekday() and first.weekday() in days and same_week_phase(first, cutoff, every)


def _merges(source: TaskSeries, selected: Task, first: date, start: int) -> bool:
    return start == source.start and _joins_own_weekday(source, selected, first)


def move_series_error(source: TaskSeries, selected: Task, first: date, start: int) -> str | None:
    """Lý do app không dời được nhánh chuỗi này (khớp moveSeriesIssue ở src/store/repeat.ts)."""
    cutoff = date.fromisoformat(selected.repeat_on or "")
    alone = "Hãy dời riêng buổi này (propose_schedule), hoặc nói rõ và hỏi người dùng chọn ngày khác."
    if source.until and first.isoformat() > source.until:
        return f"Chuỗi kết thúc ngày {source.until}, ngày mới nằm sau đó. {alone}"
    if series_rule(source)[2]:
        if month_index(first) < month_index(cutoff):
            return "Chuỗi hằng tháng không dời lùi sang tháng trước được (tháng đó đã có buổi). Hãy dời riêng buổi này."
        return None
    if source.cadence == "daily" and first < cutoff:
        return f"Chuỗi hằng ngày không dời lùi được: các ngày trước đã có buổi. {alone}"
    if _joins_own_weekday(source, selected, first) and start != source.start:
        return (
            f"{WEEKDAY_LONG[first.weekday()]} đã có buổi của chính chuỗi này ở giờ khác ({fmt_clock(source.start or 0)}). Chọn đúng giờ "
            f"đó thì hai buổi gộp làm một. {alone}"
        )
    return None


class _MovedFrom:
    """Chuỗi gốc khi dời từ một buổi: buổi thứ k của chuỗi mới ứng với buổi thứ k của chuỗi gốc, kể cả buổi đã bỏ hay sửa riêng."""

    def __init__(self, ctx: Ctx, source: TaskSeries, selected: Task, first: date, start: int) -> None:
        self.source, self.selected = source, selected
        # dời sang thứ chuỗi đã có, cùng giờ: app gộp vào các buổi đó, không phải trùng giờ
        self.merged_weekday = first.weekday() if _merges(source, selected, first, start) else None
        self.cutoff = date.fromisoformat(selected.repeat_on or "")
        self.shift = first - self.cutoff
        self.skipped = set(source.skipped)
        self.exceptions = {t.repeat_on: t for t in ctx.snap.tasks if t.repeat_series_id == source.id and t.repeat_on}
        # chuỗi hằng tháng khớp theo số tháng, không theo số ngày
        self.month_day = series_rule(source)[2]
        self.month_shift = month_index(first) - month_index(self.cutoff)

    def anchors(self) -> list[date]:
        """Ngày mới ứng với các buổi đã bỏ hay sửa riêng: phải kiểm riêng vì không theo mẫu lặp."""
        days = (date.fromisoformat(value).toordinal() + self.shift.days for value in [*self.exceptions, *self.skipped])
        return [date.fromordinal(d) for d in days if 0 < d <= date.max.toordinal()]

    def _original_day(self, day: date) -> str | None:
        if self.month_day:
            return monthly_date(month_index(day) - self.month_shift, self.month_day).isoformat()
        nominal = day.toordinal() - self.shift.days
        return date.fromordinal(nominal).isoformat() if 1 <= nominal <= date.max.toordinal() else None

    def has_slot(self, day: date) -> bool:
        """Ngày này có buổi mới không: buổi gốc đã bỏ hay đã sửa riêng thì không dời theo."""
        nominal = self._original_day(day)
        if nominal is None or nominal in self.skipped:
            return False
        own = self.exceptions.get(nominal)
        return not own or own.id == self.selected.id or self._as_template(own, nominal)

    def replaced(self, day: date) -> str | None:
        """Id buổi cũ nhường chỗ cho buổi mới cùng ngày, để không báo chuỗi trùng giờ với chính nó."""
        own_days = {self.cutoff.weekday(), self.merged_weekday}
        if day < self.cutoff or not (self.source.cadence == "daily" or self.month_day or day.weekday() in own_days):
            return None
        iso = day.isoformat()
        old = self.exceptions.get(iso)
        if old is None:
            return f"{self.source.id}:{iso}"
        return old.id if old.id == self.selected.id or self._as_template(old, iso) else None

    def _as_template(self, t: Task, day: str) -> bool:
        return t.date == day and follows_template(t, self.source)


def _first_dates(first: date, end: date, occ: Occurs, every: int, month_day: int | None, skipped: list[str]) -> list[str]:
    """Ba buổi đầu của chuỗi, để ghi lên thẻ."""
    if month_day:
        horizon = 100
    else:
        horizon = 7 * every * 3 + 6 if every > 1 else 27
    days = (date.fromordinal(i) for i in range(first.toordinal(), min(end.toordinal(), first.toordinal() + horizon) + 1))
    return [d.isoformat() for d in days if occ(d) and d.isoformat() not in skipped][:3]


def _series_preview(args: dict[str, Any], action: str, conflicts: list[dict[str, str]], upcoming: list[str]) -> str:
    """Câu mô tả chuỗi trên thẻ duyệt: mẫu lặp, giờ, ngày kết thúc, các buổi đầu và số buổi trùng."""
    times = f"{fmt_clock(args['start'])}–{fmt_clock(args['start'] + args['duration'])}"
    ending = f" đến hết {args['until']}" if args.get("until") else ""
    tail = ""
    if conflicts:
        tail += f" Trùng giờ {len({c['date'] for c in conflicts})} buổi."
    off = _planned_off(args)
    if off:
        hit = [r for r in _split_ranges(args["skip_dates"]) if any(in_ranges([r], d) for d in off)]
        tail += f" Nghỉ {_range_text(hit)} ({len(off)} buổi)."
    if clashing := len(args.get("skipped") or []) - len(off):
        tail += f" Bỏ {clashing} buổi trùng giờ."
    return (
        f"{action} · {args['title']} · {rule_text(*op_rule(args))}, {times}{ending}"
        f"{remind_text(args.get('remind_before'))}{new_label_text(args)}. Các buổi đầu: {', '.join(upcoming)}.{tail}"
    )


def _split_ranges(items: list[str]) -> list[tuple[str, str]]:
    """skip_dates đã chuẩn hóa ("ngày" hoặc "ngày/ngày") thành các khoảng gồm hai đầu."""
    return [(x.split("/")[0], x.split("/")[-1]) for x in items]


def _planned_off(args: dict[str, Any]) -> list[str]:
    """Các buổi của chuỗi mới nghỉ vì người dùng nói (lễ, Tết), khác buổi bỏ vì trùng giờ."""
    ranges = _split_ranges(args.get("skip_dates") or [])
    return [d for d in args.get("skipped") or [] if in_ranges(ranges, d)]


def _days_off(args: dict[str, Any], first: date, end: date, occ: Occurs) -> set[date]:
    """Buổi theo mẫu rơi vào những ngày nghỉ người dùng nói."""
    out: set[date] = set()
    for a, b in _split_ranges(args.get("skip_dates") or []):
        lo, hi = max(date.fromisoformat(a), first), min(date.fromisoformat(b), end)
        out |= {d for i in range((hi - lo).days + 1) if occ(d := lo + timedelta(days=i))}
    return out


def _review_series(
    ctx: Ctx,
    args: dict[str, Any],
    source: TaskSeries | None = None,
    selected: Task | None = None,
    kind: str | None = None,
    action: str | None = None,
    own_choice: bool = False,
    estimated: bool = False,
) -> dict[str, Any]:
    """Kiểm một chuỗi như sau khi áp. Vi phạm thật (ngày đã qua, ngoài lưới Lịch) là lỗi; trùng giờ và quá tải thành cờ
    (người dùng chủ động chọn lịch lặp nên không chặn cả chuỗi vì vài buổi trùng). own_choice: giờ do Trợ lý tự chọn, trùng là lỗi
    kèm các giờ trống ở mọi buổi. estimated: độ dài do Trợ lý ước lượng, rút ngắn được."""
    first = date.fromisoformat(args["first_date"])
    end = date.fromisoformat(args["until"]) if args.get("until") else date.max
    if err := _series_error(ctx, args, first, end):
        return rejected(err)
    weekdays, every, month_day = op_rule(args)
    anchor = first
    special = every > 1 or bool(month_day)

    def occ(d: date) -> bool:
        return occurs(anchor, d, weekdays, every, month_day)

    shift_note = ""
    if not selected:
        first, shift_note = _first_after_passed(ctx, first, occ, args["start"], special)
        if shift_note:
            if first > end:
                return tool_error("INVALID_ARGUMENT", "Giờ hôm nay đã qua và chuỗi không còn buổi nào trước ngày kết thúc.")
            args["first_date"] = first.isoformat()
            if "from_date" in args:
                args["from_date"] = first.isoformat()
    moved = _MovedFrom(ctx, source, selected, first, args["start"]) if source and selected else None
    dates = _series_dates(ctx, first, end, occ, moved.anchors() if moved else [], special)
    if dates is None:
        return tool_error("INVALID_ARGUMENT", "Có quá nhiều buổi cần kiểm tra trùng giờ. Hãy chia chuỗi thành khoảng ngắn hơn.")

    off = _days_off(args, first, end, occ)
    dates -= off
    start, duration = args["start"], args["duration"]
    shortened = False
    if estimated and args.get("user_specified"):
        days = [d.isoformat() for d in dates]
        room = min((fit_estimate(busy_events(ctx, d) + extra_busy(ctx, d), start, duration) for d in days), default=duration)
        shortened, duration = room < duration, room
        args["duration"] = duration
    rule = ""
    conflicts: list[dict[str, str]] = []
    over_dates: list[str] = []
    for day in sorted(dates):
        if moved and not moved.has_slot(day):
            continue
        iso = day.isoformat()
        hard, clash, over = slot_review(ctx, iso, start, duration, moved.replaced(day) if moved else None)
        if hard:
            return tool_error("INVALID_ARGUMENT", f"Buổi {iso}: {hard}")
        conflicts += [{"date": iso, **c} for c in clash]
        if over:
            over_dates.append(iso)
        if ctx.reviewed_slots is not None and not (clash and args.get("skip_conflicts")):
            ctx.reviewed_slots.add((iso, start, duration))
        rule = rule or breaks_rule(ctx, iso, start, duration, args.get("label_id") or args.get("source_label_id"))

    if own_choice and not args.get("skip_conflicts") and (err := _own_choice_clash(ctx, args, sorted(dates), conflicts)):
        return err

    for k in (*FLAG_KEYS, "conflicts_all", "conflict_counts", "skipped"):
        args.pop(k, None)
    if args.get("skip_conflicts") and conflicts:
        args["skipped"] = sorted({c["date"] for c in conflicts})
        conflicts = []
    if off:
        args["skipped"] = sorted({d.isoformat() for d in off} | set(args.get("skipped") or []))
        if len(args["skipped"]) > MAX_SKIPPED:
            return tool_error("INVALID_ARGUMENT", "Chuỗi bỏ quá nhiều buổi: rút ngắn khoảng nghỉ hoặc đổi ngày kết thúc.")
    upcoming = _first_dates(first, end, occ, every, month_day, args.get("skipped") or [])
    if not upcoming:
        return tool_error("INVALID_ARGUMENT", "Không có buổi nào trong khoảng ngày đã chọn.")
    if rule:
        args["breaks_rule"] = rule
    args |= _conflict_args(conflicts, end == date.max or (end - first).days > FULL_SCAN_DAYS)
    if over_dates:
        args["over_capacity"] = over_dates
    if odd := off_hours(start, duration):
        args["off_hours"] = odd
    if duration > LONG_DURATION:
        args["long_duration"] = duration
    preview = _series_preview(args, action or (f"Dời từ buổi {selected.repeat_on}" if selected else "Tạo chuỗi"), conflicts, upcoming)
    op = new_op(ctx, kind or ("move_series" if source else "add_series"), args, preview, "medium" if rule or conflicts else "low")
    flags: dict[str, Any] = {"conflicts": _conflict_groups(conflicts)} if conflicts else {}
    flags |= {k: args[k] for k in ("over_capacity", "off_hours", "long_duration") if k in args}
    out = op_reply(op, None, rule, flags)
    if args.get("skipped"):
        out["skipped"] = args["skipped"]
    if shortened:
        out["estimate_note"] = f"Độ dài ước lượng đã rút còn {duration} phút để không lấn sang việc kế tiếp; nói đúng giờ này."
    if shift_note:
        out["first_date"] = args["first_date"]
        out["note"] = (shift_note + " " + out.get("note", "")).strip()
    return out


def _own_choice_clash(ctx: Ctx, args: dict[str, Any], dates: list[date], conflicts: list[dict[str, str]]) -> dict[str, Any] | None:
    """Trợ lý tự chọn giờ cho chuỗi mà trùng: từ chối, đưa các giờ trống ở mọi buổi để chọn lại; không có thì để người dùng quyết."""
    start, duration = args["start"], args["duration"]
    days = [d.isoformat() for d in dates]
    clash = conflicts + [
        {"date": day, **c} for day in days for c in clash_rows(pending_card_events(ctx, day, title=args["title"]), start, duration)
    ]
    if not clash:
        return None
    label = args.get("label_id")
    lo = max([DEFAULT_EARLIEST, *(earliest_today(ctx, day) for day in days if day == ctx.snap.today)])
    free = [fmt_clock(s) for s in common_free_starts([search_busy(ctx, day, label_id=label) for day in days], duration, start, lo)]
    if free:
        how = "Giờ do bạn tự chọn thì gọi lại với một giờ trong free_starts (trống ở mọi buổi)."
    else:
        how = (
            "Không có giờ nào trong khung thường trống ở mọi buổi: nói rõ điều đó, hỏi người dùng muốn đổi thứ, chọn giờ khác hay bỏ các "
            "buổi trùng (skip_conflicts)."
        )
    return tool_error(
        "TIME_CONFLICT",
        f"Trùng giờ: {'; '.join(_conflict_groups(clash))}. {how} CHỈ khi chính người dùng đã nói đúng giờ này mới gọi lại với "
        "user_specified=true: đề xuất sẽ mang cờ thay vì bị chặn.",
        free_starts=free,
    )


def _conflict_args(conflicts: list[dict[str, str]], partial: bool) -> dict[str, Any]:
    """Chỗ trùng gắn vào đề xuất. Danh sách dài thì cắt, kèm số buổi đếm đủ theo từng việc (conflict_counts) để thẻ không ghi
    thiếu; partial: mã chưa quét mọi buổi nên không có số đếm đủ. conflicts_all: app cho phép mọi buổi trùng của đề xuất này."""
    if not conflicts:
        return {}
    cut = len(conflicts) > MAX_LISTED_CONFLICTS
    out: dict[str, Any] = {"conflicts": conflicts[:MAX_LISTED_CONFLICTS]}
    if cut or partial:
        out["conflicts_all"] = True
    if cut and not partial:
        days: dict[str, set[str]] = {}
        for c in conflicts:
            days.setdefault(c["title"], set()).add(c["date"])
        out["conflict_counts"] = [{"title": title, "count": len(found)} for title, found in days.items()][:20]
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
    """Đề xuất tạo chuỗi lặp mới; thiếu ngày đầu hay ngày kết thúc thì tự điền và báo lại trong kết quả."""
    args = a.model_dump(exclude={"end", "estimate"})
    if not a.user_specified:
        args.pop("user_specified")
    if a.first_date is None:
        if a.monthly:
            return tool_error("INVALID_ARGUMENT", "Chuỗi hằng tháng cần first_date (ngày trong tháng của buổi đầu).")
        # bắt đầu từ hôm nay; buổi hôm nay đã qua giờ hay hôm nay không phải thứ lặp thì _review_series dời tới buổi kế tiếp
        args["first_date"] = ctx.snap.today
    first = date.fromisoformat(args["first_date"])
    if a.monthly:
        # hằng tháng: thứ chỉ để bản app cũ còn đọc được chuỗi (hiểu thành hằng tuần); ngày trong tháng ghi rõ để giữ 31 khi
        # buổi đầu rơi vào ngày cuối của tháng ngắn hơn
        args["weekdays"] = [first.weekday()]
        args["month_day"] = a.month_day or first.day
        args.pop("every_weeks")
        if monthly_date(month_index(first), args["month_day"]) != first:
            return tool_error(
                "INVALID_ARGUMENT", f"Chuỗi hằng tháng ngày {args['month_day']}: first_date phải là đúng ngày đó trong tháng."
            )
    else:
        if not a.weekdays:
            return tool_error("INVALID_ARGUMENT", "Cần weekdays (các thứ lặp lại), trừ khi lặp hằng tháng (monthly=true).")
        args["weekdays"] = sorted(set(a.weekdays))
        if a.first_date is None and a.every_weeks > 1:
            # tuần có buổi đầu tiên là tuần mốc: tính từ buổi gần nhất còn tới, không phải từ hôm nay (Chủ nhật nói "cách tuần, thứ 2"
            # là thứ 2 ngày mai, không phải thứ 2 của hai tuần sau)
            from_day = ctx.today + timedelta(days=a.start < earliest_today(ctx, ctx.snap.today))
            nearest = (from_day + timedelta(days=i) for i in range(7))
            args["first_date"] = next((d.isoformat() for d in nearest if d.weekday() in args["weekdays"]), ctx.snap.today)
        for k in ("monthly", "month_day"):
            args.pop(k)
        if a.every_weeks == 1:
            args.pop("every_weeks")
    if a.remind_before is None:
        args.pop("remind_before")
    args["title"] = " ".join(a.title.split())
    if not args["title"]:
        return tool_error("INVALID_ARGUMENT", "Cần tên cho chuỗi lịch.")
    label, err = label_args(ctx, a.label_id, a.new_label)
    if err:
        return tool_error("INVALID_ARGUMENT", err)
    args.pop("new_label")
    args |= {"label_id": None} | label
    # cùng tên mà khác giờ là hai chuỗi thật (lớp 11A15 dạy thứ 2 lúc 14:50 và thứ 6 lúc 13:00); chỉ chặn bản trùng giờ
    # và trùng thứ (cùng ngày trong tháng với chuỗi hằng tháng), tức gọi lại đúng chuỗi đó lần hai
    for dup in ctx.ops:
        if dup.type != "add_series" or norm(dup.args["title"]) != norm(args["title"]):
            continue
        if (
            dup.args.get("start") == args["start"]
            and bool(dup.args.get("monthly")) == a.monthly
            and (
                dup.args.get("month_day") == args["month_day"] if a.monthly else set(dup.args.get("weekdays") or []) & set(args["weekdays"])
            )
            # hai đợt rời nhau (học kỳ 1, học kỳ 2) là hai chuỗi thật
            and (not a.until or dup.args["first_date"] <= a.until)
            and (not dup.args.get("until") or args["first_date"] <= dup.args["until"])
        ):
            return tool_error(
                "DUPLICATE",
                f"Đã có đề xuất chuỗi “{dup.args['title']}” trong lượt này ({dup.id}); không đề xuất lại lần hai. "
                f"Người dùng đổi ý thì withdraw_pending {dup.id} rồi gọi lại.",
            )
    if a.end is not None:
        if a.end <= a.start:
            return tool_error("INVALID_ARGUMENT", "Giờ kết thúc phải sau giờ bắt đầu trong cùng ngày (Lịch chỉ tới 24:00).")
        if a.duration is not None and a.duration != a.end - a.start:
            return tool_error("INVALID_ARGUMENT", "duration không khớp với start–end; chỉ truyền một trong hai.")
        args["duration"] = a.end - a.start
    elif a.duration is None:
        if a.estimate is None:
            return tool_error("INVALID_ARGUMENT", "Cần end, duration (người dùng nói) hoặc estimate (bạn ước lượng).")
        args["duration"] = a.estimate
    if not 5 <= args["duration"] <= MAX_DURATION:
        return tool_error("INVALID_ARGUMENT", f"Thời lượng mỗi buổi từ 5 đến {MAX_DURATION} phút.")
    if not args["skip_conflicts"]:
        args.pop("skip_conflicts")
    defaulted = a.until is None
    if defaulted:
        args["until"] = default_series_until(args["first_date"], args.get("every_weeks", 1), a.monthly)
    args.pop("skip_dates")
    if a.skip_dates:
        ranges = _skip_ranges(a.skip_dates)
        if isinstance(ranges, str):
            return tool_error("INVALID_ARGUMENT", ranges)
        args["skip_dates"] = [x if x == y else f"{x}/{y}" for x, y in ranges]
    out = _review_series(ctx, args, own_choice=not a.user_specified, estimated=a.end is None and a.duration is None)
    if defaulted and out.get("ok"):
        until = date.fromisoformat(args["until"])
        out["until"] = args["until"]
        periods = f"{SERIES_DEFAULT_WEEKS} tháng" if a.monthly else f"{SERIES_DEFAULT_WEEKS * args.get('every_weeks', 1)} tuần"
        out["note"] = (
            f"Người dùng chưa nói ngày kết thúc: chuỗi lặp đến {until.day}/{until.month}/{until.year} "
            f"(mặc định {periods}). "
            "Nói rõ trong câu trả lời là lặp đến ngày này và họ đổi được. " + out.get("note", "")
        ).strip()
    if a.skip_dates and out.get("ok"):
        off = _planned_off(ctx.ops[-1].args)
        out["days_off_note"] = (
            f"Chuỗi nghỉ {len(off)} buổi trong {_range_text(ranges)}: kể các ngày này trong câu trả lời."
            if off
            else "Chuỗi không có buổi nào trong những ngày nghỉ đó: nói rõ."
        )
    return out


def _series_pending(ctx: Ctx, series_id: str) -> Op | None:
    """Đề xuất đổi mẫu lặp (dời nhánh, đổi lịch, sửa) của chuỗi trong lượt: đề xuất thứ hai sẽ lệch điều kiện khi app áp."""
    return next(
        (
            op
            for op in ctx.ops
            if op.type in ("move_series", "reschedule_series", "update_series")
            and (op.args.get("source_series_id") or op.args.get("series_id")) == series_id
        ),
        None,
    )


def _series_once(ctx: Ctx, series_id: str) -> str:
    op = _series_pending(ctx, series_id)
    return (f"Chuỗi này đã có {op.id} ({op.preview}). " if op else "") + SERIES_ONCE


SERIES_ONCE = (
    "Mỗi lượt chỉ một đề xuất đổi lịch hay sửa cho mỗi chuỗi: app chỉ áp được một thay đổi mẫu lặp cho mỗi chuỗi mỗi lần duyệt. "
    "Đổi thứ hoặc giờ của cả chuỗi thì dùng MỘT propose_reschedule_series (thay cho nhiều propose_move_series); "
    "các nhánh cần giờ khác nhau thì đề xuất một nhánh và nói phần còn lại để lượt sau. "
    "Muốn đổi cả giờ lẫn độ dài (hay tên, nhãn), hoặc vừa sửa vừa nghỉ vài buổi, thì phần thứ hai này CHƯA được tạo: nói rõ, mời nhắn "
    "tiếp sau khi duyệt. Người dùng đổi ý thì withdraw_pending bản cũ rồi gọi lại."
)


def propose_move_series(ctx: Ctx, a: MoveSeriesArgs) -> dict[str, Any]:
    """Đề xuất dời một chuỗi, bắt đầu từ buổi được chọn."""
    selected = ctx.task(a.task_id)
    if not selected:
        return tool_error("NOT_FOUND", ctx.missing_task(a.task_id))
    if selected.status != "scheduled" or not selected.repeat_on:
        return tool_error("INVALID_ARGUMENT", "Chọn một buổi đang xếp lịch trong chuỗi bằng get_tasks.")
    if draft := next((op for op in ctx.ops if op.args.get("task_id") == a.task_id), None):
        return tool_error(
            "DUPLICATE",
            f"Buổi này đã có đề xuất {draft.id} ({draft.preview}). Muốn đổi cả các buổi sau thì withdraw_pending {draft.id} rồi gọi lại.",
        )
    source = next((s for s in ctx.snap.task_series if s.id == selected.repeat_series_id), None)
    if not source:
        return tool_error("TOOL_REJECTED", "Chuỗi không còn trong lịch.", retry=False)
    if _series_pending(ctx, source.id):
        return tool_error("DUPLICATE", _series_once(ctx, source.id))
    _, every, month_day = series_rule(source)
    new_day = date.fromisoformat(a.date)
    if err := move_series_error(source, selected, new_day, a.start):
        return tool_error("INVALID_ARGUMENT", err)
    # buổi đã dời riêng thì "dời cả chuỗi tới chỗ của nó" vẫn đổi các buổi sau: chỉ là không đổi gì khi buổi này còn đúng mẫu
    if (a.date, a.start) == (selected.date, selected.start) == (selected.repeat_on, source.start):
        return unchanged("Buổi này và các buổi sau đã ở đúng ngày giờ đó.")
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
    merged = _merges(source, selected, new_day, a.start)
    action = f"Bỏ {WEEKDAY_LONG[date.fromisoformat(selected.repeat_on).weekday()]} từ {selected.repeat_on}, gộp vào buổi đã có"
    return _review_series(ctx, args, source, selected, action=action if merged else None)


def propose_reschedule_series(ctx: Ctx, a: RescheduleSeriesArgs) -> dict[str, Any]:
    """Đề xuất đổi thứ và giờ của cả chuỗi từ một ngày; các buổi trước ngày đó giữ nguyên."""
    if not ctx.snap.supports_series:
        return tool_error("TOOL_REJECTED", "Phiên bản ứng dụng này chưa hỗ trợ duyệt chuỗi lịch. Hãy tải lại Nhịp.", retry=False)
    source = next((s for s in ctx.snap.task_series if s.id == a.series_id), None)
    if not source:
        return tool_error("NOT_FOUND", f"Không có chuỗi id {a.series_id}. Dùng get_tasks (mục series) để tìm id chuỗi.")
    if _series_pending(ctx, source.id):
        return tool_error("DUPLICATE", _series_once(ctx, source.id))
    # chuỗi chưa bắt đầu thì lịch mới cũng không bắt đầu sớm hơn chuỗi cũ
    frm = max(a.from_date or ctx.snap.today, source.first_date)
    if frm < ctx.snap.today:
        return tool_error("INVALID_ARGUMENT", "Không đổi lịch từ một ngày đã qua.")
    if source.until and frm > source.until:
        return tool_error("TOOL_REJECTED", f"Chuỗi đã kết thúc ngày {source.until}, không còn buổi nào để đổi.", retry=False)
    old_days, every, month_day = series_rule(source)
    weekdays = sorted(set(a.weekdays)) if a.weekdays else old_days
    start = a.start if a.start is not None else source.start
    if start is None:
        return tool_error("INVALID_ARGUMENT", "Chuỗi này chưa có giờ; cần giờ bắt đầu mới (start).")
    if any(d not in range(7) for d in weekdays):
        return tool_error("INVALID_ARGUMENT", "Các thứ phải từ 0 (thứ 2) đến 6 (Chủ nhật).")
    if month_day and weekdays != old_days:
        return tool_error(
            "INVALID_ARGUMENT", "Chuỗi hằng tháng chỉ đổi được giờ hay nhắc ở đây; đổi ngày thì dùng propose_move_series trên buổi kế tiếp."
        )
    new_remind = None if a.remind_before == -1 else a.remind_before
    remind_changed = a.remind_before is not None and new_remind != source.remind_before
    if weekdays == old_days and start == source.start and not remind_changed:
        return unchanged("Lịch mới giống hệt lịch cũ (các thứ, giờ bắt đầu, nhắc riêng).")
    if len(old_days) > 1 and weekdays == old_days and start != source.start and not a.all_weekdays:
        # Chỉ đổi giờ của chuỗi nhiều thứ: phạm vi là quyết định của mô hình (mọi thứ hay một thứ), mã bắt nó nói rõ.
        return tool_error(
            "INVALID_ARGUMENT",
            f"Chuỗi “{source.title}” lặp {_days_text(old_days)}; đề xuất này sẽ đổi giờ của MỌI thứ đó. "
            "Người dùng muốn đổi cả chuỗi (mọi buổi) thì gọi lại với all_weekdays=true; họ chỉ nói một thứ thì dùng "
            "propose_move_series trên buổi đầu tiên cần đổi của thứ đó (id series:ngày, tìm bằng get_tasks với date).",
        )
    # Kiểm trùng giờ trên lịch như sau khi áp: chuỗi cũ dừng trước frm, các buổi còn đúng mẫu của nó từ frm nhường chỗ;
    # buổi đã sửa riêng vẫn giữ chỗ. Đề xuất ghi vào cùng danh sách ops của lượt.
    closed = (
        [source.model_copy(update={"until": (date.fromisoformat(frm) - timedelta(days=1)).isoformat()})] if frm > source.first_date else []
    )
    # bản sao giữ mọi trường của ctx (cả số mã đề xuất đã dùng), chỉ thay ảnh chụp
    trial = replace(
        ctx,
        snap=ctx.snap.model_copy(
            update={
                "task_series": [x for s in ctx.snap.task_series for x in (closed if s.id == source.id else [s])],
                "tasks": [
                    t
                    for t in ctx.snap.tasks
                    if not (t.repeat_series_id == source.id and t.repeat_on and t.repeat_on >= frm and follows_template(t, source))
                ],
            }
        ),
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
    old_rule = rule_text(old_days, every, month_day)
    before = f"{old_rule}, {fmt_clock(source.start)}" if source.start is not None else old_rule
    out = _review_series(trial, args, kind="reschedule_series", action=f"Đổi lịch chuỗi từ {frm} (trước: {before})")
    ctx.last_draft_number = trial.last_draft_number  # mã đề xuất kế tiếp không trùng mã vừa cấp
    return out


class UpdateSeriesArgs(BaseModel):
    """Sửa CẢ một chuỗi lặp từ from_date trở đi: tên, thời lượng, nhãn, ngày kết thúc, nhắc; buổi trước from_date và buổi đã sửa
    riêng giữ nguyên. Hoặc stop=true để dừng lặp (chuỗi chưa có buổi nào đã qua thì bị xóa hẳn): bỏ mọi buổi chưa xong từ from_date,
    KỂ CẢ buổi đã sửa riêng. Hoặc skip_dates để nghỉ mọi
    buổi trong những ngày người dùng nói (lễ, Tết, tuần nghỉ), chuỗi vẫn chạy tiếp sau đó."""

    series_id: str = Field(description="series_id từ get_tasks")
    from_date: IsoDate | None = Field(None, description="từ ngày này, YYYY-MM-DD; bỏ trống = hôm nay")
    title: str | SkipJsonSchema[None] = Field(None, min_length=1, max_length=120, description="tên mới của các buổi")
    duration: Duration | SkipJsonSchema[None] = Field(None, description=DURATION_DESC)
    label_id: str | SkipJsonSchema[None] = Field(None, description="id nhãn mới (trong danh sách Nhãn)")
    until: str | SkipJsonSchema[None] = Field(None, description="ngày kết thúc YYYY-MM-DD, '' = lặp không ngày kết thúc")
    remind_before: RemindEditArg = Field(None, description=REMIND_EDIT_DESC)
    include_finished_today: bool = Field(False, description="chỉ true khi người dùng yêu cầu rõ bỏ cả buổi hôm nay đã kết thúc")
    stop: bool = Field(False, description="dừng lặp từ from_date; chỉ khi người dùng yêu cầu rõ")
    skip_dates: list[str] | SkipJsonSchema[None] = Field(
        None, description="nghỉ các buổi trong các ngày này (mỗi mục YYYY-MM-DD hoặc khoảng YYYY-MM-DD/YYYY-MM-DD); không kèm sửa khác"
    )


def _has_past(s: TaskSeries, frm: str) -> bool:
    """Chuỗi đã có buổi theo mẫu trước frm (khớp seriesHasOccurrenceBefore của app): dừng thì chỉ kết thúc, không xóa hẳn."""
    first, end = date.fromisoformat(s.first_date), date.fromisoformat(frm)
    if s.until:
        end = min(end, date.fromisoformat(s.until) + timedelta(days=1))
    return any(series_occurs(s, first + timedelta(days=i)) for i in range(max(0, (end - first).days)))


def _update_conflicts(ctx: Ctx, args: dict[str, Any], s: TaskSeries) -> tuple[list[dict[str, str]], bool, str]:
    """Buổi dài ra, hay buổi thêm vào khi dời ngày kết thúc ra sau, trùng giờ việc khác: (chỗ trùng, chưa quét hết mọi buổi,
    điều đã nhớ bị trái)."""
    assert s.start is not None
    dur, frm = args.get("duration") or s.duration, date.fromisoformat(args["from_date"])
    if dur <= s.duration and s.until:
        frm = max(frm, date.fromisoformat(s.until) + timedelta(days=1))  # các buổi đang có không đổi gì
    until = new_until(args, s)
    end = date.fromisoformat(until) if until else date.max
    last = min(end, frm + timedelta(days=FULL_SCAN_DAYS))
    out: list[dict[str, str]] = []
    rule = ""
    for i in range((last - frm).days + 1):
        iso = (frm + timedelta(days=i)).isoformat()
        if not update_occurs(ctx, args, s, iso):
            continue
        own = next((t.id for t in ctx.snap.tasks if t.repeat_series_id == s.id and t.repeat_on == iso), f"{s.id}:{iso}")
        out += [
            {"date": iso, "title": e.title, "time": f"{fmt_clock(e.start)}–{fmt_clock(e.start + e.duration)}"}
            for e in busy_events(ctx, iso, own) + extra_busy(ctx, iso)
            if overlaps(e.start, e.duration, s.start, dur)
        ]
        if ctx.reviewed_slots is not None:
            ctx.reviewed_slots.add((iso, s.start, dur))
        rule = rule or breaks_rule(ctx, iso, s.start, dur, args.get("label_id") or s.label_id)
    return out, last < end, rule


# ------------------------------------------------------------------ nghỉ các buổi của chuỗi (lễ, Tết, tuần nghỉ)

MAX_SKIP_ITEMS = 8
MAX_SKIP_DAYS = 120
MAX_SKIPPED = 512  # trần skipped của một chuỗi (schemas.TaskSeries), app cũng từ chối quá trần
_ISO_RE = re.compile(r"\d{4}-\d{2}-\d{2}")
_RANGE_SEP = re.compile(r"\s*(?:/|\.\.)?\s*")


def _skip_ranges(items: list[str]) -> list[tuple[str, str]] | str:
    """Các khoảng nghỉ người dùng nói (gộp khoảng chồng hay liền nhau), hoặc lỗi. Mỗi mục là một ngày hay một khoảng gồm hai đầu."""
    if not items:
        return "skip_dates trống: cần ít nhất một ngày nghỉ."
    if len(items) > MAX_SKIP_ITEMS:
        return f"Tối đa {MAX_SKIP_ITEMS} mục skip_dates; ngày liền nhau thì gộp thành một khoảng."
    ranges: list[tuple[date, date]] = []
    for raw in items:
        found = _ISO_RE.findall(raw) if isinstance(raw, str) else []
        if not 1 <= len(found) <= 2 or not _RANGE_SEP.fullmatch(_ISO_RE.sub("", raw)) or not all(valid_date(d) for d in found):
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


def _range_text(ranges: list[tuple[str, str]]) -> str:
    return ", ".join(short_date(a) if a == b else f"{short_date(a)}–{short_date(b)}" for a, b in ranges)


def _skip_days(ctx: Ctx, s: TaskSeries, ranges: list[tuple[str, str]]) -> list[str]:
    """Buổi của chuỗi sẽ nghỉ (khớp app, skipSeriesDates): ngày chuỗi có buổi theo mẫu, cộng buổi đã sửa riêng vẫn nằm trong
    khoảng nghỉ; trừ buổi đã xong hay đã dời ra ngoài khoảng (hoặc gỡ khỏi lịch), vì người dùng đã tự xử lý buổi đó."""
    records = [t for t in ctx.snap.tasks if t.repeat_series_id == s.id and t.repeat_on and in_ranges(ranges, t.repeat_on)]
    removed = {str(t.repeat_on) for t in records if t.status == "scheduled" and in_ranges(ranges, t.date)}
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
    """Đề xuất nghỉ mọi buổi của chuỗi trong những ngày người dùng nêu."""
    if not ctx.snap.supports_series_skip:
        return tool_error(
            "TOOL_REJECTED", "Phiên bản ứng dụng này chưa hỗ trợ nghỉ nhiều buổi của chuỗi. Hãy nhờ người dùng tải lại Nhịp.", retry=False
        )
    ranges = _skip_ranges(a.skip_dates or [])
    if isinstance(ranges, str):
        return tool_error("INVALID_ARGUMENT", ranges)
    if a.stop:
        return tool_error("INVALID_ARGUMENT", "Nghỉ vài buổi (skip_dates) và dừng chuỗi (stop) không đi cùng nhau: chọn đúng ý người dùng.")
    if edits := _echoed_edits(a, source):
        return tool_error(
            "INVALID_ARGUMENT", f"Nghỉ các buổi là một đề xuất riêng, không kèm sửa {', '.join(edits)}; phần sửa nói để lượt sau."
        )
    today = ctx.snap.today
    ranges = [(max(x, today), y) for x, y in ranges if y >= today]  # phần đã qua giữ nguyên
    if not ranges:
        return tool_error("TOOL_REJECTED", "Những ngày nghỉ này đã qua.", retry=False)
    off = _skip_days(ctx, source, ranges)
    if not off:
        days, every, month_day = series_rule(source)
        end = f", đến {short_date(source.until)}" if source.until else ""
        return tool_error(
            "INVALID_ARGUMENT",
            f"Chuỗi “{source.title}” ({rule_text(days, every, month_day)}, từ {short_date(source.first_date)}{end}) "
            f"không có buổi nào trong {_range_text(ranges)}: bỏ qua chuỗi này.",
        )
    if len(set(source.skipped) | set(off)) > MAX_SKIPPED:
        return tool_error(
            "TOOL_REJECTED", f"Chuỗi “{source.title}” đã bỏ quá nhiều buổi; muốn bỏ hẳn thì dừng chuỗi hay đổi ngày kết thúc.", retry=False
        )
    args: dict[str, Any] = {"series_id": source.id, "skip_dates": [x if x == y else f"{x}/{y}" for x, y in ranges]}
    args |= _series_source(source)
    op = new_op(ctx, "update_series", args, f"Nghỉ “{source.title}” {_range_text(ranges)} ({len(off)} buổi)", "medium")
    return op_reply(op)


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


def _edit_from(ctx: Ctx, a: UpdateSeriesArgs, source: TaskSeries) -> str:
    """Ngày bắt đầu áp dụng. Dừng chuỗi mà buổi hôm nay đã kết thúc thì tính từ mai, trừ khi người dùng muốn bỏ cả buổi đó."""
    frm = max(a.from_date or ctx.snap.today, source.first_date)
    if not a.stop or a.include_finished_today or frm != ctx.snap.today or not series_occurs(source, ctx.today):
        return frm
    task = next((t for t in ctx.snap.tasks if t.repeat_series_id == source.id and t.repeat_on == frm), None)
    if task and task.date != frm:
        return frm
    start, duration = (task.start, task.duration) if task else (source.start, source.duration)
    finished = start is not None and start + duration <= ctx.snap.now_minutes
    return (ctx.today + timedelta(days=1)).isoformat() if finished else frm


NO_SERIES_CHANGE = "Chưa có thay đổi nào so với chuỗi hiện tại."


def _series_edits(ctx: Ctx, a: UpdateSeriesArgs, source: TaskSeries, frm: str) -> tuple[dict[str, Any], list[str]] | str:
    """Các trường thật sự đổi và phần mô tả của từng trường, hoặc lý do từ chối."""
    args: dict[str, Any] = {}
    parts: list[str] = []
    title = " ".join(a.title.split()) if a.title is not None else source.title
    if not title:
        return "Tên chuỗi không được để trống."
    if title != source.title:
        args["title"] = title
        parts.append(f"tên “{title}”")
    if a.duration is not None and a.duration != source.duration:
        if source.start is not None and source.start + a.duration > GRID_END:
            return "Lịch chỉ hiển thị tới 24:00: thời lượng mới làm các buổi kết thúc sau nửa đêm. Nói rõ với người dùng."
        args["duration"] = a.duration
        parts.append(f"{source.duration}′ → {a.duration}′")
    if a.label_id is not None and a.label_id != source.label_id:
        if not any(lb.id == a.label_id for lb in ctx.snap.labels):
            return Reason(f"Không có nhãn id {a.label_id}.", "NOT_FOUND")
        args["label_id"] = a.label_id
        parts.append(f"nhãn {ctx.label_name(a.label_id)}")
    if a.until == "" and source.until:
        args["until"] = ""
        parts.append("bỏ ngày kết thúc")
    elif a.until:
        if not valid_date(a.until):
            return "until phải là ngày YYYY-MM-DD, hoặc '' để bỏ ngày kết thúc."
        if a.until < frm:
            return f"Ngày kết thúc phải từ {frm} trở đi."
        if a.until != source.until:
            args["until"] = a.until
            parts.append(f"đến {short_date(a.until)}")
    if a.remind_before is not None:
        if not ctx.snap.supports_remind_before:
            return Reason("Phiên bản ứng dụng này chưa hỗ trợ nhắc riêng. Hãy nhờ người dùng tải lại Nhịp.", "TOOL_REJECTED", retry=False)
        if (None if a.remind_before == -1 else a.remind_before) != source.remind_before:
            args["remind_before"] = a.remind_before
            parts.append(remind_text(a.remind_before).removeprefix(" · "))
    return (args, parts) if parts else Reason(NO_SERIES_CHANGE, "DUPLICATE")


def _first_stopped(ctx: Ctx, source: TaskSeries, frm: str) -> str | None:
    """Ngày của buổi đầu tiên bị bỏ khi dừng chuỗi: buổi đã có bản ghi, hoặc buổi theo mẫu chưa có bản ghi."""
    records = [t for t in ctx.snap.tasks if t.repeat_series_id == source.id]
    found = [t.date for t in records if t.repeat_on and t.repeat_on >= frm and t.date and t.status != "done"]
    taken = {t.repeat_on for t in records} | set(source.skipped)
    days, every, month_day = series_rule(source)
    cursor = date.fromisoformat(frm)
    while day := next_occurrence(date.fromisoformat(source.first_date), cursor, days, every, month_day):
        if source.until and day.isoformat() > source.until:
            break
        if day.isoformat() not in taken:
            found.append(day.isoformat())
            break
        cursor = day + timedelta(days=1)
    return min(found, default=None)


def _propose_stop(ctx: Ctx, a: UpdateSeriesArgs, source: TaskSeries, frm: str) -> dict[str, Any]:
    """Dừng chuỗi. Bỏ qua mọi trường sửa khác: model hay gửi kèm giá trị hiện tại (tên, nhắc, ngày kết thúc) cho "đủ", và dừng
    thì các trường đó không còn ý nghĩa, nên không báo lỗi làm hỏng cả lượt xóa hàng loạt."""
    args: dict[str, Any] = {"series_id": source.id, "from_date": frm, "stop": True}
    if a.include_finished_today:
        args["include_finished_today"] = True
    if not _first_stopped(ctx, source, frm):
        return unchanged(f"Chuỗi không còn buổi nào chưa xong từ {short_date(frm)}, không có gì để dừng.")
    args |= _series_source(source)
    summary = rule_text(*series_rule(source))
    if source.start is not None:
        summary += f" · {fmt_clock(source.start)}–{fmt_clock(source.start + source.duration)}"
    args["repeat_summary"] = summary
    preview = f"Dừng lặp “{source.title}” từ {short_date(frm)}" if _has_past(source, frm) else f"Xóa chuỗi “{source.title}”"
    preview += f" · {summary}"
    if first := _first_stopped(ctx, source, frm):
        args["first_affected"] = first
        preview += f" · buổi đầu bị bỏ: {short_date(first)}"
    return op_reply(new_op(ctx, "update_series", args, preview, "medium"), None, "", {})


def propose_update_series(ctx: Ctx, a: UpdateSeriesArgs) -> dict[str, Any]:
    """Đề xuất sửa, nghỉ vài buổi hay dừng một chuỗi."""
    if not ctx.snap.supports_series_update:
        return tool_error(
            "TOOL_REJECTED", "Phiên bản ứng dụng này chưa hỗ trợ sửa hay dừng cả chuỗi. Hãy nhờ người dùng tải lại Nhịp.", retry=False
        )
    source = ctx.series(a.series_id)
    if not source:
        return tool_error("NOT_FOUND", f"Không có chuỗi id {a.series_id}. Dùng get_tasks(series_only=true) để tìm id chuỗi.")
    if _series_pending(ctx, source.id):
        return tool_error("DUPLICATE", _series_once(ctx, source.id))
    if a.skip_dates is not None:
        return _propose_skip(ctx, a, source)
    if a.from_date and a.from_date < ctx.snap.today:
        return tool_error("INVALID_ARGUMENT", "Không sửa chuỗi từ một ngày đã qua.")
    frm = _edit_from(ctx, a, source)
    if source.until and frm > source.until:
        return tool_error("TOOL_REJECTED", f"Chuỗi đã kết thúc ngày {source.until}, không còn buổi nào để sửa.", retry=False)
    if a.stop:
        return _propose_stop(ctx, a, source, frm)

    edits = _series_edits(ctx, a, source, frm)
    if isinstance(edits, str):
        return unchanged(edits) if edits == NO_SERIES_CHANGE else rejected(edits)
    changed, parts = edits
    if not _first_stopped(ctx, source, frm) and "until" not in changed:
        return unchanged(f"Chuỗi không còn buổi nào từ {short_date(frm)} nên sửa cũng không đổi gì.")
    args: dict[str, Any] = {"series_id": source.id, "from_date": frm, **changed, **_series_source(source)}
    flags: dict[str, Any] = {}
    rule = ""
    later_end = bool(source.until) and "until" in args and (not args["until"] or args["until"] > str(source.until))
    if (args.get("duration", 0) > source.duration or later_end) and source.start is not None:
        conflicts, partial, rule = _update_conflicts(ctx, args, source)
        if conflicts:
            args |= _conflict_args(conflicts, partial)
            flags["conflicts"] = _conflict_groups(conflicts)
        if rule:
            args["breaks_rule"] = rule
    if args.get("duration", 0) > LONG_DURATION:
        args["long_duration"] = flags["long_duration"] = args["duration"]
    preview = f"Cả chuỗi “{source.title}” từ {short_date(frm)}: " + ", ".join(parts)
    op = new_op(ctx, "update_series", args, preview, "medium" if rule or "conflicts" in flags else "low")
    return op_reply(op, None, rule, flags)
