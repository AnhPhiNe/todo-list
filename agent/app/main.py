"""Máy chủ FastAPI của Trợ lý Nhịp.

POST /agent/chat   câu hỏi + ảnh chụp dữ liệu → luồng SSE: token, step, proposal, final, error
POST /agent/resume người dùng duyệt hay từ chối từng đề xuất
"""

from __future__ import annotations

import asyncio
import json
import logging
import time
import uuid
from collections.abc import AsyncIterator
from datetime import date
from typing import Any

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from langchain_core.messages import AIMessage, AIMessageChunk, HumanMessage, ToolMessage
from langgraph.types import Command
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address
from sse_starlette.sse import EventSourceResponse

from .config import get_settings
from .graph import build_graph, final_text, text_of
from .llm import RuleModel, make_model
from .prompts import PROMPT_VERSION
from .schemas import ChatRequest, ResumeRequest

log = logging.getLogger("nhip.agent")
logging.basicConfig(level=logging.INFO, format="%(message)s")

settings = get_settings()
limiter = Limiter(key_func=get_remote_address)
app = FastAPI(title="Trợ lý Nhịp", version="0.1.0")
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)  # type: ignore[arg-type]
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.origins,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)


class Usage:
    """Đếm token theo ngày để có trần chi phí. Bản v1 giữ trong bộ nhớ."""

    def __init__(self) -> None:
        self.day = date.today().isoformat()
        self.tokens = 0

    def add(self, n: int) -> None:
        today = date.today().isoformat()
        if today != self.day:
            self.day, self.tokens = today, 0
        self.tokens += n

    def over(self, cap: int) -> bool:
        return date.today().isoformat() == self.day and self.tokens >= cap


usage = Usage()

# Lượt đang chờ duyệt: thread_id -> thời điểm tạo. Lượt xong hoặc quá hạn bị xóa khỏi bộ nhớ để máy chủ không phình mãi.
PENDING_TTL_S = 30 * 60
MAX_PENDING_THREADS = 1000
pending_threads: dict[str, float] = {}
resuming_threads: set[str] = set()


def _forget(graph: Any, thread_id: str) -> None:
    pending_threads.pop(thread_id, None)
    saver = getattr(graph, "checkpointer", None)
    if saver is not None:
        saver.delete_thread(thread_id)


def _remember_pending(graph: Any, thread_id: str) -> None:
    if thread_id not in pending_threads and len(pending_threads) >= MAX_PENDING_THREADS:
        oldest = min(pending_threads, key=lambda k: pending_threads[k])
        _forget(graph, oldest)
    pending_threads[thread_id] = time.time()


def _purge_expired(graph: Any, now: float | None = None) -> None:
    now = now or time.time()
    for tid, born in list(pending_threads.items()):
        if now - born > PENDING_TTL_S:
            _forget(graph, tid)


def get_graph() -> Any:
    """Đồ thị dùng chung (giữ trạng thái các lượt đang chờ duyệt). Kiểm thử gán sẵn app.state.graph với mô hình giả."""
    graph = getattr(app.state, "graph", None)
    if graph is None:
        model = RuleModel() if settings.agent_fake else make_model(settings)
        graph = build_graph(model, max_steps=settings.max_steps)
        app.state.graph = graph
    return graph


@app.get("/health")
def health() -> dict:
    """Máy chủ sống không, đã có khóa chưa, đang dùng mô hình nào. Không bao giờ trả khóa."""
    return {
        "ok": True,
        "model": "fake" if settings.agent_fake else settings.openai_model,
        "has_key": settings.openai_api_key is not None,
        "prompt": PROMPT_VERSION,
    }


def _sse(event: str, data: dict[str, Any]) -> dict[str, str]:
    return {"event": event, "data": json.dumps(data, ensure_ascii=False)}


def _short(result: str) -> dict[str, Any]:
    try:
        r = json.loads(result)
    except ValueError:
        return {"ok": False}
    return {"ok": "error" not in r, "error": r.get("error")}


async def _run(graph: Any, payload: Any, thread_id: str) -> AsyncIterator[dict[str, str]]:
    """Chạy đồ thị và đổi các bước thành sự kiện SSE. Không ghi nội dung người dùng vào nhật ký, chỉ số đo."""
    config = {"configurable": {"thread_id": thread_id}}
    t0 = time.perf_counter()
    tools_used: list[str] = []
    plan_tokens = 0
    completed = False
    try:
        async for mode, chunk in graph.astream(payload, config, stream_mode=["messages", "updates"]):
            if mode == "messages":
                msg, meta = chunk
                if meta.get("langgraph_node") == "plan" and isinstance(msg, AIMessageChunk):
                    text = text_of(msg.content)
                    if text:
                        yield _sse("token", {"text": text})
                continue
            for node, update in chunk.items():
                if node == "__interrupt__":
                    ops = update[0].value["ops"]
                    yield _sse("proposal", {"thread_id": thread_id, "ops": ops})
                elif node == "plan" and update:
                    for m in update.get("messages", []):
                        if isinstance(m, AIMessage):
                            plan_tokens += (getattr(m, "usage_metadata", None) or {}).get("total_tokens", 0)
                        for call in getattr(m, "tool_calls", []) or []:
                            tools_used.append(call["name"])
                            yield _sse("step", {"tool": call["name"], "args": call.get("args", {}), "phase": "start"})
                elif node == "tools" and update:
                    for m in update.get("messages", []):
                        if isinstance(m, ToolMessage):
                            yield _sse("step", {"tool": m.name, "phase": "end", **_short(str(m.content))})
                elif node == "guard" and update and update.get("guard_notes"):
                    yield _sse("step", {"tool": "guard", "phase": "end", "ok": False, "notes": update["guard_notes"]})
        state = await graph.aget_state(config)
        msgs = state.values.get("messages", [])
        tokens = (
            sum((getattr(m, "usage_metadata", None) or {}).get("total_tokens", 0) for m in msgs if isinstance(m, AIMessage)) or plan_tokens
        )
        ms = round((time.perf_counter() - t0) * 1000)
        pending = bool(state.next)
        log.info(
            json.dumps(
                {
                    "ev": "turn",
                    "thread": thread_id,
                    "steps": state.values.get("steps"),
                    "tools": tools_used,
                    "ops": len(state.values.get("ops") or []),
                    "guard": len(state.values.get("guard_notes") or []),
                    "tokens": tokens,
                    "ms": ms,
                    "pending": pending,
                }
            )
        )
        usage.add(tokens)
        if pending:
            _remember_pending(graph, thread_id)
        else:
            _forget(graph, thread_id)
        completed = True
        yield _sse("final", {"text": final_text(msgs), "thread_id": thread_id, "tokens": tokens, "ms": ms, "pending": pending})
    except asyncio.CancelledError:
        log.info(
            json.dumps({"ev": "cancelled", "thread": thread_id, "tokens": plan_tokens, "ms": round((time.perf_counter() - t0) * 1000)})
        )
        raise
    except Exception as e:  # noqa: BLE001 — trả lỗi dễ hiểu cho người dùng, chi tiết chỉ vào nhật ký
        log.exception("agent_error thread=%s", thread_id)
        if plan_tokens:
            usage.add(plan_tokens)
        _forget(graph, thread_id)
        completed = True
        if "reasoning_effort" in str(e):
            # vài bậc mô hình không cho dùng công cụ cùng reasoning_effort: lỗi cấu hình, không phải lỗi tạm thời
            log.error(
                "config_error: mô hình %s không nhận reasoning_effort=%s khi có công cụ; đặt OPENAI_REASONING_EFFORT=none hoặc đổi mô hình",
                settings.openai_model,
                settings.openai_reasoning_effort,
            )
            yield _sse(
                "error", {"message": "Máy chủ Trợ lý đang cấu hình sai mô hình, bạn báo người quản trị giúp mình nhé.", "kind": "config"}
            )
            return
        yield _sse("error", {"message": "Trợ lý gặp trục trặc, bạn thử lại sau ít phút nhé.", "kind": type(e).__name__})
    finally:
        if not completed:
            if plan_tokens:
                usage.add(plan_tokens)
            _forget(graph, thread_id)


@app.post("/agent/chat")
@limiter.limit(settings.rate_limit)
async def chat(request: Request, body: ChatRequest):  # noqa: ARG001 — slowapi cần tham số request
    if usage.over(settings.daily_token_cap):
        return JSONResponse({"error": "Trợ lý đã dùng hết hạn mức hôm nay, mai quay lại nhé."}, status_code=429)
    try:
        graph = get_graph()
    except RuntimeError as e:
        return JSONResponse({"error": str(e)}, status_code=503)
    _purge_expired(graph)
    history = [HumanMessage(t.content) if t.role == "user" else AIMessage(t.content) for t in body.history[-10:]]
    payload = {
        "messages": [*history, HumanMessage(body.message)],
        "snapshot": body.snapshot.model_dump(),
        "ops": [],
        "steps": 0,
        "guard_notes": [],
        "decisions": None,
    }
    return EventSourceResponse(_run(graph, payload, uuid.uuid4().hex))


@app.post("/agent/resume")
@limiter.limit(settings.rate_limit)
async def resume(request: Request, body: ResumeRequest):  # noqa: ARG001 — slowapi cần tham số request
    try:
        graph = get_graph()
    except RuntimeError as e:
        return JSONResponse({"ok": False, "error": str(e)}, status_code=503)
    if body.thread_id in resuming_threads:
        return {"ok": False, "error": "Lượt này đang được xử lý."}
    resuming_threads.add(body.thread_id)
    try:
        _purge_expired(graph)
        config = {"configurable": {"thread_id": body.thread_id}}
        state = await graph.aget_state(config)
        if not state.next:
            _forget(graph, body.thread_id)
            return {"ok": False, "error": "Lượt này không còn chờ duyệt."}
        await graph.ainvoke(Command(resume=[d.model_dump() for d in body.decisions]), config)
        _forget(graph, body.thread_id)
        accepted = sum(d.accept for d in body.decisions)
        log.info(json.dumps({"ev": "decision", "thread": body.thread_id, "accepted": accepted, "total": len(body.decisions)}))
        return {"ok": True, "accepted": accepted}
    finally:
        resuming_threads.discard(body.thread_id)
