"""Cấu hình vết LangSmith cho mỗi lượt của đồ thị.

Bật bằng biến môi trường (`LANGSMITH_TRACING=true`, `LANGSMITH_API_KEY`, `LANGSMITH_PROJECT`); thiếu khóa hoặc không bật
thì thư viện không ghi gì. Thư viện tự ghi vết các bước đồ thị, mô hình và công cụ; mã chỉ gắn tên lượt, thẻ và siêu dữ liệu
(phiên bản lời nhắc, môi trường, `thread_id` ngẫu nhiên của lượt) để lọc trên LangSmith. Chữ người dùng gõ nằm trong vết, thông
báo ở màn hình dữ liệu AI đã nói rõ. Không gắn user_id, email hay token vào vết.
"""

from __future__ import annotations

from typing import Any

from .config import Settings
from .prompts import PROMPT_VERSION


def trace_config(settings: Settings, thread_id: str, run_name: str) -> dict[str, Any]:
    """Config của LangGraph cho một lượt: thread_id, kèm tên, thẻ và siêu dữ liệu cho vết."""
    return {
        "configurable": {"thread_id": thread_id},
        "run_name": run_name,
        "tags": ["nhip", settings.deployment, f"prompt-{PROMPT_VERSION}"],
        "metadata": {"prompt_version": PROMPT_VERSION, "deployment": settings.deployment, "thread_id": thread_id},
    }
