"""Máy chủ FastAPI của Trợ lý Nhịp.

POST /agent/chat   câu hỏi + ảnh chụp dữ liệu → luồng SSE: token, step, proposal, final, error
POST /agent/resume người dùng duyệt hay từ chối từng đề xuất
POST /agent/account/delete xóa tài khoản đang đăng nhập (Supabase Admin API)
"""

from __future__ import annotations

import asyncio
import json
import logging
import time
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from datetime import date
from typing import Any

import anyio
from fastapi import FastAPI, HTTPException, Request
from fastapi.exception_handlers import request_validation_exception_handler
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from langchain_core.messages import AIMessage, AIMessageChunk, HumanMessage, ToolMessage
from langgraph.types import Command
from slowapi import Limiter
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address
from sse_starlette.sse import EventSourceResponse
from starlette.background import BackgroundTask

from .budget import (
    TURN_TIMEOUT_S,
    MeteredModel,
    TurnMeter,
    current_meter,
    estimated_micros,
    image_reserve_micros,
    reserve_micros,
    step_reserve_micros,
    turn_micros,
    used_micros,
)
from .config import get_settings
from .graph import build_graph, final_text, history_messages, text_of
from .images import MAX_IMAGE_DATA_URL_CHARS, current_image
from .llm import RuleModel, make_model
from .prompts import PROMPT_VERSION
from .schemas import ChatRequest, ResumeRequest
from .supabase_auth import (
    AuthUnavailable,
    QuotaInfo,
    TurnTicket,
    VerifiedUser,
    connection_pool,
    delete_account,
    effective_salt,
    extend_turn,
    get_user_quota,
    hash_identifier,
    reserve_turn,
    settle_turn,
    verify_user_token,
)
from .telemetry import UsageBreakdown, estimate_cost_usd, extract_usage, record_event
from .tracing import trace_config

log = logging.getLogger("nhip.agent")
logging.basicConfig(level=logging.INFO, format="%(message)s")


def _bearer_token(request: Request) -> str | None:
    raw = request.headers.get("Authorization", "")
    if not raw.lower().startswith("bearer "):
        return None
    token = raw[7:].strip()
    return token or None


def _rate_limit_key(request: Request) -> str:
    token = _bearer_token(request)
    if token:
        return "tok:" + hash_identifier(token, "slowapi")[:32]
    return get_remote_address(request) or "unknown"


settings = get_settings()
limiter = Limiter(key_func=_rate_limit_key)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings.validate_deployment()
    async with connection_pool():
        yield


# Phần chữ (câu hỏi, lịch sử, ảnh chụp dữ liệu) cộng đúng chỗ cho MỘT ảnh gửi kèm đã nén (data URL tối đa ~2 MB).
# Trần tổng chặn khi đang nhận; phần chữ (thân trừ data URL của ảnh) vẫn chỉ tới TEXT_BODY_LIMIT_BYTES, kể cả khi không có ảnh.
TEXT_BODY_LIMIT_BYTES = 600_000
CHAT_BODY_LIMIT_BYTES = TEXT_BODY_LIMIT_BYTES + MAX_IMAGE_DATA_URL_CHARS + 64
RESUME_BODY_LIMIT_BYTES = 32_000
# Lượt có ảnh gửi kèm tốn ~2 lần lượt thường (~0,025 so với ~0,012 USD) nên trừ 2 lượt; khớp IMAGE_TURN_CREDITS ở src/lib/plans.ts.
IMAGE_TURN_CREDITS = 2


def text_part_too_large(body: bytes) -> bool:
    """Phần chữ của thân /agent/chat (cả thân trừ data URL ảnh gửi kèm) vượt TEXT_BODY_LIMIT_BYTES. Thân không phải JSON
    thì cả thân tính là chữ."""
    if len(body) <= TEXT_BODY_LIMIT_BYTES:
        return False
    try:
        parsed = json.loads(body)
    except ValueError:
        return True
    image = parsed.get("image") if isinstance(parsed, dict) else None
    image_len = len(image) if isinstance(image, str) else 0
    return len(body) - image_len > TEXT_BODY_LIMIT_BYTES


class _BodyTooLarge(HTTPException):
    def __init__(self) -> None:
        super().__init__(status_code=413, detail="Dữ liệu gửi tới Trợ lý quá lớn.")


class ChatBodyLimit:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        path = scope.get("path")
        if scope["type"] != "http" or path not in ("/agent/chat", "/agent/resume"):
            await self.app(scope, receive, send)
            return
        is_chat = path == "/agent/chat"
        max_bytes = CHAT_BODY_LIMIT_BYTES if is_chat else RESUME_BODY_LIMIT_BYTES
        size = 0
        started = False
        chunks: list[bytes] = []

        async def limited_receive():
            nonlocal size
            msg = await receive()
            if msg.get("type") != "http.request":
                return msg
            chunk = msg.get("body", b"")
            size += len(chunk)
            if size > max_bytes:
                raise _BodyTooLarge
            if is_chat:
                chunks.append(chunk)
                # đã nhận đủ: phần chữ (không tính ảnh) quá lớn thì chặn trước khi kiểm thân yêu cầu, giữ chỗ lượt hay ngân sách
                if not msg.get("more_body", False) and size > TEXT_BODY_LIMIT_BYTES and text_part_too_large(b"".join(chunks)):
                    raise _BodyTooLarge
            return msg

        async def tracked_send(message):
            nonlocal started
            if message.get("type") == "http.response.start":
                started = True
            await send(message)

        try:
            await self.app(scope, limited_receive, tracked_send)
        except _BodyTooLarge:
            if started:
                raise
            resp = JSONResponse({"detail": "Dữ liệu gửi tới Trợ lý quá lớn."}, status_code=413)
            await resp(scope, receive, send)


def docs_kwargs(beta: bool) -> dict[str, None]:
    """Beta công khai: tắt /docs, /redoc, /openapi.json. Local/dev giữ nguyên để phát triển."""
    return {"docs_url": None, "redoc_url": None, "openapi_url": None} if beta else {}


async def _rate_limit_handler(request: Request, exc: RateLimitExceeded) -> JSONResponse:
    return JSONResponse({"error": "Bạn hỏi hơi nhanh, chờ một phút rồi hỏi tiếp nhé.", "code": "rate_limited"}, status_code=429)


app = FastAPI(title="Trợ lý Nhịp", version="0.1.0", lifespan=lifespan, **docs_kwargs(settings.beta))
app.add_middleware(ChatBodyLimit)
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_handler)  # type: ignore[arg-type]
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.origins,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "Authorization", "X-Nhip-Device"],
)


@app.exception_handler(RequestValidationError)
async def _invalid_request(request: Request, exc: RequestValidationError):
    """Ảnh gửi kèm sai (định dạng, cỡ, base64) thì trả câu tiếng Việt rõ ràng; lỗi khác giữ dạng mặc định của FastAPI.

    Kiểm tra thân yêu cầu xảy ra trước khi vào hàm xử lý, nên chưa giữ chỗ lượt hay ngân sách nào.
    """
    for err in exc.errors():
        if "image" in err.get("loc", ()):
            msg = str(err.get("msg", "")).removeprefix("Value error, ")
            return JSONResponse({"error": msg or "Ảnh gửi kèm không hợp lệ.", "code": "invalid_image"}, status_code=422)
    return await request_validation_exception_handler(request, exc)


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
thread_owners: dict[str, str] = {}
resuming_threads: set[str] = set()


def _forget(graph: Any, thread_id: str) -> None:
    pending_threads.pop(thread_id, None)
    thread_owners.pop(thread_id, None)
    saver = getattr(graph, "checkpointer", None)
    if saver is not None:
        saver.delete_thread(thread_id)


def _remember_pending(graph: Any, thread_id: str, owner_id: str | None) -> None:
    if thread_id not in pending_threads and len(pending_threads) >= MAX_PENDING_THREADS:
        oldest = min(pending_threads, key=lambda k: pending_threads[k])
        _forget(graph, oldest)
    pending_threads[thread_id] = time.time()
    if owner_id:
        thread_owners[thread_id] = owner_id


def _purge_expired(graph: Any, now: float | None = None) -> None:
    now = now or time.time()
    for tid, born in list(pending_threads.items()):
        if now - born > PENDING_TTL_S:
            _forget(graph, tid)


def build_agent_graph(model: Any) -> Any:
    """Đồ thị với mô hình đã bọc `MeteredModel`: mọi lần gọi model đều qua bộ đếm bước và gia hạn ngân sách của lượt."""
    return build_graph(
        MeteredModel(model),
        max_steps=settings.max_steps,
        max_input_bytes=settings.max_model_input_bytes,
        require_final_plan=True,
        require_intent=not settings.agent_fake,
    )


def get_graph() -> Any:
    """Đồ thị dùng chung (giữ trạng thái các lượt đang chờ duyệt). Kiểm thử gán sẵn app.state.graph với mô hình giả."""
    graph = getattr(app.state, "graph", None)
    if graph is None:
        model = RuleModel() if settings.agent_fake else make_model(settings, bounded=settings.auth_enabled)
        graph = build_agent_graph(model)
        app.state.graph = graph
    return graph


@app.get("/health")
def health() -> dict:
    """Máy chủ sống không. Beta chỉ lộ ok và auth; local trả thêm model/prompt. Không bao giờ trả khóa."""
    if settings.beta:
        return {"ok": True, "auth": settings.auth_enabled}
    return {
        "ok": True,
        "model": "fake" if settings.agent_fake else settings.openai_model,
        "has_key": settings.openai_api_key is not None,
        "prompt": PROMPT_VERSION,
        "auth": settings.auth_enabled,
    }


async def _authenticated_user(request: Request) -> VerifiedUser | JSONResponse:
    origin = request.headers.get("origin")
    # The hosting proxy can add CORS headers after the application responds.
    if settings.beta and origin is not None and origin not in settings.origins:
        return JSONResponse({"error": "Địa chỉ này chưa được phép dùng Trợ lý Nhịp.", "code": "origin_not_allowed"}, status_code=403)
    try:
        user = await verify_user_token(_bearer_token(request) or "", settings)
    except AuthUnavailable:
        return JSONResponse({"error": "Chưa kết nối được dịch vụ đăng nhập.", "code": "auth_unavailable"}, status_code=503)
    if not user:
        return JSONResponse({"error": "Hãy đăng nhập bằng Google để dùng Trợ lý Nhịp.", "code": "auth_required"}, status_code=401)
    return user


@app.get("/agent/quota")
@limiter.limit("30/minute")
async def quota(request: Request):
    """Trả số lượt dùng thử AI còn lại của tài khoản đang đăng nhập."""
    if not settings.auth_enabled:
        return {"plan": "local", "credits": 999, "paid_credits": 0, "used": 0, "remaining": 999, "auth_required": False}
    user = await _authenticated_user(request)
    if isinstance(user, JSONResponse):
        return user
    try:
        q = await get_user_quota(user.user_id, settings)
    except AuthUnavailable:
        return JSONResponse({"error": "Chưa đọc được lượt dùng Trợ lý.", "code": "quota_unavailable"}, status_code=503)
    return {**q.to_dict(), "auth_required": True}


def _sse(event: str, data: dict[str, Any]) -> dict[str, str]:
    return {"event": event, "data": json.dumps(data, ensure_ascii=False)}


def _short(result: str) -> dict[str, Any]:
    try:
        r = json.loads(result)
    except ValueError:
        return {"ok": False}
    return {"ok": "error" not in r, "error": r.get("error")}


def _turn_cost(meter: TurnMeter, msgs: list[Any], steps: int) -> tuple[int, int, UsageBreakdown]:
    """Chi phí của lượt đã chạy xong.

    Đồ thị bọc `MeteredModel`: lấy số đo từng bước của `TurnMeter` (bước thiếu số đo tính mức xấu nhất).
    Đồ thị không bọc: đo bằng token nếu mọi bước đều có số đo, nếu không thì ước theo số bước của đồ thị.
    """
    if meter.model_calls:
        return turn_micros(settings, meter), meter.model_calls, meter.usage
    calls = steps
    usage_info = extract_usage(msgs)
    measured_calls = sum(bool(getattr(m, "usage_metadata", None)) for m in msgs if isinstance(m, AIMessage))
    measured = calls > 0 and measured_calls == calls and usage_info.total_tokens > 0
    cost = used_micros(settings, usage_info, measured)
    if cost is None:
        cost = estimated_micros(settings, calls) + calls * meter.image_micros
    return cost, calls, usage_info


async def _settle_unfinished(ticket: TurnTicket, meter: TurnMeter, *, server_fault: bool) -> QuotaInfo | None:
    """Đối soát lượt dừng giữa chừng.

    Chi phí = token đo được của các bước đã xong + mức xấu nhất cho bước đã gửi mà chưa đo được (đang chạy dở).
    Sổ chi phí ngày luôn ghi khoản này, kể cả khi hoàn lượt. Lỗi phía máy chủ (quá cỡ, hết giờ, lỗi model)
    thì hoàn lượt cho người dùng; người dùng tự ngắt thì chỉ hoàn khi chưa gọi model lần nào.
    """
    calls = meter.model_calls
    usage_info = meter.usage if meter.measured_calls else None
    refund = server_fault or calls == 0
    return await settle_turn(ticket, turn_micros(settings, meter), refund, settings, model_calls=calls, usage=usage_info)


async def _run(
    graph: Any,
    payload: Any,
    thread_id: str,
    *,
    quota_info: dict[str, Any] | None = None,
    ticket: TurnTicket | None = None,
    owner_id: str | None = None,
    meter: TurnMeter | None = None,
    image: str | None = None,
    entered: list[bool] | None = None,
    request_start: float | None = None,
    quota_ms: float = 0,
) -> AsyncIterator[dict[str, str]]:
    """Chạy đồ thị, trả từng sự kiện và đối soát lượt theo mã đã giữ chỗ.

    Hủy, lỗi hay hết giờ thì ghi token đo được của các bước đã xong cộng mức xấu nhất cho bước đang dở (0 bước ghi 0).
    Lỗi phía máy chủ thì hoàn lượt; người dùng ngắt luồng thì chỉ hoàn khi chưa gọi model.
    """
    if entered is not None:
        entered[0] = True
    meter = meter or TurnMeter()
    # Node của LangGraph chạy trong task con, chép ngữ cảnh này nên MeteredModel thấy đúng bộ đếm của lượt.
    current_meter.set(meter)
    # Ảnh gửi kèm đi theo ngữ cảnh của lượt, không vào checkpoint; đồ thị chỉ đính nó vào lần gọi model đầu.
    current_image.set(image)
    config = trace_config(settings, thread_id, "nhip-turn")
    t0 = request_start or time.perf_counter()
    first_token_ms = proposal_ms = None
    tool_failures = 0
    tools_used: list[str] = []
    # lỗi công cụ (chuỗi do máy chủ soạn, cắt ngắn) để chẩn đoán lượt hỏng từ nhật ký mà không cần người dùng chụp màn hình
    tool_errors: list[str] = []
    plan_tokens = 0
    completed = settled = False
    proposal: list[dict] | None = None
    try:
        if quota_info is not None:
            yield _sse("quota", quota_info)
        async with asyncio.timeout(TURN_TIMEOUT_S):
            async for mode, chunk in graph.astream(payload, config, stream_mode=["messages", "updates"]):
                if mode == "messages":
                    msg, meta = chunk
                    if meta.get("langgraph_node") == "plan" and isinstance(msg, AIMessageChunk):
                        text = text_of(msg.content)
                        if text:
                            if first_token_ms is None:
                                first_token_ms = round(1000 * (time.perf_counter() - t0))
                            yield _sse("token", {"text": text})
                    continue
                for node, update in chunk.items():
                    if node == "__interrupt__":
                        # Công bố sau khi checkpoint đã xong và chủ phiên đã được ghi nhận.
                        proposal = update[0].value["ops"]
                        proposal_ms = round(1000 * (time.perf_counter() - t0))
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
                                short = _short(str(m.content))
                                if short.get("error"):
                                    tool_failures += 1
                                if short.get("error") and len(tool_errors) < 8:
                                    tool_errors.append(f"{m.name}: {str(short['error'])[:120]}")
                                yield _sse("step", {"tool": m.name, "phase": "end", **short})
                    elif node == "guard" and update and update.get("guard_notes"):
                        yield _sse("step", {"tool": "guard", "phase": "end", "ok": False, "notes": update["guard_notes"]})
            state = await graph.aget_state(config)
        msgs = state.values.get("messages", [])
        steps = state.values.get("steps") or 0
        cost, calls, usage_info = _turn_cost(meter, msgs, steps)
        tokens = usage_info.total_tokens or plan_tokens
        if ticket:
            settle_start = time.perf_counter()
            await settle_turn(ticket, cost, False, settings, model_calls=calls, usage=usage_info)
            quota_ms += 1000 * (time.perf_counter() - settle_start)
            settled = True
        model_name = "fake" if settings.agent_fake else settings.openai_model
        ms = round((time.perf_counter() - t0) * 1000)
        pending = bool(state.next) and proposal is not None
        turn_rec = {
            "ev": "turn",
            "thread_id": thread_id,
            "model": model_name,
            "prompt_version": PROMPT_VERSION,
            "latency_ms": ms,
            "first_token_ms": first_token_ms,
            "proposal_ready_ms": proposal_ms,
            "quota_ms": round(quota_ms + 1000 * meter.quota_seconds),
            "model_ms": round(1000 * meter.model_seconds),
            "tools_ms": round(state.values.get("tools_ms", 0)),
            "guard_ms": round(state.values.get("guard_ms", 0)),
            "tool_failures": tool_failures,
            "asked_back": not pending and "?" in final_text(msgs),
            "steps": steps,
            "model_calls": calls,
            "image": image is not None,
            "budget_stopped": meter.budget_stopped,
            "tools_called": tools_used,
            "tool_errors": tool_errors,
            "ops_proposed": len(state.values.get("ops") or []),
            "guard_dropped": len(state.values.get("guard_notes") or []),
            "pending": pending,
            "input_tokens": usage_info.input_tokens,
            "output_tokens": usage_info.output_tokens,
            "cached_tokens": usage_info.cached_tokens,
            "total_tokens": tokens,
            "estimated_usd": estimate_cost_usd(model_name, usage_info),
            "settled_micros": cost if ticket else None,
        }
        log.info(json.dumps(turn_rec, ensure_ascii=False))
        record_event(settings.telemetry_path, turn_rec)
        usage.add(tokens)
        if pending:
            _remember_pending(graph, thread_id, owner_id)
        else:
            _forget(graph, thread_id)
        completed = True
        if pending:
            yield _sse("proposal", {"thread_id": thread_id, "ops": proposal})
        final: dict[str, Any] = {"text": final_text(msgs), "thread_id": thread_id, "tokens": tokens, "ms": ms, "pending": pending}
        if meter.budget_stopped:
            final["budget_stopped"] = True
        if state.values.get("withdrawn_ids"):
            # mô hình rút lại đúng các mục này trên thẻ cũ chưa duyệt: app chỉ đóng các mục đó
            final["withdrawn"] = list(state.values["withdrawn_ids"])
            # Legacy clients have no per-row IDs. Their only safe fallback is closing the pending cards.
            if any(key.startswith("prev") for key in final["withdrawn"]):
                final["withdraw_pending"] = True
        if state.values.get("confirm") and not meter.budget_stopped:
            # câu hỏi chờ xác nhận của lượt: app giữ trên tin nhắn và gửi lại ở lượt sau khi nó còn mở
            final["confirm"] = state.values["confirm"]
        yield _sse("final", final)
    except asyncio.CancelledError:
        log.info(json.dumps({"ev": "cancelled", "thread": thread_id, "tokens": plan_tokens, "model_calls": meter.model_calls}))
        raise
    except Exception as e:  # noqa: BLE001 — máy chủ chỉ gửi thông báo gọn qua SSE
        log.error(
            "agent_error thread=%s error_type=%s model_calls=%s measured_calls=%s",
            thread_id,
            type(e).__name__,
            meter.model_calls,
            meter.measured_calls,
        )
        _forget(graph, thread_id)
        if plan_tokens:
            usage.add(plan_tokens)
        completed = True
        if ticket and not settled:
            settled = True
            updated = await _settle_unfinished(ticket, meter, server_fault=True)
            if updated:
                yield _sse("quota", updated.to_dict())
        if _provider_out_of_funds(e):
            # Khóa OpenAI chạm trần chi tiêu chủ dự án đặt: lượt đã hoàn ở trên, ghi sự kiện riêng để dễ thấy.
            log.error(json.dumps({"ev": "openai_quota_exhausted", "thread": thread_id}))
            record_event(settings.telemetry_path, {"ev": "openai_quota_exhausted", "thread_id": thread_id})
            info = {"message": AI_OUT_OF_FUNDS_MESSAGE, "code": "ai_out_of_funds"}
        elif isinstance(e, TimeoutError):
            info = {"message": "Trợ lý xử lý lâu hơn dự kiến. Bạn thử hỏi cụ thể hơn nhé.", "code": "turn_timeout"}
        elif "input_too_large" in str(e):
            info = {"message": "Dữ liệu của lượt này quá lớn để Trợ lý xử lý.", "code": "input_too_large"}
        elif "reasoning_effort" in str(e):
            info = {"message": "Máy chủ Trợ lý đang cấu hình sai mô hình.", "code": "model_config"}
        else:
            info = {"message": "Trợ lý gặp trục trặc, bạn thử lại sau ít phút nhé.", "code": "agent_error"}
        yield _sse("error", info)
    finally:
        if not completed:
            if plan_tokens:
                usage.add(plan_tokens)
            _forget(graph, thread_id)
        if ticket and not settled:
            # Hủy hoặc ngắt luồng giữa chừng: đối soát trong vùng chắn hủy để sổ không giữ trọn khoản dự trù.
            with anyio.CancelScope(shield=True):
                await _settle_unfinished(ticket, meter, server_fault=False)
        current_meter.set(None)
        current_image.set(None)


AI_OUT_OF_FUNDS_MESSAGE = "Trợ lý Nhịp tạm hết ngân sách AI. Lượt của bạn vẫn còn nguyên, Nhịp sẽ mở lại sớm."


def _provider_out_of_funds(exc: BaseException) -> bool:
    """OpenAI báo khóa hết tiền/chạm trần chi tiêu (insufficient_quota), kể cả khi lỗi báo giữa luồng."""
    seen: set[int] = set()
    cur: BaseException | None = exc
    while cur is not None and id(cur) not in seen:
        seen.add(id(cur))
        code = getattr(cur, "code", None)
        body = getattr(cur, "body", None)
        if code == "insufficient_quota" or (isinstance(body, dict) and body.get("code") == "insufficient_quota"):
            return True
        text = str(cur)
        if "insufficient_quota" in text or "exceeded your current quota" in text:
            return True
        cur = cur.__cause__ or cur.__context__
    return False


TURN_REJECTIONS: dict[str, tuple[int, str]] = {
    "no_credits": (402, "Bạn đã dùng hết lượt Trợ lý Nhịp."),
    "device_limit": (429, "Thiết bị này đã đạt giới hạn số tài khoản nhận lượt dùng thử."),
    "ip_limit": (429, "Mạng hiện tại đã đạt giới hạn dùng Trợ lý hôm nay."),
    "account_rate": (429, "Bạn hỏi hơi nhanh. Hãy thử lại sau một phút."),
    "turn_in_progress": (409, "Một lượt của tài khoản này đang được xử lý. Bạn thử lại sau nhé."),
    "turn_already_seen": (409, "Lượt này đã được ghi nhận. Nhịp giữ nguyên số lượt của bạn."),
    "daily_budget": (429, "Lượt dùng AI hôm nay đang chạm trần chi phí. Bạn thử lại sau nhé."),
    "beta_budget": (429, "Nhịp đã dùng hết ngân sách AI của đợt beta."),
    # Trần riêng của lượt đã mua chỉ để chặn sự cố; lượt bị từ chối thì chưa bị trừ.
    "paid_daily_budget": (
        429,
        "Trợ lý đang tạm nghỉ để kiểm tra chi phí hôm nay. Lượt đã mua của bạn vẫn còn nguyên, bạn thử lại sau nhé.",
    ),
    "ai_paused": (503, "Trợ lý đang tạm dừng. Bạn vẫn dùng được Hộp việc và Lịch."),
    "trial_full": (429, "Hôm nay đã hết suất dùng thử Trợ lý, mai quay lại nhé."),
    "device_required": (403, "Nhịp chưa nhận diện được thiết bị này nên chưa cấp lượt dùng thử. Bạn tải lại trang rồi thử lại nhé."),
}


@app.post("/agent/chat")
@limiter.limit(settings.rate_limit)
async def chat(request: Request, body: ChatRequest):
    request_start = time.perf_counter()
    if not settings.auth_enabled:
        if not settings.agent_fake and not (
            settings.allow_local_paid_ai and request.client and request.client.host in ("127.0.0.1", "::1")
        ):
            return JSONResponse({"error": "Trợ lý cần xác thực hoặc chế độ thử local.", "code": "auth_required"}, status_code=401)
        if usage.over(settings.daily_token_cap):
            return JSONResponse({"error": "Trợ lý local đã dùng hết hạn mức hôm nay.", "code": "daily_cap"}, status_code=429)

    quota_dict: dict[str, Any] | None = None
    ticket: TurnTicket | None = None
    owner_id: str | None = None
    step_micros = 0
    if settings.auth_enabled:
        user = await _authenticated_user(request)
        if isinstance(user, JSONResponse):
            return user
        if body.request_id is None:
            return JSONResponse({"error": "Thiếu mã nhận diện lượt AI.", "code": "request_id_required"}, status_code=422)
        try:
            reservation = reserve_micros(settings, image=body.image is not None)
            # lượt có ảnh: ảnh đi cùng mọi bước nên mỗi lần gia hạn cũng kèm phần ảnh
            step_micros = step_reserve_micros(settings, image=body.image is not None)
        except RuntimeError as exc:
            return JSONResponse({"error": str(exc), "code": "budget_config"}, status_code=503)
        owner_id = user.user_id
        ticket = TurnTicket(owner_id, str(body.request_id), str(uuid.uuid4()))

    try:
        graph = get_graph()
    except RuntimeError as e:
        return JSONResponse({"error": str(e), "code": "model_config"}, status_code=503)
    if ticket:
        salt = effective_salt(settings)
        device_hash = hash_identifier(request.headers.get("X-Nhip-Device", "")[:128], salt)
        ip_hash = hash_identifier(get_remote_address(request) or "", salt)
        credits = IMAGE_TURN_CREDITS if body.image is not None else 1
        reserved = await reserve_turn(ticket, device_hash, ip_hash, reservation, settings, credits=credits)
        if not reserved.ok:
            code = reserved.reason or "quota_unavailable"
            status, message = TURN_REJECTIONS.get(code, (503, "Chưa kiểm tra được lượt AI. Bạn thử lại sau nhé."))
            info: dict[str, Any] = {"error": message, "code": code if code in TURN_REJECTIONS else "quota_unavailable"}
            if reserved.quota:
                info["quota"] = reserved.quota.to_dict()
            return JSONResponse(info, status_code=status)
        quota_dict = reserved.quota.to_dict() if reserved.quota else None

    _purge_expired(graph)
    history = history_messages([turn.model_dump() for turn in body.history])
    payload = {
        "messages": [*history, HumanMessage(body.message)],
        "snapshot": body.snapshot.model_dump(),
        "ops": [],
        "steps": 0,
        "guard_notes": [],
        "decisions": None,
        "image_turn": body.image is not None,
    }
    image_micros = image_reserve_micros(settings) if ticket and body.image else 0
    meter = TurnMeter(_extender(ticket, step_micros) if ticket else None, image_micros=image_micros, has_image=body.image is not None)
    entered: list[bool] = [False]

    async def _cleanup_unstarted() -> None:
        if ticket and not entered[0]:
            await _settle_unfinished(ticket, meter, server_fault=False)

    return EventSourceResponse(
        _run(
            graph,
            payload,
            uuid.uuid4().hex,
            quota_info=quota_dict,
            ticket=ticket,
            owner_id=owner_id,
            meter=meter,
            image=body.image,
            entered=entered,
            request_start=request_start,
            quota_ms=1000 * (time.perf_counter() - request_start) if ticket else 0,
        ),
        send_timeout=15,
        background=BackgroundTask(_cleanup_unstarted),
    )


def _extender(ticket: TurnTicket, step_micros: int) -> Callable[[], Awaitable[bool]]:
    """Gia hạn dự trù thêm một bước cho lượt; tra `extend_turn` lúc gọi để kiểm thử thay được."""

    async def extend() -> bool:
        return await extend_turn(ticket, step_micros, settings)

    return extend


@app.post("/agent/resume")
@limiter.limit(settings.rate_limit)
async def resume(request: Request, body: ResumeRequest):
    if settings.auth_enabled:
        user = await _authenticated_user(request)
        if isinstance(user, JSONResponse):
            return user
        owner = thread_owners.get(body.thread_id)
        if owner != user.user_id or body.thread_id not in pending_threads:
            return JSONResponse({"ok": False, "error": "Không có quyền duyệt lượt này."}, status_code=403)
    try:
        graph = get_graph()
    except RuntimeError as e:
        return JSONResponse({"ok": False, "error": str(e)}, status_code=503)
    if body.thread_id in resuming_threads:
        return {"ok": False, "error": "Lượt này đang được xử lý."}
    resuming_threads.add(body.thread_id)
    try:
        _purge_expired(graph)
        config = trace_config(settings, body.thread_id, "nhip-resume")
        state = await graph.aget_state(config)
        if not state.next:
            _forget(graph, body.thread_id)
            return {"ok": False, "error": "Lượt này không còn chờ duyệt."}
        await graph.ainvoke(Command(resume=[d.model_dump() for d in body.decisions]), config)
        _forget(graph, body.thread_id)
        accepted = sum(d.accept for d in body.decisions)
        dec_rec = {"ev": "decision", "thread_id": body.thread_id, "accepted": accepted, "total": len(body.decisions)}
        if all(d.applied is not None for d in body.decisions):
            dec_rec["applied"] = sum(d.applied is True for d in body.decisions)
        dec_rec.update(apply_ms=body.apply_ms, proposal_ms=body.proposal_ms)
        log.info(json.dumps(dec_rec, ensure_ascii=False))
        record_event(settings.telemetry_path, dec_rec)
        return {"ok": True, "accepted": accepted}
    finally:
        resuming_threads.discard(body.thread_id)


@app.post("/agent/account/delete")
@limiter.limit("3/minute")
async def account_delete(request: Request):
    """Xóa tài khoản đang đăng nhập. Bắt buộc Bearer JWT; user_id lấy từ Supabase Auth, không bao giờ từ client."""
    if not settings.auth_enabled:
        return JSONResponse({"error": "Máy chủ này chưa bật tài khoản.", "code": "auth_disabled"}, status_code=404)
    user = await _authenticated_user(request)
    if isinstance(user, JSONResponse):
        return user
    try:
        deleted = await delete_account(user.user_id, settings)
    except AuthUnavailable:
        deleted = False
    if not deleted:
        return JSONResponse({"error": "Chưa xóa được tài khoản. Bạn thử lại sau ít phút nhé.", "code": "delete_failed"}, status_code=503)
    graph = getattr(app.state, "graph", None)
    for tid, owner in list(thread_owners.items()):
        if owner != user.user_id:
            continue
        if graph is not None:
            _forget(graph, tid)
        else:
            pending_threads.pop(tid, None)
            thread_owners.pop(tid, None)
    log.info(json.dumps({"ev": "account_deleted"}))
    return Response(status_code=204)
