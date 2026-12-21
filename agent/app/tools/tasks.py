"""Công cụ đề xuất cho từng việc: xếp, dời, thêm, đánh dấu xong, sửa."""

from __future__ import annotations

import re
from datetime import date
from typing import Any, Literal

from pydantic import BaseModel, Field
from pydantic.json_schema import SkipJsonSchema

from .. import memory
from ..defaults import HARD_DAY_CAP, LONG_DURATION
from ..scheduling import (
    GRID_END,
    fmt_clock,
    overlaps,
)
from ..schemas import IsoDate, Task
from ..timeparse import (
    Period,
)
from .base import (
    DURATION_DESC,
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
    RemindArg,
    RemindEditArg,
    tool_error,
)
from .common import (
    after_due_suffix,
    breaks_rule,
    busy_events,
    calendar_busy,
    candidate_row,
    day_label,
    day_load,
    duplicate_draft,
    existing_candidates,
    label_args,
    moved_ids,
    new_label_text,
    new_op,
    op_reply,
    past_deadline,
    slot_err,
    slot_flags,
)
from .read import similar_open_tasks
from .selection import destination_of, peer_args, task_detail
from .series import remind_text, repeat_support_error


class ProposeScheduleArgs(BaseModel):
    """Đề xuất xếp hoặc dời một việc CÓ SẴN sang ngày giờ người dùng nói: việc chưa có giờ thì xếp, việc đã có giờ thì dời;
    buổi lặp thì chỉ dời riêng buổi đó. Trợ lý tự chọn giờ thì dùng propose_week_plan. Người dùng sẽ duyệt."""

    task_id: str = Field(description=TASK_ID_DESC)
    date: IsoDate = Field(description="YYYY-MM-DD")
    start: Clock = Field(description=START_DESC)
    task_period: Period | None = Field(None, description="Buổi bắt buộc của riêng việc này; bỏ trống nếu chỉ là sở thích")
    user_specified: bool = Field(False, description=USER_SPECIFIED_DESC)


class ProposeMoveArgs(BaseModel):
    """Tham số nội bộ của propose_move (propose_schedule gọi khi việc đã có giờ); không gửi cho mô hình."""

    task_id: str = Field(description=TASK_ID_DESC)
    date: IsoDate = Field(description="YYYY-MM-DD")
    start: Clock = Field(description=START_DESC)
    task_period: Period | None = Field(None, description="Buổi bắt buộc của riêng việc này; bỏ trống nếu chỉ là sở thích")
    user_specified: bool = Field(False, description=USER_SPECIFIED_DESC)


class ProposeAddTaskArgs(BaseModel):
    """Thêm việc MỚI. date+start đặt lên lịch; chỉ date là thuộc ngày đó nhưng chưa có giờ; thiếu cả hai vào Hộp việc."""

    title: str = Field(min_length=1, max_length=120, description="tên việc ngắn gọn, giữ đúng dấu tiếng Việt")
    duration: Duration | None = Field(None, description=DURATION_DESC + "; người dùng không nói thì ước lượng theo loại việc")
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
        False, description="true khi đã xem candidates và người dùng thật sự muốn thêm việc mới dù có việc trùng hay gần giống tên"
    )


class ProposeCompleteArgs(BaseModel):
    """Đề xuất đánh dấu một việc là đã xong. Người dùng sẽ duyệt."""

    task_id: str = Field(description=TASK_ID_DESC)


class ProposeUpdateTaskArgs(BaseModel):
    """Sửa việc CÓ SẴN (thời lượng, hạn chót, nhãn, độ gấp, tên, Để sau / Hộp việc).
    clear_time bỏ giờ; discard xóa một việc hay bỏ một buổi chỉ khi người dùng yêu cầu rõ."""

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


def _slot_args(flags: dict[str, Any], user_specified: bool) -> dict[str, Any]:
    """Cờ giờ (trùng, quá tải, ngoài khung, dài) và dấu người dùng chỉ định, gắn vào args để guard và app đọc lại."""
    return ({"user_specified": True} if user_specified else {}) | flags


def propose_schedule(ctx: Ctx, a: ProposeScheduleArgs) -> dict[str, Any]:
    t = ctx.task(a.task_id)
    if not t:
        return tool_error("NOT_FOUND", f"Không có việc id {a.task_id}. Dùng get_tasks để tìm id.")
    if t.status == "done":
        return tool_error("TOOL_REJECTED", "Việc đã xong, không xếp lại.", retry=False)
    if t.start is not None and t.status == "scheduled":
        return propose_move(ctx, ProposeMoveArgs(**a.model_dump()))  # việc đã có giờ: xếp lại chính là dời
    if a.task_id in moved_ids(ctx):
        return tool_error("DUPLICATE", "Đã có đề xuất cho việc này trong lượt này.")
    err, flags = slot_flags(ctx, a.date, a.start, t.duration, t.id, a.user_specified, a.task_period)
    if err:
        return slot_err(err)
    late = after_due_suffix(t, a.date, a.start)  # sau hạn chót: đề xuất mang cờ after_due, thẻ để trống ô chọn
    broke = breaks_rule(ctx, a.date, a.start, t.duration, t.label_id)
    peer = peer_args(ctx, t, {"date": a.date, "start": a.start})
    op = new_op(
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
        f"Xếp “{t.title}”{task_detail(ctx, t, peer.get('peer_ids'))} vào {day_label(a.date, ctx.today)} "
        f"{fmt_clock(a.start)}–{fmt_clock(a.start + t.duration)}{late}",
        "medium" if late or broke or flags.get("conflicts") else "low",
    )
    return op_reply(op, t.due if late else None, broke, flags)


def propose_move(ctx: Ctx, a: ProposeMoveArgs) -> dict[str, Any]:
    t = ctx.task(a.task_id)
    if not t:
        return tool_error("NOT_FOUND", f"Không có việc id {a.task_id}. Dùng get_tasks để tìm id.")
    if t.status == "done":
        return tool_error("TOOL_REJECTED", "Việc đã xong, không dời.", retry=False)
    if a.task_id in moved_ids(ctx):
        return tool_error("DUPLICATE", "Đã có đề xuất cho việc này trong lượt này.")
    if t.date == a.date and t.start == a.start:
        return tool_error("DUPLICATE", "Việc đã ở đúng ngày giờ này rồi.")
    err, flags = slot_flags(ctx, a.date, a.start, t.duration, t.id, a.user_specified, a.task_period)
    if err:
        return slot_err(err)
    late = after_due_suffix(t, a.date, a.start)  # sau hạn chót: đề xuất mang cờ after_due, thẻ để trống ô chọn
    broke = breaks_rule(ctx, a.date, a.start, t.duration, t.label_id)
    peer = peer_args(ctx, t, {"date": a.date, "start": a.start})
    op = new_op(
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
        f"Dời “{t.title}”{task_detail(ctx, t, peer.get('peer_ids'))} sang {day_label(a.date, ctx.today)} {fmt_clock(a.start)}{late}",
        "medium",
    )
    return op_reply(op, t.due if late else None, broke, flags)


def propose_add_task(ctx: Ctx, a: ProposeAddTaskArgs) -> dict[str, Any]:
    title = " ".join(a.title.split())
    if not title:
        return tool_error("INVALID_ARGUMENT", "Tên việc không được để trống.")
    if dup := duplicate_draft(ctx, title, a.date, a.start):
        return tool_error(
            "DUPLICATE", f"Đã có đề xuất thêm “{dup.args['title']}” vào đúng ngày giờ này trong lượt ({dup.id}); không đề xuất lại lần hai."
        )
    # Chống tạo bản sao của việc đã có: trùng tên, hay cụm tên dài gần trùng. Một việc khớp: mô hình đổi sang
    # propose_schedule với id đó (gọi lại được). Nhiều việc: hỏi. Thẻ duyệt vẫn ghi rõ "Thêm".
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
    if not a.duplicate_ok and (similar := similar_open_tasks(ctx, title)):
        # tên gần giống: mã không phán là trùng, chỉ đưa ra để mô hình đối chiếu với câu người dùng
        return tool_error(
            "DUPLICATE",
            "Có việc chưa xong tên gần giống việc định thêm (candidates). Người dùng nói tới một việc có sẵn thì xếp việc đó "
            "(propose_schedule hay propose_week_plan với id, giữ thời lượng); việc mới thật thì gọi lại với duplicate_ok=true.",
            retry=True,
            candidates=[candidate_row(ctx, task) for task in similar[:MAX_LIST]],
        )
    label, err = label_args(ctx, a.label_id, a.new_label)
    if err:
        return tool_error("INVALID_ARGUMENT", err)
    if a.start is not None and a.date is None:
        return tool_error("INVALID_ARGUMENT", "Có giờ thì phải có ngày.")
    if err := repeat_support_error(ctx, {"remind_before": a.remind_before}):
        return tool_error("INVALID_ARGUMENT", err)
    duration = a.duration or 30
    if a.end is not None:
        if a.start is None:
            return tool_error("INVALID_ARGUMENT", "Có giờ kết thúc thì cần giờ bắt đầu.")
        if a.end <= a.start:
            return tool_error("INVALID_ARGUMENT", "Giờ kết thúc phải sau giờ bắt đầu trong cùng ngày (Lịch chỉ tới 24:00).")
        if a.duration is not None and a.duration != a.end - a.start:
            return tool_error("INVALID_ARGUMENT", "duration không khớp với start–end; chỉ truyền một trong hai.")
        duration = a.end - a.start
    if not 5 <= duration <= MAX_DURATION:
        return tool_error("INVALID_ARGUMENT", f"Thời lượng từ 5 đến {MAX_DURATION} phút.")
    if a.date and date.fromisoformat(a.date) < ctx.today:
        return tool_error("INVALID_ARGUMENT", "Không thêm việc vào ngày đã qua.")
    flags: dict[str, Any] = {}
    if a.date and a.start is not None:
        err, flags = slot_flags(ctx, a.date, a.start, duration, None, a.user_specified, a.task_period)
        if err:
            return slot_err(err)
        where = f"{day_label(a.date, ctx.today)} {fmt_clock(a.start)}–{fmt_clock(a.start + duration)}"
    elif a.date:
        # app đặt việc có ngày mà chưa có giờ là "scheduled" không có start (agentOps.ts): nằm trong ngày đó, không vào Hộp việc
        where = f"{day_label(a.date, ctx.today)}, chưa có giờ"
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
    broke = breaks_rule(ctx, a.date, a.start, duration, args.get("label_id")) if a.date and a.start is not None else ""
    if a.date and a.start is None and (off := memory.day_off(ctx.snap.memories, a.date, args.get("label_id"))):
        broke = off.text  # thêm việc vào ngày nghỉ đã nhớ, dù chưa có giờ
    if broke:
        args["breaks_rule"] = broke
    args |= _slot_args(flags, a.user_specified and a.start is not None)
    op = new_op(
        ctx,
        "add_task",
        args,
        f"Thêm “{title}” ({duration} phút) vào {where}"
        + (f", hạn {a.due}" if a.due else "")
        + (remind_text(a.remind_before) if a.start is not None else "")
        + new_label_text(args),
        "medium" if late or broke or flags.get("conflicts") else "low",
    )
    return op_reply(op, a.due if late else None, broke, flags)


def propose_complete(ctx: Ctx, a: ProposeCompleteArgs) -> dict[str, Any]:
    t = ctx.task(a.task_id)
    if not t:
        return tool_error("NOT_FOUND", f"Không có việc id {a.task_id}.")
    if t.status == "done":
        return tool_error("DUPLICATE", "Việc đã xong rồi.")
    if a.task_id in moved_ids(ctx):
        return tool_error("DUPLICATE", "Đã có đề xuất cho việc này trong lượt này.")
    peer = peer_args(ctx, t)
    # ngày giờ gốc: app từ chối nếu việc đã dời từ lúc Trợ lý đọc
    args = {"task_id": t.id, "title": t.title, "original_date": t.date, "original_start": t.start} | peer
    preview = f"Đánh dấu xong “{t.title}”{task_detail(ctx, t, peer.get('peer_ids'))}"
    op = new_op(ctx, "complete", args, preview, "medium" if peer.get("peer_ids") else "low")
    return {"ok": True, "op_id": op.id, "preview": op.preview}


def update_task_error(ctx: Ctx, a: dict[str, Any]) -> tuple[str | None, Task | None]:
    """Kiểm tra hợp lệ cho đề xuất sửa việc; dùng chung giữa propose_update_task và guard_ops."""
    tid = a.get("task_id")
    t = ctx.task(tid if isinstance(tid, str) else "")
    if not t:
        return f"Không có việc id {tid}. Dùng get_tasks để tìm id.", None
    if t.status == "done" and a.get("discard") != "task":
        return "Việc đã xong, không sửa.", t
    if t.id in moved_ids(ctx):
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
        for e in busy_events(ctx, t.date, t.id) + calendar_busy(ctx, t.date)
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
        return tool_error("NOT_FOUND", f"Không có việc id {a.task_id}. Dùng get_tasks để tìm id.")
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
            return tool_error("DUPLICATE", err)
        return tool_error("TOOL_REJECTED", err, retry=False) if err.startswith("Việc đã xong") else tool_error("INVALID_ARGUMENT", err)

    parts: list[str] = []
    if a.clear_time:
        parts.append(f"bỏ giờ {fmt_clock(t.start)}, giữ ngày {day_label(t.date, ctx.today)}")
    if "status" in args:
        parts.append("chuyển sang Để sau" if args["status"] == "later" else "đưa về Hộp việc")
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

    peer = peer_args(ctx, t, destination_of("update_task", args))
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
        broke = breaks_rule(ctx, t.date, t.start, args["duration"], args.get("label_id") or t.label_id)
        if broke:
            args["breaks_rule"] = broke
    flags = update_flags(ctx, args, t)
    args |= flags | peer
    args["original"] = _original(t)
    risk = (
        "medium"
        if broke or flags.get("conflicts") or any(k in args for k in ("status", "due", "title", "clear_time", "discard"))
        else "low"
    )
    op = new_op(ctx, "update_task", args, preview, risk)
    return op_reply(op, None, broke, flags)
