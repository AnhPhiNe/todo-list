"""Gói lời gửi mô hình vừa trần đầu vào: thu gọn kết quả công cụ cũ, lịch sử dài, mô tả công cụ."""

from __future__ import annotations

import json
from functools import partial
from typing import Any

from langchain_core.messages import AIMessage, AnyMessage, HumanMessage, SystemMessage, ToolMessage

from .history import text_of
from .prompts import DEFAULT_MAX_STEPS, context_prompt, static_prompt
from .schemas import Snapshot
from .tools import (
    openai_tool_schemas,
)


def schema_budget(schemas: list[dict[str, Any]]) -> int:
    # đo đúng JSON gọn như khi gửi, cộng phần dư cho vỏ yêu cầu của nhà cung cấp
    return len(json.dumps(schemas, ensure_ascii=False, separators=(",", ":")).encode("utf-8")) + 4096


_BASE_REQUEST_BYTES = schema_budget(openai_tool_schemas())


def _json_bytes(value: Any) -> int:
    return len(json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8"))


# Phần suy luận gửi lại ở dạng mã hóa nặng hơn nhiều số token thật bị tính tiền (đo gpt-6-luna: khoảng 17 byte mỗi token,
# chia thành nhiều khối chừng 9 KB). Mọi khối của một lần trả lời cộng lại không bao giờ quá trần đầu ra; phần vượt mức đó
# không tính vào trần đầu vào.
DEFAULT_REASONING_CAP = 8000


def _is_reasoning(block: Any) -> bool:
    return isinstance(block, dict) and block.get("type") == "reasoning"


def reasoning_excess(items: Any, cap: int) -> int:
    """Số byte suy luận mã hóa vượt quá số token tối đa mà mỗi lần trả lời có thể chứa.

    `items` là nội dung một câu trả lời, hoặc cả danh sách `input` gửi đi: ở đó các lần trả lời cách nhau bằng kết quả
    công cụ hay câu người dùng, còn suy luận và lời gọi liền nhau thuộc cùng một lần."""
    if not isinstance(items, list):
        return 0
    excess = run = 0
    for item in [*items, None]:
        if _is_reasoning(item):
            run += len(item.get("encrypted_content") or "")
        elif not (isinstance(item, dict) and item.get("type") == "function_call"):
            excess += max(0, run - cap)
            run = 0
    return excess


def _msg_bytes(message: AnyMessage, cap: int = DEFAULT_REASONING_CAP) -> int:
    # kết quả công cụ và tham số lời gọi nằm trong yêu cầu dưới dạng chuỗi JSON
    size = _json_bytes(message.content) - reasoning_excess(message.content, cap) + 128
    for call in getattr(message, "tool_calls", []) or []:
        size += _json_bytes({"name": call["name"], "call_id": call["id"], "arguments": json.dumps(call["args"], ensure_ascii=False)}) + 64
    return size


def _compact_tool_msg(message: ToolMessage, budget: int = 0) -> ToolMessage:
    """Rút gọn kết quả công cụ mà vẫn dùng được và còn gắn với lời gọi; đo theo byte sau khi mã hóa JSON."""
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


def _drop_reasoning(message: AIMessage) -> AIMessage:
    """Bỏ khối suy luận. Nhà cung cấp đòi lời gọi có mã phải đi kèm khối suy luận của nó, nên bỏ luôn mã đó (giữ call_id)."""
    blocks = [{k: v for k, v in b.items() if k != "id"} if isinstance(b, dict) else b for b in message.content if not _is_reasoning(b)]
    return message.model_copy(update={"content": blocks})


def _fit_messages(
    sys_msg: SystemMessage,
    msgs: list[AnyMessage],
    max_input_bytes: int,
    *,
    overhead_bytes: int = _BASE_REQUEST_BYTES,
    reasoning_cap: int = DEFAULT_REASONING_CAP,
) -> list[AnyMessage]:
    """Bỏ bớt cho vừa trần đầu vào: lượt cũ, suy luận của bước cũ, kết quả công cụ, vòng công cụ cũ, cuối cùng mới tới
    suy luận của bước mới nhất. Dữ liệu lịch đã tra quý hơn suy luận cũ nên được giữ lâu hơn."""
    size_of = partial(_msg_bytes, cap=reasoning_cap)
    out = list(msgs)
    limit = max_input_bytes - overhead_bytes - size_of(sys_msg)
    size = sum(map(size_of, out))
    if size <= limit:
        return out

    # bỏ trọn từng lượt cũ để kết quả công cụ còn lại luôn đi cùng lời gọi của nó
    while size > limit:
        next_human = next((i for i, msg in enumerate(out) if i and isinstance(msg, HumanMessage)), None)
        if next_human is None:
            break
        size -= sum(map(size_of, out[:next_human]))
        del out[:next_human]

    def shed_reasoning(indexes: list[int]) -> None:
        nonlocal size
        for i in indexes:
            if size <= limit:
                return
            msg = out[i]
            if isinstance(msg, AIMessage) and isinstance(msg.content, list) and any(map(_is_reasoning, msg.content)):
                slim = _drop_reasoning(msg)
                size += size_of(slim) - size_of(msg)
                out[i] = slim

    rounds = [i for i, msg in enumerate(out) if isinstance(msg, AIMessage)]
    shed_reasoning(rounds[:-1])

    tail = len(out)
    while tail and isinstance(out[tail - 1], ToolMessage):
        tail -= 1
    for i, msg in enumerate(out):
        if size <= limit:
            break
        if not isinstance(msg, ToolMessage):
            continue
        old_size = size_of(msg)
        # ưu tiên giữ kết quả mới nhất; phần được phép là chỗ còn lại sau mọi tin nhắn khác
        allowance = max(0, limit - (size - old_size)) if i >= tail else 0
        compact = _compact_tool_msg(msg, allowance)
        saved = old_size - size_of(compact)
        if saved > 0:
            out[i] = compact
            size -= saved

    # rút gọn kết quả rồi mà tham số lời gọi cũ vẫn quá dài:
    # bỏ trọn các vòng đã xong, giữ câu hỏi hiện tại và vòng công cụ mới nhất
    while size > limit and len(out) > 1 and isinstance(out[1], AIMessage):
        end = 2
        while end < len(out) and isinstance(out[end], ToolMessage):
            end += 1
        if end == len(out):
            break
        size -= sum(map(size_of, out[1:end]))
        del out[1:end]
    shed_reasoning([i for i, msg in enumerate(out) if isinstance(msg, AIMessage)])
    return out


def compact_history(messages: list[AnyMessage]) -> list[AnyMessage]:
    """Chỉ rút ngắn lời kể cũ; giữ nguyên lời người dùng, kết quả duyệt và mọi vòng công cụ của lượt này."""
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
    reasoning_cap: int = DEFAULT_REASONING_CAP,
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
    overhead = _BASE_REQUEST_BYTES + extra_bytes + _msg_bytes(ctx_msg)
    out = _fit_messages(sys_msg, list(messages), max_input_bytes, overhead_bytes=overhead, reasoning_cap=reasoning_cap)
    at = next((i for i in range(len(out) - 1, -1, -1) if isinstance(out[i], HumanMessage)), len(out))
    return [sys_msg, *out[:at], ctx_msg, *out[at:]]


def _strip_titles(node: Any) -> Any:
    """Bỏ "title" mà Pydantic lặp lại cho từng trường; mô hình không cần."""
    if isinstance(node, list):
        return [_strip_titles(value) for value in node]
    if isinstance(node, dict):
        return {key: _strip_titles(value) for key, value in node.items() if not (key == "title" and isinstance(value, str))}
    return node


def bound_schemas() -> list[dict[str, Any]]:
    """Mô tả công cụ gửi cho mô hình. Nằm trong phần được lưu đệm nên phải gọn và giống hệt từng byte giữa các lượt."""
    return _strip_titles(openai_tool_schemas())
