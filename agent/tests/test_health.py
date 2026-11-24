from fastapi.testclient import TestClient

from app.main import app


def test_health_khong_lo_khoa():
    r = TestClient(app).get("/health")
    assert r.status_code == 200
    body = r.json()
    assert body["ok"] is True
    assert "model" in body
    assert "key" not in str({k: v for k, v in body.items() if k != "has_key"}).lower()
