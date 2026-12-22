"""Cấu hình vết LangSmith cho mỗi lượt của đồ thị.

Bật bằng biến môi trường (`LANGSMITH_TRACING=true`, `LANGSMITH_API_KEY`, `LANGSMITH_PROJECT`); thiếu khóa hoặc không bật
thì thư viện không ghi gì. Thư viện tự ghi vết các bước đồ thị, mô hình và công cụ; mã chỉ gắn tên lượt, thẻ và siêu dữ liệu
(phiên bản lời nhắc, mô hình, mức suy luận, môi trường, `thread_id` ngẫu nhiên của lượt) để lọc trên LangSmith. Chữ người dùng
gõ nằm trong vết, thông báo ở màn hình dữ liệu AI đã nói rõ. Không gắn user_id, email hay token vào vết.

Bước duyệt không gọi mô hình nên không ghi vết riêng; kết quả duyệt (nhận bao nhiêu đề xuất, áp được bao nhiêu) gắn thành
phản hồi trên vết của lượt, để lọc các lượt người dùng bỏ thẻ. Phản hồi không kéo dài hạn giữ vết.
"""

from __future__ import annotations

import logging
from typing import Any
from uuid import UUID

from langsmith.utils import tracing_is_enabled

from .config import Settings
from .prompts import PROMPT_VERSION

log = logging.getLogger("nhip.tracing")


def trace_config(settings: Settings, thread_id: str, run_name: str, run_id: UUID | None = None) -> dict[str, Any]:
    """Config của LangGraph cho một lượt: thread_id, kèm tên, thẻ và siêu dữ liệu cho vết.

    run_id đặt mã cho vết gốc của lượt để sau đó gắn kết quả duyệt vào đúng vết."""
    return {
        "configurable": {"thread_id": thread_id},
        "run_name": run_name,
        **({"run_id": run_id} if run_id else {}),
        "tags": ["nhip", settings.deployment, f"prompt-{PROMPT_VERSION}"],
        "metadata": {
            "prompt_version": PROMPT_VERSION,
            "model": settings.openai_model,
            "reasoning_effort": settings.openai_reasoning_effort or "none",
            "deployment": settings.deployment,
            "thread_id": thread_id,
        },
    }


def record_decision(run_id: UUID, accepted: int, total: int, applied: int | None, client: Any = None) -> None:
    """Gắn kết quả duyệt thẻ vào vết của lượt (chạy trong luồng nền; lỗi chỉ ghi log, không ảnh hưởng người dùng)."""
    if total <= 0 or (client is None and not tracing_is_enabled()):
        return
    try:
        if client is None:
            from langsmith import Client  # noqa: PLC0415

            client = Client()
        counts = {"nhan_de_xuat": accepted, **({"ap_duoc": applied} if applied is not None else {})}
        for key, n in counts.items():
            # extend_trace_retention=False: giữ đúng hạn giữ vết mặc định (14 ngày) như đã báo người dùng
            client.create_feedback(run_id, key=key, score=n / total, comment=f"{n}/{total}", extend_trace_retention=False)
    except Exception as e:  # noqa: BLE001
        log.warning("Không gắn được kết quả duyệt vào vết: %s", type(e).__name__)
