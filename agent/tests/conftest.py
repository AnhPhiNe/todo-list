import json
from pathlib import Path

import pytest

from app.schemas import Snapshot

FIXTURE = Path(__file__).resolve().parents[1] / "fixtures" / "seed-snapshot.json"


@pytest.fixture
def snap() -> Snapshot:
    """Ảnh chụp dữ liệu mẫu của app (CN 22/11/2026, 14:30), xuất từ src/lib/agentSnapshot.test.ts."""
    return Snapshot.model_validate(json.loads(FIXTURE.read_text(encoding="utf-8")))
