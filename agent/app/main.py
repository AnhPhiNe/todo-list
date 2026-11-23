"""Máy chủ FastAPI của Trợ lý Nhịp."""

from __future__ import annotations

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import get_settings

settings = get_settings()
app = FastAPI(title="Trợ lý Nhịp", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.origins,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)


@app.get("/health")
def health() -> dict:
    """Máy chủ sống không, đã có khóa chưa, đang dùng mô hình nào. Không bao giờ trả khóa."""
    return {"ok": True, "model": settings.openai_model, "has_key": settings.openai_api_key is not None}
