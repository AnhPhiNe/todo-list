import json
from pathlib import Path

import pytest

from app.schemas import Snapshot

FIXTURE = Path(__file__).resolve().parents[1] / "fixtures" / "seed-snapshot.json"


@pytest.fixture(autouse=True)
def _isolate_telemetry(monkeypatch, tmp_path):
    """Mặc định chuyển tệp telemetry vào thư mục tạm và tắt auth ngoài khi chạy pytest."""
    from app import main

    monkeypatch.setattr(main.settings, "telemetry_path", str(tmp_path / "telemetry.jsonl"))
    monkeypatch.setattr(main.settings, "require_auth", False)
    monkeypatch.setattr(main.settings, "agent_fake", True)
    monkeypatch.setattr(main.settings, "supabase_url", None)
    monkeypatch.setattr(main.settings, "supabase_service_role_key", None)


@pytest.fixture
def snap() -> Snapshot:
    """Ảnh chụp dữ liệu mẫu của app (CN 22/11/2026, 14:30), xuất từ src/lib/agentSnapshot.test.ts."""
    return Snapshot.model_validate(json.loads(FIXTURE.read_text(encoding="utf-8")))
