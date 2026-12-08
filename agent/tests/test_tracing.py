"""Vết LangSmith: mặc định tắt, có tên/thẻ/siêu dữ liệu, ảnh gửi kèm không lọt vào vết, không có định danh người dùng."""

import pytest

from app import tracing
from app.config import Settings
from app.prompts import PROMPT_VERSION

DATA_URL = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="


@pytest.fixture(autouse=True)
def _no_ambient_tracing(monkeypatch):
    for name in ("LANGSMITH_TRACING", "LANGCHAIN_TRACING_V2", "LANGSMITH_API_KEY", "LANGCHAIN_API_KEY"):
        monkeypatch.delenv(name, raising=False)
    tracing._client.cache_clear()
    yield
    tracing._client.cache_clear()


def test_mac_dinh_tat_va_can_ca_bat_lan_khoa():
    assert not tracing.tracing_enabled()
    cfg = tracing.trace_config(Settings(), "t1", "nhip-turn")
    assert "callbacks" not in cfg


def test_bat_nhung_thieu_khoa_van_tat(monkeypatch):
    monkeypatch.setenv("LANGSMITH_TRACING", "true")
    assert not tracing.tracing_enabled()
    monkeypatch.setenv("LANGSMITH_API_KEY", "   ")
    assert not tracing.tracing_enabled()


def test_bat_dung_khi_du_hai_bien_va_nhan_ten_cu(monkeypatch):
    monkeypatch.setenv("LANGCHAIN_TRACING_V2", "TRUE")
    monkeypatch.setenv("LANGCHAIN_API_KEY", "k")
    assert tracing.tracing_enabled()


def test_the_va_sieu_du_lieu_khong_co_dinh_danh():
    cfg = tracing.trace_config(Settings(), "thread-abc", "nhip-resume")
    assert cfg["configurable"] == {"thread_id": "thread-abc"}
    assert cfg["run_name"] == "nhip-resume"
    assert f"prompt-{PROMPT_VERSION}" in cfg["tags"]
    assert cfg["metadata"] == {"prompt_version": PROMPT_VERSION, "deployment": "local", "thread_id": "thread-abc"}
    flat = repr(cfg).lower()
    assert "user_id" not in flat and "email" not in flat and "bearer" not in flat


def test_bat_vet_gan_bo_ghi_da_che_anh(monkeypatch):
    monkeypatch.setenv("LANGSMITH_TRACING", "true")
    monkeypatch.setenv("LANGSMITH_API_KEY", "k")
    cfg = tracing.trace_config(Settings(), "t", "nhip-turn")
    (tracer,) = cfg["callbacks"]
    inputs = {"messages": [{"content": [{"type": "image_url", "image_url": {"url": DATA_URL}}, {"type": "text", "text": "xếp giúp"}]}]}
    hidden = tracer.client._hide_run_inputs(inputs)
    flat = repr(hidden)
    assert "base64" not in flat
    assert tracing.REDACTED_IMAGE in flat
    assert "xếp giúp" in flat  # chữ người dùng vẫn nằm trong vết (đã báo ở màn hình dữ liệu AI)


def test_che_anh_giu_nguyen_chuoi_khong_co_anh():
    assert tracing.redact_images("họp 9h", []) == "họp 9h"
    assert tracing.redact_images(f"a {DATA_URL} b", []) == f"a {tracing.REDACTED_IMAGE} b"
