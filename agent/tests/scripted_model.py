"""Mô hình giả cho kiểm thử."""

from __future__ import annotations

from typing import Any

from langchain_core.messages import AIMessage


class ScriptedModel:
    """Mô hình giả cho kiểm thử: trả lần lượt các câu trả lời đã soạn sẵn, ghi lại những gì nó nhận."""

    def __init__(self, replies: list[AIMessage]):
        self.replies = list(replies)
        self.seen: list[list[Any]] = []
        self.tools: list[dict[str, Any]] = []

    def bind_tools(self, tools: list[dict[str, Any]]) -> ScriptedModel:
        self.tools = tools
        return self

    async def ainvoke(self, messages: list[Any]) -> AIMessage:
        self.seen.append(messages)
        if not self.replies:
            return AIMessage("(hết câu trả lời soạn sẵn)")
        return self.replies.pop(0)
