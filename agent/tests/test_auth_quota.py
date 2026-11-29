"""Kiểm thử luồng xác thực Supabase JWT, trừ lượt AI atomic, hoàn lượt khi lỗi và chống spam 4 lớp."""

from __future__ import annotations

import json

import httpx
import pytest

from app import main
from app.config import Settings
from app.graph import build_graph
from app.llm import RuleModel
from app.supabase_auth import ConsumeResult, QuotaInfo, TurnTicket, VerifiedUser, _service_headers, clear_token_cache, hash_identifier

REQUEST_ID = "397d6800-85af-483a-9430-a14926681fde"


@pytest.mark.parametrize(
    ("key", "expected_authorization"),
    [("sb_secret_test_key", None), ("legacy-service-role-jwt", "Bearer legacy-service-role-jwt")],
)
def test_service_headers_support_current_and_legacy_supabase_keys(key, expected_authorization):
    headers = _service_headers(Settings(supabase_service_role_key=key))

    assert headers["apikey"] == key
    assert headers.get("Authorization") == expected_authorization


def _parse_sse(raw: str) -> list[tuple[str, dict]]:
    out: list[tuple[str, dict]] = []
    for block in raw.replace("\r\n", "\n").split("\n\n"):
        if not block.strip():
            continue
        ev, data = "message", ""
        for line in block.splitlines():
            if line.startswith("event:"):
                ev = line[6:].strip()
            elif line.startswith("data:"):
                data += line[5:].strip()
        if data:
            out.append((ev, json.loads(data)))
    return out


@pytest.fixture
def auth_app(monkeypatch):
    clear_token_cache()
    monkeypatch.setattr(main.settings, "require_auth", True)
    monkeypatch.setattr(main.settings, "supabase_url", "https://example.supabase.co")
    prev_graph = getattr(main.app.state, "graph", None)
    main.app.state.graph = build_graph(RuleModel())
    monkeypatch.setattr(main.usage, "tokens", 0)
    main.pending_threads.clear()
    main.thread_owners.clear()
    yield main.app
    main.app.state.graph = prev_graph
    main.pending_threads.clear()
    main.thread_owners.clear()


async def test_chat_requires_auth_when_enabled(auth_app, snap):
    transport = httpx.ASGITransport(app=auth_app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        r = await client.post("/agent/chat", json={"message": "Chào Nhịp", "history": [], "snapshot": snap.model_dump()})
    assert r.status_code == 401
    assert r.json()["code"] == "auth_required"


@pytest.mark.parametrize(
    ("origin", "status", "code"),
    [
        ("https://nhip-preview.example", 401, "auth_required"),
        ("https://other.example", 403, "origin_not_allowed"),
        ("null", 403, "origin_not_allowed"),
        (None, 401, "auth_required"),
    ],
)
async def test_beta_checks_browser_origin_before_auth(auth_app, monkeypatch, origin, status, code):
    monkeypatch.setattr(main.settings, "deployment", "beta")
    monkeypatch.setattr(main.settings, "allowed_origins", "https://nhip-preview.example")
    headers = {"Origin": origin} if origin is not None else {}

    transport = httpx.ASGITransport(app=auth_app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        response = await client.get("/agent/quota", headers=headers)

    assert response.status_code == status
    assert response.json()["code"] == code


async def test_quota_endpoint_requires_and_returns_user_quota(auth_app, monkeypatch):
    async def fake_verify(token, _settings):
        return VerifiedUser(user_id="u-1", email="a@example.com") if token == "good-tok" else None

    async def fake_quota(uid, _settings):
        assert uid == "u-1"
        return QuotaInfo(plan="free", credits=5, used=2, remaining=3)

    monkeypatch.setattr(main, "verify_user_token", fake_verify)
    monkeypatch.setattr(main, "get_user_quota", fake_quota)

    transport = httpx.ASGITransport(app=auth_app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        r_no = await client.get("/agent/quota")
        r_ok = await client.get("/agent/quota", headers={"Authorization": "Bearer good-tok"})

    assert r_no.status_code == 401
    assert r_ok.status_code == 200
    assert r_ok.json() == {"plan": "free", "credits": 5, "used": 2, "remaining": 3, "trial_exempt": False, "auth_required": True}


@pytest.mark.parametrize(
    ("reason", "expected_status"),
    [
        ("no_credits", 402),
        ("device_limit", 429),
        ("ip_limit", 429),
    ],
)
async def test_chat_rejects_when_quota_or_anti_abuse_blocks(auth_app, snap, monkeypatch, reason, expected_status):
    async def fake_verify(_token, _settings):
        return VerifiedUser(user_id="u-2")

    async def fake_reserve(_ticket, _dev, _ip, _reserved, _settings):
        return ConsumeResult(ok=False, reason=reason, quota=QuotaInfo(plan="free", credits=5, used=5, remaining=0))

    monkeypatch.setattr(main, "verify_user_token", fake_verify)
    monkeypatch.setattr(main, "reserve_turn", fake_reserve)

    transport = httpx.ASGITransport(app=auth_app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        r = await client.post(
            "/agent/chat",
            headers={"Authorization": "Bearer tok", "X-Nhip-Device": "dev-abc"},
            json={"request_id": REQUEST_ID, "message": "Hôm nay còn mấy giờ trống?", "history": [], "snapshot": snap.model_dump()},
        )
    assert r.status_code == expected_status
    assert r.json()["code"] == reason


async def test_chat_emits_quota_event_and_passes_hashed_ids(auth_app, snap, monkeypatch):
    seen: dict[str, str] = {}

    async def fake_verify(_token, _settings):
        return VerifiedUser(user_id="u-3")

    async def fake_reserve(ticket: TurnTicket, dev_hash, ip_hash, reserved, _settings):
        seen["uid"] = ticket.user_id
        seen["request_id"] = ticket.request_id
        seen["dev_hash"] = dev_hash
        seen["ip_hash"] = ip_hash
        assert reserved == 0
        return ConsumeResult(ok=True, reason=None, quota=QuotaInfo(plan="free", credits=5, used=1, remaining=4))

    async def fake_settle(ticket, used, refund, _settings):
        assert ticket.request_id == REQUEST_ID and used == 0 and not refund
        return QuotaInfo("free", 5, 1, 4)

    monkeypatch.setattr(main, "verify_user_token", fake_verify)
    monkeypatch.setattr(main, "reserve_turn", fake_reserve)
    monkeypatch.setattr(main, "settle_turn", fake_settle)

    transport = httpx.ASGITransport(app=auth_app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        r = await client.post(
            "/agent/chat",
            headers={"Authorization": "Bearer tok", "X-Nhip-Device": "raw-device-xyz"},
            json={"request_id": REQUEST_ID, "message": "Hôm nay còn mấy giờ trống?", "history": [], "snapshot": snap.model_dump()},
        )

    assert r.status_code == 200
    events = _parse_sse(r.text)
    assert events[0][0] == "quota"
    assert events[0][1] == {"plan": "free", "credits": 5, "used": 1, "remaining": 4, "trial_exempt": False}
    assert any(ev == "final" for ev, _ in events)
    assert seen["uid"] == "u-3"
    assert seen["request_id"] == REQUEST_ID
    assert seen["dev_hash"] != "raw-device-xyz"
    assert len(seen["dev_hash"]) == 64


async def test_chat_refunds_credit_when_graph_crashes_before_output(auth_app, snap, monkeypatch):
    refunded: list[tuple[str, str, bool]] = []

    class BoomGraph:
        async def astream(self, *_a, **_kw):
            raise RuntimeError("boom")
            yield  # pragma: no cover

    async def fake_verify(_token, _settings):
        return VerifiedUser(user_id="u-err")

    async def fake_reserve(_ticket, _dev, _ip, _reserved, _settings):
        return ConsumeResult(ok=True, reason=None, quota=QuotaInfo(plan="free", credits=5, used=1, remaining=4))

    async def fake_settle(ticket, used, refund, _settings):
        assert used == 0
        refunded.append((ticket.user_id, ticket.request_id, refund))
        return QuotaInfo("free", 5, 0, 5)

    main.app.state.graph = BoomGraph()
    monkeypatch.setattr(main, "verify_user_token", fake_verify)
    monkeypatch.setattr(main, "reserve_turn", fake_reserve)
    monkeypatch.setattr(main, "settle_turn", fake_settle)

    transport = httpx.ASGITransport(app=auth_app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        r = await client.post(
            "/agent/chat",
            headers={"Authorization": "Bearer tok"},
            json={"request_id": REQUEST_ID, "message": "Xếp lịch", "history": [], "snapshot": snap.model_dump()},
        )

    assert r.status_code == 200
    events = _parse_sse(r.text)
    assert any(ev == "error" for ev, _ in events)
    assert refunded == [("u-err", REQUEST_ID, True)]
    assert [d["used"] for event, d in events if event == "quota"] == [1, 0]


def test_beta_missing_config_fails_closed():
    settings = Settings(_env_file=None, deployment="beta")
    assert settings.auth_enabled
    with pytest.raises(RuntimeError, match="SUPABASE_URL"):
        settings.validate_deployment()


async def test_beta_resume_accepts_only_registered_owner(auth_app, monkeypatch):
    async def fake_verify(token, _settings):
        return VerifiedUser(user_id=token)

    monkeypatch.setattr(main, "verify_user_token", fake_verify)
    main.thread_owners["pending"] = "owner"
    main.pending_threads["pending"] = 0
    transport = httpx.ASGITransport(app=auth_app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        for thread_id in ("pending", "not-registered"):
            response = await client.post(
                "/agent/resume", headers={"Authorization": "Bearer member"}, json={"thread_id": thread_id, "decisions": []}
            )
            assert response.status_code == 403


async def test_beta_reuses_client_request_id_for_retries(auth_app, snap, monkeypatch):
    calls = []

    async def fake_verify(_token, _settings):
        return VerifiedUser(user_id="owner")

    async def fake_reserve(ticket, *_args):
        calls.append(ticket)
        if len(calls) == 1:
            return ConsumeResult(False, "unavailable")
        return ConsumeResult(False, "turn_in_progress", QuotaInfo("free", 2, 1, 1))

    monkeypatch.setattr(main, "verify_user_token", fake_verify)
    monkeypatch.setattr(main, "reserve_turn", fake_reserve)
    body = {"request_id": REQUEST_ID, "message": "Xếp lịch", "snapshot": snap.model_dump()}
    transport = httpx.ASGITransport(app=auth_app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        first = await client.post("/agent/chat", headers={"Authorization": "Bearer good"}, json=body)
        retry = await client.post("/agent/chat", headers={"Authorization": "Bearer good"}, json=body)
    assert (first.status_code, retry.status_code) == (503, 409)
    assert {ticket.request_id for ticket in calls} == {REQUEST_ID}
    assert len({ticket.lease_id for ticket in calls}) == 2


def test_hash_identifier_is_deterministic_and_salted():
    assert hash_identifier("", "salt") == ""
    h1 = hash_identifier("1.2.3.4", "salt-a")
    h2 = hash_identifier("1.2.3.4", "salt-b")
    assert h1 == hash_identifier("1.2.3.4", "salt-a")
    assert h1 != h2
    assert len(h1) == 64
