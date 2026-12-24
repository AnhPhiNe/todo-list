"""Kiểm thử luồng xác thực Supabase JWT, trừ lượt AI atomic, hoàn lượt khi lỗi và chống spam 4 lớp."""

from __future__ import annotations

import json

import httpx
import pytest

from app import main, supabase_auth
from app.config import Settings
from app.llm import RuleModel
from app.supabase_auth import ConsumeResult, QuotaInfo, TurnTicket, VerifiedUser, _service_headers, clear_token_cache, hash_identifier
from app.telemetry import UsageBreakdown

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
    main.limiter.reset()
    monkeypatch.setattr(main.settings, "require_auth", True)
    monkeypatch.setattr(main.settings, "supabase_url", "https://example.supabase.co")
    prev_graph = getattr(main.app.state, "graph", None)
    main.app.state.graph = main.build_agent_graph(RuleModel())
    monkeypatch.setattr(main.usage, "tokens", 0)
    main.pending_threads.clear()
    main.thread_owners.clear()
    yield main.app
    main.limiter.reset()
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
        return VerifiedUser(user_id="u-1") if token == "good-tok" else None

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
    assert r_ok.json() == {
        "plan": "free",
        "credits": 5,
        "paid_credits": 0,
        "used": 2,
        "remaining": 3,
        "trial_exempt": False,
        "auth_required": True,
    }


@pytest.mark.parametrize(
    ("reason", "expected_status"),
    [
        ("no_credits", 402),
        ("device_limit", 429),
        ("ip_limit", 429),
        ("trial_full", 429),
        ("device_required", 403),
        ("paid_daily_budget", 429),
    ],
)
async def test_chat_rejects_when_quota_or_anti_abuse_blocks(auth_app, snap, monkeypatch, reason, expected_status):
    async def fake_verify(_token, _settings):
        return VerifiedUser(user_id="u-2")

    async def fake_reserve(_ticket, _dev, _ip, _reserved, _settings, **_kw):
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

    async def fake_reserve(ticket: TurnTicket, dev_hash, ip_hash, reserved, _settings, **_kw):
        seen["uid"] = ticket.user_id
        seen["request_id"] = ticket.request_id
        seen["dev_hash"] = dev_hash
        seen["ip_hash"] = ip_hash
        assert reserved == 0
        return ConsumeResult(ok=True, reason=None, quota=QuotaInfo(plan="free", credits=5, used=1, remaining=4))

    async def fake_settle(ticket, used, refund, _settings, **_kw):
        assert ticket.request_id == REQUEST_ID and used == 0 and not refund
        return QuotaInfo("free", 5, 1, 4)

    async def fake_extend(*_a, **_kw):
        return True

    monkeypatch.setattr(main, "extend_turn", fake_extend)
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
    assert events[0][1] == {"plan": "free", "credits": 5, "paid_credits": 0, "used": 1, "remaining": 4, "trial_exempt": False}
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

    async def fake_reserve(_ticket, _dev, _ip, _reserved, _settings, **_kw):
        return ConsumeResult(ok=True, reason=None, quota=QuotaInfo(plan="free", credits=5, used=1, remaining=4))

    async def fake_settle(ticket, used, refund, _settings, **_kw):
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

    async def fake_reserve(ticket, *_args, **_kw):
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


def test_trial_full_message_matches_product_copy():
    assert main.TURN_REJECTIONS["trial_full"] == (429, "Hôm nay Trợ lý đã nhận đủ người dùng mới, mai quay lại nhé.")
    assert "0 giờ" in main.TURN_REJECTIONS["no_credits"][1]


async def _true(*_args) -> bool:
    return True


async def test_successful_chat_never_refunds_and_reports_model_calls(auth_app, snap, monkeypatch):
    settled: list[tuple[int, bool, int | None]] = []

    async def fake_verify(_token, _settings):
        return VerifiedUser(user_id="u-ok")

    async def fake_reserve(*_args, **_kw):
        return ConsumeResult(ok=True, reason=None, quota=QuotaInfo(plan="free", credits=10, used=1, remaining=9))

    async def fake_settle(_ticket, used, refund, _settings, *, model_calls=None, usage=None):
        settled.append((used, refund, model_calls))
        return QuotaInfo("free", 10, 1, 9)

    main.app.state.graph = main.build_agent_graph(RuleModel())
    monkeypatch.setattr(main, "verify_user_token", fake_verify)
    monkeypatch.setattr(main, "reserve_turn", fake_reserve)
    monkeypatch.setattr(main, "settle_turn", fake_settle)
    monkeypatch.setattr(main, "extend_turn", _true)
    transport = httpx.ASGITransport(app=auth_app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        r = await client.post(
            "/agent/chat",
            headers={"Authorization": "Bearer tok", "X-Nhip-Device": "dev"},
            json={"request_id": REQUEST_ID, "message": "Tập trung tuần này thế nào?", "snapshot": snap.model_dump()},
        )
    assert r.status_code == 200
    # Câu hỏi tập trung: 2 lần gọi model (gọi công cụ, rồi trả lời). Lượt thành công không bao giờ hoàn.
    assert settled == [(0, False, 2)]


@pytest.mark.parametrize("headers", [{}, {"Authorization": "Bearer bad"}])
async def test_account_delete_requires_valid_jwt(auth_app, monkeypatch, headers):
    called: list[str] = []

    async def fake_verify(token, _settings):
        return VerifiedUser(user_id="u-del") if token == "good" else None

    async def fake_delete(uid, _settings):
        called.append(uid)
        return True

    monkeypatch.setattr(main, "verify_user_token", fake_verify)
    monkeypatch.setattr(main, "delete_account", fake_delete)
    transport = httpx.ASGITransport(app=auth_app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        r = await client.post("/agent/account/delete", headers=headers)
    assert r.status_code == 401
    assert called == []


async def test_account_delete_uses_verified_user_and_returns_204(auth_app, monkeypatch):
    called: list[str] = []

    async def fake_verify(token, _settings):
        return VerifiedUser(user_id="u-del") if token == "good" else None

    async def fake_delete(uid, _settings):
        called.append(uid)
        return True

    monkeypatch.setattr(main, "verify_user_token", fake_verify)
    monkeypatch.setattr(main, "delete_account", fake_delete)
    main.thread_owners["t-del"] = "u-del"
    main.pending_threads["t-del"] = 0
    main.thread_owners["t-other"] = "someone"
    main.pending_threads["t-other"] = 0
    transport = httpx.ASGITransport(app=auth_app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        r = await client.post("/agent/account/delete", headers={"Authorization": "Bearer good"}, json={"user_id": "someone"})
    assert r.status_code == 204 and r.content == b""
    assert called == ["u-del"]
    assert "t-del" not in main.thread_owners and "t-other" in main.thread_owners


async def test_account_delete_reports_failure(auth_app, monkeypatch):
    async def fake_verify(_token, _settings):
        return VerifiedUser(user_id="u-del")

    async def fake_delete(_uid, _settings):
        return False

    monkeypatch.setattr(main, "verify_user_token", fake_verify)
    monkeypatch.setattr(main, "delete_account", fake_delete)
    transport = httpx.ASGITransport(app=auth_app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        r = await client.post("/agent/account/delete", headers={"Authorization": "Bearer good"})
    assert r.status_code == 503 and r.json()["code"] == "delete_failed"


async def test_account_delete_is_rate_limited(auth_app, monkeypatch):
    async def fake_verify(_token, _settings):
        return VerifiedUser(user_id="u-rl")

    async def fake_delete(_uid, _settings):
        return False

    monkeypatch.setattr(main, "verify_user_token", fake_verify)
    monkeypatch.setattr(main, "delete_account", fake_delete)
    transport = httpx.ASGITransport(app=auth_app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        codes = [(await client.post("/agent/account/delete", headers={"Authorization": "Bearer x"})).status_code for _ in range(4)]
    assert codes == [503, 503, 503, 429]


async def test_account_delete_unavailable_without_auth():
    main.limiter.reset()
    transport = httpx.ASGITransport(app=main.app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        r = await client.post("/agent/account/delete", headers={"Authorization": "Bearer good"})
    assert r.status_code == 404


def _mock_supabase(monkeypatch, handler):
    real = httpx.AsyncClient
    monkeypatch.setattr(supabase_auth.httpx, "AsyncClient", lambda **kw: real(transport=httpx.MockTransport(handler), **kw))


async def test_delete_account_anonymizes_then_deletes_auth_user(monkeypatch):
    uid = "5d3b1f4e-1111-4222-8333-944455556666"
    seen: list[tuple[str, str, object]] = []
    shots = ["a.jpg", "b.jpg"]

    def handler(request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content) if request.content else None
        seen.append((request.method, request.url.path, body))
        assert request.headers["apikey"] == "sb_secret_test"
        if request.url.path == "/storage/v1/object/list/feedback-shots":
            return httpx.Response(200, json=[{"name": n} for n in shots])
        if request.url.path == "/storage/v1/object/feedback-shots":
            shots.clear()
            return httpx.Response(200, json=[])
        if request.url.path.endswith("/rpc/prepare_account_deletion"):
            return httpx.Response(200, json=True)
        return httpx.Response(200, json={})

    _mock_supabase(monkeypatch, handler)
    settings = Settings(_env_file=None, supabase_url="https://example.supabase.co", supabase_service_role_key="sb_secret_test")
    supabase_auth._token_cache["h"] = (VerifiedUser(uid), 1e18)
    assert await supabase_auth.delete_account(uid, settings) is True
    listing = ("POST", "/storage/v1/object/list/feedback-shots", {"prefix": f"{uid}/", "limit": 100, "offset": 0})
    assert seen == [
        listing,
        ("DELETE", "/storage/v1/object/feedback-shots", {"prefixes": [f"{uid}/a.jpg", f"{uid}/b.jpg"]}),
        listing,
        ("POST", "/rest/v1/rpc/prepare_account_deletion", {"p_user_id": uid}),
        ("DELETE", f"/auth/v1/admin/users/{uid}", None),
    ]
    assert "h" not in supabase_auth._token_cache
    assert await supabase_auth.delete_account("../../etc", settings) is False


async def test_delete_account_keeps_ledger_when_shots_cannot_be_deleted(monkeypatch):
    paths: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        paths.append(request.url.path)
        return httpx.Response(500)

    _mock_supabase(monkeypatch, handler)
    settings = Settings(_env_file=None, supabase_url="https://example.supabase.co", supabase_service_role_key="sb_secret_test")
    assert await supabase_auth.delete_account("5d3b1f4e-1111-4222-8333-944455556666", settings) is False
    assert paths == ["/storage/v1/object/list/feedback-shots"]


async def test_chat_returns_the_turn_when_reserve_reply_is_lost(auth_app, monkeypatch, snap):
    settled: list[tuple] = []

    async def lost(*_a, **_k):
        return ConsumeResult(False, "unavailable")

    async def settle(ticket, micros, refund, _settings, **kw):
        settled.append((micros, refund, kw))
        return QuotaInfo("free", 3, 0, 3)

    async def verify(_token, _settings):
        return VerifiedUser("5d3b1f4e-1111-4222-8333-944455556666")

    monkeypatch.setattr(main, "verify_user_token", verify)
    monkeypatch.setattr(main, "reserve_turn", lost)
    monkeypatch.setattr(main, "settle_turn", settle)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=auth_app), base_url="http://test") as client:
        r = await client.post(
            "/agent/chat",
            headers={"Authorization": "Bearer tok", "X-Nhip-Device": "dev"},
            json={"request_id": REQUEST_ID, "message": "Chào Nhịp", "history": [], "snapshot": snap.model_dump()},
        )
    assert r.status_code == 503 and r.json()["code"] == "turn_returned" and "quota" in r.json()
    assert settled == [(0, True, {"model_calls": 0})]


async def test_delete_account_stops_when_ledger_step_fails(monkeypatch):
    methods: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        if "/storage/" in request.url.path:
            return httpx.Response(200, json=[])
        methods.append(request.method)
        return httpx.Response(400, json={"message": "nope"})

    _mock_supabase(monkeypatch, handler)
    settings = Settings(_env_file=None, supabase_url="https://example.supabase.co", supabase_service_role_key="sb_secret_test")
    assert await supabase_auth.delete_account("5d3b1f4e-1111-4222-8333-944455556666", settings) is False
    assert methods == ["POST"]


async def test_extend_and_settle_send_step_and_token_fields(monkeypatch):
    calls: list[tuple[str, dict]] = []
    replies = {"extend_beta_ai_turn_once": {"ok": False, "reason": "daily_budget"}, "settle_beta_ai_turn": None}

    async def fake_rpc(name, payload, _settings):
        calls.append((name, payload))
        return replies[name]

    monkeypatch.setattr(supabase_auth, "_budget_rpc", fake_rpc)
    ticket = TurnTicket("u", REQUEST_ID, "lease")
    settings = Settings(_env_file=None)
    assert await supabase_auth.extend_turn(ticket, 123, settings) is False
    usage = UsageBreakdown(input_tokens=10, output_tokens=3, cached_tokens=40, total_tokens=13)
    await supabase_auth.settle_turn(ticket, 50, False, settings, model_calls=2, usage=usage)
    assert calls[0][1].pop("p_step_id")
    assert calls[0] == (
        "extend_beta_ai_turn_once",
        {"p_user_id": "u", "p_request_id": REQUEST_ID, "p_lease_id": "lease", "p_extra_micros": 123},
    )
    assert calls[1] == (
        "settle_beta_ai_turn",
        {
            "p_user_id": "u",
            "p_request_id": REQUEST_ID,
            "p_lease_id": "lease",
            "p_used_micros": 50,
            "p_refund": False,
            "p_model_calls": 2,
            "p_input_tokens": 10,
            "p_cached_tokens": 10,
            "p_output_tokens": 3,
        },
    )


@pytest.mark.parametrize(
    ("data", "expected"),
    [
        # Lượt thử dùng trước rồi tới lượt mua: còn lại = lượt thử + lượt mua - đã dùng.
        ({"plan": "free", "credits": 5, "paid_credits": 60, "used": 7}, QuotaInfo("free", 5, 7, 58, paid_credits=60)),
        ({"plan": "free", "credits": 5, "paid_credits": 2, "used": 9}, QuotaInfo("free", 5, 9, 0, paid_credits=2)),
        # Hàm SQL cũ chưa trả paid_credits.
        ({"plan": "free", "credits": 5, "used": 1}, QuotaInfo("free", 5, 1, 4)),
        ({"plan": "free", "credits": 5, "paid_credits": 3, "used": 9, "trial_exempt": True}, QuotaInfo("free", 5, 9, 999, True, 3)),
        ({"plan": "free", "credits": 5, "paid_credits": -1, "used": 0}, None),
        ({"plan": "free", "credits": 5, "paid_credits": None, "used": 0}, None),
        ({"plan": "free", "credits": 5, "paid_credits": True, "used": 0}, None),
        ({"plan": "free", "credits": 5, "paid_credits": "60", "used": 0}, None),
    ],
)
def test_read_quota_counts_paid_credits(data, expected):
    assert supabase_auth._read_quota(data) == expected


async def test_get_user_quota_unavailable_when_rpc_fails(monkeypatch):
    _mock_supabase(monkeypatch, lambda _request: httpx.Response(404, json={"code": "PGRST202"}))
    settings = Settings(_env_file=None, supabase_url="https://example.supabase.co", supabase_service_role_key="sb_secret_test")
    with pytest.raises(supabase_auth.AuthUnavailable):
        await supabase_auth.get_user_quota("u-1", settings)


async def test_get_user_quota_without_profile_uses_daily_turns(monkeypatch):
    _mock_supabase(monkeypatch, lambda _request: httpx.Response(200, content=b"null"))
    settings = Settings(_env_file=None, supabase_url="https://example.supabase.co", supabase_service_role_key="sb_secret_test")
    assert settings.free_ai_credits == 0 and settings.free_daily_turns == 3
    assert await supabase_auth.get_user_quota("u-new", settings) == QuotaInfo("free", 0, 0, 3, daily_limit=3)


async def test_get_user_quota_reads_daily_turns_from_rpc(monkeypatch):
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path.endswith("/rpc/get_beta_ai_quota") and json.loads(request.content) == {"p_user_id": "u-1"}
        return httpx.Response(
            200,
            json={"plan": "free", "credits": 0, "paid_credits": 2, "used": 1, "remaining": 2, "daily_limit": 3, "daily_used": 2},
        )

    _mock_supabase(monkeypatch, handler)
    settings = Settings(_env_file=None, supabase_url="https://example.supabase.co", supabase_service_role_key="sb_secret_test")
    quota = await supabase_auth.get_user_quota("u-1", settings)
    assert quota == QuotaInfo("free", 0, 1, 2, paid_credits=2, daily_limit=3, daily_used=2)
    assert quota.to_dict()["daily_limit"] == 3 and quota.to_dict()["daily_used"] == 2


def test_read_quota_daily_turns_come_first():
    q = supabase_auth._read_quota({"plan": "free", "credits": 0, "used": 0, "daily_limit": 3, "daily_used": 3})
    assert q.remaining == 0 and q.daily_used == 3
    # số lỗi (âm, sai kiểu) thì bỏ qua lượt ngày như DB cũ
    assert supabase_auth._read_quota({"plan": "free", "credits": 2, "used": 0, "daily_limit": -1}).remaining == 2


async def test_reserve_turn_parses_paid_quota_and_paid_cap_reason(monkeypatch):
    async def fake_rpc(_name, _payload, _settings):
        return {
            "ok": False,
            "reason": "paid_daily_budget",
            "quota": {"plan": "free", "credits": 5, "paid_credits": 60, "used": 5, "remaining": 60, "trial_exempt": False},
        }

    monkeypatch.setattr(supabase_auth, "_budget_rpc", fake_rpc)
    result = await supabase_auth.reserve_turn(TurnTicket("u", REQUEST_ID, "lease"), "", "", 0, Settings(_env_file=None))
    assert result == ConsumeResult(False, "paid_daily_budget", QuotaInfo("free", 5, 5, 60, paid_credits=60))


async def test_reserve_turn_always_takes_one_credit(monkeypatch):
    payloads: list[dict] = []

    async def fake_rpc(_name, payload, _settings):
        payloads.append(payload)
        return {"ok": True, "quota": {"plan": "free", "credits": 3, "used": 1, "remaining": 2}}

    monkeypatch.setattr(supabase_auth, "_budget_rpc", fake_rpc)
    ticket = TurnTicket("u", REQUEST_ID, "lease")
    await supabase_auth.reserve_turn(ticket, "", "", 0, Settings(_env_file=None))
    # mỗi lượt trừ đúng một lượt: không gửi p_credits, DB dùng mặc định 1
    assert "p_credits" not in payloads[0]


async def test_paid_cap_rejection_returns_friendly_message_and_quota(auth_app, snap, monkeypatch):
    async def fake_verify(_token, _settings):
        return VerifiedUser(user_id="u-paid")

    async def fake_reserve(*_args, **_kw):
        return ConsumeResult(False, "paid_daily_budget", QuotaInfo("free", 5, 5, 60, paid_credits=60))

    monkeypatch.setattr(main, "verify_user_token", fake_verify)
    monkeypatch.setattr(main, "reserve_turn", fake_reserve)
    transport = httpx.ASGITransport(app=auth_app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        r = await client.post(
            "/agent/chat",
            headers={"Authorization": "Bearer tok"},
            json={"request_id": REQUEST_ID, "message": "Xếp lịch", "snapshot": snap.model_dump()},
        )
    assert r.status_code == 429
    body = r.json()
    assert body["code"] == "paid_daily_budget"
    assert "Lượt đã mua của bạn vẫn còn nguyên" in body["error"]
    assert body["quota"]["paid_credits"] == 60 and body["quota"]["remaining"] == 60


async def test_local_quota_includes_paid_credits(monkeypatch):
    monkeypatch.setattr(main.settings, "require_auth", False)
    monkeypatch.setattr(main.settings, "supabase_url", None)
    monkeypatch.setattr(main.settings, "supabase_service_role_key", None)
    monkeypatch.setattr(main.settings, "deployment", "local")
    monkeypatch.setattr(main.settings, "space_id", None)
    transport = httpx.ASGITransport(app=main.app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        r = await client.get("/agent/quota")
    assert r.json()["paid_credits"] == 0


async def test_rate_limit_returns_vietnamese_429_with_code(auth_app, monkeypatch):
    async def fake_verify(_token, _settings):
        return VerifiedUser(user_id="u-rl")

    async def fake_delete(_uid, _settings):
        return False

    monkeypatch.setattr(main, "verify_user_token", fake_verify)
    monkeypatch.setattr(main, "delete_account", fake_delete)
    transport = httpx.ASGITransport(app=auth_app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        for _ in range(3):
            await client.post("/agent/account/delete", headers={"Authorization": "Bearer rl-tok"})
        limited = await client.post("/agent/account/delete", headers={"Authorization": "Bearer rl-tok"})
    assert limited.status_code == 429
    assert limited.json() == {"error": "Bạn hỏi hơi nhanh, chờ một phút rồi hỏi tiếp nhé.", "code": "rate_limited"}


async def test_resume_rejects_payload_over_32kb(auth_app, monkeypatch):
    async def fake_verify(_token, _settings):
        return VerifiedUser(user_id="u-big")

    monkeypatch.setattr(main, "verify_user_token", fake_verify)
    oversized = json.dumps({"thread_id": "t-big", "decisions": [], "pad": "x" * (main.RESUME_BODY_LIMIT_BYTES + 100)})
    transport = httpx.ASGITransport(app=auth_app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        r = await client.post(
            "/agent/resume",
            headers={"Authorization": "Bearer any-tok", "Content-Type": "application/json"},
            content=oversized.encode("utf-8"),
        )
    assert r.status_code == 413
    assert r.json() == {"detail": "Dữ liệu gửi tới Trợ lý quá lớn."}


async def test_quota_endpoint_is_rate_limited(auth_app, monkeypatch):
    async def fake_verify(_token, _settings):
        return VerifiedUser(user_id="u-q")

    async def fake_quota(_uid, _settings):
        return QuotaInfo(plan="free", credits=3, used=0, remaining=3)

    monkeypatch.setattr(main, "verify_user_token", fake_verify)
    monkeypatch.setattr(main, "get_user_quota", fake_quota)
    transport = httpx.ASGITransport(app=auth_app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        codes = [(await client.get("/agent/quota", headers={"Authorization": "Bearer quota-tok"})).status_code for _ in range(31)]
    assert codes[:30] == [200] * 30
    assert codes[30] == 429


async def test_extension_reuses_step_id_after_lost_response(monkeypatch):
    attempts = []

    def handler(request):
        attempts.append(json.loads(request.content)["p_step_id"])
        if len(attempts) == 1:
            raise httpx.ReadTimeout("receipt lost", request=request)
        return httpx.Response(200, json={"ok": True})

    _mock_supabase(monkeypatch, handler)
    settings = Settings(_env_file=None, supabase_url="https://example.supabase.co", supabase_service_role_key="sb_secret_test")
    ticket = TurnTicket("u", REQUEST_ID, "lease")
    async with supabase_auth.connection_pool():
        assert await supabase_auth.extend_turn(ticket, 123, settings)
        assert await supabase_auth.extend_turn(ticket, 123, settings)
    assert attempts[0] == attempts[1] != attempts[2]


async def test_made_up_tokens_share_one_limit_per_ip(auth_app, monkeypatch):
    asked: list[str] = []

    async def fake_verify(token, _settings):
        asked.append(token)
        return None

    monkeypatch.setattr(main, "verify_user_token", fake_verify)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=auth_app), base_url="http://test") as client:
        # thân sai cỡ, sai kiểu vẫn phải dừng ở bước đăng nhập, trước khi đọc thân
        codes = [
            (await client.post("/agent/chat", content=b"x" * 1000, headers={"Authorization": f"Bearer bia-{i}"})).status_code
            for i in range(100)
        ]
    assert codes == [401] * 60 + [429] * 40
    assert len(asked) == 60


async def test_known_user_is_not_blocked_by_bad_tokens_on_same_ip(auth_app, monkeypatch):
    async def fake_verify(token, _settings):
        return main.VerifiedUser("u1") if token == "that" else None

    async def fake_quota(_uid, _settings):
        return main.QuotaInfo("free", 0, 0, 3)

    monkeypatch.setattr(main, "verify_user_token", fake_verify)
    monkeypatch.setattr(main, "token_is_known", lambda token: token == "that")
    monkeypatch.setattr(main, "get_user_quota", fake_quota)
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=auth_app), base_url="http://test") as client:
        for i in range(70):
            await client.get("/agent/quota", headers={"Authorization": f"Bearer bia-{i}"})
        ok = await client.get("/agent/quota", headers={"Authorization": "Bearer that"})
    assert ok.status_code == 200
