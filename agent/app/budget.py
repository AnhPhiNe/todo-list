"""Sổ ngân sách beta: dự trù theo từng bước model, tính chi phí thật và đếm số lần gọi model trong một lượt.

Mỗi lượt chỉ giữ chỗ cho bước đầu tiên. Từ bước thứ hai, `TurnMeter` xin thêm dự trù trước khi gọi model;
bị từ chối thì `MeteredModel` trả câu dừng gọn thay vì gọi model, đồ thị đi tiếp tới guard như một câu trả lời thường.
Mỗi lần gọi model trả kết quả có số token thì `TurnMeter` cộng dồn ngay, nên lượt dừng giữa chừng vẫn tính được
chi phí thật của các bước đã xong; chỉ bước đã gửi mà chưa đo được mới bị ước theo mức xấu nhất.
"""

from __future__ import annotations

import time
from collections.abc import Awaitable, Callable
from contextvars import ContextVar
from decimal import ROUND_CEILING, Decimal
from typing import Any

from langchain_core.messages import AIMessage

from .config import Settings
from .telemetry import UsageBreakdown, extract_usage

# Bù phần khung hội thoại/tool mà nhà cung cấp tự thêm vào nội dung JSON.
PROVIDER_OVERHEAD_TOKENS = 4096
TURN_TIMEOUT_S = 90
# Dự trù một bước không được vượt phần này của trần ngày, để nhiều lượt chạy song song được.
MAX_STEP_SHARE_OF_DAILY_CAP = Decimal("0.25")
# Bị từ chối gia hạn vì chạm trần chi phí hoặc vì chủ dự án vừa tạm tắt AI: câu trả lời không khẳng định lý do nào.
BUDGET_STOP_TEXT = "Trợ lý tạm dừng ở đây vì đã chạm giới hạn chi phí hoặc đang được tạm nghỉ. Bạn thử lại sau nhé."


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


def step_reserve_micros(settings: Settings, *, image: bool = False) -> int:
    """Dự trù cho một bước model theo trường hợp xấu nhất: đầu vào tối đa tính theo giá cao nhất (chưa đệm hoặc ghi đệm),
    đầu ra tối đa.

    Phần chữ bị chặn theo byte (`max_model_input_bytes`, mỗi token ít nhất một byte; byte base64 của ảnh không tính vào đây).
    `image=True`: bước của lượt có ảnh gửi kèm (ảnh đi cùng MỌI lần gọi model của lượt đó) cộng thêm `max_image_input_tokens`.
    Từ bước 2 ảnh thường trúng đệm prompt (giá đệm), nhưng dự trù vẫn tính giá cao nhất vì đệm không được bảo đảm."""
    if settings.agent_fake:
        return 0
    price_in, _, price_out = _prices(settings)
    worst_in = max(price_in, cache_write_price(settings))
    tokens_in = settings.max_model_input_bytes + PROVIDER_OVERHEAD_TOKENS + (settings.max_image_input_tokens if image else 0)
    return _ceil(Decimal(tokens_in) * worst_in + Decimal(settings.max_model_output_tokens) * price_out)


def image_reserve_micros(settings: Settings) -> int:
    """Phần dự trù thêm cho ảnh ở mỗi bước của lượt có ảnh."""
    return step_reserve_micros(settings, image=True) - step_reserve_micros(settings)


def reserve_micros(settings: Settings, *, image: bool = False) -> int:
    """Khoản giữ chỗ khi nhận lượt: chỉ bước đầu tiên (kèm phần ảnh nếu lượt có ảnh). Các bước sau được gia hạn lần lượt,
    mỗi lần cùng mức này."""
    return step_reserve_micros(settings, image=image)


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

    Từ lần thứ hai, gọi `extend` để xin dự trù trước khi gọi model. `model_calls` gồm cả bước đang chạy dở;
    `measured_calls` chỉ gồm các bước đã trả kết quả kèm số token.
    """

    def __init__(self, extend: Callable[[], Awaitable[bool]] | None = None, *, image_micros: int = 0, has_image: bool = False) -> None:
        self._extend = extend
        self.model_seconds = self.quota_seconds = 0.0
        self.model_calls = 0
        self.measured_calls = 0
        self.usage = UsageBreakdown()
        self.budget_stopped = False
        # Lượt có ảnh gửi kèm: mọi lần gọi model của lượt mang đúng một ảnh (llm.check_payload kiểm lại).
        self.has_image = has_image
        # Phần dự trù thêm cho ảnh ở mỗi bước (0 nếu lượt không có ảnh); mỗi bước không đo được tính cả phần này.
        self.image_micros = image_micros

    async def before_model_call(self) -> bool:
        if self.budget_stopped:
            return False
        if self.model_calls and self._extend is not None:
            start = time.perf_counter()
            extended = await self._extend()
            self.quota_seconds += time.perf_counter() - start
            if not extended:
                self.budget_stopped = True
                return False
        self.model_calls += 1
        return True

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


def turn_micros(settings: Settings, meter: TurnMeter) -> int:
    """Chi phí của lượt theo số đo từng bước: token đo được của các bước đã xong cộng mức xấu nhất cho mỗi bước chưa đo.

    Không bao giờ ghi 0 cho một bước đã gửi tới nhà cung cấp: bước không đo được luôn tính trọn dự trù một bước.
    """
    if settings.agent_fake:
        return 0
    measured = used_micros(settings, meter.usage, True) if meter.measured_calls else 0
    unmeasured = meter.unmeasured_calls
    return (measured or 0) + estimated_micros(settings, unmeasured) + unmeasured * meter.image_micros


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
