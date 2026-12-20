"""Lịch sử chat: đổi lịch sử của app thành tin nhắn, lời người dùng để đối chiếu, thẻ cũ còn chờ duyệt."""

from __future__ import annotations

import re
from typing import Any

from langchain_core.messages import AIMessage, AnyMessage, HumanMessage

PENDING_MARK = "[Kết quả: người dùng chưa duyệt"
# Mã mục trên thẻ chưa duyệt do app ghi: "[Kết quả: người dùng chưa duyệt …: 12.op1: Xếp … | 12.op2: …]"
_PENDING_ITEM = re.compile(r"(\d+\.op\d+): ([^|\]]*)")
# Câu trả lời ngắn ("Buổi tối cơ", "thêm 1 cái nữa") cho câu hỏi hay thẻ chưa duyệt của lượt trước mang theo câu người dùng
# ngay trước làm user_message. Đếm từ, không đọc chữ.
SHORT_REPLY_WORDS = 6


def history_message(role: str, content: str) -> AnyMessage:
    return HumanMessage(content) if role == "user" else AIMessage(content)


def history_messages(history: list[dict[str, Any]]) -> list[AnyMessage]:
    """Mười lượt gần nhất. Trường pending của app cũ (bản ghi câu hỏi chờ xác nhận, v26–v28) bị bỏ qua."""
    return [history_message(t["role"], t["content"]) for t in history[-10:]]


def _previous_turn(messages: list[AnyMessage]) -> tuple[HumanMessage, AIMessage] | None:
    """(câu người dùng, câu trả lời) của lượt ngay trước lượt hiện tại, hoặc None."""
    humans = [i for i, m in enumerate(messages) if isinstance(m, HumanMessage)]
    if not humans or humans[-1] < 2:
        return None
    current = humans[-1]
    said, reply = messages[current - 2], messages[current - 1]
    if not isinstance(said, HumanMessage) or not isinstance(reply, AIMessage) or reply.tool_calls:
        return None
    return said, reply


def current_text(messages: list[AnyMessage]) -> str:
    said = [text_of(m.content) for m in messages if isinstance(m, HumanMessage)]
    return said[-1] if said else ""


def open_request(messages: list[AnyMessage]) -> str:
    """Câu người dùng của lượt trước khi câu hiện tại là câu trả lời ngắn cho câu hỏi hay thẻ chưa duyệt của lượt đó."""
    current = current_text(messages)
    previous = _previous_turn(messages)
    if not previous or len(current.split()) > SHORT_REPLY_WORDS:
        return ""
    said, reply = previous
    text = text_of(reply.content)
    asked = PENDING_MARK in text or text.split("[Kết quả:", 1)[0].rstrip().endswith("?")
    return text_of(said.content) if asked else ""


def user_text(messages: list[AnyMessage]) -> str:
    """Lời người dùng mà đề xuất được đối chiếu: câu hiện tại, nối sau câu trước khi đây là câu trả lời ngắn cho nó.
    Lời của Trợ lý không bao giờ được tính."""
    previous = open_request(messages)
    current = current_text(messages)
    return f"{previous} {current}" if previous else current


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


def text_of(content: Any) -> str:
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        return "".join(p.get("text", "") if isinstance(p, dict) else str(p) for p in content)
    return ""
