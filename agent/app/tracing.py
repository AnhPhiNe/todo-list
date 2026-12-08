"""Cấu hình vết LangSmith cho mỗi lượt của đồ thị.

Bật bằng biến môi trường (`LANGSMITH_TRACING=true`, `LANGSMITH_API_KEY`, `LANGSMITH_PROJECT`); thiếu khóa hoặc không bật
thì mọi hàm ở đây không đổi gì. Thư viện tự ghi vết các bước đồ thị, mô hình và công cụ, nên mã chỉ làm hai việc:

- gắn tên lượt, thẻ và siêu dữ liệu (phiên bản lời nhắc, môi trường, `thread_id` ngẫu nhiên của lượt) để lọc trên LangSmith;
- bỏ nội dung ảnh gửi kèm (data URL, vài trăm KB) khỏi vết. Chữ người dùng gõ vẫn nằm trong vết, thông báo ở màn hình
  dữ liệu AI đã nói rõ. Không gắn user_id, email hay token vào vết.
"""

from __future__ import annotations

import os
import re
from functools import lru_cache
from typing import Any

from .config import Settings
from .prompts import PROMPT_VERSION

_TRUE = {"1", "true", "yes", "on"}
REDACTED_IMAGE = "[ảnh đã bỏ khỏi vết]"
_DATA_URL = re.compile(r"data:image/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]+")


def tracing_enabled() -> bool:
    """Có bật vết và có khóa không (chấp nhận cả tên biến cũ LANGCHAIN_*)."""
    on = os.getenv("LANGSMITH_TRACING") or os.getenv("LANGCHAIN_TRACING_V2") or ""
    key = os.getenv("LANGSMITH_API_KEY") or os.getenv("LANGCHAIN_API_KEY") or ""
    return on.strip().lower() in _TRUE and bool(key.strip())


def redact_images(value: str, _path: list[str | int]) -> str:
    """Thay mọi data URL ảnh trong một chuỗi bằng dòng chú thích ngắn."""
    return _DATA_URL.sub(REDACTED_IMAGE, value) if "data:image/" in value else value


@lru_cache(maxsize=1)
def _client() -> Any:
    from langsmith import Client
    from langsmith.anonymizer import create_anonymizer

    return Client(anonymizer=create_anonymizer(redact_images))


def trace_config(settings: Settings, thread_id: str, run_name: str) -> dict[str, Any]:
    """Config của LangGraph cho một lượt: thread_id như cũ, kèm tên, thẻ, siêu dữ liệu và bộ ghi vết đã che ảnh."""
    config: dict[str, Any] = {
        "configurable": {"thread_id": thread_id},
        "run_name": run_name,
        "tags": ["nhip", settings.deployment, f"prompt-{PROMPT_VERSION}"],
        "metadata": {"prompt_version": PROMPT_VERSION, "deployment": settings.deployment, "thread_id": thread_id},
    }
    if tracing_enabled():
        from langchain_core.tracers.langchain import LangChainTracer

        config["callbacks"] = [LangChainTracer(client=_client())]
    return config
