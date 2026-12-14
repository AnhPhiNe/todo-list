"""Đồ thị LangGraph của Trợ lý Nhịp.

START → plan ⇄ tools (tối đa max_steps) → guard → approve (interrupt, chờ người dùng duyệt) → END
"""

from __future__ import annotations

import json
import re
import time
from dataclasses import dataclass
from datetime import date
from typing import Annotated, Any, Protocol, TypedDict

from langchain_core.messages import AIMessage, AnyMessage, HumanMessage, SystemMessage, ToolMessage
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.graph.message import add_messages
from langgraph.types import interrupt

from . import memory
from .budget import BUDGET_STOP_TEXT
from .grounding import compound, op_recheck, source_for
from .images import sized_content, with_turn_image
from .intent import MEMORY, TurnReview, action_of, compact_schema, content, declared_digits, mismatch, review_quotes, words
from .intent import schema as intent_schema
from .prompts import DEFAULT_MAX_STEPS, INTENT_POLICY, context_prompt, static_prompt
from .schemas import ConfirmRecord, Memory, Op, Snapshot
from .timeparse import fold
from .tools import (
    BY_NAME,
    FLAG_KEYS,
    LONG_DURATION,
    MAX_DURATION,
    MAX_OPS,
    SERIES_OPS,
    Ctx,
    alias_args,
    destination_of,
    duplicate_draft,
    forget_error,
    label_args,
    openai_tool_schemas,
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


class ChatModel(Protocol):
    def bind_tools(self, tools: list[dict[str, Any]]) -> Any: ...


class State(TypedDict, total=False):
    messages: Annotated[list[AnyMessage], add_messages]
    snapshot: dict[str, Any]
    ops: list[dict[str, Any]]
    steps: int
    guard_notes: list[str]
    windows: dict[str, list[list[int]]]
    # mô hình đã rút lại các đề xuất chưa duyệt của lượt trước (withdraw_pending)
    withdraw_pending: bool
    follow_up: str | None
    withdrawn_drafts: list[str]
    last_draft_number: int
    tools_ms: float
    guard_ms: float
    requests: dict[str, dict[str, Any]]
    other: list[dict[str, Any]]
    links: dict[str, str]
    review_quotes: dict[str, str]
    failures: dict[str, int]
    adopted: dict[str, list[str]]
    # câu hỏi chờ xác nhận của lượt (finalize_plan.confirm), gửi về app cùng sự kiện final
    confirm: dict[str, Any] | None
    # mã các mục thẻ cũ đã rút (withdraw_pending.pending_ids)
    withdrawn_ids: list[str]
    stopped: bool
    decisions: list[dict[str, Any]] | None
    # lượt này người dùng gửi kèm một ảnh; bản thân ảnh không nằm trong trạng thái (xem images.current_image)
    image_turn: bool


def _snap(state: State) -> Snapshot:
    return Snapshot.model_validate(state["snapshot"])


RECHECK_OPS = frozenset({"schedule", "move", "add_task", "update_task", "remember"})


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
    memory_message: str | None = None,
    quotes: dict[str, str] | None = None,
) -> tuple[list[Op], list[str]]:
    """Kiểm lại toàn bộ đề xuất bằng mã thuần, không tin vào việc từng công cụ đã kiểm.

    Phát lại từng đề xuất trên một ảnh chụp sạch; cái nào sai (loại lạ, id không có, vi phạm thật như ngày đã qua hay
    ngoài lưới Lịch, trùng việc) bị bỏ kèm lý do. Mọi cờ (after_due, breaks_rule, conflicts, over_capacity, off_hours,
    long_duration) được tính lại ở đây, không tin cờ có sẵn. Trùng giờ và quá tải chỉ được thành cờ khi đề xuất đánh dấu
    user_specified (người dùng nói rõ giờ đó); còn lại vẫn là lỗi.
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
                    if not user_specified and a["date"] == t.due and past_deadline(a["date"], a["start"], t.duration, t.due, t.due_time):
                        err = "giờ tự xếp vượt giờ hạn chót"
            elif "original_date" in a and (a.get("original_date") != t.date or a.get("original_start") != t.start):
                err = "điều kiện ngày giờ gốc không khớp với việc"
            if not err and t:
                # bất biến 1 và 3 phát lại trên ảnh chụp sạch: kế hoạch tuần mang cờ group (chọn cả nhóm cùng tên)
                kind = "plan" if "group" in a else op.type
                group, bulk = a.get("group") is True, a.get("declared_group") is True
                found = target_error(ctx, kind, t.id, a.get("evidence"), group, destination_of(op.type, a), bulk)
                err = found["error"] if found else None
            if not err and t:
                task_seen = t.id
                a = _with_peers(ctx, a, t)
                op = op.model_copy(update={"args": a})
        elif op.type == "update_task":
            err, t = update_task_error(ctx, a)
            if not err and t and t.id in seen_tasks:
                err = "hai đề xuất cho cùng một việc"
            bulk = a.get("declared_group") is True
            if (
                not err
                and t
                and (found := target_error(ctx, "update_task", t.id, a.get("evidence"), False, destination_of(op.type, a), bulk))
            ):
                err = found["error"]
            if not err and t:
                a = _with_peers(ctx, a, t)
                op = op.model_copy(update={"args": a})
                task_seen = t.id
                flags = update_flags(ctx, a, t)
        elif op.type == "remember":
            said = ctx if memory_message is None else Ctx(snap=snap, user_message=memory_message)
            err = remember_error(said, a, ctx.ops)
            if not err and a.get("alias") is not None:
                # alias_disambiguated chỉ đúng khi kiểm tra evidence vừa qua: tính lại, không tin cờ có sẵn
                a = {k: v for k, v in a.items() if k not in ("alias_disambiguated", "peer_ids")} | alias_args(ctx, a)
                op = op.model_copy(update={"args": a})
        elif op.type == "forget":
            err = forget_error(ctx, a.get("memory_id", ""), ctx.ops)
        elif op.type == "add_task":
            title = a.get("title")
            dur = a.get("duration")
            if not isinstance(title, str) or not title.strip():
                err = "tên việc không hợp lệ"
            elif duplicate_draft(ctx, title, a.get("date")):
                err = "đã có việc cùng tên và ngày trong lượt"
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
            risky = due or m or flags.get("conflicts") or (flags.get("off_hours") and not user_specified)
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
        if quotes and op.id in quotes and op.type in RECHECK_OPS:
            # Reading Vietnamese wording may be wrong: it only leaves the row unticked with a reason, never drops the op.
            said = (memory_message or user_message) if op.type == "remember" else user_message
            task = ctx.task(op.args.get("task_id", "")) if op.args.get("task_id") else None
            clean = {k: v for k, v in op.args.items() if k != "recheck"}
            note = op_recheck(op.type, clean, source_for(said, quotes[op.id]), ctx.today, task, reminders=snap.supports_remind_before)
            op = op.model_copy(update={"args": clean | ({"recheck": note} if note else {}), "risk": "medium" if note else op.risk})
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
    memory_message: str | None = None,
    quotes: dict[str, str] | None = None,
) -> tuple[list[Op], list[str]]:
    """memory_message: what a remembered quote must come from (the previous message only after an explicit yes)."""
    # Reuse the exact occurrence intervals visited by validation; never replay the full plan per rule.
    slots: dict[str, set[tuple[str, int, int]]] = {}
    kept, notes = _validate_ops(snap, ops, windows, user_message, slots, memory_message, quotes)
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


def schema_budget(schemas: list[dict[str, Any]]) -> int:
    # Match compact JSON over the wire, plus the existing provider envelope allowance.
    return len(json.dumps(schemas, ensure_ascii=False, separators=(",", ":")).encode("utf-8")) + 4096


_BASE_REQUEST_BYTES = schema_budget(openai_tool_schemas())


def _json_bytes(value: Any) -> int:
    return len(json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))


def _msg_bytes(message: AnyMessage) -> int:
    # Tool outputs and call arguments are themselves JSON strings inside the provider request.
    # Image data URLs are excluded: image tokens have their own reserve (llm.check_payload excludes them the same way).
    size = _json_bytes(sized_content(message.content)) + 128
    for call in getattr(message, "tool_calls", []) or []:
        size += _json_bytes({"name": call["name"], "call_id": call["id"], "arguments": json.dumps(call["args"], ensure_ascii=False)}) + 64
    return size


def _compact_tool_msg(message: ToolMessage, budget: int = 0) -> ToolMessage:
    """Keep result rows usable and linked to their call; measure the escaped output, including multibyte text."""
    marker = {"truncated": True, "tool": message.name or "tool"}

    def replacement(payload: dict[str, Any]) -> ToolMessage:
        return message.model_copy(update={"content": json.dumps(payload, ensure_ascii=False, separators=(",", ":"))})

    summary = replacement(marker)
    if not budget or _msg_bytes(summary) >= budget:
        return summary
    raw = message.content if isinstance(message.content, str) else text_of(message.content)
    try:
        data = json.loads(raw)
    except ValueError:
        return summary
    if not isinstance(data, dict):
        return summary
    lists = [value for value in data.values() if isinstance(value, list)]
    if not lists:
        return summary
    lo, hi = 0, max(map(len, lists))
    best = summary
    while lo <= hi:
        mid = (lo + hi) // 2
        subset = {key: value[:mid] if isinstance(value, list) else value for key, value in data.items()}
        candidate = replacement({**subset, **marker})
        if _msg_bytes(candidate) <= budget:
            best = candidate
            lo = mid + 1
        else:
            hi = mid - 1
    return best


def _fit_messages(
    sys_msg: SystemMessage,
    msgs: list[AnyMessage],
    max_input_bytes: int,
    *,
    overhead_bytes: int = _BASE_REQUEST_BYTES,
) -> list[AnyMessage]:
    out = list(msgs)
    limit = max_input_bytes - overhead_bytes - _msg_bytes(sys_msg)
    size = sum(map(_msg_bytes, out))
    if size <= limit:
        return out

    # Remove prior turns as units so each retained tool output still has its assistant call.
    while size > limit:
        next_human = next((i for i, msg in enumerate(out) if i and isinstance(msg, HumanMessage)), None)
        if next_human is None:
            break
        size -= sum(map(_msg_bytes, out[:next_human]))
        del out[:next_human]

    tail = len(out)
    while tail and isinstance(out[tail - 1], ToolMessage):
        tail -= 1
    for i, msg in enumerate(out):
        if size <= limit:
            break
        if not isinstance(msg, ToolMessage):
            continue
        old_size = _msg_bytes(msg)
        # Preserve the newest results when possible. The budget excludes every other retained message.
        allowance = max(0, limit - (size - old_size)) if i >= tail else 0
        compact = _compact_tool_msg(msg, allowance)
        saved = old_size - _msg_bytes(compact)
        if saved > 0:
            out[i] = compact
            size -= saved

    # Large historical call arguments may still overflow after shortening their results.
    # Drop whole completed rounds, preserving the current question and newest tool exchange.
    while size > limit and len(out) > 1 and isinstance(out[1], AIMessage):
        end = 2
        while end < len(out) and isinstance(out[end], ToolMessage):
            end += 1
        if end == len(out):
            break
        size -= sum(map(_msg_bytes, out[1:end]))
        del out[1:end]
    return out


def compact_history(messages: list[AnyMessage]) -> list[AnyMessage]:
    """Shorten older prose only. Preserve user instructions, outcomes and every current tool round."""
    humans = [i for i, m in enumerate(messages) if isinstance(m, HumanMessage)]
    if len(humans) < 4:
        return messages
    result = list(messages)
    for i, m in enumerate(result[: humans[-3]]):
        if not isinstance(m, AIMessage) or m.tool_calls or not isinstance(m.content, str) or len(m.content) <= 600:
            continue
        prose, marker, outcome = m.content.partition("[Kết quả:")
        if marker and ("chưa duyệt" in outcome or "bỏ qua" in outcome):
            continue
        result[i] = m.model_copy(update={"content": prose[:500] + "…" + marker + outcome})
    return result


STATIC_BREAKPOINT: dict[str, str] = {"mode": "explicit"}


def prompt_messages(
    snap: Snapshot,
    messages: list[AnyMessage],
    *,
    max_steps: int = DEFAULT_MAX_STEPS,
    max_input_bytes: int = 128_000,
    extra_bytes: int = 0,
    require_intent: bool = False,
    note: str = "",
) -> list[AnyMessage]:
    """Danh sách message gửi mô hình, xếp để tiền tố trúng đệm prompt của OpenAI (đệm theo tiền tố chính xác).

    [lời nhắc cố định] + lịch sử + [khối bối cảnh] + câu người dùng của lượt + các vòng công cụ của lượt.
    - Message đầu chỉ có phần cố định: giống hệt byte giữa mọi người dùng, mọi thời điểm (cùng định nghĩa công cụ).
    - Khối bối cảnh (ngày giờ, lịch, nhãn, điều đã nhớ) đứng ngay trước câu người dùng mới nhất, sau lịch sử: lượt sau của
      cùng cuộc trò chuyện còn dùng lại được phần lịch sử chung.
    - Trong một lượt nhiều bước, ảnh chụp không đổi nên danh sách bước sau bắt đầu đúng bằng danh sách bước trước
      (trừ khi phải cắt bớt vì quá cỡ).
    """
    # Điểm lưu đệm tường minh ngay cuối phần cố định. Với gpt-5.6 trở lên, đệm ngầm định chỉ tra lại ở cuối tin nhắn và cuối
    # nhóm tin hệ thống/developer liền nhau ở đầu; khi chưa có lịch sử, khối bối cảnh nối liền phía sau nên điểm ngầm định rơi
    # sau dữ liệu riêng của từng người và lần gọi đầu mỗi lượt không bao giờ trúng đệm. Điểm này cho mọi lượt dùng lại phần cố định.
    sys_msg = SystemMessage(
        content=[
            {
                "type": "text",
                "text": static_prompt(max_steps) + (INTENT_POLICY if require_intent else ""),
                "prompt_cache_breakpoint": STATIC_BREAKPOINT,
            }
        ]
    )
    ctx_msg = SystemMessage(context_prompt(snap) + (f"\n{note}\n" if note else ""))
    out = _fit_messages(sys_msg, list(messages), max_input_bytes, overhead_bytes=_BASE_REQUEST_BYTES + extra_bytes + _msg_bytes(ctx_msg))
    at = next((i for i in range(len(out) - 1, -1, -1) if isinstance(out[i], HumanMessage)), len(out))
    return [sys_msg, *out[:at], ctx_msg, *out[at:]]


def _strip_titles(node: Any) -> Any:
    """Pydantic repeats every field and model name as "title"; the model never needs it."""
    if isinstance(node, list):
        return [_strip_titles(value) for value in node]
    if isinstance(node, dict):
        return {key: _strip_titles(value) for key, value in node.items() if not (key == "title" and isinstance(value, str))}
    return node


def bound_schemas(require_intent: bool = False) -> list[dict[str, Any]]:
    """Tool definitions sent to the model (part of the cached prefix, so keep them small and byte-stable)."""
    schemas = _strip_titles(openai_tool_schemas())
    if require_intent:
        schemas.append(intent_schema())
    for spec in schemas:
        tool = spec["function"]
        if require_intent and tool["name"].startswith("propose_"):
            tool["parameters"]["properties"]["intent_id"] = {"type": "string"}
        if tool["name"] == "finalize_plan":
            if require_intent:
                tool["parameters"]["$defs"]["DeferredItem"]["properties"]["intent_id"] = {"type": "string"}
            tool["parameters"] = compact_schema(tool["parameters"])
    return schemas


def build_graph(
    model: ChatModel,
    max_steps: int = 10,
    checkpointer: Any | None = None,
    max_input_bytes: int = 128_000,
    require_final_plan: bool = False,
    require_intent: bool = False,
    ablate: str | None = None,
):
    """max_steps: số lần gọi mô hình tối đa mỗi lượt (khớp Settings.max_steps); lời nhắc nói đúng giới hạn này."""
    schemas = bound_schemas(require_intent)
    overhead = max(0, schema_budget(schemas) - _BASE_REQUEST_BYTES)
    bound = model.bind_tools(schemas)

    def view(state: State) -> Snapshot:
        snap = _snap(state)
        if ablate == "memory":
            return snap.model_copy(update={"memories": []})
        return snap

    async def plan(state: State) -> dict[str, Any]:
        # Ảnh gửi kèm đi cùng MỌI lần gọi model của lượt, đúng vị trí cũ trong tiền tố: từ bước 2 ảnh trúng đệm prompt.
        turn = with_turn_image(list(state["messages"]), bool(state.get("image_turn")))
        snap = view(state)
        if ablate != "context":
            turn = compact_history(turn)
        msgs = prompt_messages(
            snap,
            turn,
            max_steps=max_steps,
            max_input_bytes=max_input_bytes,
            extra_bytes=overhead,
            require_intent=require_intent,
            note=binding(turn).note() if require_intent else "",
        )
        if (
            require_final_plan
            and (state.get("ops") or state.get("withdrawn_drafts"))
            and isinstance(turn[-1], AIMessage)
            and not turn[-1].tool_calls
        ):
            msgs.append(SystemMessage("Chốt bản nháp bằng finalize_plan. Chỉ chọn op_id đã sẵn sàng; phần cần hỏi đưa vào follow_up."))
        resp = await bound.ainvoke(msgs)
        return {"messages": [resp], "steps": state.get("steps", 0) + 1}

    def tools(state: State) -> dict[str, Any]:
        started = time.perf_counter()
        bound_turn = binding(state["messages"])
        ctx = Ctx(
            snap=view(state),
            ops=[Op.model_validate(o) for o in state.get("ops", [])],
            windows=dict(state.get("windows") or {}),
            user_message=bound_turn.message,
            withdraw_pending=bool(state.get("withdraw_pending")),
            withdrawn_drafts=list(state.get("withdrawn_drafts", [])),
            last_draft_number=state.get("last_draft_number", 0),
            pending_cards=pending_cards(state["messages"]),
            withdrawn_ids=list(state.get("withdrawn_ids", [])),
        )
        last = state["messages"][-1]
        review = TurnReview(state, require_intent, ablate != "correction")
        review.bind(bound_turn)
        out: list[ToolMessage] = []
        results: list[dict[str, Any]] = []
        calls = getattr(last, "tool_calls", []) or []
        for call in calls:
            if call["name"] == "finalize_plan" and len(calls) != 1:
                result = {"error": "Gọi finalize_plan riêng sau khi đã có kết quả của mọi công cụ.", "error_code": "INVALID_ARGUMENT"}
            else:
                result = review.call(ctx, call["name"], call.get("args") or {})
            results.append(result)
            out.append(ToolMessage(content=json.dumps(result, ensure_ascii=False), tool_call_id=call["id"], name=call["name"]))
        if require_final_plan and require_intent and ctx.follow_up is None and simple_turn(state["messages"], calls, results, ctx, review):
            # One declared request, one plain draft, nothing left to say: close the turn without another model call.
            review.call(ctx, "finalize_plan", {"ready_ids": [ctx.ops[0].id]})
        return {
            "messages": out,
            "requests": review.requests,
            "other": review.other,
            "links": review.links,
            "failures": review.failures,
            "adopted": review.adopted,
            "confirm": ctx.confirm,
            "withdrawn_ids": ctx.withdrawn_ids,
            "stopped": review.stopped,
            "tools_ms": state.get("tools_ms", 0) + 1000 * (time.perf_counter() - started),
            "ops": [o.model_dump() for o in ctx.ops],
            "windows": ctx.windows,
            "withdraw_pending": ctx.withdraw_pending,
            "withdrawn_drafts": ctx.withdrawn_drafts,
            "follow_up": ctx.follow_up,
            "last_draft_number": ctx.last_draft_number,
        }

    def route(state: State) -> str:
        last = state["messages"][-1]
        calls = getattr(last, "tool_calls", [])
        if len(calls) == 1 and calls[0]["name"] == "finalize_plan":
            return "tools"
        if isinstance(last, AIMessage) and last.tool_calls and state.get("steps", 0) < max_steps:
            return "tools"
        if (
            require_final_plan
            and (state.get("ops") or state.get("withdrawn_drafts"))
            and text_of(last.content) != BUDGET_STOP_TEXT
            and state.get("steps", 0) < max_steps
        ):
            previous = state["messages"][-2]
            if not isinstance(previous, AIMessage) or previous.tool_calls:
                return "plan"
        return "guard"

    def guard(state: State) -> dict[str, Any]:
        started = time.perf_counter()
        ops = [Op.model_validate(o) for o in state.get("ops", [])]
        snap = view(state)
        bound_turn = binding(state["messages"])
        links = state.get("links", {})
        items = state.get("requests", {})
        quotes = review_quotes(state, date.fromisoformat(snap.today))
        kept, notes = guard_ops(snap, ops, state.get("windows"), bound_turn.message, bound_turn.memory_message, quotes)
        if require_intent:
            adopted = state.get("adopted") or {}
            invalid = [
                op for op in kept if links.get(op.id) not in items or mismatch(items[links[op.id]], op, adopted.get(links[op.id], ()))
            ]
            kept = [op for op in kept if op not in invalid]
            notes.extend(f"Bỏ đề xuất “{op.preview}”: chưa khớp yêu cầu" for op in invalid)
        update: dict[str, Any] = {"ops": [o.model_dump() for o in kept], "guard_notes": notes, "review_quotes": quotes}
        last = state["messages"][-1]
        answered = isinstance(last, AIMessage) and not last.tool_calls
        withdrawn = ["Bản nháp đã rút:", *state["withdrawn_drafts"]] if state.get("withdrawn_drafts") else []
        if state.get("follow_up") is not None:
            # finalize_plan (of the model, or the code's own after a repeated error) chose what reaches the card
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
            if any(
                op.type in ("schedule", "move", "add_task") and op.args.get("off_hours") and not op.args.get("user_specified")
                for op in kept
            ):
                summary.append("Giờ gợi ý ngoài 08:00–22:00 cần bạn tự chọn trước khi duyệt.")
            if any(op.args.get("recheck") for op in kept):
                summary.append("Có đề xuất cần kiểm tra lại. Hãy xem lý do và tích riêng từng mục nếu đúng ý bạn.")
            if notes:
                summary.append("Một số mục không còn hợp lệ nên đã được bỏ khỏi thẻ.")
            if any(op.args.get("incompatible_with") for op in kept):
                summary.append("Có việc trái luật ghi nhớ trong cùng lượt. Chọn luật hoặc chọn việc; hai mục này không áp cùng nhau.")
            summary.extend(withdrawn)
            if state["follow_up"]:
                summary.append(state["follow_up"])
            record = state.get("confirm")
            update["messages"] = [assistant_message("\n".join(summary), record)]
        elif state.get("stopped"):
            update["ops"] = []
            update["messages"] = [AIMessage("\n".join([STOP_TEXT, *withdrawn]))]
        elif require_final_plan and (ops or state.get("withdrawn_drafts")):
            update["ops"] = []
            if text_of(last.content) != BUDGET_STOP_TEXT:
                update["messages"] = [AIMessage("\n".join([UNSETTLED_TEXT, *withdrawn]))]
        elif require_intent and state.get("requests"):
            # Declared requests that never reached finalize_plan are named, never silently dropped.
            update["ops"] = []
            lead = text_of(last.content) if answered else UNSETTLED_TEXT
            if lead != BUDGET_STOP_TEXT:
                lines = [f"• {item['quote'][:120]}: Cần thêm thông tin." for item in state["requests"].values()]
                update["messages"] = [AIMessage("\n".join([lead, "Chưa chốt:", *lines]))]
        elif not answered:
            # hết số bước mà mô hình vẫn muốn gọi tiếp (hoặc lượt dừng ở kết quả công cụ): dừng gọn, không để câu trả lời trống
            n = len(kept)
            text = (
                f"Mình đã soạn {n} đề xuất, bạn xem bên dưới nhé. Muốn xếp thêm thì nhắn mình tiếp."
                if n
                else "Việc này cần nhiều bước hơn mình được phép trong một lượt. Bạn hỏi cụ thể hơn (một ngày, vài việc) nhé."
            )
            update["messages"] = [AIMessage(text)]
        update["guard_ms"] = 1000 * (time.perf_counter() - started)
        return update

    def route_after_guard(state: State) -> str:
        return "approve" if state.get("ops") else END

    def approve(state: State) -> dict[str, Any]:
        decisions = interrupt({"ops": state["ops"]})
        return {"decisions": decisions}

    g = StateGraph(State)
    g.add_node("plan", plan)
    g.add_node("tools", tools)
    g.add_node("guard", guard)
    g.add_node("approve", approve)
    g.add_edge(START, "plan")
    g.add_conditional_edges("plan", route, {"tools": "tools", "guard": "guard", "plan": "plan"})
    g.add_conditional_edges(
        "tools",
        lambda s: "guard" if s.get("stopped") or s.get("follow_up") is not None or s["steps"] >= max_steps else "plan",
        {"guard": "guard", "plan": "plan"},
    )
    g.add_conditional_edges("guard", route_after_guard, {"approve": "approve", END: END})
    g.add_edge("approve", END)
    return g.compile(checkpointer=checkpointer or InMemorySaver())


STOP_TEXT = "Mình chưa chắc đã hiểu đúng ý bạn. Bạn nói rõ giúp mình việc nào và vào lúc nào nhé?"
UNSETTLED_TEXT = "Mình chưa chốt được phương án ở lượt này. Bạn muốn ưu tiên việc nào trước?"
PENDING_MARK = "[Kết quả: người dùng chưa duyệt"
# Mã mục trên thẻ chưa duyệt do app ghi: "[Kết quả: người dùng chưa duyệt …: 12.op1: Xếp … | 12.op2: …]"
_PENDING_ITEM = re.compile(r"(\d+\.op\d+): ([^|\]]*)")
# Khóa của bản ghi câu hỏi chờ xác nhận trên AIMessage (không gửi cho OpenAI).
RECORD_KEY = "nhip_confirm"
# Trả lời ngắn cho câu hỏi chọn ("Buổi tối cơ") mang theo câu người dùng ngay trước làm user_message. Đếm từ, không đọc chữ.
SHORT_REPLY_WORDS = 6
# Công cụ đọc phục vụ soạn nháp. Lượt có công cụ đọc khác (tóm tắt ngày, thống kê…) là lượt cần mô hình viết câu trả lời.
DRAFT_READS = frozenset({"declare_requests", "get_tasks", "find_free_slots", "resolve_when", "get_calendar"})
# Ghi nhớ, quên luôn để mô hình chốt: câu trả lời phải nói rõ đã hiểu đúng điều cần nhớ.
SIMPLE_OPS = frozenset({"add_task", "schedule", "move", "update_task", "complete"})
# Một lời đồng ý rõ ràng (tập đóng, sau khi bỏ dấu và dấu câu). Chỉ lời này mới nhận một bản ghi confirm của lượt trước;
# "Thôi khỏi", "Không cần đâu", "Đừng"… đóng bản ghi đó.
AFFIRMATIVE = frozenset(
    {
        "co", "u", "um", "uh", "uhm", "ok", "oke", "okay", "okie", "vang", "da", "da co", "dong y", "duoc", "dc",
        "dung roi", "u dung roi", "co dung roi", "nho di", "nho luon", "nho giup minh", "luu di", "luu luon", "co nho di",
        "co nho luon", "u nho di", "u nho luon", "ok nho di", "ok nho luon", "co luu di", "u luu di", "ok luu di",
        "duoc nho di", "dong y nho di",
    }
)  # fmt: skip
_POLITE = frozenset({"nhe", "nha", "a", "ban", "minh", "nhe ban", "di ban", "luon nhe"})


def assistant_message(content: str, record: dict[str, Any] | None = None) -> AIMessage:
    """Lượt của Trợ lý trong lịch sử; record: câu hỏi chờ xác nhận còn mở của lượt đó."""
    return AIMessage(content, additional_kwargs={RECORD_KEY: record} if record else {})


def history_message(role: str, content: str, pending: ConfirmRecord | dict[str, Any] | None = None) -> AnyMessage:
    if role == "user":
        return HumanMessage(content)
    record = pending.model_dump() if isinstance(pending, ConfirmRecord) else pending
    return assistant_message(content, record)


def history_messages(history: list[dict[str, Any]]) -> list[AnyMessage]:
    """Only the most recent assistant reply can bind a new turn, including offline replay."""
    turns = history[-10:]
    return [history_message(t["role"], t["content"], t.get("pending") if i == len(turns) - 1 else None) for i, t in enumerate(turns)]


def _previous_turn(messages: list[AnyMessage]) -> tuple[HumanMessage, AIMessage] | None:
    """(câu người dùng, câu trả lời) của lượt ngay trước lượt hiện tại, hoặc None."""
    humans = [i for i, m in enumerate(messages) if isinstance(m, HumanMessage)]
    if not humans or humans[-1] < 2:
        return None
    current = humans[-1]
    said, reply = messages[current - 2], messages[current - 1]
    if not isinstance(said, HumanMessage) or not isinstance(reply, AIMessage) or reply.tool_calls:
        return None
    return said, reply


def affirmative(reply: str) -> bool:
    """Câu trả lời là một lời đồng ý trong tập đóng ("Có", "Ừ nhớ đi", "Ok nhé"), không phải từ chối hay ý khác."""
    text = " ".join(re.sub(r"[^a-z0-9]+", " ", fold(reply)).split())
    return text in AFFIRMATIVE or any(text.endswith(" " + tail) and text[: -len(tail) - 1] in AFFIRMATIVE for tail in _POLITE)


def current_text(messages: list[AnyMessage]) -> str:
    said = [text_of(m.content) for m in messages if isinstance(m, HumanMessage)]
    return said[-1] if said else ""


def open_record(reply: AIMessage) -> dict[str, Any] | None:
    """Bản ghi câu hỏi của lượt trả lời đó nếu còn mở: chưa có thẻ nào được duyệt hay bỏ qua, và đúng cấu trúc."""
    text = text_of(reply.content)
    if "[Kết quả:" in text and PENDING_MARK not in text:
        return None
    raw = reply.additional_kwargs.get(RECORD_KEY)
    if not isinstance(raw, dict):
        return None
    try:
        return ConfirmRecord.model_validate(raw).model_dump()
    except ValueError:
        return None


@dataclass(frozen=True)
class Binding:
    """Lời người dùng ở lượt này gắn với gì của lượt trước (bất biến 5). Không đọc chữ: chỉ bản ghi, dấu thẻ chưa duyệt
    và tập đóng các lời đồng ý."""

    current: str = ""
    said: str = ""  # câu người dùng của lượt ngay trước
    record: dict[str, Any] | None = None  # bản ghi còn mở của câu trả lời ngay trước
    affirmed: bool = False  # bản ghi confirm + lời đồng ý: sổ yêu cầu đúng bằng yêu cầu đã ghi
    pending_card: bool = False  # câu trả lời ngay trước còn thẻ chưa duyệt ("thêm/sửa" nối vào thẻ đó)

    @property
    def previous(self) -> str:
        """Câu trước được trích (quote) khi: bản ghi choose còn mở, hoặc không có bản ghi mà còn thẻ chưa duyệt."""
        if self.record:
            return self.said if self.record["kind"] == "choose" else ""
        return self.said if self.pending_card else ""

    @property
    def short_reply(self) -> bool:
        return len(words(self.current)) <= SHORT_REPLY_WORDS

    @property
    def message(self) -> str:
        if self.affirmed:
            return self.record["intent"]["quote"] + " " + self.current
        if self.previous and self.short_reply:
            return self.previous + " " + self.current
        return self.current

    @property
    def memory_message(self) -> str:
        """Điều được ghi nhớ chỉ lấy ngoài câu hiện tại khi bản ghi còn mở nói về ghi nhớ và người dùng đồng ý (confirm)
        hoặc đang chọn phần còn trống của nó (choose); khi đó chỉ lấy đúng câu trích trong bản ghi."""
        record = self.record
        if record and record["intent"]["action"] in MEMORY and (self.affirmed or record["kind"] == "choose"):
            return record["intent"]["quote"] + " " + self.current
        return self.current

    def note(self) -> str:
        """Ghi chú cho mô hình (khối bối cảnh) về yêu cầu đã hỏi ở lượt trước."""
        if not self.record:
            return ""
        request = json.dumps(self.record["intent"], ensure_ascii=False)
        if self.affirmed:
            return f"Người dùng vừa đồng ý câu hỏi trước. Sổ yêu cầu đã có mục c = {request}. Soạn đúng mục này, không khai báo thêm."
        if self.record["kind"] == "choose":
            return f"Câu này trả lời câu hỏi chọn trước ({request}): chỉ điền phần còn trống, giữ action, target_id và giá trị đã có."
        return f"Người dùng không trả lời đồng ý câu hỏi trước ({request}): không tạo lại đúng yêu cầu đó; làm theo câu hiện tại."


def binding(messages: list[AnyMessage]) -> Binding:
    current = current_text(messages)
    previous = _previous_turn(messages)
    if not previous:
        return Binding(current=current)
    said, reply = previous
    record = open_record(reply)
    affirmed = bool(record and record["kind"] == "confirm" and affirmative(current))
    return Binding(current, text_of(said.content), record, affirmed, PENDING_MARK in text_of(reply.content))


def open_request(messages: list[AnyMessage]) -> str:
    """Câu người dùng của lượt trước khi lượt này được phép trích nó (bản ghi choose còn mở, hoặc thẻ chưa duyệt)."""
    return binding(messages).previous


def last_user_text(messages: list[AnyMessage], *, memory: bool = False) -> str:
    """Câu người dùng gửi ở lượt này, kèm phần lượt trước mà nó được phép gắn vào (xem Binding). Lời của Trợ lý không bao
    giờ được tính. memory=True: điều được ghi nhớ chỉ lấy từ câu hiện tại, trừ khi bản ghi ghi nhớ còn mở được đồng ý."""
    bound = binding(messages)
    return bound.memory_message if memory else bound.message


def pending_cards(messages: list[AnyMessage]) -> dict[str, str]:
    """Mục trên các thẻ cũ còn chờ duyệt, theo mã app ghi trong lịch sử. Ghi chú kiểu cũ (không mã) thì cả thẻ một mã."""
    cards: dict[str, str] = {}
    last_human = max((i for i, m in enumerate(messages) if isinstance(m, HumanMessage)), default=len(messages))
    for turn, message in enumerate(messages[:last_human]):
        if not isinstance(message, AIMessage) or message.tool_calls:
            continue
        text = text_of(message.content)
        if PENDING_MARK not in text:
            continue
        marker = text[text.index(PENDING_MARK) :]
        items = _PENDING_ITEM.findall(marker)
        if items:
            cards.update({key: preview.strip()[:120] for key, preview in items})
        else:
            cards[f"prev{turn}"] = "Các đề xuất chưa duyệt của lượt trước"
    return cards


def simple_turn(messages: list[AnyMessage], calls: list[dict], results: list[dict], ctx: Ctx, review: TurnReview) -> bool:
    """Lượt một yêu cầu, một bản nháp sạch vừa tạo ở vòng này, và câu trích của yêu cầu phủ hết lời người dùng."""
    if len(review.requests) != 1 or len(ctx.ops) != 1 or ctx.withdrawn_drafts or ctx.withdraw_pending:
        return False
    if review.carried or review.failures or review.other:
        return False  # lượt nối tiếp lượt trước: để mô hình chốt và nói rõ
    item = next(iter(review.requests.values()))
    op = ctx.ops[0]
    if any(op.args.get(key) for key in ("rival_ids", "peer_ids", "evidence", "discard", "clear_time")):
        return False  # chọn giữa việc trùng tên, xóa hay bỏ giờ: để mô hình chốt và nói rõ
    # Câu hỏi hay nhiều dòng: để mô hình chốt và trả lời rõ. Phủ định, loại trừ, yêu cầu ghép do lời khai (other,
    # nhiều mục) và kiểm câu trích phủ hết lời người dùng bắt, không đoán bằng danh sách từ.
    said = review.said(ctx)
    if "?" in said or compound(said):
        return False
    if item["scope"] != "single" or review.links.get(op.id) not in review.requests or op.type not in SIMPLE_OPS:
        return False
    if item["action"] == "add_task":
        # A partial title match is not enough to skip model review.
        if not content(op.args.get("title", "")) <= content(said):
            return False
    # Unexplained digits can indicate another task, a date or a constraint.
    explained = declared_digits(item) | content(op.args.get("title") or "")
    if any(w.isdigit() for w in content(said) - explained):
        return False
    if content(review.said(ctx)) - content(item["quote"]) - declared_digits(item):
        return False  # câu trích không phủ hết lời người dùng: có thể còn yêu cầu hay câu hỏi chưa khai báo
    if action_of(op) != item["action"]:
        return False  # bản nháp khác thao tác đã khai báo (vd. thêm mới thành xếp việc có sẵn): để mô hình giải thích
    if op.risk != "low" or any(key in op.args for key in (*FLAG_KEYS, "incompatible_with")):
        return False
    if op.type == "add_task" and op.args.get("start") is None:
        return False  # lưu không giờ hay hỏi giờ là lựa chọn của mô hình
    if not any(r.get("op_id") == op.id and set(r) == {"ok", "op_id", "preview"} for r in results):
        return False
    if any(r.get("error") for r in results) or not all(c["name"] == "declare_requests" or c["name"].startswith("propose_") for c in calls):
        return False
    current = max(i for i, m in enumerate(messages) if isinstance(m, HumanMessage))
    used = {c["name"] for m in messages[current:] for c in (getattr(m, "tool_calls", None) or [])}
    return all(name in DRAFT_READS or name.startswith("propose_") for name in used)


def final_text(messages: list[AnyMessage]) -> str:
    """Câu trả lời của lượt hiện tại (sau câu người dùng mới nhất); không bao giờ là câu trả lời của lượt trước."""
    start = max((i for i, m in enumerate(messages) if isinstance(m, HumanMessage)), default=-1)
    for m in reversed(messages[start + 1 :]):
        if isinstance(m, AIMessage) and not m.tool_calls:
            return text_of(m.content)
    return ""


def text_of(content: Any) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return "".join(p.get("text", "") if isinstance(p, dict) else str(p) for p in content)
    return ""


__all__ = ["build_graph", "guard_ops", "final_text", "prompt_messages", "text_of", "BY_NAME"]
