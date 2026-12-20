"""Gói lời gửi mô hình vừa trần đầu vào: thu gọn kết quả công cụ cũ, lịch sử dài, mô tả công cụ."""

from __future__ import annotations

import json
from typing import Any

from langchain_core.messages import AIMessage, AnyMessage, HumanMessage, SystemMessage, ToolMessage

from .history import text_of
from .images import sized_content
from .prompts import DEFAULT_MAX_STEPS, context_prompt, static_prompt
from .schemas import Snapshot
from .tools import (
    openai_tool_schemas,
)


def schema_budget(schemas: list[dict[str, Any]]) -> int:
    # Match compact JSON over the wire, plus the existing provider envelope allowance.
    return len(json.dumps(schemas, ensure_ascii=False, separators=(",", ":")).encode("utf-8")) + 4096


_BASE_REQUEST_BYTES = schema_budget(openai_tool_schemas())


def _json_bytes(value: Any) -> int:
    return len(json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))


def _msg_bytes(message: AnyMessage) -> int:
    # Tool outputs and call arguments are themselves JSON strings inside the provider request.
    # Image data URLs are excluded: image tokens have their own reserve (llm.check_payload excludes them the same way).
    size = _json_bytes(sized_content(message.content)) + 128
    for call in getattr(message, "tool_calls", []) or []:
        size += _json_bytes({"name": call["name"], "call_id": call["id"], "arguments": json.dumps(call["args"], ensure_ascii=False)}) + 64
    return size


def _compact_tool_msg(message: ToolMessage, budget: int = 0) -> ToolMessage:
    """Keep result rows usable and linked to their call; measure the escaped output, including multibyte text."""
    marker = {"truncated": True, "tool": message.name or "tool"}

    def replacement(payload: dict[str, Any]) -> ToolMessage:
        return message.model_copy(update={"content": json.dumps(payload, ensure_ascii=False, separators=(",", ":"))})

    summary = replacement(marker)
    if not budget or _msg_bytes(summary) >= budget:
        return summary
    raw = message.content if isinstance(message.content, str) else text_of(message.content)
    try:
        data = json.loads(raw)
    except ValueError:
        return summary
    if not isinstance(data, dict):
        return summary
    lists = [value for value in data.values() if isinstance(value, list)]
    if not lists:
        return summary
    lo, hi = 0, max(map(len, lists))
    best = summary
    while lo <= hi:
        mid = (lo + hi) // 2
        subset = {key: value[:mid] if isinstance(value, list) else value for key, value in data.items()}
        candidate = replacement({**subset, **marker})
        if _msg_bytes(candidate) <= budget:
            best = candidate
            lo = mid + 1
        else:
            hi = mid - 1
    return best


def _fit_messages(
    sys_msg: SystemMessage,
    msgs: list[AnyMessage],
    max_input_bytes: int,
    *,
    overhead_bytes: int = _BASE_REQUEST_BYTES,
) -> list[AnyMessage]:
    out = list(msgs)
    limit = max_input_bytes - overhead_bytes - _msg_bytes(sys_msg)
    size = sum(map(_msg_bytes, out))
    if size <= limit:
        return out

    # Remove prior turns as units so each retained tool output still has its assistant call.
    while size > limit:
        next_human = next((i for i, msg in enumerate(out) if i and isinstance(msg, HumanMessage)), None)
        if next_human is None:
            break
        size -= sum(map(_msg_bytes, out[:next_human]))
        del out[:next_human]

    tail = len(out)
    while tail and isinstance(out[tail - 1], ToolMessage):
        tail -= 1
    for i, msg in enumerate(out):
        if size <= limit:
            break
        if not isinstance(msg, ToolMessage):
            continue
        old_size = _msg_bytes(msg)
        # Preserve the newest results when possible. The budget excludes every other retained message.
        allowance = max(0, limit - (size - old_size)) if i >= tail else 0
        compact = _compact_tool_msg(msg, allowance)
        saved = old_size - _msg_bytes(compact)
        if saved > 0:
            out[i] = compact
            size -= saved

    # Large historical call arguments may still overflow after shortening their results.
    # Drop whole completed rounds, preserving the current question and newest tool exchange.
    while size > limit and len(out) > 1 and isinstance(out[1], AIMessage):
        end = 2
        while end < len(out) and isinstance(out[end], ToolMessage):
            end += 1
        if end == len(out):
            break
        size -= sum(map(_msg_bytes, out[1:end]))
        del out[1:end]
    return out


def compact_history(messages: list[AnyMessage]) -> list[AnyMessage]:
    """Shorten older prose only. Preserve user instructions, outcomes and every current tool round."""
    humans = [i for i, m in enumerate(messages) if isinstance(m, HumanMessage)]
    if len(humans) < 4:
        return messages
    result = list(messages)
    for i, m in enumerate(result[: humans[-3]]):
        if not isinstance(m, AIMessage) or m.tool_calls or not isinstance(m.content, str) or len(m.content) <= 600:
            continue
        prose, marker, outcome = m.content.partition("[Kết quả:")
        if marker and ("chưa duyệt" in outcome or "bỏ qua" in outcome):
            continue
        result[i] = m.model_copy(update={"content": prose[:500] + "…" + marker + outcome})
    return result


STATIC_BREAKPOINT: dict[str, str] = {"mode": "explicit"}


def prompt_messages(
    snap: Snapshot,
    messages: list[AnyMessage],
    *,
    max_steps: int = DEFAULT_MAX_STEPS,
    max_input_bytes: int = 128_000,
    extra_bytes: int = 0,
) -> list[AnyMessage]:
    """Danh sách message gửi mô hình, xếp để tiền tố trúng đệm prompt của OpenAI (đệm theo tiền tố chính xác).

    [lời nhắc cố định] + lịch sử + [khối bối cảnh] + câu người dùng của lượt + các vòng công cụ của lượt.
    - Message đầu chỉ có phần cố định: giống hệt byte giữa mọi người dùng, mọi thời điểm (cùng định nghĩa công cụ).
    - Khối bối cảnh (ngày giờ, lịch, nhãn, điều đã nhớ) đứng ngay trước câu người dùng mới nhất, sau lịch sử: lượt sau của
      cùng cuộc trò chuyện còn dùng lại được phần lịch sử chung.
    - Trong một lượt nhiều bước, ảnh chụp không đổi nên danh sách bước sau bắt đầu đúng bằng danh sách bước trước
      (trừ khi phải cắt bớt vì quá cỡ).
    """
    # Điểm lưu đệm tường minh ngay cuối phần cố định. Với gpt-5.6 trở lên, đệm ngầm định chỉ tra lại ở cuối tin nhắn và cuối
    # nhóm tin hệ thống/developer liền nhau ở đầu; khi chưa có lịch sử, khối bối cảnh nối liền phía sau nên điểm ngầm định rơi
    # sau dữ liệu riêng của từng người và lần gọi đầu mỗi lượt không bao giờ trúng đệm. Điểm này cho mọi lượt dùng lại phần cố định.
    sys_msg = SystemMessage(
        content=[
            {
                "type": "text",
                "text": static_prompt(max_steps),
                "prompt_cache_breakpoint": STATIC_BREAKPOINT,
            }
        ]
    )
    ctx_msg = SystemMessage(context_prompt(snap))
    out = _fit_messages(sys_msg, list(messages), max_input_bytes, overhead_bytes=_BASE_REQUEST_BYTES + extra_bytes + _msg_bytes(ctx_msg))
    at = next((i for i in range(len(out) - 1, -1, -1) if isinstance(out[i], HumanMessage)), len(out))
    return [sys_msg, *out[:at], ctx_msg, *out[at:]]


def _strip_titles(node: Any) -> Any:
    """Pydantic repeats every field and model name as "title"; the model never needs it."""
    if isinstance(node, list):
        return [_strip_titles(value) for value in node]
    if isinstance(node, dict):
        return {key: _strip_titles(value) for key, value in node.items() if not (key == "title" and isinstance(value, str))}
    return node


def bound_schemas() -> list[dict[str, Any]]:
    """Tool definitions sent to the model (part of the cached prefix, so keep them small and byte-stable)."""
    return _strip_titles(openai_tool_schemas())
