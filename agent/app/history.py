"""Lịch sử chat: đổi lịch sử của app thành tin nhắn, tìm thẻ cũ còn chờ duyệt, lấy câu trả lời của lượt."""

from __future__ import annotations

import re
from typing import Any

from langchain_core.messages import AIMessage, AnyMessage, HumanMessage

PENDING_MARK = "[Kết quả: người dùng chưa duyệt"
# Mã mục trên thẻ chưa duyệt do app ghi: "[Kết quả: người dùng chưa duyệt …: 12.op1: Xếp … | 12.op2: …]"
_PENDING_ITEM = re.compile(r"(\d+\.op\d+): ([^|\]]*)")


def history_message(role: str, content: str) -> AnyMessage:
    return HumanMessage(content) if role == "user" else AIMessage(content)


def history_messages(history: list[dict[str, Any]]) -> list[AnyMessage]:
    """Mười lượt gần nhất. Trường pending của app cũ (bản ghi câu hỏi chờ xác nhận, v26–v28) bị bỏ qua."""
    return [history_message(t["role"], t["content"]) for t in history[-10:]]


def pending_cards(messages: list[AnyMessage]) -> dict[str, str]:
    """Mục trên các thẻ cũ còn chờ duyệt, theo mã app ghi trong lịch sử. Ghi chú kiểu cũ (không mã) thì cả thẻ một mã."""
    cards: dict[str, str] = {}
    last_human = max((i for i, m in enumerate(messages) if isinstance(m, HumanMessage)), default=len(messages))
    for turn, message in enumerate(messages[:last_human]):
        if not isinstance(message, AIMessage) or message.tool_calls:
            continue
        text = text_of(message.content)
        if PENDING_MARK not in text:
            continue
        marker = text[text.index(PENDING_MARK) :]
        items = _PENDING_ITEM.findall(marker)
        if items:
            cards.update({key: preview.strip()[:120] for key, preview in items})
        else:
            cards[f"prev{turn}"] = "Các đề xuất chưa duyệt của lượt trước"
    return cards


def final_text(messages: list[AnyMessage]) -> str:
    """Câu trả lời của lượt hiện tại (sau câu người dùng mới nhất); không bao giờ là câu trả lời của lượt trước."""
    start = max((i for i, m in enumerate(messages) if isinstance(m, HumanMessage)), default=-1)
    for m in reversed(messages[start + 1 :]):
        if isinstance(m, AIMessage) and not m.tool_calls:
            return text_of(m.content)
    return ""


_BULLET = re.compile(r"^(?:[-•*]|\d+[.)])\s+")
_PICK_ONE = re.compile(
    r"(việc|cái|mục|buổi|chuỗi|giờ|ngày|khung|cách|lịch|lựa chọn|phương án|nhãn|ý) nào|chọn (một|cái|mục)|hay là", re.IGNORECASE
)
ASK_BACK_MAX_CHARS = 320


def asks_back(text: str) -> bool:
    """Câu trả lời chỉ là một câu hỏi lại ngắn, chưa làm được gì cho người dùng.

    Câu trả lời có thông tin rồi mới hỏi thêm ở cuối ("Mai bạn có: … Muốn xếp thêm không?") không tính: phần chữ dài,
    hoặc có danh sách mà câu hỏi đứng sau không phải để chọn một mục trong đó.
    """
    lines = [line.strip() for line in text.splitlines() if line.strip()]
    prose = [line for line in lines if not _BULLET.match(line)]
    if "?" not in " ".join(prose) or len(" ".join(prose)) > ASK_BACK_MAX_CHARS:
        return False
    if len(prose) == len(lines):
        return True
    first = next(i for i, line in enumerate(lines) if _BULLET.match(line))
    if first and "?" in lines[first - 1]:
        return True
    return any("?" in line and _PICK_ONE.search(line) for line in prose)


def text_of(content: Any) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return "".join(p.get("text", "") if isinstance(p, dict) else str(p) for p in content)
    return ""
