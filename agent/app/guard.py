"""Kiểm cuối bằng mã thuần: phát lại mọi đề xuất trên ảnh chụp sạch, bỏ cái sai, gắn cờ, viết tóm tắt thẻ duyệt."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass, field
from typing import Any, get_args

from . import memory
from .schemas import Memory, Op, OpType, Snapshot, Task
from .tools import (
    BY_NAME,
    FLAG_KEYS,
    LONG_DURATION,
    MAX_DURATION,
    MAX_OPS,
    SERIES_OPS,
    Ctx,
    duplicate_draft,
    edited_task,
    forget_error,
    gone_memory_ids,
    is_int,
    is_timed,
    label_args,
    past_deadline,
    pick_peer_ids,
    place_changes,
    place_changes_error,
    placed_minutes,
    real_changes,
    remember_error,
    replanned_keys,
    run_tool,
    session_key,
    slot_flags,
    twin_flags,
    update_flags,
    update_task_error,
    valid_date,
)

OP_TYPES = frozenset(get_args(OpType))
SESSION_OPS = ("schedule", "move", "complete", "update_task")
# các khoảng (ngày, giờ bắt đầu, thời lượng) mỗi đề xuất chiếm, để so với luật mới đang chờ duyệt
Slots = dict[str, set[tuple[str, int, int]]]


def _with_peers(ctx: Ctx, a: dict[str, Any], t: Task) -> dict[str, Any]:
    """peer_ids (và pick_unconfirmed cho app cũ) tính lại trên ảnh chụp sạch, không tin giá trị có sẵn."""
    ids = pick_peer_ids(ctx, t)
    kept = {k: v for k, v in a.items() if k not in ("peer_ids", "pick_unconfirmed")}
    return kept | twin_flags(ids, a.get("group") is True)


@dataclass
class _Checked:
    """Kết quả kiểm một đề xuất: lỗi (thì bỏ), việc có sẵn nó đụng tới, và các cờ tính lại."""

    op: Op
    err: str | None = None
    task: Task | None = None
    # id việc đã có đề xuất, để chặn hai đề xuất cho cùng một việc
    task_id: str | None = None
    flags: dict[str, Any] = field(default_factory=dict)


SAME_TASK = "hai đề xuất cho cùng một việc"
NO_EFFECT = "duyệt xong không có gì thay đổi"


def _check_series(ctx: Ctx, op: Op, seen: set[str], slots: Slots) -> _Checked:
    """Chuỗi lặp: chạy lại đúng công cụ đã soạn đề xuất trên ảnh chụp sạch."""
    trial = Ctx(snap=ctx.snap, ops=list(ctx.ops), forgotten=ctx.forgotten, reviewed_slots=slots.setdefault(op.id, set()))
    trial.replanned, trial.withdrawn_ids = ctx.replanned, ctx.withdrawn_ids
    name = f"propose_{op.type}"
    # đề xuất còn mang cờ hiển thị và giá trị gốc: chỉ chạy lại các trường đầu vào của công cụ
    result = run_tool(trial, name, {key: value for key, value in op.args.items() if key in BY_NAME[name].args.model_fields})
    if not result.get("ok"):
        return _Checked(op, result.get("error", "chuỗi không hợp lệ"))
    op = trial.ops[-1].model_copy(update={"id": op.id})
    task_id = op.args.get("task_id")
    return _Checked(op, SAME_TASK if task_id in seen else None, task_id=task_id)


def _check_existing(ctx: Ctx, op: Op, seen: set[str]) -> _Checked:
    """Xếp, dời hay đánh dấu xong một việc có sẵn."""
    a = op.args
    t = ctx.task(a.get("task_id", ""))
    if not t:
        return _Checked(op, "việc không tồn tại")
    if t.status == "done":
        return _Checked(op, "việc đã xong")
    if t.id in seen:
        return _Checked(op, SAME_TASK)
    moved = a.get("original_date") != t.date or a.get("original_start") != t.start
    err: str | None = None
    flags: dict[str, Any] = {}
    if op.type == "complete":
        if "original_date" in a and moved:
            err = "điều kiện ngày giờ gốc không khớp với việc"
    elif a.get("duration") != t.duration:
        err = "thời lượng không khớp với việc"
    elif not valid_date(a.get("date")) or not is_int(a.get("start")):
        err = "thiếu hoặc sai ngày giờ"
    elif op.type == "move" and moved:
        err = "điều kiện ngày giờ gốc không khớp với việc"
    else:
        changes = place_changes(a)
        err = place_changes_error(ctx, changes)
        if not err and is_timed(t) and (t.date, t.start) == (a["date"], a["start"]) and not real_changes(t, changes):
            err = NO_EFFECT
        if not err:
            after = edited_task(t, changes)
            pinned, period, dense = a.get("user_specified") is True, a.get("task_period"), a.get("dense_ok") is True
            err, flags = slot_flags(ctx, a["date"], a["start"], after.duration, t.id, pinned, period, dense)
            # cờ sau hạn, trái điều đã nhớ cũng xét trên việc sau khi sửa
            if not err:
                return _Checked(op.model_copy(update={"args": _with_peers(ctx, a, t)}), None, after, t.id, flags)
    if err:
        return _Checked(op, err)
    return _Checked(op.model_copy(update={"args": _with_peers(ctx, a, t)}), None, t, t.id, flags)


def _check_update(ctx: Ctx, op: Op, seen: set[str]) -> _Checked:
    err, t = update_task_error(ctx, op.args)
    if not err and t and t.id in seen:
        err = SAME_TASK
    if err or not t:
        return _Checked(op, err)
    args = _with_peers(ctx, op.args, t)
    return _Checked(op.model_copy(update={"args": args}), None, t, t.id, update_flags(ctx, args, t))


def _add_task_error(ctx: Ctx, a: dict[str, Any]) -> str | None:
    """Các trường của việc mới có hợp lệ không (chưa xét chỗ trên lịch)."""
    title, dur, day, remind = a.get("title"), a.get("duration"), a.get("date"), a.get("remind_before")
    if not isinstance(title, str) or not title.strip():
        return "tên việc không hợp lệ"
    if duplicate_draft(ctx, title, day, a.get("start")):
        return "đã có việc cùng tên, cùng ngày giờ trong lượt"
    if not is_int(dur) or not 5 <= dur <= MAX_DURATION:
        return "thời lượng không hợp lệ"
    if a.get("start") is not None and day is None:
        return "có giờ thì phải có ngày"
    if a.get("due") is not None and not valid_date(a.get("due")):
        return "hạn chót không hợp lệ"
    if "new_label" in a and (label_err := label_args(ctx, a.get("label_id"), a["new_label"])[1]):
        return label_err
    if remind is not None and (not is_int(remind) or not 0 <= remind <= 1440 or not ctx.snap.supports_remind_before):
        return "nhắc riêng không hợp lệ hoặc ứng dụng chưa hỗ trợ"
    if day is not None and not valid_date(day):
        return "ngày không hợp lệ"
    if a.get("start") is not None and not is_int(a.get("start")):
        return "giờ bắt đầu không hợp lệ"
    if day is not None and a.get("start") is None and day < ctx.snap.today:
        return "ngày đã qua"
    return None


def _check_add_task(ctx: Ctx, op: Op) -> _Checked:
    a = op.args
    err = _add_task_error(ctx, a)
    flags: dict[str, Any] = {}
    if not err and a.get("start") is not None:
        pinned = a.get("user_specified") is True
        err, flags = slot_flags(ctx, a["date"], a["start"], a["duration"], None, pinned, a.get("task_period"), title=a["title"])
    if not err and a["duration"] > LONG_DURATION:
        flags["long_duration"] = a["duration"]
    return _Checked(op, err, flags=flags)


def _check(ctx: Ctx, op: Op, seen: set[str], slots: Slots) -> _Checked:
    if op.type not in OP_TYPES:
        return _Checked(op, "loại đề xuất không được phép")
    if op.type in SERIES_OPS or op.type == "update_series":
        return _check_series(ctx, op, seen, slots)
    if op.type in ("schedule", "move", "complete"):
        return _check_existing(ctx, op, seen)
    if op.type == "update_task":
        return _check_update(ctx, op, seen)
    if op.type == "add_task":
        return _check_add_task(ctx, op)
    if op.type == "remember":
        return _Checked(op, remember_error(ctx, op.args, ctx.ops))
    return _Checked(op, forget_error(ctx, op.args.get("memory_id", ""), ctx.ops))


def _flag_placed(memories: list[Memory], c: _Checked, slots: Slots) -> Op:
    """Gắn cờ sau hạn và trái điều đã nhớ cho đề xuất đặt một việc vào ngày giờ."""
    op, t, a = c.op, c.task, c.op.args
    day, start = a.get("date"), a.get("start")
    broken = None
    if day and start is not None:
        slots[op.id] = {(day, start, placed_minutes(a))}
        broken = memory.violation(memories, day, start, placed_minutes(a), t.label_id if t else a.get("label_id"))
    elif day:
        slots[op.id] = {(day, 0, 0)}
        broken = memory.day_off(memories, day, a.get("label_id"))
    if op.type == "add_task":
        due = a.get("due") if (a.get("due") and day and day > a["due"]) else None
    else:
        due = t.due if t and day and past_deadline(day, start, t.duration, t.due, t.due_time) else None
    args = {k: v for k, v in a.items() if k not in FLAG_KEYS} | c.flags
    if due:
        args["after_due"] = due
        if t and t.due_time is not None:
            args["deadline_minute"] = t.due_time
    if broken:
        args["breaks_rule"] = broken.text
    unasked_odd_hour = c.flags.get("off_hours") and a.get("user_specified") is not True
    risky = due or broken or c.flags.get("conflicts") or c.flags.get("outside_window") or unasked_odd_hour
    return op.model_copy(update={"args": args, "risk": "medium" if risky else op.risk})


def _flag_updated(memories: list[Memory], c: _Checked, t: Task, slots: Slots) -> Op:
    """Gắn cờ trái điều đã nhớ khi đổi thời lượng một việc đang có giờ."""
    op, a = c.op, c.op.args
    broken = None
    keeps_slot = not a.get("clear_time") and a.get("status") not in ("later", "inbox")
    if t.status == "scheduled" and t.date and t.start is not None and a.get("duration") is not None and keeps_slot:
        slots[op.id] = {(t.date, t.start, a["duration"])}
        broken = memory.violation(memories, t.date, t.start, a["duration"], a.get("label_id") or t.label_id)
    args = {k: v for k, v in a.items() if k not in FLAG_KEYS} | c.flags
    if broken:
        args["breaks_rule"] = broken.text
    return op.model_copy(update={"args": args, "risk": "medium" if broken or c.flags.get("conflicts") else op.risk})


def _sessions_before_series(ctx: Ctx, ops: list[Op]) -> list[Op]:
    """ "Đổi cả chuỗi sang 19h, riêng thứ 4 này nghỉ": đề xuất cho một buổi đứng trước đề xuất đổi chính chuỗi đó. App tách chuỗi khi
    đổi mẫu nên id của buổi cũ mất; sửa buổi trước thì buổi thành ngoại lệ và được giữ. Thứ tự các mục khác không đổi."""
    out = list(ops)
    for op in ops:
        if op.type not in ("move_series", "reschedule_series", "update_series"):
            continue
        sid = op.args.get("source_series_id") or op.args.get("series_id")
        sessions = [i for i, o in enumerate(out) if o.type in SESSION_OPS and (session_key(ctx, o.args.get("task_id")) or ("",))[0] == sid]
        at = out.index(op)
        if sessions and sessions[-1] > at:
            out.insert(sessions[-1], out.pop(at))
    return out


def _validate_ops(snap: Snapshot, ops: list[Op], slots: Slots, withdrawn: Sequence[str]) -> tuple[list[Op], list[str]]:
    """Kiểm lại toàn bộ đề xuất bằng mã thuần, không tin vào việc từng công cụ đã kiểm.

    Phát lại từng đề xuất trên một ảnh chụp sạch; cái nào sai (loại lạ, id không có, vi phạm thật như ngày đã qua hay
    ngoài lưới Lịch, trùng việc) bị bỏ kèm lý do. Mọi cờ (after_due, breaks_rule, conflicts, over_capacity, off_hours,
    long_duration) được tính lại ở đây, không tin cờ có sẵn. Trùng giờ và quá tải chỉ được thành cờ khi mô hình đánh dấu
    user_specified (người dùng nói rõ giờ đó, kể cả "30 phút nữa"); còn lại vẫn là lỗi. Mã không đọc câu chữ để đoán điều này.
    """
    ctx = Ctx(snap=snap, forgotten=gone_memory_ids(ops), replanned=replanned_keys(ops), withdrawn_ids=list(withdrawn))
    notes: list[str] = []
    seen: set[str] = set()
    waiting = _sessions_before_series(ctx, ops[:MAX_OPS])
    while waiting:
        # Đổi ý về một bản nháp thì bản thay đứng cuối danh sách, sau đề xuất dựa vào chỗ nó nhường ra. Mục chưa đặt được thì
        # xét lại sau khi các mục khác đã vào chỗ; app áp theo đúng thứ tự trả ra ở đây.
        blocked: list[tuple[Op, str]] = []
        for op in waiting:
            c = _check(ctx, op, seen, slots)
            if c.err:
                blocked.append((op, f"Bỏ đề xuất “{c.op.preview}”: {c.err}"))
                continue
            if c.task_id:
                seen.add(c.task_id)
            if op.type in ("schedule", "move", "add_task"):
                c.op = _flag_placed(ctx.memories, c, slots)
            elif op.type == "update_task" and c.task:
                c.op = _flag_updated(ctx.memories, c, c.task, slots)
            ctx.ops.append(c.op)
        if len(blocked) == len(waiting):
            notes += [note for _, note in blocked]
            break
        waiting = [op for op, _ in blocked]
    if len(ops) > MAX_OPS:
        notes.append(f"Chỉ giữ {MAX_OPS} đề xuất đầu tiên.")
    return list(ctx.ops), notes


def guard_ops(
    snap: Snapshot,
    ops: list[Op],
    withdrawn: Sequence[str] = (),
) -> tuple[list[Op], list[str]]:
    """Đề xuất còn hợp lệ kèm cờ, và lý do của các mục bị bỏ. Mục trái một luật mới trong cùng lượt mang cờ incompatible_with."""
    # dùng lại đúng các khoảng bước kiểm đã đi qua, không phát lại cả kế hoạch cho từng luật
    slots: Slots = {}
    kept, notes = _validate_ops(snap, ops, slots, withdrawn)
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
        own_label = op.args.get("label_id") or place_changes(op.args).get("label_id") or op.args.get("source_label_id")
        label_id = own_label or (task.label_id if task else None)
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
