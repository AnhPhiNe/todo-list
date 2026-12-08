"""Cấu hình vết LangSmith cho mỗi lượt của đồ thị.

Bật bằng biến môi trường (`LANGSMITH_TRACING=true`, `LANGSMITH_API_KEY`, `LANGSMITH_PROJECT`); thiếu khóa hoặc không bật
thì mọi hàm ở đây không đổi gì. Thư viện tự ghi vết các bước đồ thị, mô hình và công cụ, nên mã chỉ làm hai việc:

- gắn tên lượt, thẻ và siêu dữ liệu (phiên bản lời nhắc, môi trường, `thread_id` ngẫu nhiên của lượt) để lọc trên LangSmith;
- bỏ nội dung ảnh gửi kèm (data URL, vài trăm KB) khỏi vết. Chữ người dùng gõ vẫn nằm trong vết, thông báo ở màn hình
  dữ liệu AI đã nói rõ. Không gắn user_id, email hay token vào vết.
"""

from __future__ import annotations

import logging
import os
import re
from functools import lru_cache
from typing import Any

from .config import Settings
from .prompts import PROMPT_VERSION

log = logging.getLogger("nhip.tracing")

REDACTED_IMAGE = "[ảnh đã bỏ khỏi vết]"
_DATA_URL = re.compile(r"data:image/[a-zA-Z0-9.+-]+;base64,[A-Za-z0-9+/=]+")


def tracing_enabled() -> bool:
    """Thư viện sẽ ghi vết lượt này không? Dùng đúng cổng của LangSmith (mọi tên biến, kể cả *_V2) cộng với việc có khóa.

    Nếu cổng của mình hẹp hơn cổng của thư viện thì LangChain tự gắn bộ ghi vết mặc định, không có bộ che ảnh.
    """
    from langsmith import utils

    key = os.getenv("LANGSMITH_API_KEY") or os.getenv("LANGCHAIN_API_KEY") or ""
    return bool(key.strip()) and bool(utils.tracing_is_enabled())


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
    try:
        if tracing_enabled():
            from langchain_core.tracers.langchain import LangChainTracer

            config["callbacks"] = [LangChainTracer(client=_client())]
    except Exception:  # noqa: BLE001 - vết là phần phụ, không bao giờ làm hỏng lượt hay bỏ qua bước đối soát ngân sách
        log.exception("Không dựng được bộ ghi vết LangSmith; lượt này chạy không ghi vết")
    return config
