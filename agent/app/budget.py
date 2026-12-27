"""Sổ ngân sách beta: dự trù theo từng bước model, tính chi phí thật và đếm số lần gọi model trong một lượt.

Mỗi lượt chỉ giữ chỗ cho bước đầu tiên. Từ bước thứ hai phải xin thêm dự trù trước khi gọi model; `TurnMeter` xin sẵn
trong lúc bước trước đang chạy để không bắt người dùng chờ thêm một vòng mạng;
bị từ chối thì `MeteredModel` trả câu dừng gọn thay vì gọi model, đồ thị đi tiếp tới guard như một câu trả lời thường.
Mỗi lần gọi model trả kết quả có số token thì `TurnMeter` cộng dồn ngay, nên lượt dừng giữa chừng vẫn tính được
chi phí thật của các bước đã xong; chỉ bước đã gửi mà chưa đo được mới bị ước theo mức xấu nhất.
"""

from __future__ import annotations

import asyncio
import contextlib
import logging
import random
import time
from collections.abc import Awaitable, Callable
from contextvars import ContextVar
from decimal import ROUND_CEILING, Decimal
from typing import Any

from langchain_core.messages import AIMessage

from .config import Settings
from .telemetry import UsageBreakdown, extract_usage

log = logging.getLogger("nhip.agent")

# Bù phần khung hội thoại/tool mà nhà cung cấp tự thêm vào nội dung JSON.
PROVIDER_OVERHEAD_TOKENS = 4096
TURN_TIMEOUT_S = 90
# Dừng gọi model sớm hơn mốc trên để còn kịp kiểm lại và gửi phần đã soạn thay vì báo lỗi.
MODEL_DEADLINE_S = 80
# Dự trù một bước không được vượt phần này của trần ngày, để nhiều lượt chạy song song được.
MAX_STEP_SHARE_OF_DAILY_CAP = Decimal("0.25")
# Không gia hạn được: chạm trần chi phí, chủ dự án vừa tạm tắt AI, hoặc Supabase không trả lời. Ở đây không biết chắc là
# lý do nào nên câu trả lời không nêu; chạm trần thật thì lượt gửi sau nhận câu báo riêng (TURN_REJECTIONS).
BUDGET_STOP_TEXT = "Trợ lý phải dừng giữa chừng nên chưa làm xong. Bạn thử lại sau ít phút nhé."
# OpenAI từ chối nhận lời gọi (429, 503) thì chờ chừng này giây rồi gọi lại đúng một lần.
RETRY_WAIT_S = 1.5
RETRY_WAIT_MAX_S = 6.0


# OpenAI tính token ghi vào bộ nhớ đệm 1,25 × giá đầu vào (gpt-5.6 trở lên, đệm mặc định 30 phút). Không cộng thêm:
# mỗi token đầu vào chỉ thuộc một trong ba mức giá chưa đệm, trúng đệm hoặc ghi đệm.
DEFAULT_CACHE_WRITE_MULTIPLIER = Decimal("1.25")


def _prices(settings: Settings) -> tuple[Decimal, Decimal, Decimal]:
    if settings.input_usd_per_million is None or settings.output_usd_per_million is None:
        raise RuntimeError("Thiếu giá đầu vào hoặc đầu ra của model.")
    cached = settings.cached_usd_per_million if settings.cached_usd_per_million is not None else settings.input_usd_per_million
    return settings.input_usd_per_million, cached, settings.output_usd_per_million


def cache_write_price(settings: Settings) -> Decimal:
    """Giá mỗi triệu token ghi đệm; để trống thì 1,25 × giá đầu vào."""
    price_in, _, _ = _prices(settings)
    if settings.cache_write_usd_per_million is not None:
        return settings.cache_write_usd_per_million
    return price_in * DEFAULT_CACHE_WRITE_MULTIPLIER


def _ceil(cost: Decimal) -> int:
    # Giá USD cho mỗi triệu token chính là micro-USD cho mỗi token.
    return int(cost.to_integral_value(rounding=ROUND_CEILING))


def step_reserve_micros(settings: Settings) -> int:
    """Dự trù cho một bước model theo trường hợp xấu nhất: đầu vào tối đa tính theo giá cao nhất (chưa đệm hoặc ghi đệm),
    đầu ra tối đa. Đầu vào bị chặn theo byte (`max_model_input_bytes`, mỗi token ít nhất một byte;
    suy luận mã hóa tính theo số token tối đa của một lần trả lời)."""
    if settings.agent_fake:
        return 0
    price_in, _, price_out = _prices(settings)
    worst_in = max(price_in, cache_write_price(settings))
    tokens_in = settings.max_model_input_bytes + PROVIDER_OVERHEAD_TOKENS
    return _ceil(Decimal(tokens_in) * worst_in + Decimal(settings.max_model_output_tokens) * price_out)


def estimated_micros(settings: Settings, model_calls: int) -> int:
    """Chi phí ước theo mức xấu nhất cho các bước không đo được token. 0 bước thì 0."""
    if settings.agent_fake or model_calls <= 0:
        return 0
    return model_calls * step_reserve_micros(settings)


def used_micros(settings: Settings, usage: UsageBreakdown, measured: bool) -> int | None:
    """Chi phí thật từ token đo được. Token trúng đệm tính giá đệm, token ghi đệm tính giá ghi đệm, phần còn lại giá đầy đủ."""
    if settings.agent_fake:
        return 0
    if not measured:
        return None
    price_in, price_cached, price_out = _prices(settings)
    total_in = max(usage.input_tokens, 0)
    cached = min(max(usage.cached_tokens, 0), total_in)
    written = min(max(usage.cache_write_tokens, 0), total_in - cached)
    uncached = total_in - cached - written
    cost = (
        Decimal(uncached) * price_in
        + Decimal(cached) * price_cached
        + Decimal(written) * cache_write_price(settings)
        + Decimal(max(usage.output_tokens, 0)) * price_out
    )
    return _ceil(cost)


class TurnMeter:
    """Đếm số lần gọi model của một lượt và cộng dồn token đo được của từng lần.

    Từ lần thứ hai, phải có `extend` đồng ý mới gọi model. Lời xin được gửi sẵn khi bước trước bắt đầu (`_ahead`); lượt kết thúc
    mà không cần tới thì khoản thừa tự trả lại lúc đối soát, và lời từ chối không dùng tới thì không tính là dừng
    vì ngân sách. Mỗi lần chỉ xin phần còn thiếu để đủ: chi phí thật của các bước đã đo, cộng mức xấu nhất cho mỗi bước chưa đo
    và cho bước kế tiếp. Bước đã đo xong vì thế không còn giữ mức xấu nhất, nhiều người hỏi cùng lúc ít chạm trần oan.
    `model_calls` gồm cả bước đang chạy dở;
    `measured_calls` chỉ gồm các bước đã trả kết quả kèm số token.
    """

    def __init__(self, extend: Callable[[int], Awaitable[bool]] | None = None, settings: Settings | None = None) -> None:
        """`extend` nhận số micro-USD cần xin thêm. Lượt đã giữ sẵn một bước lúc nhận (`reserve_turn`)."""
        self._extend = extend
        self._settings = settings
        self._held = step_reserve_micros(settings) if settings else 0
        self._ahead: asyncio.Task[bool] | None = None
        self.model_seconds = self.quota_seconds = 0.0
        self.model_calls = 0
        self.measured_calls = 0
        self.usage = UsageBreakdown()
        self.budget_stopped = False

    def _need_with_next_step(self) -> int:
        return turn_micros(self._settings, self) + step_reserve_micros(self._settings) if self._settings else 0

    async def _hold(self, need: int) -> bool:
        assert self._extend is not None
        # vẫn hỏi sổ khi không thiếu đồng nào: chủ dự án có thể vừa tắt AI hoặc lượt đã hết hạn
        if not await self._extend(max(0, need - self._held)):
            return False
        self._held = max(self._held, need)
        return True

    async def before_model_call(self) -> bool:
        if self.budget_stopped:
            return False
        if self.model_calls and self._extend is not None:
            start = time.perf_counter()
            ahead, self._ahead = self._ahead, None
            extended = await (ahead if ahead is not None else self._hold(self._need_with_next_step()))
            self.quota_seconds += time.perf_counter() - start
            if not extended:
                self.budget_stopped = True
                return False
        self.model_calls += 1
        if self._extend is not None:
            self._ahead = asyncio.ensure_future(self._hold(self._need_with_next_step()))
        return True

    async def close(self) -> None:
        """Lượt đã xong hay dừng: bỏ lời xin còn dở. Lời xin tới sổ sau khi đối soát thì sổ tự từ chối (turn_closed)."""
        ahead, self._ahead = self._ahead, None
        if ahead is None:
            return
        ahead.cancel()
        with contextlib.suppress(asyncio.CancelledError, Exception):
            await ahead

    def record_result(self, resp: Any) -> None:
        """Cộng token của một lần gọi model đã trả kết quả. Không có số token thì bước đó vẫn tính là chưa đo."""
        if not isinstance(resp, AIMessage):
            return
        step = extract_usage([resp])
        if step.input_tokens <= 0 and step.output_tokens <= 0:
            return
        self.measured_calls += 1
        u = self.usage
        self.usage = UsageBreakdown(
            input_tokens=u.input_tokens + step.input_tokens,
            output_tokens=u.output_tokens + step.output_tokens,
            cached_tokens=u.cached_tokens + step.cached_tokens,
            cache_write_tokens=u.cache_write_tokens + step.cache_write_tokens,
            total_tokens=u.total_tokens + step.total_tokens,
        )

    @property
    def unmeasured_calls(self) -> int:
        """Bước đã gửi tới nhà cung cấp mà chưa có số đo: đang chạy dở, lỗi giữa chừng hoặc trả về thiếu token."""
        return max(0, self.model_calls - self.measured_calls)


_OUT_OF_FUNDS_CODES = frozenset({"insufficient_quota", "billing_hard_limit_reached", "api_key_spend_limit_exceeded"})


def provider_error_code(exc: BaseException) -> str:
    """Mã lỗi ngắn của nhà cung cấp (vd. insufficient_quota) để ghi nhật ký.
    Không ghi nguyên câu báo lỗi vì có thể lẫn nội dung người dùng."""
    seen: set[int] = set()
    cur: BaseException | None = exc
    while cur is not None and id(cur) not in seen:
        seen.add(id(cur))
        body = getattr(cur, "body", None)
        for value in (getattr(cur, "code", None), *((body.get("code"), body.get("type")) if isinstance(body, dict) else ())):
            if isinstance(value, str) and value.replace("_", "").isalnum() and len(value) <= 60:
                return value
        cur = cur.__cause__ or cur.__context__
    return "-"


def provider_out_of_funds(exc: BaseException) -> bool:
    """OpenAI báo khóa hết tiền/chạm trần chi tiêu (insufficient_quota), kể cả khi lỗi báo giữa luồng."""
    seen: set[int] = set()
    cur: BaseException | None = exc
    while cur is not None and id(cur) not in seen:
        seen.add(id(cur))
        code = getattr(cur, "code", None)
        body = getattr(cur, "body", None)
        if code in _OUT_OF_FUNDS_CODES or (isinstance(body, dict) and body.get("code") in _OUT_OF_FUNDS_CODES):
            return True
        text = str(cur)
        if any(s in text for s in ("insufficient_quota", "exceeded your current quota", "reached its configured spend limit")):
            return True
        cur = cur.__cause__ or cur.__context__
    return False


def rejected_wait_s(exc: BaseException) -> float | None:
    """Số giây nên chờ trước khi gọi lại, hoặc None nếu không nên gọi lại.

    Chỉ nhận mã HTTP 429 và 503: nhà cung cấp từ chối trước khi chạy nên chưa tốn tiền và chưa có chữ nào tới người dùng.
    Hết giờ, đứt giữa luồng hay lỗi khác có thể đã bị tính tiền nên không gọi lại; khóa hết tiền thì gọi lại cũng vô ích."""
    if getattr(exc, "status_code", None) not in (429, 503) or provider_out_of_funds(exc):
        return None
    wait = RETRY_WAIT_S
    headers = getattr(getattr(exc, "response", None), "headers", None) or {}
    with contextlib.suppress(TypeError, ValueError):
        wait = max(wait, float(headers.get("retry-after")))
    return wait * random.uniform(1, 1.3) if wait <= RETRY_WAIT_MAX_S else None


def turn_micros(settings: Settings, meter: TurnMeter) -> int:
    """Chi phí của lượt theo số đo từng bước: token đo được của các bước đã xong cộng mức xấu nhất cho mỗi bước chưa đo.

    Không bao giờ ghi 0 cho một bước đã gửi tới nhà cung cấp: bước không đo được luôn tính trọn dự trù một bước.
    """
    if settings.agent_fake:
        return 0
    measured = used_micros(settings, meter.usage, True) if meter.measured_calls else 0
    unmeasured = meter.unmeasured_calls
    return (measured or 0) + estimated_micros(settings, unmeasured)


# Lượt đang chạy trong ngữ cảnh hiện tại. LangGraph chạy node trong task con nên ngữ cảnh được chép theo,
# hai lượt song song dùng chung một đồ thị vẫn có bộ đếm riêng.
current_meter: ContextVar[TurnMeter | None] = ContextVar("nhip_turn_meter", default=None)


class _MeteredRunnable:
    def __init__(self, inner: Any) -> None:
        self._inner = inner

    async def ainvoke(self, messages: Any, *args: Any, **kwargs: Any) -> Any:
        meter = current_meter.get()
        if meter is not None and not await meter.before_model_call():
            return AIMessage(BUDGET_STOP_TEXT)
        started = time.perf_counter()
        try:
            try:
                resp = await self._inner.ainvoke(messages, *args, **kwargs)
            except Exception as e:
                wait = rejected_wait_s(e)
                if wait is None:
                    raise
                # lần bị từ chối không tốn tiền nên vẫn là một bước, dùng chung khoản dự trù đã xin
                log.warning("model_retry status=%s wait_s=%.1f", getattr(e, "status_code", "-"), wait)
                await asyncio.sleep(wait)
                resp = await self._inner.ainvoke(messages, *args, **kwargs)
        except ValueError as e:
            # Yêu cầu bị chặn ngay trên máy (quá cỡ) chưa tới nhà cung cấp: không tính là một lần gọi model,
            # để lượt được hoàn và sổ không ghi một bước không tốn tiền.
            if meter is not None and "input_too_large" in str(e):
                meter.model_calls = max(0, meter.model_calls - 1)
            raise
        if meter is not None:
            meter.model_seconds += time.perf_counter() - started
            meter.record_result(resp)
        return resp

    def __getattr__(self, name: str) -> Any:
        return getattr(self._inner, name)


class MeteredModel:
    """Bọc mô hình trước khi đưa vào `build_graph`, để mỗi lần gọi model đều đi qua `TurnMeter` của lượt."""

    def __init__(self, inner: Any) -> None:
        self._inner = inner

    def bind_tools(self, tools: list[dict[str, Any]], *args: Any, **kwargs: Any) -> _MeteredRunnable:
        return _MeteredRunnable(self._inner.bind_tools(tools, *args, **kwargs))

    def __getattr__(self, name: str) -> Any:
        return getattr(self._inner, name)
