"""Telemetry và ước tính chi phí token cục bộ (append-only JSONL).

Chỉ ghi số đo vận hành (latency, steps, tools, guard_dropped, tokens, cost);
không bao giờ ghi nội dung tin nhắn người dùng, tên việc hay câu trả lời.
"""

from __future__ import annotations

import json
import logging
from dataclasses import dataclass
from datetime import UTC, datetime
from pathlib import Path
from typing import Any

from langchain_core.messages import AIMessage

log = logging.getLogger("nhip.telemetry")

# Bảng giá USD / 1M token: (input, cached_input, output). Ghi đệm: xem CACHE_WRITE_MULTIPLIER.
MODEL_PRICING_PER_1M: dict[str, tuple[float, float, float]] = {
    "gpt-6.1-terra": (1.00, 0.05, 5.00),
    "gpt-6-luna": (0.10, 0.01, 0.50),
    # giá theo các trang tổng hợp (12/2026), chưa đối chiếu trang giá OpenAI
    "gpt-5.6-luna": (0.20, 0.02, 1.20),
    "gpt-4.1-mini": (0.40, 0.10, 1.60),
    "gpt-4.1-nano": (0.10, 0.025, 0.40),
    "gpt-4.1": (2.00, 0.50, 8.00),
    "gpt-4o-mini": (0.15, 0.075, 0.60),
    "gpt-4o": (2.50, 1.25, 10.00),
    "gpt-5-mini": (0.25, 0.025, 2.00),
    "gpt-5-nano": (0.05, 0.005, 0.40),
    "gpt-5": (1.25, 0.125, 10.00),
    "o4-mini": (1.10, 0.275, 4.40),
}

# Hệ số giá ghi đệm so với giá đầu vào (gpt-5.6 trở lên, đệm 30 phút). Model không có ở đây: không thu phí ghi.
CACHE_WRITE_MULTIPLIER: dict[str, float] = {"gpt-6.1-terra": 1.25, "gpt-6-luna": 1.25, "gpt-5.6-luna": 1.25}


@dataclass(frozen=True)
class UsageBreakdown:
    input_tokens: int = 0
    output_tokens: int = 0
    cached_tokens: int = 0
    total_tokens: int = 0
    cache_write_tokens: int = 0  # token ghi vào bộ nhớ đệm (usage.input_tokens_details.cache_write_tokens)


def extract_usage(messages: list[Any]) -> UsageBreakdown:
    """Tổng hợp token đầu vào/đầu ra và cache_read từ các AIMessage trong lượt chạy."""
    inp = 0
    out = 0
    cached = 0
    tot = 0
    written = 0
    for m in messages:
        if not isinstance(m, AIMessage):
            continue
        usage = getattr(m, "usage_metadata", None) or {}
        if isinstance(usage, dict):
            inp += int(usage.get("input_tokens") or 0)
            out += int(usage.get("output_tokens") or 0)
            tot += int(usage.get("total_tokens") or 0)
            details = usage.get("input_token_details") or {}
            if isinstance(details, dict):
                written += int(details.get("cache_creation") or 0)
            if isinstance(details, dict) and details.get("cache_read") is not None:
                cached += int(details.get("cache_read") or 0)
                continue
        resp_meta = getattr(m, "response_metadata", None) or {}
        if isinstance(resp_meta, dict):
            tu = resp_meta.get("token_usage") or {}
            ptd = tu.get("prompt_tokens_details") or {} if isinstance(tu, dict) else {}
            if isinstance(ptd, dict) and ptd.get("cached_tokens") is not None:
                cached += int(ptd.get("cached_tokens") or 0)
    if tot == 0 and (inp or out):
        tot = inp + out
    return UsageBreakdown(input_tokens=inp, output_tokens=out, cached_tokens=cached, total_tokens=tot, cache_write_tokens=written)


def _pricing_for(model: str) -> tuple[float, float, float] | None:
    if not model or model == "fake":
        return None
    name = model.strip().lower()
    if name in MODEL_PRICING_PER_1M:
        return MODEL_PRICING_PER_1M[name]
    for prefix in sorted(MODEL_PRICING_PER_1M, key=len, reverse=True):
        if name.startswith(prefix + "-"):
            return MODEL_PRICING_PER_1M[prefix]
    return None


def estimate_cost_usd(model: str, u: UsageBreakdown) -> float | None:
    """Ước tính chi phí USD từ UsageBreakdown. Trả None với model thử nghiệm hoặc chưa rõ bảng giá."""
    rates = _pricing_for(model)
    if not rates:
        return None
    r_in, r_cached, r_out = rates
    name = model.strip().lower()
    mult = next((v for k, v in CACHE_WRITE_MULTIPLIER.items() if name == k or name.startswith(k + "-")), 1.0)
    cached = min(max(u.cached_tokens, 0), max(u.input_tokens, 0))
    written = min(max(u.cache_write_tokens, 0), max(u.input_tokens, 0) - cached)
    uncached_in = max(0, u.input_tokens - cached - written)
    usd = (uncached_in * r_in + cached * r_cached + written * r_in * mult + u.output_tokens * r_out) / 1_000_000
    return round(usd, 6)


def record_event(path: str | Path | None, record: dict[str, Any]) -> None:
    """Ghi một dòng JSONL vào tệp telemetry cục bộ; lỗi I/O không làm gián đoạn luồng chính."""
    if not path:
        return
    p = Path(path)
    payload = {"ts": datetime.now(UTC).isoformat(timespec="seconds"), **record}
    try:
        p.parent.mkdir(parents=True, exist_ok=True)
        with p.open("a", encoding="utf-8") as fh:
            fh.write(json.dumps(payload, ensure_ascii=False) + "\n")
    except OSError as exc:
        log.warning("telemetry_write_failed path=%s err=%s", p, exc)
