"""Tạo mô hình. Đổi nhà cung cấp hay bậc mô hình chỉ cần sửa ở đây và biến môi trường."""

from __future__ import annotations

from typing import Any

from langchain_core.messages import AIMessage

from .config import Settings


def make_model(settings: Settings, model: str | None = None) -> Any:
    from langchain_openai import ChatOpenAI

    if settings.openai_api_key is None:
        raise RuntimeError("Máy chủ chưa có OPENAI_API_KEY.")
    return ChatOpenAI(
        model=model or settings.openai_model,
        api_key=settings.openai_api_key,
        streaming=True,
        stream_usage=True,
        max_retries=2,
        timeout=60,
    )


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
