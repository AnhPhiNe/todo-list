"""Đồ thị LangGraph của Trợ lý Nhịp.

START → plan ⇄ tools (tối đa max_steps) → guard → approve (interrupt, chờ người dùng duyệt) → END
Mô hình bị cắt vì quá dài thì plan chạy lại để làm tiếp; sắp hết bước hay hết giờ thì plan nhắc mô hình chốt câu trả lời.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import logging
import time
from typing import Annotated, Any, Protocol, TypedDict

from langchain_core.messages import AIMessage, AnyMessage, HumanMessage, SystemMessage, ToolMessage
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import END, START, StateGraph
from langgraph.graph.message import add_messages
from langgraph.types import interrupt

from .budget import BUDGET_STOP_TEXT, provider_out_of_funds
from .guard import guard_ops
from .history import pending_cards, text_of
from .messages import DEFAULT_REASONING_CAP, bound_schemas, compact_history, prompt_messages
from .schemas import Op, Snapshot
from .tools import (
    Ctx,
    run_tool,
)
from .tools.base import tool_error
from .tools.common import settled_clashes

log = logging.getLogger("nhip.agent")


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
    # nhà cung cấp AI lỗi khi lượt đã có bản nháp: giữ phần đã soạn thay vì bỏ cả lượt
    model_failed: str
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
FAILED_TEXT = "Trợ lý gặp trục trặc giữa chừng nên chưa làm xong. Bạn nhắn lại sau ít phút giúp mình nhé."
EMPTY_TEXT = "Mình chưa soạn được câu trả lời cho câu này. Bạn nhắn lại giúp mình nhé."
OUT_OF_STEPS_TEXT = "Việc này cần nhiều bước hơn mình được phép trong một lượt. Bạn hỏi cụ thể hơn (một ngày, vài việc) nhé."
REPEATED_ERROR = {
    "error": "Lời gọi này đã lỗi hai lần. Đừng gọi lại: hỏi người dùng hoặc trả lời bằng những gì đã có.",
    "error_code": "REPEATED_ERROR",
    "retryable": False,
}


def _was_cut(resp: AnyMessage) -> bool:
    """Nhà cung cấp báo câu trả lời dừng vì chạm trần độ dài (Responses API: incomplete, Chat Completions: length)."""
    meta = resp.response_metadata or {}
    details = meta.get("incomplete_details") or {}
    return details.get("reason") == "max_output_tokens" or meta.get("finish_reason") == "length"


def _raw_arguments(resp: AIMessage) -> dict[str, str]:
    """Tham số thô của từng lời gọi, theo mã lời gọi, khi phản hồi còn giữ (Responses API)."""
    blocks = resp.content if isinstance(resp.content, list) else []
    return {
        str(b.get("call_id")): str(b.get("arguments") or "") for b in blocks if isinstance(b, dict) and b.get("type") == "function_call"
    }


def _is_json(raw: str) -> bool:
    try:
        json.loads(raw)
    except ValueError:
        return False
    return True


SETTLED_CLASH_NOTE = (
    "Các đề xuất này không còn trùng giờ: việc ở chỗ đó cũng rời đi trong cùng thẻ. Đừng nhắc trùng giờ; nói rằng chúng đi cùng nhau, "
    "duyệt thì duyệt cả."
)


def _split_calls(resp: AIMessage, cut: bool) -> AIMessage:
    """Tách lời gọi trọn vẹn với lời gọi dở. Khi đọc theo luồng, thư viện tự vá JSON bị cắt thành lời gọi trông như đúng
    ("Gọi thợ điện sửa đ"), nên phải xét lại tham số thô.

    Bị cắt: bỏ lời gọi dở và câu chữ dở để lần gọi sau không gửi lại phần thiếu kết quả. Không bị cắt mà vẫn hỏng: để ở
    invalid_tool_calls, nút tools sẽ trả lỗi cho mô hình gọi lại."""
    raw = _raw_arguments(resp)
    calls = [c for c in resp.tool_calls if _is_json(raw.get(str(c["id"]), "{}"))]
    if cut:
        if not raw and not resp.invalid_tool_calls:
            calls = calls[:-1]  # không còn bản thô để xét: lời gọi cuối có thể là lời gọi dở, mô hình sẽ gọi lại
        return AIMessage("", id=resp.id, tool_calls=calls, usage_metadata=resp.usage_metadata, response_metadata=resp.response_metadata)
    if len(calls) == len(resp.tool_calls):
        return resp
    broken = [
        {"type": "invalid_tool_call", "id": c["id"], "name": c["name"], "args": raw[str(c["id"])], "error": None}
        for c in resp.tool_calls
        if c not in calls
    ]
    return resp.model_copy(update={"tool_calls": calls, "invalid_tool_calls": [*resp.invalid_tool_calls, *broken]})


def _calls_tools(message: AnyMessage) -> bool:
    return isinstance(message, AIMessage) and bool(message.tool_calls or message.invalid_tool_calls)


def _is_blank(message: AnyMessage) -> bool:
    return isinstance(message, AIMessage) and not _calls_tools(message) and not text_of(message.content).strip()


def _drafts_now_invalid(snap: Snapshot, ops: list[Op], withdrawn: list[str]) -> list[dict[str, str]]:
    """Bản nháp mà bước kiểm cuối sẽ bỏ (chỗ nó cần đã bị một bản nháp khác lấy lại, hay bản nháp nó dựa vào đã bị rút)."""
    kept = {op.id for op in guard_ops(snap, ops, withdrawn)[0]}
    return [{"op_id": op.id, "preview": op.preview} for op in ops if op.id not in kept]


def _dropped_text(dropped: list[str], kept: int) -> str:
    names = "; ".join(dropped[:MAX_NAMED_DROPS])
    if (more := len(dropped) - MAX_NAMED_DROPS) > 0:
        names += f"; và {more} mục khác"
    return (DROPPED_SOME_TEXT if kept else DROPPED_ALL_TEXT).format(names=names)


def _question_before_tools(messages: list[AnyMessage]) -> str:
    """Câu hỏi mô hình viết chung với lời gọi công cụ, dùng khi câu trả lời cuối bị trống để câu hỏi đó không mất."""
    for m in reversed(messages):
        if isinstance(m, HumanMessage):
            return ""
        if isinstance(m, AIMessage) and "?" in (said := text_of(m.content).strip()):
            return said
    return ""


def _snap(state: State) -> Snapshot:
    return Snapshot.model_validate(state["snapshot"])


def _closing_note(state: State, steps: int, max_steps: int, left: float | None) -> str | None:
    """Lời nhắc thêm cho lần gọi này: phải chốt câu trả lời, hoặc lần trước bị cắt nên làm tiếp."""
    if steps > 1 and (steps >= max_steps or (left is not None and left < WRAP_UP_S)):
        return WRAP_UP_NOTE
    return CUT_NOTE if state.get("cut") else None


def _tool_message(call: dict[str, Any], name: str, result: dict[str, Any]) -> ToolMessage:
    return ToolMessage(content=json.dumps(result, ensure_ascii=False), tool_call_id=call.get("id") or "", name=name)


def _run_safely(ctx: Ctx, name: str, args: dict[str, Any], failures: dict[str, int]) -> dict[str, Any]:
    """Chạy một công cụ; bản nháp đổi thì báo thêm bản nháp nào hỏng theo và chỗ trùng nào đã hết."""
    before = list(ctx.ops)
    try:
        result = run_tool(ctx, name, args)
    except Exception as e:  # noqa: BLE001 — một lời gọi lạ không được làm hỏng cả lượt và các bản nháp đã có
        log.error("tool_error tool=%s error_type=%s", name, type(e).__name__)
        ctx.ops[:] = before
        result = tool_error("TOOL_REJECTED", "Công cụ không xử lý được lời gọi này. Kiểm lại tham số (ngày, giờ) rồi gọi lại.")
    if ctx.ops != before:
        failures.clear()  # lịch giả định đã khác: lời gọi từng lỗi (như trùng giờ) giờ có thể đúng
        if stale := _drafts_now_invalid(ctx.snap, ctx.ops, ctx.withdrawn_ids):
            result["drafts_now_invalid"] = stale
            result["drafts_note"] = STALE_DRAFTS_NOTE
        if freed := settled_clashes(ctx):
            result["clash_settled"] = freed
            result["clash_note"] = SETTLED_CLASH_NOTE
    return result


def _answer_call(ctx: Ctx, call: dict[str, Any], failures: dict[str, int]) -> ToolMessage:
    """Kết quả của một lời gọi. Lời gọi y hệt đã lỗi hai lần thì không chạy nữa."""
    name, args = call["name"], call.get("args") or {}
    signature = hashlib.sha256(json.dumps([name, args], sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:16]
    if failures.get(signature, 0) >= 2:
        result = REPEATED_ERROR
    else:
        result = _run_safely(ctx, name, args, failures)
    if result.get("error"):
        failures[signature] = failures.get(signature, 0) + 1
    return _tool_message(call, name, result)


def _run_tools(state: State, snap: Snapshot) -> dict[str, Any]:
    """Nút tools: chạy mọi lời gọi của câu trả lời vừa rồi, theo thứ tự, trên cùng một bộ bản nháp."""
    started = time.perf_counter()
    ctx = Ctx(
        snap=snap,
        ops=[Op.model_validate(o) for o in state.get("ops", [])],
        withdraw_pending=bool(state.get("withdraw_pending")),
        last_draft_number=state.get("last_draft_number", 0),
        pending_cards=pending_cards(state["messages"]),
        withdrawn_ids=list(state.get("withdrawn_ids", [])),
    )
    failures = dict(state.get("failures") or {})
    last = state["messages"][-1]
    out = [_answer_call(ctx, call, failures) for call in getattr(last, "tool_calls", []) or []]
    # nhà cung cấp từ chối lời gọi không có kết quả, và mô hình phải biết phần này chưa chạy
    broken = tool_error("INVALID_ARGUMENT", "Tham số không phải JSON hợp lệ nên lời gọi này CHƯA chạy. Gọi lại cho đúng.")
    out += [_tool_message(call, call.get("name") or "tool", broken) for call in getattr(last, "invalid_tool_calls", []) or []]
    return {
        "messages": out,
        "failures": failures,
        "withdrawn_ids": ctx.withdrawn_ids,
        "tools_ms": state.get("tools_ms", 0) + 1000 * (time.perf_counter() - started),
        "ops": [o.model_dump() for o in ctx.ops],
        "withdraw_pending": ctx.withdraw_pending,
        "last_draft_number": ctx.last_draft_number,
    }


def _unanswered_text(state: State, kept: int, empty: bool) -> str:
    """Câu thay cho câu trả lời mô hình chưa viết được: hết bước, hết giờ, lỗi, hay để trống."""
    if kept:
        text = f"Mình mới soạn được {kept} đề xuất, có thể còn phần chưa làm kịp. Bạn xem bên dưới rồi nhắn mình phần còn thiếu nhé."
    elif state.get("model_failed"):
        text = FAILED_TEXT
    elif state.get("timed_out"):
        text = TIMEOUT_TEXT
    elif empty:
        text = EMPTY_TEXT
    else:
        text = OUT_OF_STEPS_TEXT
    question = _question_before_tools(state["messages"])
    return f"{question}\n\n{text}" if question else text


def _check_drafts(state: State, snap: Snapshot) -> dict[str, Any]:
    """Nút guard: kiểm lại mọi bản nháp trước khi đưa thẻ, và bảo đảm luôn có câu trả lời khớp với thẻ."""
    started = time.perf_counter()
    ops = [Op.model_validate(o) for o in state.get("ops", [])]
    last = state["messages"][-1]
    kept, notes = guard_ops(snap, ops, state.get("withdrawn_ids", []))
    kept_ids = {o.id for o in kept}
    dropped = [o.preview for o in ops if o.id not in kept_ids]
    dropped_text = f"\n\n{_dropped_text(dropped, len(kept))}" if dropped else ""
    said = text_of(last.content) if isinstance(last, AIMessage) and not _calls_tools(last) else None
    # mô hình dừng mà không viết câu trả lời (hiếm, gặp khi suy luận dài): dùng câu dự phòng như khi hết bước
    empty = said is not None and not said.strip()
    answered = said is not None and not empty
    out_of_budget = said == BUDGET_STOP_TEXT

    update: dict[str, Any] = {"ops": [o.model_dump() for o in kept], "guard_notes": notes, "unfinished": not answered or out_of_budget}
    if out_of_budget:
        # hết ngân sách giữa lượt: mô hình chưa kịp nói gì về các bản nháp, không đưa thẻ dở dang cho người dùng
        update["ops"] = []
    elif not answered:
        update["messages"] = [AIMessage(_unanswered_text(state, len(kept), empty) + dropped_text)]
    elif dropped:
        # câu trả lời do mô hình viết trước khi mã kiểm lại: nêu tên phần đã bị bỏ khỏi thẻ (cùng id nên thay đúng câu đó)
        update["messages"] = [AIMessage(said.rstrip() + dropped_text, id=last.id)]
    if not update["ops"] and (update["unfinished"] or dropped):
        # mô hình rút mục trên thẻ cũ để thay bằng bản mới, mà bản mới không tới được người dùng: thẻ cũ phải còn nguyên
        update |= {"withdrawn_ids": [], "withdraw_pending": False}
    update["guard_ms"] = 1000 * (time.perf_counter() - started)
    return update


def _after_plan(state: State, max_steps: int) -> str:
    if state.get("timed_out") or state.get("model_failed"):
        return "guard"
    if _calls_tools(state["messages"][-1]):
        # lời gọi ở bước cuối vẫn được chạy để không mất đề xuất, rồi mới sang guard
        return "tools"
    if state.get("cut") and state.get("cuts", 0) < MAX_CUTS and state.get("steps", 0) < max_steps:
        return "plan"
    return "guard"


def _approve(state: State) -> dict[str, Any]:
    return {"decisions": interrupt({"ops": state["ops"]})}


def build_graph(
    model: ChatModel,
    max_steps: int = 10,
    checkpointer: Any | None = None,
    max_input_bytes: int = 128_000,
    max_output_tokens: int = DEFAULT_REASONING_CAP,
    ablate: str | None = None,
):
    """max_steps: số lần gọi mô hình tối đa mỗi lượt (khớp Settings.max_steps); lời nhắc nói đúng giới hạn này."""
    bound = model.bind_tools(bound_schemas())

    def view(state: State) -> Snapshot:
        snap = _snap(state)
        if ablate == "memory":
            return snap.model_copy(update={"memories": []})
        return snap

    async def plan(state: State) -> dict[str, Any]:
        turn = [m for m in state["messages"] if not _is_blank(m)]
        if ablate != "context":
            turn = compact_history(turn)
        msgs = prompt_messages(view(state), turn, max_steps=max_steps, max_input_bytes=max_input_bytes, reasoning_cap=max_output_tokens)
        steps, deadline = state.get("steps", 0) + 1, state.get("deadline")
        left = None if deadline is None else max(0.0, deadline - time.monotonic())
        if note := _closing_note(state, steps, max_steps, left):
            msgs.append(SystemMessage(note))
        try:
            async with asyncio.timeout(left) as timer:
                resp = await bound.ainvoke(msgs)
        except Exception as e:  # noqa: BLE001 — lỗi nào của nhà cung cấp cũng không được làm mất các bản nháp đã có
            stopped = {"messages": [AIMessage("")], "steps": steps, "cut": False}
            if timer.expired():
                return stopped | {"timed_out": True}
            if not state.get("ops") or provider_out_of_funds(e):
                raise
            why = f"{type(e).__name__} {getattr(e, 'code', None) or ''}".strip()  # chỉ mã máy, không ghi thông điệp của nhà cung cấp
            log.error("model_failed_with_drafts error=%s drafts=%s", why, len(state["ops"]))
            return stopped | {"model_failed": why}
        cut = _was_cut(resp)
        return {"messages": [_split_calls(resp, cut)], "steps": steps, "cut": cut, "cuts": state.get("cuts", 0) + cut}

    # các nút dưới là hàm có tên ở đầu tệp; ở đây chỉ gắn ảnh chụp đã lọc và giới hạn bước của đồ thị này
    def tools(state: State) -> dict[str, Any]:
        return _run_tools(state, view(state))

    def guard(state: State) -> dict[str, Any]:
        return _check_drafts(state, view(state))

    g = StateGraph(State)
    g.add_node("plan", plan)
    g.add_node("tools", tools)
    g.add_node("guard", guard)
    g.add_node("approve", _approve)
    g.add_edge(START, "plan")
    g.add_conditional_edges("plan", lambda s: _after_plan(s, max_steps), {"tools": "tools", "plan": "plan", "guard": "guard"})
    g.add_conditional_edges("tools", lambda s: "guard" if s["steps"] >= max_steps else "plan", {"guard": "guard", "plan": "plan"})
    g.add_conditional_edges("guard", lambda s: "approve" if s.get("ops") else END, {"approve": "approve", END: END})
    g.add_edge("approve", END)
    return g.compile(checkpointer=checkpointer or InMemorySaver())


# câu báo phần bị bỏ nêu tối đa chừng này tên mục
MAX_NAMED_DROPS = 5
DROPPED_SOME_TEXT = "Lưu ý: khi kiểm lại, có mục không còn hợp lệ nên mình đã bỏ khỏi thẻ: {names}. Bạn vẫn cần thì nhắn lại mình nhé."
DROPPED_ALL_TEXT = "Lưu ý: khi kiểm lại, các mục này không còn hợp lệ nên chưa có gì để duyệt: {names}. Bạn nhắn lại để mình xếp lại nhé."
STALE_DRAFTS_NOTE = (
    "Các bản nháp trên không còn hợp lệ sau lời gọi này và sẽ bị bỏ khỏi thẻ: gọi lại công cụ cho từng việc đó với chỗ khác, "
    "hoặc withdraw_pending rồi nói rõ phần đó chưa làm."
)
