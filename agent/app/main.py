"""Máy chủ FastAPI của Trợ lý Nhịp.

POST /agent/chat   câu hỏi + ảnh chụp dữ liệu → luồng SSE: token, step, proposal, final, error
POST /agent/resume người dùng duyệt hay từ chối từng đề xuất
POST /agent/account/delete xóa tài khoản đang đăng nhập (Supabase Admin API)
"""

from __future__ import annotations

import asyncio
import contextlib
import json
import logging
import time
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable, Iterator
from contextlib import asynccontextmanager
from datetime import date
from typing import Any

import anyio
from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, Response
from langchain_core.messages import AIMessage, AIMessageChunk, HumanMessage, ToolMessage
from langgraph.types import Command
from langsmith import tracing_context
from limits import parse
from slowapi import Limiter
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address
from sse_starlette.sse import EventSourceResponse
from starlette.background import BackgroundTask

from .budget import (
    MODEL_DEADLINE_S,
    TURN_TIMEOUT_S,
    MeteredModel,
    TurnMeter,
    current_meter,
    provider_error_code,
    provider_out_of_funds,
    step_reserve_micros,
    turn_micros,
)
from .config import get_settings
from .graph import build_graph
from .guard import guard_ops
from .history import asks_back, final_text, history_messages, text_of
from .llm import RuleModel, make_model
from .prompts import PROMPT_VERSION
from .schemas import ChatRequest, Op, ResumeRequest, Snapshot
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
    token_is_known,
    verify_user_token,
)
from .telemetry import estimate_cost_usd, record_event
from .tracing import record_decision, trace_config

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
# Mỗi token có hạn mức riêng nên đổi token bịa liên tục là lách được: các lần token sai đếm chung theo IP.
BAD_TOKENS_PER_IP = parse("60/minute")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings.validate_deployment()
    async with connection_pool():
        yield


# Thân /agent/chat: câu hỏi, lịch sử và ảnh chụp dữ liệu. Chặn ngay khi đang nhận, trước khi kiểm thân, giữ chỗ lượt hay ngân sách.
CHAT_BODY_LIMIT_BYTES = 600_000
RESUME_BODY_LIMIT_BYTES = 32_000


BODY_TOO_LARGE = "Dữ liệu gửi tới Trợ lý quá lớn."


class _BodyTooLarge(HTTPException):
    def __init__(self) -> None:
        super().__init__(status_code=413, detail=BODY_TOO_LARGE)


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

        async def limited_receive():
            nonlocal size
            msg = await receive()
            if msg.get("type") != "http.request":
                return msg
            chunk = msg.get("body", b"")
            size += len(chunk)
            if size > max_bytes:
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
            resp = JSONResponse({"detail": BODY_TOO_LARGE}, status_code=413)
            await resp(scope, receive, send)


class AuthBeforeBody:
    """Kiểm token trước khi đọc thân yêu cầu, để token bịa không bắt máy chủ đọc và kiểm tới 600 KB dữ liệu.

    Hàm xử lý vẫn tự kiểm lại để lấy mã người dùng; lần đó lấy từ cache nên không hỏi Supabase thêm.
    """

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http" and scope["method"] == "POST" and scope["path"].startswith("/agent/") and settings.auth_enabled:
            checked = await _authenticated_user(Request(scope))
            if isinstance(checked, JSONResponse):
                await checked(scope, receive, send)
                return
        await self.app(scope, receive, send)


def docs_kwargs(beta: bool) -> dict[str, None]:
    """Beta công khai: tắt /docs, /redoc, /openapi.json. Local/dev giữ nguyên để phát triển."""
    return {"docs_url": None, "redoc_url": None, "openapi_url": None} if beta else {}


RATE_LIMITED_MESSAGE = "Bạn hỏi hơi nhanh, chờ một phút rồi hỏi tiếp nhé."


async def _rate_limit_handler(request: Request, exc: RateLimitExceeded) -> JSONResponse:
    return JSONResponse({"error": RATE_LIMITED_MESSAGE, "code": "rate_limited"}, status_code=429)


app = FastAPI(title="Trợ lý Nhịp", version="0.1.0", lifespan=lifespan, **docs_kwargs(settings.beta))
app.add_middleware(ChatBodyLimit)
app.add_middleware(AuthBeforeBody)
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_handler)  # type: ignore[arg-type]
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.origins,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "Authorization", "X-Nhip-Device"],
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
thread_owners: dict[str, str] = {}
# mã vết gốc của lượt đang chờ duyệt, để gắn kết quả duyệt vào đúng vết
thread_runs: dict[str, uuid.UUID] = {}
resuming_threads: set[str] = set()
# giữ tham chiếu tới việc nền gắn kết quả duyệt cho tới khi xong
_background: set[asyncio.Task] = set()


def _forget(graph: Any, thread_id: str) -> None:
    pending_threads.pop(thread_id, None)
    thread_owners.pop(thread_id, None)
    thread_runs.pop(thread_id, None)
    saver = getattr(graph, "checkpointer", None)
    if saver is not None:
        saver.delete_thread(thread_id)


def _remember_pending(graph: Any, thread_id: str, owner_id: str | None, run_id: uuid.UUID | None = None) -> None:
    if thread_id not in pending_threads and len(pending_threads) >= MAX_PENDING_THREADS:
        oldest = min(pending_threads, key=lambda k: pending_threads[k])
        _forget(graph, oldest)
    pending_threads[thread_id] = time.time()
    if owner_id:
        thread_owners[thread_id] = owner_id
    if run_id:
        thread_runs[thread_id] = run_id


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
        max_output_tokens=settings.max_model_output_tokens,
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
    # proxy của nơi chạy có thể tự thêm header CORS sau khi app trả lời, nên chặn nguồn lạ ngay tại đây
    if settings.beta and origin is not None and origin not in settings.origins:
        return JSONResponse({"error": "Địa chỉ này chưa được phép dùng Trợ lý Nhịp.", "code": "origin_not_allowed"}, status_code=403)
    token = _bearer_token(request) or ""
    ip = get_remote_address(request) or "unknown"
    # người đã được xác thực thì không bị vạ lây khi ai đó cùng mạng gửi token bịa
    if token and not token_is_known(token) and not limiter.limiter.test(BAD_TOKENS_PER_IP, "bad-token", ip):
        return JSONResponse({"error": RATE_LIMITED_MESSAGE, "code": "rate_limited"}, status_code=429)
    try:
        user = await verify_user_token(token, settings)
    except AuthUnavailable:
        return JSONResponse({"error": "Chưa kết nối được dịch vụ đăng nhập.", "code": "auth_unavailable"}, status_code=503)
    if not user:
        if token:
            limiter.limiter.hit(BAD_TOKENS_PER_IP, "bad-token", ip)
        return JSONResponse({"error": "Hãy đăng nhập bằng Google để dùng Trợ lý Nhịp.", "code": "auth_required"}, status_code=401)
    return user


@app.get("/agent/quota")
@limiter.limit("30/minute")
async def quota(request: Request):
    """Trả số lượt Trợ lý còn lại của tài khoản đang đăng nhập."""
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


def _error_code(result: str) -> str:
    code = json.loads(result).get("error_code")
    return code if isinstance(code, str) else "UNKNOWN"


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


class _TurnStream:
    """Đổi các bước của đồ thị thành sự kiện SSE, đồng thời ghi số liệu của lượt cho nhật ký."""

    def __init__(self, started: float, snapshot: dict[str, Any] | None = None) -> None:
        self.started = started
        self.snapshot = snapshot
        self.draft: list[dict] = []
        self.draft_ms: int | None = None
        self.first_token_ms: int | None = None
        self.proposal_ms: int | None = None
        self.proposal: list[dict] | None = None
        self.tools_used: list[str] = []
        self.tool_failures = 0
        # lỗi công cụ (chuỗi do máy chủ soạn, cắt ngắn) để chẩn đoán lượt hỏng từ nhật ký mà không cần người dùng chụp màn hình
        self.tool_errors: list[str] = []
        self.plan_tokens = 0

    def elapsed_ms(self) -> int:
        return round(1000 * (time.perf_counter() - self.started))

    def events(self, mode: str, chunk: Any) -> Iterator[dict[str, str]]:
        if mode == "messages":
            yield from self._token(*chunk)
            return
        for node, update in chunk.items():
            if node == "__interrupt__":
                # thẻ duyệt chỉ gửi cho app sau khi checkpoint đã xong và chủ phiên đã được ghi nhận (xem _run)
                self.proposal = update[0].value["ops"]
                self.proposal_ms = self.elapsed_ms()
            elif node == "plan" and update:
                yield from self._tool_starts(update.get("messages", []))
            elif node == "tools" and update:
                yield from self._tool_ends(update.get("messages", []))
                yield from self._draft(update.get("ops"), update.get("withdrawn_ids") or [])
            elif node == "guard" and update and update.get("guard_notes"):
                yield _sse("step", {"tool": "guard", "phase": "end", "ok": False, "notes": update["guard_notes"]})

    def _token(self, msg: Any, meta: dict[str, Any]) -> Iterator[dict[str, str]]:
        if meta.get("langgraph_node") == "plan" and isinstance(msg, AIMessageChunk) and (text := text_of(msg.content)):
            if self.first_token_ms is None:
                self.first_token_ms = self.elapsed_ms()
            yield _sse("token", {"text": text})

    def _draft(self, ops: list[dict] | None, withdrawn: list[str]) -> Iterator[dict[str, str]]:
        """Bản nháp tới lúc này, chỉ để người dùng xem trong lúc chờ. Lọc bằng đúng bước kiểm cuối nên không khoe mục sẽ bị bỏ;
        thẻ duyệt vẫn chỉ gửi ở cuối lượt. Lỗi ở đây không được làm hỏng lượt."""
        if ops is None or self.snapshot is None:
            return
        try:
            kept, _ = guard_ops(Snapshot.model_validate(self.snapshot), [Op.model_validate(o) for o in ops], withdrawn)
        except Exception as e:  # noqa: BLE001
            log.warning("draft_preview_failed error_type=%s", type(e).__name__)
            return
        draft = [o.model_dump() for o in kept]
        if draft == self.draft:
            return
        self.draft = draft
        if self.draft_ms is None:
            self.draft_ms = self.elapsed_ms()
        yield _sse("draft", {"ops": draft})

    def _tool_starts(self, messages: list[Any]) -> Iterator[dict[str, str]]:
        for m in messages:
            if isinstance(m, AIMessage):
                self.plan_tokens += (getattr(m, "usage_metadata", None) or {}).get("total_tokens", 0)
            for call in getattr(m, "tool_calls", []) or []:
                self.tools_used.append(call["name"])
                yield _sse("step", {"tool": call["name"], "args": call.get("args", {}), "phase": "start"})

    def _tool_ends(self, messages: list[Any]) -> Iterator[dict[str, str]]:
        for m in messages:
            if not isinstance(m, ToolMessage):
                continue
            short = _short(str(m.content))
            if short.get("error"):
                self.tool_failures += 1
                if len(self.tool_errors) < 8:
                    # chỉ ghi mã: câu báo lỗi có thể chứa tên việc hay điều đã nhớ của người dùng
                    self.tool_errors.append(f"{m.name}: {_error_code(str(m.content))}")
            yield _sse("step", {"tool": m.name, "phase": "end", **short})


def _turn_record(
    thread_id: str,
    values: dict[str, Any],
    stream: _TurnStream,
    meter: TurnMeter,
    *,
    pending: bool,
    ms: int,
    quota_ms: float,
    settled_micros: int | None,
) -> dict[str, Any]:
    """Bản ghi một lượt cho nhật ký: thời gian từng phần, công cụ đã gọi, token và chi phí. Không có nội dung chat."""
    used = meter.usage
    model_name = "fake" if settings.agent_fake else settings.openai_model
    return {
        "ev": "turn",
        "thread_id": thread_id,
        "model": model_name,
        "prompt_version": PROMPT_VERSION,
        "latency_ms": ms,
        "first_token_ms": stream.first_token_ms,
        "proposal_ready_ms": stream.proposal_ms,
        "draft_ready_ms": stream.draft_ms,
        "quota_ms": round(quota_ms + 1000 * meter.quota_seconds),
        "model_ms": round(1000 * meter.model_seconds),
        "tools_ms": round(values.get("tools_ms", 0)),
        "guard_ms": round(values.get("guard_ms", 0)),
        "tool_failures": stream.tool_failures,
        "asked_back": not pending and "?" in final_text(values.get("messages", [])),
        "steps": values.get("steps") or 0,
        "model_calls": meter.model_calls,
        "budget_stopped": meter.budget_stopped,
        "cuts": values.get("cuts") or 0,
        "timed_out": bool(values.get("timed_out")),
        "model_failed": bool(values.get("model_failed")),
        "unfinished": bool(values.get("unfinished")),
        "tools_called": stream.tools_used,
        "tool_errors": stream.tool_errors,
        "ops_proposed": len(values.get("ops") or []),
        "guard_dropped": len(values.get("guard_notes") or []),
        "pending": pending,
        "input_tokens": used.input_tokens,
        "output_tokens": used.output_tokens,
        "cached_tokens": used.cached_tokens,
        "total_tokens": used.total_tokens or stream.plan_tokens,
        "estimated_usd": estimate_cost_usd(model_name, used),
        "settled_micros": settled_micros,
    }


def _final_event(thread_id: str, values: dict[str, Any], *, tokens: int, ms: int, pending: bool, budget_stopped: bool) -> dict[str, Any]:
    text = final_text(values.get("messages", []))
    final: dict[str, Any] = {"text": text, "thread_id": thread_id, "tokens": tokens, "ms": ms, "pending": pending}
    if budget_stopped:
        final["budget_stopped"] = True
    if withdrawn := values.get("withdrawn_ids"):
        # mô hình rút lại đúng các mục này trên thẻ cũ chưa duyệt: app chỉ đóng các mục đó
        final["withdrawn"] = list(withdrawn)
        # app bản cũ không gửi mã từng mục: chỉ còn cách đóng cả các thẻ đang chờ
        if any(key.startswith("prev") for key in withdrawn):
            final["withdraw_pending"] = True
    return final


def _error_event(e: Exception, thread_id: str) -> dict[str, str]:
    """Câu báo lỗi gọn cho người dùng; chi tiết chỉ nằm trong nhật ký máy chủ."""
    if provider_out_of_funds(e):
        # khóa OpenAI chạm trần chi tiêu chủ dự án đặt: ghi sự kiện riêng để dễ thấy
        log.error(json.dumps({"ev": "openai_quota_exhausted", "thread": thread_id}))
        record_event(settings.telemetry_path, {"ev": "openai_quota_exhausted", "thread_id": thread_id})
        return {"message": AI_OUT_OF_FUNDS_MESSAGE, "code": "ai_out_of_funds"}
    if isinstance(e, TimeoutError):
        return {"message": "Trợ lý xử lý lâu hơn dự kiến. Bạn thử hỏi cụ thể hơn nhé.", "code": "turn_timeout"}
    if "input_too_large" in str(e):
        return {"message": "Dữ liệu của lượt này quá lớn để Trợ lý xử lý.", "code": "input_too_large"}
    if "reasoning_effort" in str(e):
        return {"message": "Máy chủ Trợ lý đang cấu hình sai mô hình.", "code": "model_config"}
    return {"message": "Trợ lý gặp trục trặc, bạn thử lại sau ít phút nhé.", "code": "agent_error"}


async def _run(
    graph: Any,
    payload: Any,
    thread_id: str,
    *,
    quota_info: dict[str, Any] | None = None,
    ticket: TurnTicket | None = None,
    owner_id: str | None = None,
    meter: TurnMeter | None = None,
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
    run_id = uuid.uuid4()
    config = trace_config(settings, thread_id, "nhip-turn", run_id)
    stream = _TurnStream(request_start or time.perf_counter(), payload.get("snapshot") if isinstance(payload, dict) else None)
    completed = settled = False
    settling: asyncio.Task[QuotaInfo | None] | None = None
    record: dict[str, Any] | None = None
    try:
        if quota_info is not None:
            yield _sse("quota", quota_info)
        async with asyncio.timeout(TURN_TIMEOUT_S):
            async for mode, chunk in graph.astream(payload, config, stream_mode=["messages", "updates"]):
                for event in stream.events(mode, chunk):
                    yield event
            state = await graph.aget_state(config)
        cost = turn_micros(settings, meter)
        ms = stream.elapsed_ms()
        if ticket:
            # lượt dừng dở mà không có đề xuất nào: người dùng chưa nhận được gì nên hoàn lượt (SQL giữ trần số lần hoàn mỗi ngày)
            # Trợ lý chỉ hỏi lại cho rõ thì cũng chưa làm được gì cho họ, nên hoàn như vậy.
            nothing_yet = bool(state.values.get("unfinished")) or asks_back(final_text(state.values.get("messages", [])))
            # AI lỗi giữa chừng là lỗi phía máy chủ: hoàn lượt như trước, kể cả khi phần đã soạn vẫn lên thẻ.
            refund = bool(state.values.get("model_failed")) or (nothing_yet and not state.values.get("ops"))
            # đối soát chạy song song: người dùng thấy thẻ và câu trả lời ngay, không chờ sổ (nên quota_ms không
            # gồm bước này). Khối finally bảo đảm nó chạy xong.
            settling = asyncio.create_task(settle_turn(ticket, cost, refund, settings, model_calls=meter.model_calls, usage=meter.usage))
            settled = True
            if refund:  # app nhận số lượt đã hoàn trước câu trả lời cuối
                with anyio.CancelScope(shield=True):
                    updated = await settling
                if updated:
                    yield _sse("quota", updated.to_dict())
        pending = bool(state.next) and stream.proposal is not None
        settled_micros = cost if ticket else None
        record = _turn_record(
            thread_id, state.values, stream, meter, pending=pending, ms=ms, quota_ms=quota_ms, settled_micros=settled_micros
        )
        tokens = record["total_tokens"]
        usage.add(tokens)
        if pending:
            _remember_pending(graph, thread_id, owner_id, run_id)
        else:
            _forget(graph, thread_id)
        completed = True
        if pending:
            yield _sse("proposal", {"thread_id": thread_id, "ops": stream.proposal})
        final = _final_event(thread_id, state.values, tokens=tokens, ms=ms, pending=pending, budget_stopped=meter.budget_stopped)
        yield _sse("final", final)
        if settling is not None:
            with anyio.CancelScope(shield=True):
                await settling
    except asyncio.CancelledError:
        log.info(json.dumps({"ev": "cancelled", "thread": thread_id, "tokens": stream.plan_tokens, "model_calls": meter.model_calls}))
        raise
    except Exception as e:  # noqa: BLE001 — máy chủ chỉ gửi thông báo gọn qua SSE
        log.error(
            "agent_error thread=%s error_type=%s code=%s model_calls=%s measured_calls=%s",
            thread_id,
            type(e).__name__,
            provider_error_code(e),
            meter.model_calls,
            meter.measured_calls,
        )
        _forget(graph, thread_id)
        if stream.plan_tokens:
            usage.add(stream.plan_tokens)
        completed = True
        if ticket and not settled:
            # mất kết nối đúng lúc đang hoàn lượt thì việc hoàn vẫn phải chạy xong
            with anyio.CancelScope(shield=True):
                updated = await _settle_unfinished(ticket, meter, server_fault=True)
            settled = True
            if updated:
                yield _sse("quota", updated.to_dict())
        yield _sse("error", _error_event(e, thread_id))
    finally:
        with anyio.CancelScope(shield=True):
            await meter.close()
            if settling is not None:
                with contextlib.suppress(Exception):
                    await settling
        if record is not None:
            log.info(json.dumps(record, ensure_ascii=False))
            record_event(settings.telemetry_path, record)
        if not completed:
            if stream.plan_tokens:
                usage.add(stream.plan_tokens)
            _forget(graph, thread_id)
        if ticket and not settled:
            # Hủy hoặc ngắt luồng giữa chừng: đối soát trong vùng chắn hủy để sổ không giữ trọn khoản dự trù.
            with anyio.CancelScope(shield=True):
                await _settle_unfinished(ticket, meter, server_fault=False)
        current_meter.set(None)


IMAGE_UNSUPPORTED_MESSAGE = "Trợ lý không còn nhận ảnh gửi kèm. Bạn tải lại trang để cập nhật Nhịp, rồi gõ hoặc dán lịch vào ô chat nhé."
AI_OUT_OF_FUNDS_MESSAGE = "Trợ lý Nhịp tạm hết ngân sách AI, Nhịp sẽ mở lại sớm."


TURN_REJECTIONS: dict[str, tuple[int, str]] = {
    "no_credits": (402, "Bạn đã dùng hết lượt Trợ lý hôm nay. Lượt mới có lúc 0 giờ, hẹn bạn ngày mai nhé."),
    "device_limit": (429, "Thiết bị này đã đạt giới hạn số tài khoản dùng Trợ lý miễn phí."),
    "ip_limit": (429, "Mạng hiện tại đã đạt giới hạn dùng Trợ lý hôm nay."),
    "account_rate": (429, "Bạn hỏi hơi nhanh. Hãy thử lại sau một phút."),
    "turn_in_progress": (409, "Một lượt của tài khoản này đang được xử lý. Bạn thử lại sau nhé."),
    "turn_already_seen": (409, "Lượt này đã được ghi nhận. Nhịp giữ nguyên số lượt của bạn."),
    "daily_budget": (429, "Lượt dùng AI hôm nay đang chạm trần chi phí. Bạn thử lại sau nhé."),
    "beta_budget": (429, "Trợ lý đã chạm trần chi phí của tháng này. Bạn vẫn dùng được Hộp việc và Lịch."),
    # Trần riêng của lượt đã mua chỉ để chặn sự cố; lượt bị từ chối thì chưa bị trừ.
    "paid_daily_budget": (
        429,
        "Trợ lý đang tạm nghỉ để kiểm tra chi phí hôm nay. Lượt đã mua của bạn vẫn còn nguyên, bạn thử lại sau nhé.",
    ),
    "ai_paused": (503, "Trợ lý đang tạm dừng. Bạn vẫn dùng được Hộp việc và Lịch."),
    "trial_full": (429, "Hôm nay Trợ lý đã nhận đủ người dùng mới, mai quay lại nhé."),
    "device_required": (403, "Nhịp chưa nhận diện được thiết bị này nên chưa cấp lượt miễn phí. Bạn tải lại trang rồi thử lại nhé."),
}


@app.post("/agent/chat")
@limiter.limit(settings.rate_limit)
async def chat(request: Request, body: ChatRequest):
    request_start = time.perf_counter()
    if body.image is not None:
        # app bản cũ gửi kèm ảnh: báo rõ và không trừ lượt, thay vì bỏ ảnh trong im lặng rồi trả lời như không có ảnh
        return JSONResponse({"error": IMAGE_UNSUPPORTED_MESSAGE, "code": "image_unsupported"}, status_code=422)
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
            step_micros = step_reserve_micros(settings)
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
        reserved = await reserve_turn(ticket, device_hash, ip_hash, step_micros, settings)
        if not reserved.ok:
            code = reserved.reason or "quota_unavailable"
            if code == "unavailable":
                # Mất phản hồi: sổ có thể đã trừ lượt. Trả lại ngay; chưa trừ thì bước này không đổi gì.
                returned = await settle_turn(ticket, 0, True, settings, model_calls=0)
                if returned:
                    # mã riêng để app gửi lại bằng mã yêu cầu mới, vì mã cũ đã khép trong sổ
                    info = {"error": "Chưa kết nối được Trợ lý. Bạn gửi lại giúp mình nhé.", "code": "turn_returned"}
                    return JSONResponse({**info, "quota": returned.to_dict()}, status_code=503)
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
        "deadline": time.monotonic() + MODEL_DEADLINE_S,
    }
    meter = TurnMeter(_extender(ticket), settings) if ticket else TurnMeter()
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
            entered=entered,
            request_start=request_start,
            quota_ms=1000 * (time.perf_counter() - request_start) if ticket else 0,
        ),
        send_timeout=15,
        background=BackgroundTask(_cleanup_unstarted),
    )


def _extender(ticket: TurnTicket) -> Callable[[int], Awaitable[bool]]:
    """Gia hạn dự trù cho lượt; tra `extend_turn` lúc gọi để kiểm thử thay được."""

    async def extend(extra_micros: int) -> bool:
        return await extend_turn(ticket, extra_micros, settings)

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
        run_id = thread_runs.get(body.thread_id)
        # bước duyệt không gọi mô hình: không ghi vết riêng, kết quả duyệt gắn vào vết của lượt (record_decision)
        with tracing_context(enabled=False):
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
        if run_id:
            task = asyncio.create_task(asyncio.to_thread(record_decision, run_id, accepted, len(body.decisions), dec_rec.get("applied")))
            _background.add(task)
            task.add_done_callback(_background.discard)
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
    for tid in [tid for tid, owner in thread_owners.items() if owner == user.user_id]:
        _forget(getattr(app.state, "graph", None), tid)
    log.info(json.dumps({"ev": "account_deleted"}))
    return Response(status_code=204)
