"""Đồ thị LangGraph của Trợ lý Nhịp.

START → plan ⇄ tools (tối đa max_steps) → guard → approve (interrupt, chờ người dùng duyệt) → END
Mô hình bị cắt vì quá dài thì plan chạy lại để làm tiếp; sắp hết bước hay hết giờ thì plan nhắc mô hình chốt câu trả lời.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import time
from typing import Annotated, Any, Protocol, TypedDict

from langchain_core.messages import AIMessage, AnyMessage, SystemMessage, ToolMessage
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.graph.message import add_messages
from langgraph.types import interrupt

from .budget import BUDGET_STOP_TEXT
from .guard import guard_ops
from .history import pending_cards, text_of
from .messages import bound_schemas, compact_history, prompt_messages
from .schemas import Op, Snapshot
from .tools import (
    Ctx,
    run_tool,
)


class ChatModel(Protocol):
    def bind_tools(self, tools: list[dict[str, Any]]) -> Any: ...


class State(TypedDict, total=False):
    messages: Annotated[list[AnyMessage], add_messages]
    snapshot: dict[str, Any]
    ops: list[dict[str, Any]]
    steps: int
    guard_notes: list[str]
    # mô hình đã rút lại các đề xuất chưa duyệt của lượt trước (withdraw_pending)
    withdraw_pending: bool
    last_draft_number: int
    tools_ms: float
    guard_ms: float
    # số lần mỗi lời gọi công cụ (tên + tham số) đã lỗi trong lượt
    failures: dict[str, int]
    # mã các mục thẻ cũ đã rút (withdraw_pending.pending_ids)
    withdrawn_ids: list[str]
    decisions: list[dict[str, Any]] | None
    # mốc time.monotonic() phải dừng gọi mô hình; không có thì không giới hạn (bộ chấm)
    deadline: float | None
    # số lần câu trả lời của mô hình bị cắt vì chạm trần độ dài, và lần gần nhất có bị cắt không
    cuts: int
    cut: bool
    timed_out: bool
    # lượt dừng khi mô hình chưa trả lời xong: không có đề xuất nào thì máy chủ hoàn lượt
    unfinished: bool


# Còn ít hơn chừng này thì lần gọi mô hình kế tiếp phải là câu trả lời, không gọi công cụ thêm.
WRAP_UP_S = 25
# Bị cắt quá số lần này thì dừng, tránh gọi lặp mà không tiến thêm.
MAX_CUTS = 3
CUT_NOTE = (
    "Phản hồi vừa rồi vượt giới hạn độ dài nên phần sau bị bỏ. Lời gọi công cụ đã có kết quả thì vẫn giữ, không gọi lại. "
    "Làm tiếp phần còn thiếu, mỗi vòng tối đa 8 lời gọi công cụ, suy luận ngắn."
)
WRAP_UP_NOTE = (
    "Đây là lần trả lời cuối của lượt, không gọi công cụ nữa. Tóm tắt những gì đã đề xuất; phần nào người dùng yêu cầu mà chưa làm kịp "
    "thì nói rõ tên phần đó và mời họ nhắn để làm tiếp."
)
TIMEOUT_TEXT = "Việc này mất nhiều thời gian hơn mình được phép trong một lượt. Bạn chia nhỏ ra (một ngày, vài việc) rồi nhắn lại nhé."
EMPTY_TEXT = "Mình chưa soạn được câu trả lời cho câu này. Bạn nhắn lại giúp mình nhé."


def _was_cut(resp: AnyMessage) -> bool:
    """Nhà cung cấp báo câu trả lời dừng vì chạm trần độ dài (Responses API: incomplete, Chat Completions: length)."""
    meta = resp.response_metadata or {}
    details = meta.get("incomplete_details") or {}
    return details.get("reason") == "max_output_tokens" or meta.get("finish_reason") == "length"


def _without_cut_part(resp: AIMessage) -> AIMessage:
    """Giữ các lời gọi công cụ trọn vẹn, bỏ lời gọi hỏng và câu chữ dở để lần gọi sau không gửi lại phần thiếu kết quả."""
    return AIMessage(
        "", id=resp.id, tool_calls=resp.tool_calls, usage_metadata=resp.usage_metadata, response_metadata=resp.response_metadata
    )


def _is_blank(message: AnyMessage) -> bool:
    return isinstance(message, AIMessage) and not message.tool_calls and not text_of(message.content).strip()


def _snap(state: State) -> Snapshot:
    return Snapshot.model_validate(state["snapshot"])


def build_graph(
    model: ChatModel,
    max_steps: int = 10,
    checkpointer: Any | None = None,
    max_input_bytes: int = 128_000,
    ablate: str | None = None,
):
    """max_steps: số lần gọi mô hình tối đa mỗi lượt (khớp Settings.max_steps); lời nhắc nói đúng giới hạn này."""
    schemas = bound_schemas()
    bound = model.bind_tools(schemas)

    def view(state: State) -> Snapshot:
        snap = _snap(state)
        if ablate == "memory":
            return snap.model_copy(update={"memories": []})
        return snap

    async def plan(state: State) -> dict[str, Any]:
        turn = [m for m in state["messages"] if not _is_blank(m)]
        snap = view(state)
        if ablate != "context":
            turn = compact_history(turn)
        msgs = prompt_messages(snap, turn, max_steps=max_steps, max_input_bytes=max_input_bytes)
        steps, deadline = state.get("steps", 0) + 1, state.get("deadline")
        left = None if deadline is None else max(0.0, deadline - time.monotonic())
        if state.get("cut"):
            msgs.append(SystemMessage(CUT_NOTE))
        if steps > 1 and (steps >= max_steps or (left is not None and left < WRAP_UP_S)):
            msgs.append(SystemMessage(WRAP_UP_NOTE))
        try:
            async with asyncio.timeout(left) as timer:
                resp = await bound.ainvoke(msgs)
        except TimeoutError:
            if not timer.expired():
                raise
            return {"messages": [AIMessage("")], "steps": steps, "cut": False, "timed_out": True}
        if cut := _was_cut(resp):
            resp = _without_cut_part(resp)
        return {"messages": [resp], "steps": steps, "cut": cut, "cuts": state.get("cuts", 0) + cut}

    def tools(state: State) -> dict[str, Any]:
        started = time.perf_counter()
        ctx = Ctx(
            snap=view(state),
            ops=[Op.model_validate(o) for o in state.get("ops", [])],
            withdraw_pending=bool(state.get("withdraw_pending")),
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
            if failures.get(signature, 0) >= 2:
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
            "withdraw_pending": ctx.withdraw_pending,
            "last_draft_number": ctx.last_draft_number,
        }

    def route(state: State) -> str:
        last = state["messages"][-1]
        if state.get("timed_out"):
            return "guard"
        if isinstance(last, AIMessage) and last.tool_calls:
            # lời gọi ở bước cuối vẫn được chạy để không mất đề xuất, rồi mới sang guard
            return "tools"
        if state.get("cut") and state.get("cuts", 0) < MAX_CUTS and state.get("steps", 0) < max_steps:
            return "plan"
        return "guard"

    def guard(state: State) -> dict[str, Any]:
        started = time.perf_counter()
        ops = [Op.model_validate(o) for o in state.get("ops", [])]
        snap = view(state)
        messages = state["messages"]
        kept, notes = guard_ops(snap, ops)
        update: dict[str, Any] = {"ops": [o.model_dump() for o in kept], "guard_notes": notes}
        last = messages[-1]
        answered = isinstance(last, AIMessage) and not last.tool_calls
        empty = answered and not text_of(last.content).strip()
        if empty:
            # mô hình dừng mà không viết câu trả lời (hiếm, gặp khi suy luận dài): dùng câu dự phòng như khi hết bước
            answered = False
        if answered and text_of(last.content) == BUDGET_STOP_TEXT:
            # hết ngân sách giữa lượt: mô hình chưa kịp nói gì về các bản nháp, không đưa thẻ dở dang cho người dùng
            update["ops"] = []
        elif answered and notes:
            # câu trả lời do mô hình viết trước khi mã kiểm lại: báo phần đã bị bỏ khỏi thẻ (cùng id nên thay đúng câu đó)
            note = DROPPED_ALL_TEXT if not kept else DROPPED_SOME_TEXT
            update["messages"] = [AIMessage(f"{text_of(last.content).rstrip()}\n\n{note}", id=last.id)]
        elif not answered:
            # hết bước, hết giờ hay bị cắt mãi mà mô hình chưa trả lời: giữ phần đã soạn, không để câu trả lời trống
            n = len(kept)
            text = (
                f"Mình mới soạn được {n} đề xuất, có thể còn phần chưa làm kịp. Bạn xem bên dưới rồi nhắn mình phần còn thiếu nhé."
                if n
                else TIMEOUT_TEXT
                if state.get("timed_out")
                else EMPTY_TEXT
                if empty
                else "Việc này cần nhiều bước hơn mình được phép trong một lượt. Bạn hỏi cụ thể hơn (một ngày, vài việc) nhé."
            )
            update["messages"] = [AIMessage(text)]
        update["unfinished"] = not answered or text_of(last.content) == BUDGET_STOP_TEXT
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
    g.add_conditional_edges("plan", route, {"tools": "tools", "plan": "plan", "guard": "guard"})
    g.add_conditional_edges("tools", lambda s: "guard" if s["steps"] >= max_steps else "plan", {"guard": "guard", "plan": "plan"})
    g.add_conditional_edges("guard", route_after_guard, {"approve": "approve", END: END})
    g.add_edge("approve", END)
    return g.compile(checkpointer=checkpointer or InMemorySaver())


DROPPED_SOME_TEXT = "Lưu ý: một số đề xuất không còn hợp lệ khi kiểm lại nên đã được bỏ khỏi thẻ."
DROPPED_ALL_TEXT = "Lưu ý: khi kiểm lại, các đề xuất này không còn hợp lệ nên chưa có gì để duyệt. Bạn nhắn lại để mình xếp lại nhé."
