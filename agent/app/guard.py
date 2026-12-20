"""Kiểm cuối bằng mã thuần: phát lại mọi đề xuất trên ảnh chụp sạch, bỏ cái sai, gắn cờ, viết tóm tắt thẻ duyệt."""

from __future__ import annotations

import re
from collections import Counter
from datetime import date
from typing import Any

from . import memory
from .scheduling import DAY_END, fmt_clock
from .schemas import Memory, Op, Snapshot
from .tools import (
    BY_NAME,
    DEFAULT_EARLIEST,
    FLAG_KEYS,
    LONG_DURATION,
    MAX_DURATION,
    MAX_OPS,
    SERIES_OPS,
    Ctx,
    destination_of,
    duplicate_draft,
    forget_error,
    label_args,
    past_deadline,
    peers,
    remember_error,
    run_tool,
    slot_flags,
    target_error,
    update_flags,
    update_task_error,
)

OP_TYPES = {
    "schedule",
    "add_task",
    "move",
    "complete",
    "update_task",
    "remember",
    "forget",
    "add_series",
    "move_series",
    "reschedule_series",
    "update_series",
}


def _is_int(v: Any) -> bool:
    return isinstance(v, int) and not isinstance(v, bool)


def _is_valid_date(v: Any) -> bool:
    if not isinstance(v, str) or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", v):
        return False
    try:
        date.fromisoformat(v)
        return True
    except ValueError:
        return False


def start_in_digits(message: str, start: int) -> bool:
    """Giờ "người dùng chọn" phải có trong chữ số người dùng gõ: 21:00 là "21" hoặc "9"; 8:45 cũng có thể là "9 kém 15".
    Câu không có số nào (giờ nói bằng chữ, "bảy giờ tối") thì không kiểm được: tin mô hình. Không đọc chữ tiếng Việt."""
    said = Counter({n: c for n, c in memory.digit_tokens(message).items() if n <= 24})
    if not said:
        return True
    if any(said[h] for h in memory.hour_forms(start)):
        return True
    minute = start % 60
    return bool(minute and said[60 - minute] and any(said[h] for h in memory.hour_forms(start + 60 - minute)))


def _with_peers(ctx: Ctx, a: dict[str, Any], t: Any) -> dict[str, Any]:
    """peer_ids tính lại trên ảnh chụp sạch (chỉ có khi có việc cùng tên), không tin danh sách có sẵn."""
    ids = [p.id for p in peers(ctx, t)]
    return {k: v for k, v in a.items() if k != "peer_ids"} | ({"peer_ids": ids} if ids else {})


def _validate_ops(
    snap: Snapshot,
    ops: list[Op],
    windows: dict[str, list[list[int]]] | None,
    user_message: str,
    slots: dict[str, set[tuple[str, int, int]]],
) -> tuple[list[Op], list[str]]:
    """Kiểm lại toàn bộ đề xuất bằng mã thuần, không tin vào việc từng công cụ đã kiểm.

    Phát lại từng đề xuất trên một ảnh chụp sạch; cái nào sai (loại lạ, id không có, vi phạm thật như ngày đã qua hay
    ngoài lưới Lịch, trùng việc) bị bỏ kèm lý do. Mọi cờ (after_due, breaks_rule, conflicts, over_capacity, off_hours,
    long_duration) được tính lại ở đây, không tin cờ có sẵn. Trùng giờ và quá tải chỉ được thành cờ khi đề xuất đánh dấu
    user_specified (người dùng nói rõ giờ đó, và giờ đó có trong chữ số họ gõ); còn lại vẫn là lỗi.
    """
    ctx = Ctx(snap=snap, windows=windows or {}, user_message=user_message)
    kept: list[Op] = []
    notes: list[str] = []
    seen_tasks: set[str] = set()
    for op in ops[:MAX_OPS]:
        a = op.args
        err: str | None = None
        task_seen: str | None = None
        t = None
        flags: dict[str, Any] = {}
        user_specified = a.get("user_specified") is True
        if user_specified and _is_int(a.get("start")) and not start_in_digits(user_message, a["start"]):
            # Mô hình gắn "người dùng chọn" cho một giờ không có trong lời họ: xét như giờ tự chọn (chặt hơn).
            user_specified = False
            a = {k: v for k, v in a.items() if k != "user_specified"}
            op = op.model_copy(update={"args": a})
        if op.type not in OP_TYPES:
            err = "loại đề xuất không được phép"
        elif op.type in SERIES_OPS or op.type == "update_series":
            trial = Ctx(
                snap=snap, ops=list(ctx.ops), windows=ctx.windows, user_message=user_message, reviewed_slots=slots.setdefault(op.id, set())
            )
            name = f"propose_{op.type}"
            # Stored ops also carry preview flags and original values. Only replay tool input fields.
            result = run_tool(trial, name, {key: value for key, value in a.items() if key in BY_NAME[name].args.model_fields})
            if not result.get("ok"):
                err = result.get("error", "chuỗi không hợp lệ")
            else:
                op = trial.ops[-1].model_copy(update={"id": op.id})
                a = op.args
                task_seen = a.get("task_id")
                if task_seen in seen_tasks:
                    err = "hai đề xuất cho cùng một việc"
        elif op.type in ("schedule", "move", "complete"):
            t = ctx.task(a.get("task_id", ""))
            if not t:
                err = "việc không tồn tại"
            elif t.status == "done":
                err = "việc đã xong"
            elif t.id in seen_tasks:
                err = "hai đề xuất cho cùng một việc"
            elif op.type != "complete":
                if a.get("duration") != t.duration:
                    err = "thời lượng không khớp với việc"
                elif not _is_valid_date(a.get("date")) or not _is_int(a.get("start")):
                    err = "thiếu hoặc sai ngày giờ"
                elif op.type == "move" and (a.get("original_date") != t.date or a.get("original_start") != t.start):
                    err = "điều kiện ngày giờ gốc không khớp với việc"
                else:
                    err, flags = slot_flags(ctx, a["date"], a["start"], t.duration, t.id, user_specified, a.get("task_period"))
            elif "original_date" in a and (a.get("original_date") != t.date or a.get("original_start") != t.start):
                err = "điều kiện ngày giờ gốc không khớp với việc"
            if not err and t:
                # bất biến 1 và 3 phát lại trên ảnh chụp sạch: kế hoạch tuần mang cờ group (chọn cả nhóm cùng tên)
                kind = "plan" if "group" in a else op.type
                found = target_error(ctx, kind, t.id, a.get("evidence"), a.get("group") is True, destination_of(op.type, a))
                err = found["error"] if found else None
            if not err and t:
                task_seen = t.id
                a = _with_peers(ctx, a, t)
                op = op.model_copy(update={"args": a})
        elif op.type == "update_task":
            err, t = update_task_error(ctx, a)
            if not err and t and t.id in seen_tasks:
                err = "hai đề xuất cho cùng một việc"
            if not err and t and (found := target_error(ctx, "update_task", t.id, a.get("evidence"), False, destination_of(op.type, a))):
                err = found["error"]
            if not err and t:
                a = _with_peers(ctx, a, t)
                op = op.model_copy(update={"args": a})
                task_seen = t.id
                flags = update_flags(ctx, a, t)
        elif op.type == "remember":
            err = remember_error(ctx, a, ctx.ops)
        elif op.type == "forget":
            err = forget_error(ctx, a.get("memory_id", ""), ctx.ops)
        elif op.type == "add_task":
            title = a.get("title")
            dur = a.get("duration")
            if not isinstance(title, str) or not title.strip():
                err = "tên việc không hợp lệ"
            elif duplicate_draft(ctx, title, a.get("date"), a.get("start")):
                err = "đã có việc cùng tên, cùng ngày giờ trong lượt"
            elif not _is_int(dur) or not (5 <= dur <= MAX_DURATION):
                err = "thời lượng không hợp lệ"
            elif a.get("start") is not None and a.get("date") is None:
                err = "có giờ thì phải có ngày"
            elif a.get("due") is not None and not _is_valid_date(a.get("due")):
                err = "hạn chót không hợp lệ"
            elif "new_label" in a and (label_err := label_args(ctx, a.get("label_id"), a["new_label"])[1]):
                err = label_err
            elif a.get("remind_before") is not None and (
                not _is_int(a["remind_before"]) or not 0 <= a["remind_before"] <= 1440 or not snap.supports_remind_before
            ):
                err = "nhắc riêng không hợp lệ hoặc ứng dụng chưa hỗ trợ"
            elif a.get("date") is not None:
                if not _is_valid_date(a.get("date")):
                    err = "ngày không hợp lệ"
                elif a.get("start") is not None:
                    if not _is_int(a.get("start")):
                        err = "giờ bắt đầu không hợp lệ"
                    else:
                        err, flags = slot_flags(ctx, a["date"], a["start"], dur, None, user_specified, a.get("task_period"))
                elif a["date"] < snap.today:
                    err = "ngày đã qua"
            if not err and _is_int(dur) and dur > LONG_DURATION:
                flags["long_duration"] = dur
        if err:
            notes.append(f"Bỏ đề xuất “{op.preview}”: {err}")
            continue
        if task_seen:
            seen_tasks.add(task_seen)
        if op.type in ("schedule", "move", "add_task"):
            day = a.get("date")
            if day:
                slots[op.id] = {(day, a["start"], a["duration"])} if a.get("start") is not None else {(day, 0, 0)}
                if a.get("start") is not None:
                    m = memory.violation(snap.memories, day, a["start"], a.get("duration") or 0, t.label_id if t else a.get("label_id"))
                else:
                    m = memory.day_off(snap.memories, day, a.get("label_id"))
            else:
                m = None
            if op.type == "add_task":
                due = a.get("due") if (a.get("due") and day and day > a["due"]) else None
            else:
                due = t.due if t and day and past_deadline(day, a.get("start"), t.duration, t.due, t.due_time) else None
            args = {k: v for k, v in a.items() if k not in FLAG_KEYS} | flags
            if due:
                args["after_due"] = due
                if t and t.due_time is not None:
                    args["deadline_minute"] = t.due_time
            if m:
                args["breaks_rule"] = m.text
            risky = due or m or flags.get("conflicts") or flags.get("outside_window") or (flags.get("off_hours") and not user_specified)
            op = op.model_copy(update={"args": args, "risk": "medium" if risky else op.risk})
        elif op.type == "update_task" and t:
            m = None
            if (
                t.status == "scheduled"
                and t.date
                and t.start is not None
                and a.get("duration") is not None
                and not a.get("clear_time")
                and a.get("status") not in ("later", "inbox")
            ):
                slots[op.id] = {(t.date, t.start, a["duration"])}
                m = memory.violation(snap.memories, t.date, t.start, a["duration"], a.get("label_id") or t.label_id)
            args = {k: v for k, v in a.items() if k not in FLAG_KEYS} | flags
            if m:
                args["breaks_rule"] = m.text
            op = op.model_copy(update={"args": args, "risk": "medium" if m or flags.get("conflicts") else op.risk})
        ctx.ops.append(op)
        kept.append(op)
    if len(ops) > MAX_OPS:
        notes.append(f"Chỉ giữ {MAX_OPS} đề xuất đầu tiên.")
    return kept, notes


def guard_ops(
    snap: Snapshot,
    ops: list[Op],
    windows: dict[str, list[list[int]]] | None = None,
    user_message: str = "",
) -> tuple[list[Op], list[str]]:
    # Reuse the exact occurrence intervals visited by validation; never replay the full plan per rule.
    slots: dict[str, set[tuple[str, int, int]]] = {}
    kept, notes = _validate_ops(snap, ops, windows, user_message, slots)
    rules = [Memory.model_validate({**op.args, "id": op.id}) for op in kept if op.type == "remember" and op.args.get("rule")]
    if not rules:
        return kept, notes
    incompatible: dict[str, list[str]] = {}
    blocked = {}
    lookup = Ctx(snap=snap)
    for op in kept:
        op_id = op.id
        intervals = slots.get(op_id, ())
        task = lookup.task(op.args.get("task_id", "")) if intervals else None
        label_id = op.args.get("label_id") or op.args.get("source_label_id") or (task.label_id if task else None)
        conflicts = set()
        for day, start, duration in intervals:
            key = (day, label_id)
            if key not in blocked:
                blocked[key] = memory.blocks(rules, day, label_id)
            for lo, hi, rule in blocked[key]:
                if (duration and start < hi and lo < start + duration) or (not duration and rule.rule.type == "day_off"):
                    conflicts.add(rule.id)
        if conflicts:
            incompatible[op_id] = sorted(conflicts)
    for index, op in enumerate(kept):
        if op.id in incompatible:
            kept[index] = op.model_copy(update={"args": {**op.args, "incompatible_with": incompatible[op.id]}, "risk": "medium"})
    return kept, notes


def card_summary(snap: Snapshot, kept: list[Op], notes: list[str], withdrawn: list[str], follow_up: str) -> list[str]:
    """Câu trả lời của lượt có finalize_plan: mã viết từ các đề xuất còn lại sau guard, rồi tới phần mô hình cần hỏi."""
    summary = [f"Chờ bạn duyệt {len(kept)} đề xuất:"] + [f"• {op.preview}" for op in kept] if kept else []
    if snap.now_minutes < 360:
        days = sorted({op.args["date"] for op in kept if op.args.get("date")})
        if days:
            summary.append("Ngày áp dụng: " + ", ".join(date.fromisoformat(day).strftime("%d/%m") for day in days))
    if any(op.args.get("remind_before") is not None and op.args["remind_before"] >= 0 for op in kept):
        summary.append("Để nhận lời nhắc, hãy bật Thông báo trong Cài đặt.")
    for rule in dict.fromkeys(op.args.get("breaks_rule") for op in kept):
        if rule:
            summary.append(f"Có đề xuất trái luật đã nhớ: {rule}. Chỉ tích mục này nếu bạn muốn ngoại lệ.")
    if any(op.type in ("schedule", "move", "add_task") and op.args.get("off_hours") and not op.args.get("user_specified") for op in kept):
        summary.append(f"Giờ gợi ý ngoài {fmt_clock(DEFAULT_EARLIEST)}–{fmt_clock(DAY_END)} cần bạn tự chọn trước khi duyệt.")
    if notes:
        summary.append("Một số mục không còn hợp lệ nên đã được bỏ khỏi thẻ.")
    if any(op.args.get("incompatible_with") for op in kept):
        summary.append("Có việc trái luật ghi nhớ trong cùng lượt. Chọn luật hoặc chọn việc; hai mục này không áp cùng nhau.")
    summary.extend(withdrawn)
    if follow_up:
        summary.append(follow_up)
    return summary
