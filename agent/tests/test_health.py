from fastapi.testclient import TestClient

from app.main import app


def test_health_khong_lo_khoa():
    r = TestClient(app).get("/health")
    assert r.status_code == 200
    body = r.json()
    assert body["ok"] is True
    assert "model" in body
    assert "key" not in str({k: v for k, v in body.items() if k != "has_key"}).lower()


def test_health_beta_chi_tra_ok_va_auth(monkeypatch):
    from app import main

    monkeypatch.setattr(main.settings, "deployment", "beta")
    body = TestClient(main.app).get("/health").json()
    assert set(body) == {"ok", "auth"}
    assert body["ok"] is True
    assert isinstance(body["auth"], bool)


def test_docs_tat_o_beta_va_bat_o_local():
    from fastapi import FastAPI

    from app.main import docs_kwargs

    beta = TestClient(FastAPI(**docs_kwargs(True)))
    local = TestClient(FastAPI(**docs_kwargs(False)))
    for path in ("/docs", "/redoc", "/openapi.json"):
        assert beta.get(path).status_code == 404
        assert local.get(path).status_code == 200
