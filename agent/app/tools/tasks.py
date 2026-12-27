"""Công cụ đề xuất cho từng việc: xếp, dời, thêm, đánh dấu xong, sửa."""

from __future__ import annotations

from datetime import date, timedelta
from typing import Any, Literal

from pydantic import BaseModel, Field
from pydantic.json_schema import SkipJsonSchema

from .. import memory
from ..defaults import HARD_DAY_CAP, LONG_DURATION
from ..scheduling import GRID_END, fmt_clock, overlaps
from ..schemas import IsoDate, Op, Task
from ..timeparse import Period, short_label
from .base import (
    DURATION_DESC,
    ESTIMATE_DESC,
    MAX_DURATION,
    MAX_LIST,
    NEW_LABEL_DESC,
    REMIND_DESC,
    REMIND_EDIT_DESC,
    START_DESC,
    TASK_ID_DESC,
    USER_SPECIFIED_DESC,
    Clock,
    Ctx,
    Duration,
    Reason,
    RemindArg,
    RemindEditArg,
    is_int,
    rejected,
    tool_error,
    unchanged,
    valid_date,
)
from .common import (
    MIN_ESTIMATE,
    PLACE_EDITS,
    after_due_suffix,
    breaks_rule,
    busy_events,
    candidate_row,
    day_label,
    day_load,
    edited_task,
    existing_candidates,
    extra_busy,
    fit_estimate,
    label_args,
    moved_ids,
    new_label_text,
    new_op,
    op_reply,
    past_deadline,
    place_changes,
    slot_flags,
)
from .read import similar_tasks
from .selection import peer_args, task_detail
from .series import remind_text, repeat_support_error


class ProposeScheduleArgs(BaseModel):
    """Đề xuất xếp hoặc dời một việc CÓ SẴN sang ngày giờ người dùng nói: việc chưa có giờ thì xếp, việc đã có giờ thì dời;
    buổi lặp thì chỉ dời riêng buổi đó. Đổi cả độ dài thì truyền end hoặc duration ngay ở đây; hạn, nhãn, tên, gấp, nhắc đổi kèm
    thì gọi thêm propose_update_task (mã gộp thành một đề xuất). Trợ lý tự chọn giờ thì dùng propose_week_plan. Người dùng sẽ duyệt."""

    task_id: str = Field(description=TASK_ID_DESC)
    date: IsoDate = Field(description="YYYY-MM-DD")
    start: Clock = Field(description=START_DESC)
    end: Clock | None = Field(None, description="giờ kết thúc mới 'HH:MM' khi người dùng nói khoảng giờ (mã tự tính độ dài)")
    duration: Duration | None = Field(None, description="số phút mới, chỉ khi người dùng đổi độ dài; bỏ trống = giữ như cũ")
    task_period: Period | None = Field(None, description="Buổi bắt buộc của riêng việc này; bỏ trống nếu chỉ là sở thích")
    user_specified: bool = Field(False, description=USER_SPECIFIED_DESC)


class ProposeAddTaskArgs(BaseModel):
    """Thêm việc MỚI. date+start đặt lên lịch; chỉ date là thuộc ngày đó nhưng chưa có giờ; thiếu cả hai vào Hộp việc."""

    title: str = Field(min_length=1, max_length=120, description="tên việc ngắn gọn, giữ đúng dấu tiếng Việt")
    duration: Duration | None = Field(None, description=DURATION_DESC + ", chỉ khi người dùng nói độ dài")
    estimate: Duration | None = Field(None, description=ESTIMATE_DESC)
    label_id: str | None = Field(None, description="id nhãn; bỏ trống thì là Cá nhân")
    new_label: str | SkipJsonSchema[None] = Field(None, description=NEW_LABEL_DESC)
    date: IsoDate | None = Field(None, description="ngày làm việc, YYYY-MM-DD")
    start: Clock | None = Field(None, description=START_DESC + "; cần có date")
    end: Clock | None = Field(None, description="giờ kết thúc 'HH:MM' khi người dùng nói khoảng giờ (mã tự tính thời lượng)")
    due: IsoDate | None = Field(None, description="hạn chót YYYY-MM-DD")
    remind_before: RemindArg = Field(None, description=REMIND_DESC)
    task_period: Period | None = Field(None, description="Buổi bắt buộc của riêng việc này; bỏ trống nếu chỉ là sở thích")
    user_specified: bool = Field(False, description=USER_SPECIFIED_DESC)
    duplicate_ok: bool = Field(
        False, description="true khi đã xem candidates và người dùng thật sự muốn thêm việc mới dù có việc trùng tên"
    )


class ProposeCompleteArgs(BaseModel):
    """Đề xuất đánh dấu một việc là đã xong. Người dùng sẽ duyệt."""

    task_id: str = Field(description=TASK_ID_DESC)


class ProposeUpdateTaskArgs(BaseModel):
    """Sửa việc CÓ SẴN (thời lượng, hạn chót, nhãn, độ gấp, tên, Để sau / Hộp việc). Việc vừa được xếp hay dời trong lượt thì
    phần sửa gộp vào đề xuất đó, kiểm lại giờ theo độ dài và hạn mới.
    clear_time bỏ giờ; discard xóa một việc hay bỏ một buổi chỉ khi người dùng yêu cầu rõ. Xóa nhiều việc được gọi tên: gọi một
    lần cho mỗi việc."""

    task_id: str = Field(description=TASK_ID_DESC)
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


# ------------------------------------------------------------------ công cụ đề xuất


def _other_reading(ctx: Ctx, day: str | None) -> dict[str, str]:
    """Hôm nay Chủ nhật, việc đặt vào thứ 2–7 tuần tới: ngày kia mà câu "thứ X tuần sau" có thể muốn nói, để mô hình nêu cho người dùng."""
    gap = (date.fromisoformat(day) - ctx.today).days if day else 0
    if ctx.today.weekday() != 6 or not 1 <= gap <= 6:
        return {}
    other = short_label(date.fromisoformat(day or "") + timedelta(days=7))
    return {
        "date_note": f"Câu người dùng có 'tuần sau' hay 'tuần tới' thì viết thêm trong câu trả lời: nếu ý bạn là {other} thì nhắn mình đổi."
    }


def _slot_args(flags: dict[str, Any], user_specified: bool) -> dict[str, Any]:
    """Cờ giờ (trùng, quá tải, ngoài khung, dài) và dấu người dùng chỉ định, gắn vào args để guard và app đọc lại."""
    return ({"user_specified": True} if user_specified else {}) | flags


def span_minutes(start: int | None, end: int | None, duration: int | None) -> tuple[int | None, str | None]:
    """(độ dài người dùng nói, lỗi) từ giờ kết thúc và / hoặc số phút; cả hai trống thì (None, None)."""
    if end is None:
        return duration, None
    if start is None:
        return None, "Có giờ kết thúc thì cần giờ bắt đầu."
    if end <= start:
        return None, "Giờ kết thúc phải sau giờ bắt đầu trong cùng ngày (Lịch chỉ tới 24:00)."
    if duration is not None and duration != end - start:
        return None, "duration không khớp với start–end; chỉ truyền một trong hai."
    if end - start < 5:
        return None, f"Thời lượng từ 5 đến {MAX_DURATION} phút."
    return end - start, None


def mergeable_draft(op: Op) -> bool:
    """Bản nháp gộp được với một thay đổi khác trên cùng việc: xếp, dời, hay chỉ sửa trường. Chuyển Để sau / Hộp việc, bỏ giờ,
    xóa và đánh dấu xong thì trái với xếp giờ, không gộp."""
    if op.type == "update_task":
        return not any(op.args.get(k) for k in ("status", "clear_time", "discard"))
    return op.type in ("schedule", "move")


def draft_clash(ctx: Ctx, task_id: str) -> Reason:
    """Việc đã có bản nháp mà thay đổi vừa gọi không gộp vào được."""
    op = next((o for o in ctx.ops if o.args.get("task_id") == task_id), None)
    which = f" ({op.id}: {op.preview})" if op else ""
    return Reason(
        f"Đã có đề xuất cho việc này trong lượt này{which}, không gộp được với thay đổi vừa gọi. Phần vừa gọi CHƯA được tạo: nói rõ "
        "với người dùng và mời họ nhắn lại sau khi duyệt. Họ đổi ý thì withdraw_pending bản nháp đó rồi gọi lại.",
        "DUPLICATE",
    )


def place_changes_error(ctx: Ctx, changes: dict[str, Any]) -> str | None:
    """Phần sửa đi kèm một đề xuất xếp hay dời có dùng được không; dùng chung cho công cụ và guard."""
    if not changes:
        return None
    if not ctx.snap.supports_place_edits:
        return Reason(
            "Bản Nhịp người dùng đang mở chưa nhận vừa xếp giờ vừa sửa việc trong một đề xuất. Chỉ đề xuất phần ngày giờ (giữ độ dài "
            "cũ), nói rõ phần sửa CHƯA làm và nhờ người dùng tải lại Nhịp rồi nhắn tiếp.",
            "TOOL_REJECTED",
        )
    if set(changes) - {"duration", *PLACE_EDITS}:
        return "Phần sửa đi kèm không hợp lệ."
    return _edit_error(ctx, changes)


def is_timed(t: Task) -> bool:
    return t.status == "scheduled" and t.start is not None


def place_args(ctx: Ctx, t: Task, day: str, start: int, changes: dict[str, Any]) -> dict[str, Any]:
    """Tham số của một đề xuất xếp hay dời: chỗ mới, điều kiện tiên quyết để app nhận ra việc đã đổi từ lúc Trợ lý đọc (thẻ cũ
    duyệt muộn), và phần sửa đi kèm. `duration` và `title` là của việc lúc đọc; độ dài mới ở `set_duration`, trường khác ở `edits`."""
    args = {"task_id": t.id, "title": t.title, "date": day, "start": start, "duration": t.duration}
    if is_timed(t):
        args |= {"original_date": t.date, "original_start": t.start}
    elif t.date:
        args["original_date"] = t.date  # chỉ để hiển thị: thẻ ghi ngày việc đang nằm (có ngày, chưa có giờ)
    if t.repeat_series_id and t.repeat_on:
        # app cần hai trường này để tạo bản ghi riêng cho buổi lặp trước khi dời
        args |= {"source_series_id": t.repeat_series_id, "source_date": t.repeat_on}
    if "duration" in changes:
        args["set_duration"] = changes["duration"]
    if edits := {k: changes[k] for k in PLACE_EDITS if k in changes}:
        args |= {"edits": edits, "edit_note": edit_note(ctx, edits)}  # edit_note: app hiện nguyên trên dòng thẻ
        args["original"] = {k: v for k, v in _original(ctx, t).items() if k in edits or (k == "due_time" and "due" in edits)}
    return args


def edit_note(ctx: Ctx, changes: dict[str, Any]) -> str:
    """Các trường sửa đi kèm chỗ mới, bằng chữ; độ dài đã thấy ở khoảng giờ."""
    return ", ".join(change_parts(ctx, {k: v for k, v in changes.items() if k != "duration"}))


def place_name(ctx: Ctx, t: Task, changes: dict[str, Any], peer_ids: list[str] | None) -> str:
    """Tên việc trên thẻ kèm các trường sửa (trừ độ dài, đã thấy ở khoảng giờ). Đặt TRƯỚC ngày giờ: app thay phần sau
    "sang" / "vào" khi người dùng sửa giờ ngay trên thẻ."""
    return f"“{t.title}”{task_detail(ctx, t, peer_ids)}" + (f" ({note})" if (note := edit_note(ctx, changes)) else "")


SHORTENED_NOTE = (
    "Độ dài ước lượng đã được rút ngắn để không lấn sang việc kế tiếp; xem preview để nói đúng giờ. Không phải trùng giờ, không cần hỏi."
)


def _add_preview(ctx: Ctx, a: dict[str, Any]) -> str:
    if a["date"] and a["start"] is not None:
        where = f"{day_label(a['date'], ctx.today)} {fmt_clock(a['start'])}–{fmt_clock(a['start'] + a['duration'])}"
    elif a["date"]:
        # app đặt việc có ngày mà chưa có giờ là "scheduled" không có start (agentOps.ts): nằm trong ngày đó, không vào Hộp việc
        where = f"{day_label(a['date'], ctx.today)}, chưa có giờ"
    else:
        where = "Hộp việc"
    due = f", hạn {a['due']}" if a["due"] else ""
    remind = remind_text(a.get("remind_before")) if a["start"] is not None else ""
    return f"Thêm “{a['title']}” ({a['duration']} phút) vào {where}{due}{remind}{new_label_text(a)}"


def shorten_estimates(ctx: Ctx, day: str, start: int) -> list[Op]:
    """Người dùng nói rõ một việc bắt đầu lúc `start`: việc mới đứng trước nó trong lượt mà độ dài chỉ là ước lượng thì kết thúc ở
    đó ("14h làm A, 15h làm B" → A 14:00–15:00). Trả các bản nháp vừa rút ngắn."""
    changed = []
    for i, op in enumerate(ctx.ops):
        a = op.args
        if op.type != "add_task" or not a.get("estimated") or a.get("date") != day or a.get("start") is None:
            continue
        room = start - a["start"]
        if MIN_ESTIMATE <= room < a["duration"]:
            args = {k: v for k, v in a.items() if k != "long_duration" or room > LONG_DURATION} | {"duration": room}
            ctx.ops[i] = op.model_copy(update={"args": args, "preview": _add_preview(ctx, args)})
            changed.append(ctx.ops[i])
    return changed


def _shortened_reply(shortened: list[Op], own: bool = False) -> dict[str, Any]:
    if not shortened and not own:
        return {}
    out: dict[str, Any] = {"estimate_note": SHORTENED_NOTE}
    return out | ({"shortened_drafts": [{"op_id": o.id, "preview": o.preview} for o in shortened]} if shortened else {})


def place_task(
    ctx: Ctx,
    t: Task,
    day: str,
    start: int,
    changes: dict[str, Any],
    *,
    user_specified: bool = False,
    task_period: Period | None = None,
    dense_ok: bool = False,
    group: bool | None = None,
) -> dict[str, Any]:
    """Một đề xuất cho mọi thay đổi trên việc: chỗ mới và các trường sửa. Trùng giờ, tải ngày, hạn và luật đã nhớ đều kiểm trên
    việc SAU khi sửa."""
    if err := place_changes_error(ctx, changes):
        return rejected(err)
    after = edited_task(t, changes)
    drafts = list(ctx.ops)
    shortened = shorten_estimates(ctx, day, start) if user_specified else []
    err, flags = slot_flags(ctx, day, start, after.duration, t.id, user_specified, task_period, dense_ok)
    if err:
        ctx.ops[:] = drafts
        return rejected(err)
    late = after_due_suffix(after, day, start)  # sau hạn chót: đề xuất mang cờ after_due, thẻ để trống ô chọn
    broke = breaks_rule(ctx, day, start, after.duration, after.label_id)
    peer = peer_args(ctx, t, group is True)
    args = (
        place_args(ctx, t, day, start, changes)
        | ({"after_due": after.due} if late else {})
        | ({"breaks_rule": broke} if broke else {})
        | _slot_args(flags, user_specified)
        | peer
        | ({"group": group} if group is not None else {})
        | ({"dense_ok": True} if dense_ok else {})
    )
    name = place_name(ctx, t, changes, peer.get("peer_ids"))
    when = f"{day_label(day, ctx.today)} {fmt_clock(start)}"
    end = f"–{fmt_clock(start + after.duration)}"
    length = f" ({after.duration} phút)" if "duration" in changes else ""
    if is_timed(t):
        op = new_op(ctx, "move", args, f"Dời {name} sang {when}{end if length else ''}{length}{late}", "medium")
    else:
        risk = "medium" if late or broke or flags.get("conflicts") else "low"
        op = new_op(ctx, "schedule", args, f"Xếp {name} vào {when}{end}{length}{late}", risk)
    return op_reply(op, after.due if late else None, broke, flags) | _shortened_reply(shortened) | _other_reading(ctx, day)


def propose_schedule(ctx: Ctx, a: ProposeScheduleArgs) -> dict[str, Any]:
    """Xếp việc chưa có giờ, hoặc dời việc đã có giờ sang ngày giờ khác, kèm đổi độ dài nếu người dùng nói."""
    t = ctx.task(a.task_id)
    if not t:
        return tool_error("NOT_FOUND", ctx.missing_task(a.task_id))
    if t.status == "done":
        return tool_error("TOOL_REJECTED", "Việc đã xong, không xếp lại.", retry=False)
    if a.task_id in moved_ids(ctx):
        return rejected(draft_clash(ctx, t.id))
    duration, err = span_minutes(a.start, a.end, a.duration)
    if err:
        return tool_error("INVALID_ARGUMENT", err)
    # phần sửa đã soạn trước đó cho việc này trong lượt đi cùng vào đề xuất mới
    changes = real_changes(t, draft_changes(ctx.earlier) | ({"duration": duration} if duration is not None else {}))
    if is_timed(t) and (t.date, t.start) == (a.date, a.start):
        if not changes:
            return unchanged("Việc đã ở đúng ngày giờ này rồi, độ dài cũng như cũ.")
        return _update_task(ctx, t, changes)  # chỗ cũ, chỉ đổi độ dài hay trường khác: là sửa việc, không phải dời
    return place_task(ctx, t, a.date, a.start, changes, user_specified=a.user_specified, task_period=a.task_period)


# Không chặn: bản nháp vẫn còn, mô hình đọc câu người dùng rồi tự quyết việc nào được nói tới.
SIMILAR_NOTE = (
    "Đã có việc tên gần giống; so nghĩa hai việc. CÙNG một việc chỉ gọi khác tên hay gọi tắt, và họ không nói thêm việc mới: "
    "withdraw_pending {op} rồi propose_schedule với id của nó, giữ thời lượng của nó trừ khi họ nói khác. Hai việc KHÁC nhau "
    "(chuẩn bị, hẹn hay mua đồ cho một việc khác với chính việc đó) hoặc không chắc: giữ nguyên bản nháp, không hỏi, "
    "nhắc một câu rằng đang có việc gần giống, kèm tên."
)


def propose_add_task(ctx: Ctx, a: ProposeAddTaskArgs) -> dict[str, Any]:
    """Đề xuất thêm việc mới. Trùng hệt tên việc đã có thì trả ứng viên để mô hình chọn, không tự gộp."""
    title = " ".join(a.title.split())
    if not title:
        return tool_error("INVALID_ARGUMENT", "Tên việc không được để trống.")
    # Chống tạo bản sao của việc đã có: chỉ khi trùng hệt tên (kiểm cấu trúc). Tên gần giống thì mô hình tự đối chiếu
    # qua get_tasks, mã không đoán. Một việc khớp: mô hình đổi sang propose_schedule với id đó. Nhiều việc: hỏi.
    if not a.duplicate_ok and (matches := existing_candidates(ctx, title)):
        candidates = [candidate_row(ctx, task) for task in matches[:MAX_LIST]]
        if len(matches) > 1:
            return tool_error(
                "NEED_CONFIRMATION",
                "Nhiều việc có tên phù hợp. Hỏi người dùng phân biệt theo tên, nhãn hoặc lịch trước khi xếp.",
                count=len(matches),
                candidates=candidates,
            )
        same = matches[0]
        return tool_error(
            "DUPLICATE",
            f"Có việc phù hợp “{same.title}” (id {same.id}). Nếu đang xếp việc đó, giữ thời lượng hiện có và dùng "
            "propose_schedule. Chỉ dùng duplicate_ok=true khi người dùng muốn tạo việc khác.",
            retry=True,
            existing=candidates[0],
        )
    label, err = label_args(ctx, a.label_id, a.new_label)
    if err:
        return tool_error("INVALID_ARGUMENT", err)
    if a.start is not None and a.date is None:
        return tool_error("INVALID_ARGUMENT", "Có giờ thì phải có ngày.")
    if err := repeat_support_error(ctx, {"remind_before": a.remind_before}):
        return tool_error("INVALID_ARGUMENT", err)
    span, err = span_minutes(a.start, a.end, a.duration)
    if err:
        return tool_error("INVALID_ARGUMENT", err)
    duration = guess = span or a.estimate or 30
    if a.date and date.fromisoformat(a.date) < ctx.today:
        return tool_error("INVALID_ARGUMENT", "Không thêm việc vào ngày đã qua.")
    flags: dict[str, Any] = {}
    drafts, shortened = list(ctx.ops), []
    if a.date and a.start is not None:
        if a.user_specified:
            shortened = shorten_estimates(ctx, a.date, a.start)
            if span is None:
                duration = fit_estimate(busy_events(ctx, a.date) + extra_busy(ctx, a.date), a.start, guess)
        err, flags = slot_flags(ctx, a.date, a.start, duration, None, a.user_specified, a.task_period, title=title)
        if err:
            ctx.ops[:] = drafts
            return rejected(err)
    if duration > LONG_DURATION:
        flags["long_duration"] = duration
    args = {"title": title, "duration": duration, **label, "date": a.date, "start": a.start, "due": a.due}
    if span is None:
        args["estimated"] = True  # độ dài do Trợ lý đoán: việc sau người dùng nói rõ giờ thì được rút ngắn (shorten_estimates)
    if a.remind_before is not None:
        args["remind_before"] = a.remind_before
    if a.duplicate_ok:
        args["duplicate_ok"] = True
    late = bool(a.due and a.date and a.date > a.due)
    if late:
        args["after_due"] = a.due  # giao diện để trống ô chọn, như xếp hay dời việc sau hạn
    broke = breaks_rule(ctx, a.date, a.start, duration, args.get("label_id")) if a.date and a.start is not None else ""
    if a.date and a.start is None and (off := memory.day_off(ctx.memories, a.date, args.get("label_id"))):
        broke = off.text  # thêm việc vào ngày nghỉ đã nhớ, dù chưa có giờ
    if broke:
        args["breaks_rule"] = broke
    args |= _slot_args(flags, a.user_specified and a.start is not None)
    op = new_op(
        ctx,
        "add_task",
        args,
        _add_preview(ctx, args),
        "medium" if late or broke or flags.get("conflicts") else "low",
    )
    reply = op_reply(op, a.due if late else None, broke, flags)
    reply |= _shortened_reply(shortened, duration < guess) | _other_reading(ctx, a.date)
    if not a.duplicate_ok and (near := similar_tasks(ctx, title)):
        reply |= {"similar_existing": [candidate_row(ctx, t) for t in near], "similar_note": SIMILAR_NOTE.format(op=op.id)}
    return reply


def propose_complete(ctx: Ctx, a: ProposeCompleteArgs) -> dict[str, Any]:
    t = ctx.task(a.task_id)
    if not t:
        return tool_error("NOT_FOUND", ctx.missing_task(a.task_id))
    if t.status == "done":
        return unchanged("Việc đã xong rồi.")
    if a.task_id in moved_ids(ctx):
        return rejected(draft_clash(ctx, t.id))
    peer = peer_args(ctx, t)
    # ngày giờ gốc: app từ chối nếu việc đã dời từ lúc Trợ lý đọc
    args = {"task_id": t.id, "title": t.title, "original_date": t.date, "original_start": t.start} | peer
    preview = f"Đánh dấu xong “{t.title}”{task_detail(ctx, t, peer.get('peer_ids'))}"
    op = new_op(ctx, "complete", args, preview, "medium" if peer.get("peer_ids") else "low")
    return {"ok": True, "op_id": op.id, "preview": op.preview}


def _removal_error(ctx: Ctx, a: dict[str, Any], t: Task) -> str | None:
    """Bỏ giờ, xóa việc hay bỏ một buổi: phải là thao tác riêng, đúng loại việc."""
    if not ctx.snap.supports_task_removal_actions:
        return "Bản Nhịp này chưa hỗ trợ thao tác. Hãy cập nhật ứng dụng."
    action = a.get("discard")
    # bỏ giờ đi cùng sửa hạn, nhãn, độ dài… được khi app nhận; xóa thì không còn gì để sửa
    alone = ("status",) if not action and ctx.snap.supports_place_edits else ("status", "duration", *PLACE_EDITS)
    if any(a.get(k) is not None for k in alone):
        return Reason(
            "Bỏ giờ, bỏ buổi hay xóa không gộp được với thay đổi khác trong một đề xuất. Gọi lại chỉ với thao tác này, nói rõ phần còn "
            "lại CHƯA làm và mời người dùng nhắn tiếp sau khi duyệt.",
            "INVALID_ARGUMENT",
        )
    if not action:
        return None
    # app cũ chỉ áp được một lần xóa mỗi lượt duyệt
    other = next((op for op in ctx.ops if op.type == "update_task" and op.args.get("discard")), None)
    if other and not ctx.snap.supports_multi_discard:
        return Reason(
            f"Bản Nhịp này mỗi thẻ chỉ xóa được một việc hoặc bỏ một buổi lặp, thẻ này đã có {other.id} ({other.preview}). "
            f"“{t.title}” CHƯA được xóa: nói rõ với người dùng và mời họ nhắn tiếp sau khi duyệt thẻ này; đừng gọi lại trong lượt này.",
            "DUPLICATE",
        )
    if a.get("clear_time") or action not in ("task", "occurrence"):
        return "Chọn đúng một thao tác."
    if action == "task" and t.repeat_series_id:
        return "Việc thuộc chuỗi lặp. Chọn một buổi cụ thể để bỏ qua."
    if action == "occurrence" and not (t.repeat_series_id and t.repeat_on and ctx.series(t.repeat_series_id)):
        return "Không tìm thấy buổi thuộc chuỗi lặp đang hoạt động."
    return None


def _edit_error(ctx: Ctx, a: dict[str, Any]) -> str | None:
    """Giá trị mới của từng trường có hợp lệ không."""
    title, dur, due, label_id = a.get("title"), a.get("duration"), a.get("due"), a.get("label_id")
    if title is not None and not isinstance(title, str):
        return "Tên việc không hợp lệ."
    if title is not None and not 1 <= len(" ".join(title.split())) <= 120:
        return "Tên việc phải từ 1 đến 120 ký tự."
    if dur is not None and not (is_int(dur) and 5 <= dur <= MAX_DURATION):
        return f"Thời lượng phải là số nguyên từ 5 đến {MAX_DURATION} phút."
    if due is not None and not isinstance(due, str):
        return "Hạn chót không hợp lệ."
    if due and not valid_date(due):
        return f"Hạn chót {due} không hợp lệ, dùng YYYY-MM-DD."
    if label_id is not None and not any(lb.id == label_id for lb in ctx.snap.labels):
        return f"Không có nhãn id {label_id}."
    if a.get("urgent") is not None and not isinstance(a["urgent"], bool):
        return "Cờ gấp phải là true/false."
    remind = a.get("remind_before")
    if remind is not None and not (is_int(remind) and -1 <= remind <= 1440):
        return "Nhắc trước phải là số phút từ 0 đến 1440, hoặc -1 để theo cài đặt chung."
    if remind is not None and not ctx.snap.supports_remind_before:
        return "Phiên bản ứng dụng này chưa hỗ trợ nhắc riêng từng việc. Hãy nhờ người dùng tải lại Nhịp."
    if a.get("status") is not None and a["status"] not in ("later", "inbox"):
        return "Trạng thái mới chỉ có thể là 'later' hoặc 'inbox'."
    return None


def real_changes(t: Task, a: dict[str, Any]) -> dict[str, Any]:
    """Các trường sửa thật sự khác việc hiện tại (hạn '' = bỏ hạn, nhắc -1 = theo cài đặt chung)."""
    now = {
        "title": t.title,
        "duration": t.duration,
        "due": t.due or "",
        "label_id": t.label_id,
        "urgent": bool(t.urgent),
        "status": t.status,
        "remind_before": -1 if t.remind_before is None else t.remind_before,
    }
    new = {k: a[k] for k in now if a.get(k) is not None}
    if isinstance(new.get("title"), str):
        new["title"] = " ".join(new["title"].split())
    return {k: v for k, v in new.items() if v != now[k]}


def draft_changes(op: Op | None) -> dict[str, Any]:
    """Phần sửa việc trong bản nháp trước của cùng việc: của đề xuất sửa, hay đi kèm một đề xuất xếp / dời."""
    if op is None:
        return {}
    if op.type == "update_task":
        return {k: op.args[k] for k in ("duration", *PLACE_EDITS) if k in op.args}
    return place_changes(op.args)


NO_CHANGE = "Chưa có thay đổi nào so với việc hiện tại."


def update_task_error(ctx: Ctx, a: dict[str, Any]) -> tuple[str | None, Task | None]:
    """Kiểm tra hợp lệ cho đề xuất sửa việc; dùng chung giữa propose_update_task và guard_ops."""
    tid = a.get("task_id")
    t = ctx.task(tid if isinstance(tid, str) else "")
    if not t:
        return ctx.missing_task(str(tid)), None
    if t.status == "done" and a.get("discard") != "task":
        return Reason("Việc đã xong, không sửa.", "TOOL_REJECTED", retry=False), t
    if t.id in moved_ids(ctx):
        return draft_clash(ctx, t.id), t
    if (a.get("clear_time") or a.get("discard")) and (err := _removal_error(ctx, a, t)):
        return err, t
    if a.get("discard"):
        return None, t
    if err := _edit_error(ctx, a):
        return err, t
    if a.get("remind_before") == -1 and t.repeat_series_id and t.id not in ctx.task_index:
        return "Buổi này đang nhắc theo cả chuỗi, chưa tắt riêng được: đặt số phút nhắc khác cho buổi, hoặc đổi nhắc của cả chuỗi.", t
    timed = t.status == "scheduled" and t.date and t.start is not None
    if a.get("clear_time") is True and (a.get("status") is not None or not timed or t.repeat_series_id):
        return "Chỉ bỏ giờ, giữ ngày cho việc có giờ, không lặp và không đổi trạng thái cùng lúc.", t
    if a.get("clear_time") is not True and not real_changes(t, a):
        return Reason(NO_CHANGE, "DUPLICATE"), t
    dur = a.get("duration")
    if dur is not None and dur != t.duration and timed and not a.get("clear_time") and a.get("status") is None and t.start + dur > GRID_END:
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
    after = edited_task(t, a)  # đổi hạn giữ giờ hạn cũ, như app
    due, due_time = after.due, after.due_time
    if dur > t.duration and past_deadline(t.date, t.start, dur, due, due_time):
        flags["after_due"] = due
        if due_time is not None:
            flags["deadline_minute"] = due_time
    conflicts = [
        {"title": e.title, "time": f"{fmt_clock(e.start)}–{fmt_clock(e.start + e.duration)}"}
        for e in busy_events(ctx, t.date, t.id) + extra_busy(ctx, t.date)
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


def _original(ctx: Ctx, t: Task) -> dict[str, Any]:
    now = {k: getattr(t, k) for k in _ORIGINAL_KEYS}
    if t.repeat_series_id and t.id not in ctx.task_index:
        # app tạo bản ghi cho buổi lặp mà không chép nhắc của chuỗi vào (occurrence ở src/store/repeat.ts)
        now["remind_before"] = None
    return now


def change_parts(ctx: Ctx, args: dict[str, Any]) -> list[str]:
    """Từng trường sửa thành chữ trên thẻ duyệt."""
    parts: list[str] = []
    if "duration" in args:
        parts.append(f"thời lượng {args['duration']} phút")
    if "due" in args:
        parts.append("bỏ hạn chót" if args["due"] == "" else f"hạn {day_label(args['due'], ctx.today)}")
    if "label_id" in args:
        parts.append(f"nhãn {ctx.label_name(args['label_id'])}")
    if "urgent" in args:
        parts.append("đánh dấu gấp" if args["urgent"] else "bỏ đánh dấu gấp")
    if "title" in args:
        parts.append(f"đổi tên thành “{args['title']}”")
    if "remind_before" in args:
        parts.append(remind_text(args["remind_before"]).removeprefix(" · "))
    return parts


def propose_update_task(ctx: Ctx, a: ProposeUpdateTaskArgs) -> dict[str, Any]:
    """Đề xuất sửa việc đã có; chỉ giữ những trường thật sự đổi. Việc vừa được xếp hay dời trong lượt thì gộp vào đề xuất đó."""
    t = ctx.task(a.task_id)
    if not t:
        return tool_error("NOT_FOUND", ctx.missing_task(a.task_id))
    given = a.model_dump()
    prior = ctx.earlier
    if prior and prior.type in ("schedule", "move"):
        p = prior.args
        changes = real_changes(t, place_changes(p) | {k: given[k] for k in ("duration", *PLACE_EDITS) if given[k] is not None})
        if changes == place_changes(p):
            same = f"Phần sửa này không khác gì so với việc hiện tại; {prior.id} vẫn giữ nguyên."
            return unchanged(same, kept_draft=prior.id)
        out = place_task(
            ctx,
            t,
            p["date"],
            p["start"],
            changes,
            user_specified=p.get("user_specified") is True,
            task_period=p.get("task_period"),
            dense_ok=p.get("dense_ok") is True,
            group=p.get("group"),
        )
        if "error" in out:
            out["error"] += (
                f" Bản nháp {prior.id} vẫn giữ ngày giờ đã soạn, CHƯA có phần sửa này. Giờ đó không còn hợp với phần sửa thì chọn giờ khác "
                "bằng propose_schedule (kèm duration mới)."
            )
        return out
    return _update_task(ctx, t, given)


DUE_NOTE = (
    "Hạn mới sớm hơn ngày giờ việc đang xếp. Đề xuất vẫn giữ; nói rõ điều này và hỏi người dùng có muốn dời việc lên trước hạn không."
)


def _left_after_due(ctx: Ctx, t: Task, args: dict[str, Any]) -> str:
    """Chỗ việc đang nằm nếu hạn vừa đổi làm nó thành sau hạn ("T6 27/11 15:00"); rỗng nếu không, hay nếu việc rời khỏi ngày đó."""
    after = edited_task(t, args)
    if not args.get("due") or args.get("status") or t.status != "scheduled" or not t.date:
        return ""
    start = None if args.get("clear_time") else t.start
    if not past_deadline(t.date, start, after.duration, after.due, after.due_time):
        return ""
    return day_label(t.date, ctx.today) + (f" {fmt_clock(start)}" if start is not None else "")


def _update_task(ctx: Ctx, t: Task, given: dict[str, Any]) -> dict[str, Any]:
    args: dict[str, Any] = {"task_id": t.id} | real_changes(t, given)
    discard, clear_time = given.get("discard"), given.get("clear_time") is True
    if discard:
        args["discard"] = discard
        if discard == "occurrence":
            args["source_series_id"] = t.repeat_series_id
            args["source_date"] = t.repeat_on
    if clear_time:
        args["clear_time"] = True
        if given.get("status") is not None:
            args["status"] = given["status"]

    err, _ = update_task_error(ctx, args)
    if err == NO_CHANGE:
        return unchanged(NO_CHANGE)
    if err:
        return rejected(err)

    parts: list[str] = []
    if clear_time:
        parts.append(f"bỏ giờ {fmt_clock(t.start)}, giữ ngày làm ({day_label(t.date, ctx.today)})")
    if "status" in args:
        parts.append("chuyển sang Để sau" if args["status"] == "later" else "đưa về Hộp việc")
    parts += change_parts(ctx, args)

    peer = peer_args(ctx, t)
    name = f"“{t.title}”{task_detail(ctx, t, peer.get('peer_ids'))}"
    if discard:
        preview = f"{'Bỏ buổi' if discard == 'occurrence' else 'Xóa'} {name}"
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
        and not clear_time
        and args.get("status") not in ("later", "inbox")
    ):
        broke = breaks_rule(ctx, t.date, t.start, args["duration"], args.get("label_id") or t.label_id)
        if broke:
            args["breaks_rule"] = broke
    flags = update_flags(ctx, args, t)
    if left := _left_after_due(ctx, t, args):
        preview += f" (việc đang ở {left}, sau hạn mới)"
    args |= flags | peer
    args["original"] = _original(ctx, t)
    risk = (
        "medium"
        if broke or flags.get("conflicts") or any(k in args for k in ("status", "due", "title", "clear_time", "discard"))
        else "low"
    )
    op = new_op(ctx, "update_task", args, preview, risk)
    return op_reply(op, None, broke, flags) | ({"scheduled_after_new_due": left, "note": DUE_NOTE} if left else {})
