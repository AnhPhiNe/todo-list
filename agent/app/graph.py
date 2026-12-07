"""Đồ thị LangGraph của Trợ lý Nhịp.

START → plan ⇄ tools (tối đa max_steps) → guard → approve (interrupt, chờ người dùng duyệt) → END
"""

from __future__ import annotations

import json
import re
from datetime import date
from typing import Annotated, Any, Protocol, TypedDict

from langchain_core.messages import AIMessage, AnyMessage, HumanMessage, SystemMessage, ToolMessage
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.graph.message import add_messages
from langgraph.types import interrupt

from . import memory
from .images import sized_content, with_turn_image
from .prompts import DEFAULT_MAX_STEPS, context_prompt, static_prompt
from .schemas import Op, Snapshot
from .tools import (
    BY_NAME,
    FLAG_KEYS,
    LONG_DURATION,
    MAX_DURATION,
    MAX_OPS,
    SERIES_OPS,
    Ctx,
    forget_error,
    label_args,
    openai_tool_schemas,
    remember_error,
    run_tool,
    slot_flags,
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
    decisions: list[dict[str, Any]] | None
    # lượt này người dùng gửi kèm một ảnh; bản thân ảnh không nằm trong trạng thái (xem images.current_image)
    image_turn: bool


def _snap(state: State) -> Snapshot:
    return Snapshot.model_validate(state["snapshot"])


def guard_ops(
    snap: Snapshot, ops: list[Op], windows: dict[str, list[list[int]]] | None = None, user_message: str = ""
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
            trial = Ctx(snap=snap, ops=list(ctx.ops), windows=ctx.windows, user_message=user_message)
            result = run_tool(trial, f"propose_{op.type}", a)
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
                    err, flags = slot_flags(ctx, a["date"], a["start"], t.duration, t.id, user_specified)
            if not err and t:
                task_seen = t.id
        elif op.type == "update_task":
            err, t = update_task_error(ctx, a)
            if not err and t and t.id in seen_tasks:
                err = "hai đề xuất cho cùng một việc"
            if not err and t:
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
                        err, flags = slot_flags(ctx, a["date"], a["start"], dur, None, user_specified)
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
                if a.get("start") is not None:
                    m = memory.violation(snap.memories, day, a["start"], a.get("duration") or 0)
                else:
                    m = memory.day_off(snap.memories, day)
            else:
                m = None
            if op.type == "add_task":
                due = a.get("due") if (a.get("due") and day and day > a["due"]) else None
            else:
                due = t.due if (t and t.due and day and day > t.due) else None
            args = {k: v for k, v in a.items() if k not in FLAG_KEYS} | flags
            if due:
                args["after_due"] = due
            if m:
                args["breaks_rule"] = m.text
            risky = due or m or flags.get("conflicts")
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
                m = memory.violation(snap.memories, t.date, t.start, a["duration"])
            args = {k: v for k, v in a.items() if k not in FLAG_KEYS} | flags
            if m:
                args["breaks_rule"] = m.text
            op = op.model_copy(update={"args": args, "risk": "medium" if m or flags.get("conflicts") else op.risk})
        ctx.ops.append(op)
        kept.append(op)
    if len(ops) > MAX_OPS:
        notes.append(f"Chỉ giữ {MAX_OPS} đề xuất đầu tiên.")
    return kept, notes


_BASE_REQUEST_BYTES = len(json.dumps(openai_tool_schemas(), ensure_ascii=False).encode("utf-8")) + 4096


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


STATIC_BREAKPOINT: dict[str, str] = {"mode": "explicit"}


def prompt_messages(
    snap: Snapshot,
    messages: list[AnyMessage],
    *,
    max_steps: int = DEFAULT_MAX_STEPS,
    max_input_bytes: int = 128_000,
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
    sys_msg = SystemMessage(content=[{"type": "text", "text": static_prompt(max_steps), "prompt_cache_breakpoint": STATIC_BREAKPOINT}])
    ctx_msg = SystemMessage(context_prompt(snap))
    out = _fit_messages(sys_msg, list(messages), max_input_bytes, overhead_bytes=_BASE_REQUEST_BYTES + _msg_bytes(ctx_msg))
    at = next((i for i in range(len(out) - 1, -1, -1) if isinstance(out[i], HumanMessage)), len(out))
    return [sys_msg, *out[:at], ctx_msg, *out[at:]]


def build_graph(model: ChatModel, max_steps: int = 10, checkpointer: Any | None = None, max_input_bytes: int = 128_000):
    """max_steps: số lần gọi mô hình tối đa mỗi lượt (khớp Settings.max_steps); lời nhắc nói đúng giới hạn này."""
    bound = model.bind_tools(openai_tool_schemas())

    async def plan(state: State) -> dict[str, Any]:
        # Ảnh gửi kèm đi cùng MỌI lần gọi model của lượt, đúng vị trí cũ trong tiền tố: từ bước 2 ảnh trúng đệm prompt.
        turn = with_turn_image(list(state["messages"]), bool(state.get("image_turn")))
        msgs = prompt_messages(_snap(state), turn, max_steps=max_steps, max_input_bytes=max_input_bytes)
        resp = await bound.ainvoke(msgs)
        return {"messages": [resp], "steps": state.get("steps", 0) + 1}

    def tools(state: State) -> dict[str, Any]:
        ctx = Ctx(
            snap=_snap(state),
            ops=[Op.model_validate(o) for o in state.get("ops", [])],
            windows=dict(state.get("windows") or {}),
            user_message=last_user_text(state["messages"]),
            withdraw_pending=bool(state.get("withdraw_pending")),
        )
        last = state["messages"][-1]
        out: list[ToolMessage] = []
        for call in getattr(last, "tool_calls", []) or []:
            result = run_tool(ctx, call["name"], call.get("args") or {})
            out.append(ToolMessage(content=json.dumps(result, ensure_ascii=False), tool_call_id=call["id"], name=call["name"]))
        return {
            "messages": out,
            "ops": [o.model_dump() for o in ctx.ops],
            "windows": ctx.windows,
            "withdraw_pending": ctx.withdraw_pending,
        }

    def route(state: State) -> str:
        last = state["messages"][-1]
        if isinstance(last, AIMessage) and last.tool_calls and state.get("steps", 0) < max_steps:
            return "tools"
        return "guard"

    def guard(state: State) -> dict[str, Any]:
        ops = [Op.model_validate(o) for o in state.get("ops", [])]
        kept, notes = guard_ops(_snap(state), ops, state.get("windows"), last_user_text(state["messages"]))
        update: dict[str, Any] = {"ops": [o.model_dump() for o in kept], "guard_notes": notes}
        last = state["messages"][-1]
        if isinstance(last, AIMessage) and last.tool_calls:
            # hết số bước mà mô hình vẫn muốn gọi tiếp: dừng gọn, không để câu trả lời trống
            n = len(kept)
            text = (
                f"Mình đã soạn {n} đề xuất, bạn xem bên dưới nhé. Muốn xếp thêm thì nhắn mình tiếp."
                if n
                else "Việc này cần nhiều bước hơn mình được phép trong một lượt. Bạn hỏi cụ thể hơn (một ngày, vài việc) nhé."
            )
            update["messages"] = [AIMessage(text)]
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
    g.add_conditional_edges("plan", route, {"tools": "tools", "guard": "guard"})
    g.add_edge("tools", "plan")
    g.add_conditional_edges("guard", route_after_guard, {"approve": "approve", END: END})
    g.add_edge("approve", END)
    return g.compile(checkpointer=checkpointer or InMemorySaver())


def last_user_text(messages: list[AnyMessage]) -> str:
    """Câu người dùng gửi ở lượt này. Câu ngắn kiểu xác nhận ("Có", "Ừ nhớ đi") thì kèm câu người dùng ngay trước đó,
    để Trợ lý hỏi "nhớ luôn không?" rồi người dùng đồng ý vẫn ghi nhớ được. Lời của Trợ lý không bao giờ được tính."""
    said = [text_of(m.content) for m in messages if isinstance(m, HumanMessage)]
    if not said:
        return ""
    if len(said) > 1 and len(said[-1].split()) <= 4:
        return said[-2] + " " + said[-1]
    return said[-1]


def final_text(messages: list[AnyMessage]) -> str:
    for m in reversed(messages):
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
