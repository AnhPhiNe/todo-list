"""Kiểm cuối bằng mã thuần: phát lại mọi đề xuất trên ảnh chụp sạch, bỏ cái sai, gắn cờ, viết tóm tắt thẻ duyệt."""

from __future__ import annotations

import re
from datetime import date
from typing import Any

from . import memory
from .schemas import Memory, Op, Snapshot
from .tools import (
    BY_NAME,
    FLAG_KEYS,
    LONG_DURATION,
    MAX_DURATION,
    MAX_OPS,
    SERIES_OPS,
    Ctx,
    duplicate_draft,
    forget_error,
    label_args,
    past_deadline,
    peers,
    remember_error,
    run_tool,
    slot_flags,
    twin_flags,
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


def _with_peers(ctx: Ctx, a: dict[str, Any], t: Any) -> dict[str, Any]:
    """peer_ids (và pick_unconfirmed cho app cũ) tính lại trên ảnh chụp sạch, không tin giá trị có sẵn."""
    ids = [p.id for p in peers(ctx, t)]
    kept = {k: v for k, v in a.items() if k not in ("peer_ids", "pick_unconfirmed")}
    return kept | twin_flags(ids, a.get("group") is True)


def _validate_ops(
    snap: Snapshot,
    ops: list[Op],
    slots: dict[str, set[tuple[str, int, int]]],
) -> tuple[list[Op], list[str]]:
    """Kiểm lại toàn bộ đề xuất bằng mã thuần, không tin vào việc từng công cụ đã kiểm.

    Phát lại từng đề xuất trên một ảnh chụp sạch; cái nào sai (loại lạ, id không có, vi phạm thật như ngày đã qua hay
    ngoài lưới Lịch, trùng việc) bị bỏ kèm lý do. Mọi cờ (after_due, breaks_rule, conflicts, over_capacity, off_hours,
    long_duration) được tính lại ở đây, không tin cờ có sẵn. Trùng giờ và quá tải chỉ được thành cờ khi mô hình đánh dấu
    user_specified (người dùng nói rõ giờ đó, kể cả "30 phút nữa"); còn lại vẫn là lỗi. Mã không đọc câu chữ để đoán điều này.
    """
    ctx = Ctx(snap=snap)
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
        if op.type not in OP_TYPES:
            err = "loại đề xuất không được phép"
        elif op.type in SERIES_OPS or op.type == "update_series":
            trial = Ctx(snap=snap, ops=list(ctx.ops), reviewed_slots=slots.setdefault(op.id, set()))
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
                    err, flags = slot_flags(
                        ctx, a["date"], a["start"], t.duration, t.id, user_specified, a.get("task_period"), a.get("dense_ok") is True
                    )
            elif "original_date" in a and (a.get("original_date") != t.date or a.get("original_start") != t.start):
                err = "điều kiện ngày giờ gốc không khớp với việc"
            if not err and t:
                task_seen = t.id
                a = _with_peers(ctx, a, t)
                op = op.model_copy(update={"args": a})
        elif op.type == "update_task":
            err, t = update_task_error(ctx, a)
            if not err and t and t.id in seen_tasks:
                err = "hai đề xuất cho cùng một việc"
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
) -> tuple[list[Op], list[str]]:
    # Reuse the exact occurrence intervals visited by validation; never replay the full plan per rule.
    slots: dict[str, set[tuple[str, int, int]]] = {}
    kept, notes = _validate_ops(snap, ops, slots)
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
