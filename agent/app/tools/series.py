"""Công cụ chuỗi lịch lặp: thêm, dời một buổi, đổi lịch, sửa, dừng và nghỉ các buổi."""

from __future__ import annotations

import re
from collections.abc import Callable
from dataclasses import replace
from datetime import date, timedelta
from typing import Any

from pydantic import BaseModel, Field
from pydantic.json_schema import SkipJsonSchema

from ..defaults import LONG_DURATION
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
from ..schemas import IsoDate, Task, TaskSeries
from ..timeparse import (
    WEEKDAY_LONG,
    short_label,
)
from .base import (
    DURATION_DESC,
    MAX_DURATION,
    NEW_LABEL_DESC,
    REMIND_DESC,
    REMIND_EDIT_DESC,
    SERIES_DEFAULT_WEEKS,
    START_DESC,
    Clock,
    Ctx,
    Duration,
    RemindArg,
    RemindEditArg,
    in_ranges,
    norm,
    short_date,
    tool_error,
    valid_date,
)
from .common import (
    FLAG_KEYS,
    breaks_rule,
    busy_events,
    calendar_busy,
    earliest_today,
    follows_template,
    label_args,
    moved_ids,
    new_label_text,
    new_op,
    new_until,
    off_hours,
    op_reply,
    op_rule,
    slot_review,
    update_occurs,
)


class AddSeriesArgs(BaseModel):
    """Đề xuất một chuỗi lịch lặp (cùng giờ) từ first_date đến until: hoạt động có tên, có giờ, lặp lại và hiện trên lịch
    (lịch dạy, lịch học, đi làm, tập luyện, họp định kỳ…). Hằng tuần: một hay nhiều thứ; hằng ngày = cả 7 thứ. Trùng giờ
    không chặn: đề xuất liệt kê các buổi trùng (conflicts). Người dùng sẽ duyệt."""

    title: str = Field(min_length=1, max_length=120, description="tên các buổi trong chuỗi")
    first_date: IsoDate | None = Field(
        None,
        description=("ngày bắt đầu, YYYY-MM-DD, chỉ khi người dùng nói (bắt buộc với monthly); bỏ trống thì mã lấy buổi kế tiếp còn tới"),
    )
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
    duration: Duration | None = Field(
        None, description=f"{DURATION_DESC} mỗi buổi; người dùng không nói giờ kết thúc thì ước lượng theo loại hoạt động và nói ra"
    )
    label_id: str | None = Field(None, description="id nhãn; bỏ trống thì là Cá nhân")
    new_label: str | SkipJsonSchema[None] = Field(None, description=NEW_LABEL_DESC)
    skip_conflicts: bool = Field(False, description="true CHỈ khi người dùng muốn bỏ qua các buổi trùng giờ việc khác")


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


def describe_repeat(weekdays: list[int], every_weeks: int = 1, month_day: int | None = None) -> str:
    return rule_text(weekdays, every_weeks, month_day, list(WEEKDAY_LONG))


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
        return tool_error("TOOL_REJECTED", "Phiên bản ứng dụng này chưa hỗ trợ duyệt chuỗi lịch. Hãy tải lại Nhịp.", retry=False)
    if err := repeat_support_error(ctx, args):
        return tool_error("INVALID_ARGUMENT", err)
    first = date.fromisoformat(args["first_date"])
    end = date.fromisoformat(args["until"]) if args.get("until") else date.max
    weekdays, every, month_day = op_rule(args)
    if first < ctx.today or end < first or any(d not in range(7) for d in weekdays):
        return tool_error("INVALID_ARGUMENT", "Kiểm tra lại ngày bắt đầu, ngày kết thúc và các thứ đã chọn.")
    if args["start"] < GRID_START or args["start"] + args["duration"] > GRID_END or args["start"] % TIME_STEP:
        grid = f"{fmt_clock(GRID_START)}–24:00"
        return tool_error(
            "INVALID_ARGUMENT", f"Giờ mỗi buổi phải nằm trong lưới Lịch {grid} và chia hết cho {TIME_STEP} phút. Nói rõ với người dùng."
        )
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
        return tool_error("INVALID_ARGUMENT", "Có quá nhiều buổi cần kiểm tra trùng giờ. Hãy chia chuỗi thành khoảng ngắn hơn.")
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
            return tool_error("INVALID_ARGUMENT", f"Buổi {iso}: {hard}")
        conflicts += [{"date": iso, **c} for c in clash]
        if over:
            over_dates.append(iso)
        if ctx.reviewed_slots is not None and not (clash and args.get("skip_conflicts")):
            ctx.reviewed_slots.add((iso, args["start"], args["duration"]))
        rule = rule or breaks_rule(ctx, iso, args["start"], args["duration"], args.get("label_id") or args.get("source_label_id"))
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
        return tool_error("INVALID_ARGUMENT", "Không có buổi nào trong khoảng ngày đã chọn.")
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
    remind = remind_text(args.get("remind_before"))
    preview = (
        f"{action} · {args['title']} · {describe_repeat(weekdays, every, month_day)}, {times}{ending}{remind}{new_label_text(args)}. "
        f"Các buổi đầu: {', '.join(upcoming)}.{tail}"
    )
    op = new_op(ctx, kind or ("move_series" if source else "add_series"), args, preview, "medium" if rule or conflicts else "low")
    flags: dict[str, Any] = {}
    if conflicts:
        flags["conflicts"] = _conflict_groups(conflicts)
    for k in ("over_capacity", "off_hours", "long_duration"):
        if k in args:
            flags[k] = args[k]
    out = op_reply(op, None, rule, flags)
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
        ):
            return tool_error(
                "DUPLICATE", f"Đã có đề xuất chuỗi “{dup.args['title']}” trong lượt này ({dup.id}); không đề xuất lại lần hai."
            )
    if a.end is not None:
        if a.end <= a.start:
            return tool_error("INVALID_ARGUMENT", "Giờ kết thúc phải sau giờ bắt đầu trong cùng ngày (Lịch chỉ tới 24:00).")
        if a.duration is not None and a.duration != a.end - a.start:
            return tool_error("INVALID_ARGUMENT", "duration không khớp với start–end; chỉ truyền một trong hai.")
        args["duration"] = a.end - a.start
    elif a.duration is None:
        return tool_error("INVALID_ARGUMENT", "Cần end (giờ kết thúc) hoặc duration (phút).")
    if not 5 <= args["duration"] <= MAX_DURATION:
        return tool_error("INVALID_ARGUMENT", f"Thời lượng mỗi buổi từ 5 đến {MAX_DURATION} phút.")
    if not args["skip_conflicts"]:
        args.pop("skip_conflicts")
    defaulted = a.until is None
    if defaulted:
        args["until"] = default_series_until(args["first_date"], args.get("every_weeks", 1), a.monthly)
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
    if not selected or selected.status != "scheduled" or not selected.repeat_on or a.task_id in moved_ids(ctx):
        return tool_error("INVALID_ARGUMENT", "Chọn một buổi đang xếp lịch trong chuỗi bằng get_tasks.")
    source = next((s for s in ctx.snap.task_series if s.id == selected.repeat_series_id), None)
    if not source:
        return tool_error("TOOL_REJECTED", "Chuỗi không còn trong lịch.", retry=False)
    if _series_pending(ctx, source.id):
        return tool_error("DUPLICATE", SERIES_ONCE)
    _, every, month_day = series_rule(source)
    new_day = date.fromisoformat(a.date)
    if month_day and month_index(new_day) < month_index(date.fromisoformat(selected.repeat_on)):
        return tool_error(
            "INVALID_ARGUMENT", "Chuỗi hằng tháng không dời lùi sang tháng trước được (tháng đó đã có buổi). Hãy dời riêng buổi này."
        )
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


def propose_reschedule_series(ctx: Ctx, a: RescheduleSeriesArgs) -> dict[str, Any]:
    if not ctx.snap.supports_series:
        return tool_error("TOOL_REJECTED", "Phiên bản ứng dụng này chưa hỗ trợ duyệt chuỗi lịch. Hãy tải lại Nhịp.", retry=False)
    source = next((s for s in ctx.snap.task_series if s.id == a.series_id), None)
    if not source:
        return tool_error("NOT_FOUND", f"Không có chuỗi id {a.series_id}. Dùng get_tasks (mục series) để tìm id chuỗi.")
    if _series_pending(ctx, source.id):
        return tool_error("DUPLICATE", SERIES_ONCE)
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
        return tool_error("DUPLICATE", "Lịch mới giống hệt lịch cũ: cần đổi các thứ, giờ bắt đầu hoặc nhắc riêng.")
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
    old_rule = describe_repeat(old_days, every, month_day)
    before = f"{old_rule}, {fmt_clock(source.start)}" if source.start is not None else old_rule
    out = _review_series(trial, args, kind="reschedule_series", action=f"Đổi lịch chuỗi từ {frm} (trước: {before})")
    ctx.last_draft_number = trial.last_draft_number  # mã đề xuất kế tiếp không trùng mã vừa cấp
    return out


class UpdateSeriesArgs(BaseModel):
    """Sửa CẢ một chuỗi lặp từ from_date trở đi: tên, thời lượng, nhãn, ngày kết thúc, nhắc; hoặc stop=true để dừng lặp (chuỗi
    chưa có buổi nào đã qua thì bị xóa hẳn). Buổi trước from_date và buổi đã sửa riêng giữ nguyên. Hoặc skip_dates để nghỉ mọi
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
    """Buổi kéo dài (thời lượng mới) trùng giờ việc khác: (chỗ trùng, danh sách chưa đủ mọi buổi, điều đã nhớ bị trái)."""
    assert s.start is not None
    dur, frm = args["duration"], date.fromisoformat(args["from_date"])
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
            for e in busy_events(ctx, iso, own) + calendar_busy(ctx, iso)
            if overlaps(e.start, e.duration, s.start, dur)
        ]
        if ctx.reviewed_slots is not None:
            ctx.reviewed_slots.add((iso, s.start, dur))
        rule = rule or breaks_rule(ctx, iso, s.start, dur, args.get("label_id") or s.label_id)
    return out, bool(out) and (len(out) > MAX_LISTED_CONFLICTS or last < end), rule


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
            f"Chuỗi “{source.title}” ({describe_repeat(days, every, month_day)}, từ {short_date(source.first_date)}{end}) "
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


def propose_update_series(ctx: Ctx, a: UpdateSeriesArgs) -> dict[str, Any]:
    if not ctx.snap.supports_series_update:
        return tool_error(
            "TOOL_REJECTED", "Phiên bản ứng dụng này chưa hỗ trợ sửa hay dừng cả chuỗi. Hãy nhờ người dùng tải lại Nhịp.", retry=False
        )
    source = ctx.series(a.series_id)
    if not source:
        return tool_error("NOT_FOUND", f"Không có chuỗi id {a.series_id}. Dùng get_tasks(series_only=true) để tìm id chuỗi.")
    if _series_pending(ctx, source.id):
        return tool_error("DUPLICATE", SERIES_ONCE)
    if a.skip_dates is not None:
        return _propose_skip(ctx, a, source)
    frm = a.from_date or ctx.snap.today
    if frm < ctx.snap.today:
        return tool_error("INVALID_ARGUMENT", "Không sửa chuỗi từ một ngày đã qua.")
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
        return tool_error("TOOL_REJECTED", f"Chuỗi đã kết thúc ngày {source.until}, không còn buổi nào để sửa.", retry=False)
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
            return tool_error("INVALID_ARGUMENT", "Tên chuỗi không được để trống.")
        if title != source.title:
            args["title"] = title
            parts.append(f"tên “{title}”")
        if a.duration is not None and a.duration != source.duration:
            if source.start is not None and source.start + a.duration > GRID_END:
                return tool_error(
                    "INVALID_ARGUMENT",
                    "Lịch chỉ hiển thị tới 24:00: thời lượng mới làm các buổi kết thúc sau nửa đêm. Nói rõ với người dùng.",
                )
            args["duration"] = a.duration
            parts.append(f"{source.duration}′ → {a.duration}′")
        if a.label_id is not None and a.label_id != source.label_id:
            if not any(lb.id == a.label_id for lb in ctx.snap.labels):
                return tool_error("NOT_FOUND", f"Không có nhãn id {a.label_id}.")
            args["label_id"] = a.label_id
            parts.append(f"nhãn {ctx.label_name(a.label_id)}")
        if a.until == "" and source.until:
            args["until"] = ""
            parts.append("bỏ ngày kết thúc")
        elif a.until:
            if not valid_date(a.until):
                return tool_error("INVALID_ARGUMENT", "until phải là ngày YYYY-MM-DD, hoặc '' để bỏ ngày kết thúc.")
            if a.until < frm:
                return tool_error("INVALID_ARGUMENT", f"Ngày kết thúc phải từ {frm} trở đi.")
            if a.until != source.until:
                args["until"] = a.until
                parts.append(f"đến {short_date(a.until)}")
        if a.remind_before is not None:
            if not ctx.snap.supports_remind_before:
                return tool_error(
                    "TOOL_REJECTED", "Phiên bản ứng dụng này chưa hỗ trợ nhắc riêng. Hãy nhờ người dùng tải lại Nhịp.", retry=False
                )
            if (None if a.remind_before == -1 else a.remind_before) != source.remind_before:
                args["remind_before"] = a.remind_before
                parts.append(remind_text(a.remind_before).removeprefix(" · "))
        if not parts:
            return tool_error("DUPLICATE", "Chưa có thay đổi nào so với chuỗi hiện tại.")
    args |= _series_source(source)
    if a.stop:
        preview = f"Dừng lặp “{source.title}” từ {short_date(frm)}" if _has_past(source, frm) else f"Xóa chuỗi “{source.title}”"
    else:
        preview = f"Cả chuỗi “{source.title}” từ {short_date(frm)}: " + ", ".join(parts)
    flags: dict[str, Any] = {}
    if a.stop:
        days, every, month_day = series_rule(source)
        args["repeat_summary"] = describe_repeat(days, every, month_day)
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
            preview += f" · buổi đầu bị bỏ: {short_date(min(candidates))}"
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
    op = new_op(ctx, "update_series", args, preview, "medium" if a.stop or rule or flags.get("conflicts") else "low")
    return op_reply(op, None, rule, flags)
