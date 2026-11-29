from __future__ import annotations

from decimal import ROUND_CEILING, Decimal

from .config import Settings
from .telemetry import UsageBreakdown

# Bù phần khung hội thoại/tool mà nhà cung cấp tự thêm vào nội dung JSON.
PROVIDER_OVERHEAD_TOKENS = 4096
TURN_TIMEOUT_S = 90


def _micros(settings: Settings, input_tokens: int, output_tokens: int) -> int:
    if settings.input_usd_per_million is None or settings.output_usd_per_million is None:
        raise RuntimeError("Thiếu giá đầu vào hoặc đầu ra của model.")
    cost = Decimal(input_tokens) * settings.input_usd_per_million + Decimal(output_tokens) * settings.output_usd_per_million
    return int(cost.to_integral_value(rounding=ROUND_CEILING))


def reserve_micros(settings: Settings) -> int:
    """Dự trù mỗi bước model theo giá đầy đủ, kể cả khi token có thể được cache."""
    if settings.agent_fake:
        return 0
    return _micros(
        settings,
        settings.max_steps * (settings.max_model_input_bytes + PROVIDER_OVERHEAD_TOKENS),
        settings.max_steps * settings.max_model_output_tokens,
    )


def used_micros(settings: Settings, usage: UsageBreakdown, measured: bool) -> int | None:
    if settings.agent_fake:
        return 0
    if not measured:
        return None
    return _micros(settings, usage.input_tokens, usage.output_tokens)
