"""Đồ thị LangGraph của Trợ lý Nhịp.

START → plan ⇄ tools (tối đa max_steps) → guard → approve (interrupt, chờ người dùng duyệt) → END
"""

from __future__ import annotations

import hashlib
import json
import time
from typing import Annotated, Any, Protocol, TypedDict

from langchain_core.messages import AIMessage, AnyMessage, ToolMessage
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.graph.message import add_messages
from langgraph.types import interrupt

from .budget import BUDGET_STOP_TEXT
from .guard import guard_ops
from .history import pending_cards, text_of, user_text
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


EMPTY_TEXT = "Mình chưa soạn được câu trả lời cho câu này. Bạn nhắn lại giúp mình nhé."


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
        turn = list(state["messages"])
        snap = view(state)
        if ablate != "context":
            turn = compact_history(turn)
        msgs = prompt_messages(snap, turn, max_steps=max_steps, max_input_bytes=max_input_bytes)
        resp = await bound.ainvoke(msgs)
        return {"messages": [resp], "steps": state.get("steps", 0) + 1}

    def tools(state: State) -> dict[str, Any]:
        started = time.perf_counter()
        ctx = Ctx(
            snap=view(state),
            ops=[Op.model_validate(o) for o in state.get("ops", [])],
            user_message=user_text(state["messages"]),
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
        if isinstance(last, AIMessage) and last.tool_calls and state.get("steps", 0) < max_steps:
            return "tools"
        return "guard"

    def guard(state: State) -> dict[str, Any]:
        started = time.perf_counter()
        ops = [Op.model_validate(o) for o in state.get("ops", [])]
        snap = view(state)
        messages = state["messages"]
        kept, notes = guard_ops(snap, ops, user_text(messages))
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
            # hết số bước mà mô hình vẫn muốn gọi tiếp (hoặc lượt dừng ở kết quả công cụ): dừng gọn, không để câu trả lời trống
            n = len(kept)
            text = (
                f"Mình đã soạn {n} đề xuất, bạn xem bên dưới nhé. Muốn xếp thêm thì nhắn mình tiếp."
                if n
                else EMPTY_TEXT
                if empty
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
    g.add_conditional_edges("plan", route, {"tools": "tools", "guard": "guard"})
    g.add_conditional_edges("tools", lambda s: "guard" if s["steps"] >= max_steps else "plan", {"guard": "guard", "plan": "plan"})
    g.add_conditional_edges("guard", route_after_guard, {"approve": "approve", END: END})
    g.add_edge("approve", END)
    return g.compile(checkpointer=checkpointer or InMemorySaver())


DROPPED_SOME_TEXT = "Lưu ý: một số đề xuất không còn hợp lệ khi kiểm lại nên đã được bỏ khỏi thẻ."
DROPPED_ALL_TEXT = "Lưu ý: khi kiểm lại, các đề xuất này không còn hợp lệ nên chưa có gì để duyệt. Bạn nhắn lại để mình xếp lại nhé."
