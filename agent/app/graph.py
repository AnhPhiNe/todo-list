"""Đồ thị LangGraph của Trợ lý Nhịp.

START → plan ⇄ tools (tối đa max_steps) → guard → approve (interrupt, chờ người dùng duyệt) → END
"""

from __future__ import annotations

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
from .guard import card_summary, guard_ops
from .history import pending_cards, text_of, user_text
from .images import with_turn_image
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


UNSETTLED_TEXT = "Mình chưa chốt được phương án ở lượt này. Bạn muốn ưu tiên việc nào trước?"
