"""Đồ thị LangGraph của Trợ lý Nhịp.

START → plan ⇄ tools (tối đa max_steps) → guard → approve (interrupt, chờ người dùng duyệt) → END
"""

from __future__ import annotations

import hashlib
import json
import re
import time
from collections import Counter
from datetime import date
from typing import Annotated, Any, Protocol, TypedDict

from langchain_core.messages import AIMessage, AnyMessage, HumanMessage, SystemMessage, ToolMessage
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.graph.message import add_messages
from langgraph.types import interrupt

from . import memory
from .budget import BUDGET_STOP_TEXT
from .images import sized_content, with_turn_image
from .prompts import DEFAULT_MAX_STEPS, context_prompt, static_prompt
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
    # số lần mỗi lời gọi công cụ (tên + tham số) đã lỗi trong lượt
    failures: dict[str, int]
    # mã các mục thẻ cũ đã rút (withdraw_pending.pending_ids)
    withdrawn_ids: list[str]
    decisions: list[dict[str, Any]] | None
    # lượt này người dùng gửi kèm một ảnh; bản thân ảnh không nằm trong trạng thái (xem images.current_image)
    image_turn: bool


def _snap(state: State) -> Snapshot:
    return Snapshot.model_validate(state["snapshot"])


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
                    if not user_specified and a["date"] == t.due and past_deadline(a["date"], a["start"], t.duration, t.due, t.due_time):
                        err = "giờ tự xếp vượt giờ hạn chót"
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
                "text": static_prompt(max_steps),
                "prompt_cache_breakpoint": STATIC_BREAKPOINT,
            }
        ]
    )
    ctx_msg = SystemMessage(context_prompt(snap))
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


def bound_schemas() -> list[dict[str, Any]]:
    """Tool definitions sent to the model (part of the cached prefix, so keep them small and byte-stable)."""
    return _strip_titles(openai_tool_schemas())


def build_graph(
    model: ChatModel,
    max_steps: int = 10,
    checkpointer: Any | None = None,
    max_input_bytes: int = 128_000,
    require_final_plan: bool = False,
    ablate: str | None = None,
):
    """max_steps: số lần gọi mô hình tối đa mỗi lượt (khớp Settings.max_steps); lời nhắc nói đúng giới hạn này.
    require_final_plan: lượt có bản nháp phải chốt bằng finalize_plan (máy chủ thật và bộ đánh giá đều bật)."""
    schemas = bound_schemas()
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
        msgs = prompt_messages(snap, turn, max_steps=max_steps, max_input_bytes=max_input_bytes)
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
        ctx = Ctx(
            snap=view(state),
            ops=[Op.model_validate(o) for o in state.get("ops", [])],
            windows=dict(state.get("windows") or {}),
            user_message=user_text(state["messages"]),
            withdraw_pending=bool(state.get("withdraw_pending")),
            withdrawn_drafts=list(state.get("withdrawn_drafts", [])),
            last_draft_number=state.get("last_draft_number", 0),
            pending_cards=pending_cards(state["messages"]),
            withdrawn_ids=list(state.get("withdrawn_ids", [])),
        )
        failures = dict(state.get("failures") or {})
        out: list[ToolMessage] = []
        calls = getattr(state["messages"][-1], "tool_calls", []) or []
        for call in calls:
            name, args = call["name"], call.get("args") or {}
            signature = hashlib.sha256(json.dumps([name, args], sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:16]
            if name == "finalize_plan" and len(calls) != 1:
                result = {"error": "Gọi finalize_plan riêng sau khi đã có kết quả của mọi công cụ.", "error_code": "INVALID_ARGUMENT"}
            elif failures.get(signature, 0) >= 2:
                result = {
                    "error": "Lời gọi này đã lỗi hai lần. Đừng gọi lại: hỏi người dùng hoặc trả lời bằng những gì đã có.",
                    "error_code": "REPEATED_ERROR",
                    "retryable": False,
                }
            else:
                result = run_tool(ctx, name, args)
            if result.get("error"):
                failures[signature] = failures.get(signature, 0) + 1
            out.append(ToolMessage(content=json.dumps(result, ensure_ascii=False), tool_call_id=call["id"], name=name))
        return {
            "messages": out,
            "failures": failures,
            "withdrawn_ids": ctx.withdrawn_ids,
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
        messages = state["messages"]
        kept, notes = guard_ops(snap, ops, state.get("windows"), user_text(messages))
        update: dict[str, Any] = {"ops": [o.model_dump() for o in kept], "guard_notes": notes}
        last = messages[-1]
        answered = isinstance(last, AIMessage) and not last.tool_calls
        withdrawn = ["Bản nháp đã rút:", *state["withdrawn_drafts"]] if state.get("withdrawn_drafts") else []
        if state.get("follow_up") is not None:
            # finalize_plan chose what reaches the card; code writes the summary from the surviving drafts
            update["messages"] = [AIMessage("\n".join(card_summary(snap, kept, notes, withdrawn, state["follow_up"])))]
        elif require_final_plan and (ops or state.get("withdrawn_drafts")):
            update["ops"] = []
            if text_of(last.content) != BUDGET_STOP_TEXT:
                update["messages"] = [AIMessage("\n".join([UNSETTLED_TEXT, *withdrawn]))]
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
        lambda s: "guard" if s.get("follow_up") is not None or s["steps"] >= max_steps else "plan",
        {"guard": "guard", "plan": "plan"},
    )
    g.add_conditional_edges("guard", route_after_guard, {"approve": "approve", END: END})
    g.add_edge("approve", END)
    return g.compile(checkpointer=checkpointer or InMemorySaver())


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


UNSETTLED_TEXT = "Mình chưa chốt được phương án ở lượt này. Bạn muốn ưu tiên việc nào trước?"
PENDING_MARK = "[Kết quả: người dùng chưa duyệt"
# Mã mục trên thẻ chưa duyệt do app ghi: "[Kết quả: người dùng chưa duyệt …: 12.op1: Xếp … | 12.op2: …]"
_PENDING_ITEM = re.compile(r"(\d+\.op\d+): ([^|\]]*)")
# Câu trả lời ngắn ("Buổi tối cơ", "thêm 1 cái nữa") cho câu hỏi hay thẻ chưa duyệt của lượt trước mang theo câu người dùng
# ngay trước làm user_message. Đếm từ, không đọc chữ.
SHORT_REPLY_WORDS = 6


def history_message(role: str, content: str) -> AnyMessage:
    return HumanMessage(content) if role == "user" else AIMessage(content)


def history_messages(history: list[dict[str, Any]]) -> list[AnyMessage]:
    """Mười lượt gần nhất. Trường pending của app cũ (bản ghi câu hỏi chờ xác nhận, v26–v28) bị bỏ qua."""
    return [history_message(t["role"], t["content"]) for t in history[-10:]]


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


def current_text(messages: list[AnyMessage]) -> str:
    said = [text_of(m.content) for m in messages if isinstance(m, HumanMessage)]
    return said[-1] if said else ""


def open_request(messages: list[AnyMessage]) -> str:
    """Câu người dùng của lượt trước khi câu hiện tại là câu trả lời ngắn cho câu hỏi hay thẻ chưa duyệt của lượt đó."""
    current = current_text(messages)
    previous = _previous_turn(messages)
    if not previous or len(current.split()) > SHORT_REPLY_WORDS:
        return ""
    said, reply = previous
    text = text_of(reply.content)
    asked = PENDING_MARK in text or text.split("[Kết quả:", 1)[0].rstrip().endswith("?")
    return text_of(said.content) if asked else ""


def user_text(messages: list[AnyMessage]) -> str:
    """Lời người dùng mà đề xuất được đối chiếu: câu hiện tại, nối sau câu trước khi đây là câu trả lời ngắn cho nó.
    Lời của Trợ lý không bao giờ được tính."""
    previous = open_request(messages)
    current = current_text(messages)
    return f"{previous} {current}" if previous else current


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
