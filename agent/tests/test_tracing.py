"""Vết LangSmith: mỗi lượt có tên, thẻ và siêu dữ liệu để lọc, không có định danh người dùng."""

from app import tracing
from app.config import Settings
from app.prompts import PROMPT_VERSION


def test_the_va_sieu_du_lieu_khong_co_dinh_danh():
    cfg = tracing.trace_config(Settings(), "thread-abc", "nhip-resume")
    assert cfg["configurable"] == {"thread_id": "thread-abc"}
    assert cfg["run_name"] == "nhip-resume"
    assert f"prompt-{PROMPT_VERSION}" in cfg["tags"]
    assert cfg["metadata"] == {"prompt_version": PROMPT_VERSION, "deployment": "local", "thread_id": "thread-abc"}
    flat = repr(cfg).lower()
    assert "user_id" not in flat and "email" not in flat and "bearer" not in flat
