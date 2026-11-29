"""Sổ ngân sách beta: dự trù theo từng bước model, tính chi phí thật và đếm số lần gọi model trong một lượt.

Mỗi lượt chỉ giữ chỗ cho bước đầu tiên. Từ bước thứ hai, `TurnMeter` xin thêm dự trù trước khi gọi model;
bị từ chối thì `MeteredModel` trả câu dừng gọn thay vì gọi model, đồ thị đi tiếp tới guard như một câu trả lời thường.
"""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from contextvars import ContextVar
from decimal import ROUND_CEILING, Decimal
from typing import Any

from langchain_core.messages import AIMessage

from .config import Settings
from .telemetry import UsageBreakdown

# Bù phần khung hội thoại/tool mà nhà cung cấp tự thêm vào nội dung JSON.
PROVIDER_OVERHEAD_TOKENS = 4096
TURN_TIMEOUT_S = 90
# Dự trù một bước không được vượt phần này của trần ngày, để nhiều lượt chạy song song được.
MAX_STEP_SHARE_OF_DAILY_CAP = Decimal("0.25")
# Bị từ chối gia hạn vì chạm trần chi phí hoặc vì chủ dự án vừa tạm tắt AI: câu trả lời không khẳng định lý do nào.
BUDGET_STOP_TEXT = (
    "Trợ lý tạm dừng ở đây vì bản dùng thử đã chạm giới hạn hoặc đang được tạm nghỉ. "
    "Đề xuất đã soạn (nếu có) nằm bên dưới, bạn thử lại sau nhé."
)


def _prices(settings: Settings) -> tuple[Decimal, Decimal, Decimal]:
    if settings.input_usd_per_million is None or settings.output_usd_per_million is None:
        raise RuntimeError("Thiếu giá đầu vào hoặc đầu ra của model.")
    cached = settings.cached_usd_per_million if settings.cached_usd_per_million is not None else settings.input_usd_per_million
    return settings.input_usd_per_million, cached, settings.output_usd_per_million


def _ceil(cost: Decimal) -> int:
    # Giá USD cho mỗi triệu token chính là micro-USD cho mỗi token.
    return int(cost.to_integral_value(rounding=ROUND_CEILING))


def step_reserve_micros(settings: Settings) -> int:
    """Dự trù cho một bước model theo trường hợp xấu nhất: đầu vào tối đa tính giá đầy đủ, đầu ra tối đa."""
    if settings.agent_fake:
        return 0
    price_in, _, price_out = _prices(settings)
    tokens_in = settings.max_model_input_bytes + PROVIDER_OVERHEAD_TOKENS
    return _ceil(Decimal(tokens_in) * price_in + Decimal(settings.max_model_output_tokens) * price_out)


def reserve_micros(settings: Settings) -> int:
    """Khoản giữ chỗ khi nhận lượt: chỉ bước đầu tiên. Các bước sau được gia hạn lần lượt."""
    return step_reserve_micros(settings)


def estimated_micros(settings: Settings, model_calls: int) -> int:
    """Chi phí ước theo số bước đã gọi model khi không đo được token (hủy, lỗi, hết giờ). Chưa gọi model thì 0."""
    if settings.agent_fake or model_calls <= 0:
        return 0
    return model_calls * step_reserve_micros(settings)


def used_micros(settings: Settings, usage: UsageBreakdown, measured: bool) -> int | None:
    """Chi phí thật từ token đo được. Token trúng bộ nhớ đệm tính theo giá đệm."""
    if settings.agent_fake:
        return 0
    if not measured:
        return None
    price_in, price_cached, price_out = _prices(settings)
    cached = min(max(usage.cached_tokens, 0), max(usage.input_tokens, 0))
    uncached = max(usage.input_tokens, 0) - cached
    cost = Decimal(uncached) * price_in + Decimal(cached) * price_cached + Decimal(max(usage.output_tokens, 0)) * price_out
    return _ceil(cost)


class TurnMeter:
    """Đếm số lần gọi model của một lượt. Từ lần thứ hai, gọi `extend` để xin dự trù trước khi gọi model."""

    def __init__(self, extend: Callable[[], Awaitable[bool]] | None = None) -> None:
        self._extend = extend
        self.model_calls = 0
        self.budget_stopped = False

    async def before_model_call(self) -> bool:
        if self.budget_stopped:
            return False
        if self.model_calls and self._extend is not None and not await self._extend():
            self.budget_stopped = True
            return False
        self.model_calls += 1
        return True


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
        try:
            return await self._inner.ainvoke(messages, *args, **kwargs)
        except ValueError as e:
            # Yêu cầu bị chặn ngay trên máy (quá cỡ) chưa tới nhà cung cấp: không tính là một lần gọi model,
            # để lượt được hoàn và sổ không ghi một bước không tốn tiền.
            if meter is not None and "input_too_large" in str(e):
                meter.model_calls = max(0, meter.model_calls - 1)
            raise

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
