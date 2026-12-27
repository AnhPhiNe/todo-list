"""Ngân sách beta theo bước: dự trù 1 bước khi nhận lượt, gia hạn trước mỗi bước sau, đối soát theo số bước đã gọi model."""

from __future__ import annotations

import asyncio
import contextlib
import json
from decimal import Decimal

import httpx
import pytest
from fastapi.testclient import TestClient
from httpx import Request
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage
from pydantic import SecretStr

from app import main
from app.budget import (
    BUDGET_STOP_TEXT,
    TurnMeter,
    estimated_micros,
    provider_error_code,
    provider_out_of_funds,
    step_reserve_micros,
    turn_micros,
    used_micros,
)
from app.config import Settings
from app.history import asks_back
from app.llm import RuleModel, make_model
from app.main import app
from app.supabase_auth import ConsumeResult, QuotaInfo, TurnTicket, VerifiedUser, clear_token_cache
from app.telemetry import UsageBreakdown
from tests.scripted_model import ScriptedModel

REQUEST_ID = "397d6800-85af-483a-9430-a14926681fde"
STEP = 205120  # (128000 + 4096) * 1,25 (giá ghi đệm, cao nhất) + 8000 * 5 micro-USD với giá 1 / 5 USD mỗi triệu token


def _priced(**kw) -> Settings:
    return Settings(_env_file=None, agent_fake=False, input_usd_per_million=Decimal(1), output_usd_per_million=Decimal(5), **kw)


def _beta(**kw) -> Settings:
    base = {
        "deployment": "beta",
        "supabase_url": "https://example.supabase.co",
        "supabase_service_role_key": SecretStr("sb_secret_test"),
        "ip_hash_salt": SecretStr("x" * 24),
        "allowed_origins": "https://nhip.example",
        "openai_api_key": SecretStr("local-test"),
    }
    return _priced(**{**base, **kw})


def test_cost_reserves_one_step_and_prices_cached_tokens():
    settings = _priced()
    assert step_reserve_micros(settings) == STEP
    assert estimated_micros(settings, 0) == 0
    assert estimated_micros(settings, 2) == 2 * STEP
    # Không khai giá đệm: token đệm tính theo giá đầu vào đầy đủ.
    assert used_micros(settings, UsageBreakdown(input_tokens=100, output_tokens=25, cached_tokens=100), True) == 225
    assert used_micros(settings, UsageBreakdown(), False) is None
    cached = _priced(cached_usd_per_million=Decimal("0.1"))
    # 100 token thường + 900 token đệm * 0,1 + 100 token ra * 5
    assert used_micros(cached, UsageBreakdown(input_tokens=1000, output_tokens=100, cached_tokens=900), True) == 690
    # Số đệm lớn hơn đầu vào bị chặn lại, không ra chi phí âm.
    assert used_micros(cached, UsageBreakdown(input_tokens=10, output_tokens=0, cached_tokens=50), True) == 1
    fake = Settings(_env_file=None, agent_fake=True)
    assert step_reserve_micros(fake) == 0 and estimated_micros(fake, 5) == 0


def test_cache_write_tokens_priced_at_write_rate():
    settings = _priced(cached_usd_per_million=Decimal("0.05"))
    # 1000 vào: 600 trúng đệm * 0,05 + 300 ghi đệm * 1,25 + 100 thường * 1; 100 ra * 5
    usage = UsageBreakdown(input_tokens=1000, output_tokens=100, cached_tokens=600, cache_write_tokens=300)
    assert used_micros(settings, usage, True) == 30 + 375 + 100 + 500
    # Khai giá ghi đệm riêng thì dùng giá đó.
    custom = _priced(cached_usd_per_million=Decimal("0.05"), cache_write_usd_per_million=Decimal(2))
    assert used_micros(custom, usage, True) == 30 + 600 + 100 + 500
    # Số ghi đệm vượt phần còn lại bị chặn, không tính trùng token.
    over = UsageBreakdown(input_tokens=100, output_tokens=0, cached_tokens=80, cache_write_tokens=500)
    assert used_micros(settings, over, True) == 4 + 25


def test_extract_usage_reads_cache_creation():
    from langchain_core.messages import AIMessage

    from app.telemetry import estimate_cost_usd, extract_usage

    msg = AIMessage(
        "",
        usage_metadata={
            "input_tokens": 1000,
            "output_tokens": 100,
            "total_tokens": 1100,
            "input_token_details": {"cache_read": 600, "cache_creation": 300},
        },
    )
    u = extract_usage([msg, msg])
    assert (u.input_tokens, u.cached_tokens, u.cache_write_tokens) == (2000, 1200, 600)
    # gpt-6.1-terra: 200 thường * 1 + 1200 * 0,05 + 600 * 1,25 + 200 ra * 5 = 2010 micro-USD
    assert estimate_cost_usd("gpt-6.1-terra", u) == 0.00201


def test_validate_deployment_rejects_step_above_quarter_of_daily_cap():
    _beta().validate_deployment()
    # một bước model phải nằm trong 25% trần ngày
    with pytest.raises(RuntimeError, match="25%"):
        _beta(beta_daily_cap_micros=4 * STEP - 1).validate_deployment()
    _beta(beta_daily_cap_micros=4 * STEP).validate_deployment()
    with pytest.raises(RuntimeError, match="CACHED_USD_PER_MILLION"):
        _beta(cached_usd_per_million=Decimal(2)).validate_deployment()


def test_agent_rejects_large_chat_before_running_graph():
    client = TestClient(app)
    response = client.post("/agent/chat", json={"message": "a" * (main.CHAT_BODY_LIMIT_BYTES + 1), "snapshot": {}})
    assert response.status_code == 413
    assert "quá lớn" in response.json()["detail"]


async def test_preview_model_payload_limits_without_provider_calls():
    settings = Settings(_env_file=None, openai_api_key=SecretStr("local-test"), max_model_input_bytes=4096)
    model = make_model(settings, bounded=True)
    client = model.http_async_client
    try:
        payload = model._get_request_payload([HumanMessage("Thử giới hạn lượt")])
        assert payload["max_output_tokens"] == settings.max_model_output_tokens
        assert payload["store"] is False and payload["service_tier"] == "default"
        assert model.max_retries == 0
        guard = client.event_hooks["request"][0]
        await guard(Request("POST", "https://api.openai.com/v1/responses", content=b"short"))
        with pytest.raises(ValueError, match="input_too_large"):
            await guard(Request("POST", "https://api.openai.com/v1/responses", content=b"x" * 4097))
    finally:
        await client.aclose()


# ---- luồng stream ----


def _call(name: str, args: dict, call_id: str) -> AIMessage:
    return AIMessage("", tool_calls=[{"name": name, "args": args, "id": call_id, "type": "tool_call"}])


def _payload(snap, message: str = "Xếp lịch giúp mình") -> dict:
    return {"messages": [HumanMessage(message)], "snapshot": snap.model_dump(), "ops": [], "steps": 0, "guard_notes": [], "decisions": None}


def _events(raw: str) -> list[tuple[str, dict]]:
    out: list[tuple[str, dict]] = []
    for block in raw.replace("\r\n", "\n").split("\n\n"):
        ev, data = "message", ""
        for line in block.splitlines():
            if line.startswith("event:"):
                ev = line[6:].strip()
            elif line.startswith("data:"):
                data += line[5:].strip()
        if data:
            out.append((ev, json.loads(data)))
    return out


class Ledger:
    """Sổ giả ghi lại các lần gia hạn và đối soát."""

    def __init__(self, allow_extends: int = 99) -> None:
        self.allow_extends = allow_extends
        self.extends: list[tuple[str, int]] = []
        self.settles: list[dict] = []

    async def extend(self, ticket: TurnTicket, extra: int, _settings) -> bool:
        self.extends.append((ticket.request_id, extra))
        return len(self.extends) <= self.allow_extends

    async def settle(self, ticket: TurnTicket, used, refund, _settings, *, model_calls=None, usage=None):
        self.settles.append({"request_id": ticket.request_id, "used": used, "refund": refund, "model_calls": model_calls, "usage": usage})
        return QuotaInfo("free", 5, 0 if refund else 1, 5 if refund else 4)


@pytest.fixture
def priced(monkeypatch):
    monkeypatch.setattr(main.settings, "agent_fake", False)
    monkeypatch.setattr(main.settings, "input_usd_per_million", Decimal(1))
    monkeypatch.setattr(main.settings, "output_usd_per_million", Decimal(5))
    monkeypatch.setattr(main.settings, "cached_usd_per_million", None)
    return main.settings


@pytest.fixture
def ledger(monkeypatch):
    book = Ledger()
    monkeypatch.setattr(main, "extend_turn", book.extend)
    monkeypatch.setattr(main, "settle_turn", book.settle)
    return book


def _ticket(request_id: str = REQUEST_ID) -> TurnTicket:
    return TurnTicket("u-1", request_id, "lease-" + request_id[:8])


def _meter(ticket: TurnTicket) -> TurnMeter:
    return TurnMeter(main._extender(ticket), main.settings)


async def _drain(gen) -> list[tuple[str, dict]]:
    return [(e["event"], json.loads(e["data"])) async for e in gen]


async def test_cancel_before_any_model_call_settles_zero_and_refunds(priced, ledger, snap):
    class StuckGraph:
        async def astream(self, *_a, **_kw):
            await asyncio.sleep(30)
            yield  # pragma: no cover

    ticket = _ticket()
    task = asyncio.create_task(_drain(main._run(StuckGraph(), _payload(snap), "t-cancel-0", ticket=ticket, meter=_meter(ticket))))
    await asyncio.sleep(0.05)
    task.cancel()
    with contextlib.suppress(asyncio.CancelledError):
        await task
    assert ledger.settles == [{"request_id": REQUEST_ID, "used": 0, "refund": True, "model_calls": 0, "usage": None}]
    assert ledger.extends == []


async def test_cancel_after_two_model_steps_settles_two_steps_without_refund(priced, ledger, snap):
    class SlowSecondStep(ScriptedModel):
        async def ainvoke(self, messages):
            self.seen.append(messages)
            if len(self.seen) == 1:
                return _call("get_tasks", {"status": "unscheduled"}, "c1")
            await asyncio.sleep(30)  # bước 2 đang chờ nhà cung cấp thì người dùng bấm Dừng
            return AIMessage("không tới")

    model = SlowSecondStep([])
    graph = main.build_agent_graph(model)
    ticket = _ticket()
    task = asyncio.create_task(_drain(main._run(graph, _payload(snap), "t-cancel-2", ticket=ticket, meter=_meter(ticket))))
    for _ in range(200):
        if len(model.seen) == 2:
            break
        await asyncio.sleep(0.01)
    assert len(model.seen) == 2
    task.cancel()
    with contextlib.suppress(asyncio.CancelledError):
        await task
    assert ledger.extends == [(REQUEST_ID, STEP)] * 2  # mỗi bước xin sẵn dự trù cho bước sau
    assert ledger.settles == [{"request_id": REQUEST_ID, "used": 2 * STEP, "refund": False, "model_calls": 2, "usage": None}]


async def test_server_error_after_model_call_refunds_and_charges_unmeasured_steps(priced, ledger, snap):
    class Boom(ScriptedModel):
        async def ainvoke(self, messages):
            self.seen.append(messages)
            if len(self.seen) == 1:
                return _call("get_tasks", {"status": "unscheduled"}, "c1")
            raise RuntimeError("provider down")

    ticket = _ticket()
    events = await _drain(main._run(main.build_agent_graph(Boom([])), _payload(snap), "t-err", ticket=ticket, meter=_meter(ticket)))
    assert any(ev == "error" for ev, _ in events)
    # Hai bước không có số đo (mô hình giả không trả token) nên tính mức xấu nhất; lỗi phía máy chủ nên hoàn lượt.
    assert ledger.settles[0]["used"] == 2 * STEP and ledger.settles[0]["refund"] is True and ledger.settles[0]["model_calls"] == 2


async def test_rejected_extension_stops_without_publishing_drafts(priced, ledger, snap):
    # RuleModel: get_tasks -> find_free_slots -> propose_schedule -> trả lời. Cho gia hạn 2 lần, lần thứ 3 bị từ chối.
    # Người dùng chưa nhận được gì nên lượt được hoàn; chi phí vẫn ghi đủ.
    ledger.allow_extends = 2
    ticket = _ticket()
    graph = main.build_agent_graph(RuleModel())
    events = await _drain(main._run(graph, _payload(snap, "Xếp việc vào ngày mai"), "t-stop", ticket=ticket, meter=_meter(ticket)))
    kinds = [ev for ev, _ in events]
    assert "error" not in kinds
    assert "proposal" not in kinds
    final = next(d for ev, d in events if ev == "final")
    assert not final["pending"]
    assert final["text"] == BUDGET_STOP_TEXT and final["budget_stopped"] is True
    assert len(ledger.extends) == 3
    assert ledger.settles == [
        {"request_id": REQUEST_ID, "used": 3 * STEP, "refund": True, "model_calls": 3, "usage": ledger.settles[0]["usage"]}
    ]
    main._forget(graph, "t-stop")


async def test_success_settles_measured_cost_with_cached_tokens(priced, ledger, snap, monkeypatch):
    monkeypatch.setattr(main.settings, "cached_usd_per_million", Decimal("0.1"))
    usage = {"input_tokens": 1000, "output_tokens": 100, "total_tokens": 1100, "input_token_details": {"cache_read": 900}}
    model = ScriptedModel([AIMessage("Hôm nay bạn còn trống buổi chiều.", usage_metadata=usage)])
    ticket = _ticket()
    events = await _drain(
        main._run(main.build_agent_graph(model), _payload(snap, "Hôm nay thế nào?"), "t-ok", ticket=ticket, meter=_meter(ticket))
    )
    assert next(d for ev, d in events if ev == "final")["text"].startswith("Hôm nay")
    settle = ledger.settles[0]
    assert (settle["used"], settle["refund"], settle["model_calls"]) == (690, False, 1)
    assert settle["usage"] == UsageBreakdown(input_tokens=1000, output_tokens=100, cached_tokens=900, total_tokens=1100)
    assert ledger.extends == [(REQUEST_ID, STEP)] * 1  # mỗi bước xin sẵn dự trù cho bước sau


async def test_partially_measured_turn_charges_worst_case_only_for_unmeasured_step(priced, ledger, snap):
    usage = {"input_tokens": 1000, "output_tokens": 100, "total_tokens": 1100}
    model = ScriptedModel([_call("get_tasks", {"status": "unscheduled"}, "c1"), AIMessage("Xong.", usage_metadata=usage)])
    ticket = _ticket()
    await _drain(main._run(main.build_agent_graph(model), _payload(snap), "t-part", ticket=ticket, meter=_meter(ticket)))
    # Bước 1 không có số đo: mức xấu nhất. Bước 2 đo được: 1000 * 1 + 100 * 5.
    assert ledger.settles[0]["used"] == STEP + 1500 and ledger.settles[0]["model_calls"] == 2
    assert ledger.settles[0]["refund"] is False


async def test_asking_back_refunds_the_turn_but_still_records_its_cost(priced, ledger, snap):
    usage = {"input_tokens": 1000, "output_tokens": 100, "total_tokens": 1100}
    question = "Bạn muốn gọi cho mẹ lúc 8:00 sáng hay 20:00 tối thứ 2, 23/11?"
    ticket = _ticket()
    graph = main.build_agent_graph(ScriptedModel([AIMessage(question, usage_metadata=usage)]))
    events = await _drain(main._run(graph, _payload(snap, "Gọi mẹ 8h thứ 2"), "t-ask", ticket=ticket, meter=_meter(ticket)))
    assert (ledger.settles[0]["used"], ledger.settles[0]["refund"], ledger.settles[0]["model_calls"]) == (1500, True, 1)
    # app nhận lại số lượt sau khi hoàn, trước câu trả lời cuối
    assert [ev for ev, _ in events if ev in ("quota", "final")] == ["quota", "final"]
    assert next(d for ev, d in events if ev == "quota")["remaining"] == 5


async def test_a_turn_with_proposals_is_charged_even_if_the_reply_also_asks(priced, ledger, snap):
    call = _call("propose_add_task", {"title": "Đọc sách", "date": "2026-11-24", "start": "17:00", "duration": 30}, "c1")
    ticket = _ticket()
    graph = main.build_agent_graph(ScriptedModel([call, AIMessage("Mình đã soạn việc đọc sách. Còn gọi bác An thì bạn muốn giờ nào?")]))
    events = await _drain(main._run(graph, _payload(snap, "Đọc sách 17h và gọi bác An"), "t-ask-op", ticket=ticket, meter=_meter(ticket)))
    assert any(ev == "proposal" for ev, _ in events)
    assert ledger.settles[0]["refund"] is False
    main._forget(graph, "t-ask-op")


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("Bạn muốn xếp việc nào vậy? Nói tên việc giúp mình nhé.", True),
        ("Có 4 việc Ôn bài chưa xong. Bạn muốn xóa việc nào?\n\n- 3/11 lúc 9:00\n- 6/11 lúc 9:00", True),
        ("Có hai việc trùng tên:\n- Gọi mẹ, 15 phút\n- Gọi mẹ, 30 phút\n\nBạn muốn xếp việc nào?", True),
        ("Hôm nay bạn còn trống buổi chiều.", False),
        ("Thứ Năm 26/11 hiện có:\n- 14:00 Thuyết trình\n- 18:30 Ăn tối với Mai\n\nBạn có muốn mình dời bớt không?", False),
        ("Tuần này bạn làm xong 12 việc. " * 12 + "Bạn muốn xem thêm không?", False),
        ("", False),
    ],
)
def test_asks_back_only_matches_short_clarifying_questions(text, expected):
    assert asks_back(text) is expected


async def test_two_parallel_turns_are_both_admitted_and_metered_separately(priced, ledger, snap):
    barrier = asyncio.Barrier(2)

    class TogetherModel(ScriptedModel):
        async def ainvoke(self, messages):
            last_human = max(i for i, m in enumerate(messages) if isinstance(m, HumanMessage))
            if not any(isinstance(m, ToolMessage) for m in messages[last_human:]):
                await barrier.wait()  # cả hai lượt cùng đang ở bước 1
                return _call("get_tasks", {"status": "unscheduled"}, "c1")
            return AIMessage("Xong.")

    graph = main.build_agent_graph(TogetherModel([]))
    t1, t2 = _ticket("11111111-1111-1111-1111-111111111111"), _ticket("22222222-2222-2222-2222-222222222222")
    m1, m2 = _meter(t1), _meter(t2)
    await asyncio.wait_for(
        asyncio.gather(
            _drain(main._run(graph, _payload(snap), "t-par-1", ticket=t1, meter=m1)),
            _drain(main._run(graph, _payload(snap), "t-par-2", ticket=t2, meter=m2)),
        ),
        timeout=10,
    )
    assert (m1.model_calls, m2.model_calls) == (2, 2)
    assert sorted(ledger.extends) == sorted([(t1.request_id, STEP), (t2.request_id, STEP)] * 2)  # mỗi bước xin sẵn dự trù cho bước sau
    assert {s["request_id"]: s["used"] for s in ledger.settles} == {t1.request_id: 2 * STEP, t2.request_id: 2 * STEP}


async def test_chat_reserves_only_one_step_so_parallel_turns_fit_daily_cap(priced, ledger, snap, monkeypatch):
    clear_token_cache()
    monkeypatch.setattr(main.settings, "require_auth", True)
    monkeypatch.setattr(main.settings, "supabase_url", "https://example.supabase.co")
    reserved: list[int] = []

    async def fake_verify(_token, _settings):
        return VerifiedUser(user_id="u-1")

    async def fake_reserve(_ticket, _dev, _ip, micros, _settings, **_kw):
        reserved.append(micros)
        return ConsumeResult(True, None, QuotaInfo("free", 5, 1, 4))

    monkeypatch.setattr(main, "verify_user_token", fake_verify)
    monkeypatch.setattr(main, "reserve_turn", fake_reserve)
    prev = getattr(main.app.state, "graph", None)
    main.app.state.graph = main.build_agent_graph(ScriptedModel([AIMessage("Chào bạn.")]))
    try:
        transport = httpx.ASGITransport(app=main.app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            r = await client.post(
                "/agent/chat",
                headers={"Authorization": "Bearer tok", "X-Nhip-Device": "dev"},
                json={"request_id": REQUEST_ID, "message": "Chào", "snapshot": snap.model_dump()},
            )
    finally:
        main.app.state.graph = prev
    assert r.status_code == 200
    assert reserved == [STEP]
    assert STEP * 4 <= main.settings.beta_daily_cap_micros
    assert any(ev == "final" for ev, _ in _events(r.text))


async def test_input_too_large_khong_tinh_buoc_va_duoc_hoan():
    from app.budget import MeteredModel, current_meter

    class TooBig:
        def bind_tools(self, tools):
            return self

        async def ainvoke(self, messages):
            raise ValueError("input_too_large")

    meter = TurnMeter()
    token = current_meter.set(meter)
    try:
        bound = MeteredModel(TooBig()).bind_tools([])
        try:
            await bound.ainvoke([])
        except ValueError:
            pass
        else:
            raise AssertionError("phải ném lại lỗi")
    finally:
        current_meter.reset(token)
    assert meter.model_calls == 0


class _Rejected(Exception):
    def __init__(self, status: int | None, code: str = "rate_limit_exceeded", headers: dict | None = None):
        super().__init__(code)
        self.status_code, self.code = status, code
        self.response = httpx.Response(status or 200, headers=headers)


@pytest.mark.parametrize(
    ("errors", "calls"),
    [
        ([_Rejected(429)], 2),
        ([_Rejected(503, "server_is_overloaded")], 2),
        ([_Rejected(429), _Rejected(429)], 2),  # chỉ gọi lại một lần
        ([_Rejected(429, "insufficient_quota")], 1),  # khóa hết tiền
        ([_Rejected(429, headers={"retry-after": "40"})], 1),  # chờ lâu quá
        ([_Rejected(500)], 1),
        ([_Rejected(None)], 1),  # lỗi giữa luồng: có thể đã tốn tiền
        ([TimeoutError()], 1),
    ],
)
async def test_bi_tu_choi_thi_goi_lai_mot_lan_va_van_la_mot_buoc(monkeypatch, errors, calls):
    from app import budget

    monkeypatch.setattr(budget, "RETRY_WAIT_S", 0)
    queue, seen, extended = list(errors), [], []

    class Flaky:
        def bind_tools(self, tools):
            return self

        async def ainvoke(self, messages):
            seen.append(1)
            if queue:
                raise queue.pop(0)
            return AIMessage("xong", usage_metadata=U1)

    async def extend(_extra: int) -> bool:
        extended.append(1)
        return True

    meter = TurnMeter(extend)
    token = budget.current_meter.set(meter)
    try:
        bound = budget.MeteredModel(Flaky()).bind_tools([])
        if calls > len(errors):
            assert (await bound.ainvoke([])).content == "xong"
            assert meter.measured_calls == 1
        else:
            with pytest.raises(type(errors[-1])):
                await bound.ainvoke([])
            assert meter.unmeasured_calls == 1
        await asyncio.sleep(0)
    finally:
        await meter.close()
        budget.current_meter.reset(token)
    assert len(seen) == calls
    assert meter.model_calls == 1 and len(extended) == 1


# ---- lượt dừng giữa chừng: tính theo số đo từng bước ----

U1 = {"input_tokens": 2000, "output_tokens": 100, "total_tokens": 2100, "input_token_details": {"cache_read": 1000}}
U2 = {"input_tokens": 3000, "output_tokens": 200, "total_tokens": 3200, "input_token_details": {"cache_read": 0}}
# Giá 1 / 5 USD mỗi triệu token, chưa khai giá đệm: token đệm tính giá đầu vào đầy đủ.
MEASURED_1 = 2000 * 1 + 100 * 5
MEASURED_2 = (2000 + 3000) * 1 + (100 + 200) * 5
USAGE_1 = UsageBreakdown(input_tokens=2000, output_tokens=100, cached_tokens=1000, total_tokens=2100)
USAGE_2 = UsageBreakdown(input_tokens=5000, output_tokens=300, cached_tokens=1000, total_tokens=5300)


def _measured_call(name: str, args: dict, call_id: str, usage: dict) -> AIMessage:
    return AIMessage("", tool_calls=[{"name": name, "args": args, "id": call_id, "type": "tool_call"}], usage_metadata=usage)


class TwoMeasuredThen(ScriptedModel):
    """Hai bước đầu trả tool call kèm số token, bước 3 chạy `third` (ném lỗi hoặc treo)."""

    def __init__(self, third) -> None:
        super().__init__([])
        self._third = third

    async def ainvoke(self, messages):
        self.seen.append(messages)
        n = len(self.seen)
        if n == 1:
            return _measured_call("get_tasks", {"status": "unscheduled"}, "c1", U1)
        if n == 2:
            return _measured_call("get_tasks", {"status": "all"}, "c2", U2)
        return await self._third()


def _turn(model, snap, ticket: TurnTicket, thread_id: str):
    return main._run(main.build_agent_graph(model), _payload(snap), thread_id, ticket=ticket, meter=_meter(ticket))


async def _hang():
    await asyncio.sleep(30)
    return AIMessage("không tới")


def test_turn_meter_sums_measured_steps_and_counts_unmeasured(priced):
    from app.budget import turn_micros

    meter = TurnMeter()
    meter.model_calls = 3
    meter.record_result(AIMessage("", usage_metadata=U1))
    meter.record_result(AIMessage("", usage_metadata=U2))
    meter.record_result(AIMessage("không có số đo"))
    assert meter.measured_calls == 2 and meter.unmeasured_calls == 1
    assert meter.usage == USAGE_2
    assert turn_micros(priced, meter) == MEASURED_2 + STEP
    # Chưa gọi model thì 0; mô hình giả luôn 0.
    assert turn_micros(priced, TurnMeter()) == 0
    assert turn_micros(Settings(_env_file=None, agent_fake=True), meter) == 0


async def test_error_at_step_three_charges_measured_steps_plus_one_worst_case(priced, ledger, snap):
    async def boom():
        raise RuntimeError("provider down")

    ticket = _ticket()
    events = await _drain(_turn(TwoMeasuredThen(boom), snap, ticket, "t-err-3"))
    assert next(d for ev, d in events if ev == "error")["code"] == "agent_error"
    # Trước đây sổ ghi 3 * STEP; giờ chỉ bước 3 (đã gửi, chưa đo) bị tính mức xấu nhất.
    assert ledger.settles == [{"request_id": REQUEST_ID, "used": MEASURED_2 + STEP, "refund": True, "model_calls": 3, "usage": USAGE_2}]
    # bước đã đo chỉ giữ chi phí thật, không cộng dồn mức xấu nhất
    assert [extra for _, extra in ledger.extends] == [STEP, MEASURED_1, MEASURED_2 - MEASURED_1]
    # Lỗi phía máy chủ: client nhận số lượt đã hoàn.
    assert [d for ev, d in events if ev == "quota"][-1]["remaining"] == 5


async def test_openai_out_of_funds_refunds_with_clear_message(priced, ledger, snap):
    async def broke():
        raise RuntimeError("Error code: 429 - {'error': {'message': 'You exceeded your current quota', 'code': 'insufficient_quota'}}")

    ticket = _ticket()
    events = await _drain(_turn(TwoMeasuredThen(broke), snap, ticket, "t-funds"))
    err = next(d for ev, d in events if ev == "error")
    assert err["code"] == "ai_out_of_funds" and "hết ngân sách AI" in err["message"]
    assert ledger.settles[-1]["refund"] is True
    assert [d for ev, d in events if ev == "quota"][-1]["remaining"] == 5


def test_out_of_funds_detects_code_attribute_and_cause():
    class Err(Exception):
        code = "insufficient_quota"

    wrapped = RuntimeError("graph failed")
    wrapped.__cause__ = Err("x")
    assert provider_out_of_funds(wrapped)
    assert not provider_out_of_funds(RuntimeError("Rate limit reached for requests"))


def test_provider_error_code_logs_only_short_codes():
    class Err(Exception):
        def __init__(self, body):
            super().__init__("câu dài có nội dung người dùng")
            self.body = body

    assert provider_error_code(Err({"code": "billing_hard_limit_reached", "type": "x"})) == "billing_hard_limit_reached"
    assert provider_out_of_funds(Err({"code": "billing_hard_limit_reached"}))
    # khóa chạm trần chi tiêu tự đặt trên OpenAI (gặp khi đo 27/12/2026)
    assert provider_out_of_funds(Err({"code": "api_key_spend_limit_exceeded"}))
    assert provider_out_of_funds(RuntimeError("Your API key has reached its configured spend limit."))
    assert provider_error_code(Err({"code": None, "type": "server_error"})) == "server_error"
    assert provider_error_code(Err({"code": "có nội dung người dùng"})) == "-"


async def test_input_too_large_after_measured_steps_charges_only_measured_and_refunds(priced, ledger, snap):
    async def too_big():
        raise ValueError("input_too_large")

    ticket = _ticket()
    events = await _drain(_turn(TwoMeasuredThen(too_big), snap, ticket, "t-big"))
    assert next(d for ev, d in events if ev == "error")["code"] == "input_too_large"
    # Bước 3 bị chặn trên máy trước khi gửi: không tính bước, không ước mức xấu nhất.
    assert ledger.settles == [{"request_id": REQUEST_ID, "used": MEASURED_2, "refund": True, "model_calls": 2, "usage": USAGE_2}]


async def test_input_too_large_on_first_step_settles_zero_and_refunds(priced, ledger, snap):
    class TooBig(ScriptedModel):
        async def ainvoke(self, messages):
            raise ValueError("input_too_large")

    ticket = _ticket()
    events = await _drain(_turn(TooBig([]), snap, ticket, "t-big-0"))
    assert next(d for ev, d in events if ev == "error")["code"] == "input_too_large"
    assert ledger.settles == [{"request_id": REQUEST_ID, "used": 0, "refund": True, "model_calls": 0, "usage": None}]


async def test_timeout_charges_measured_steps_plus_inflight_and_refunds(priced, ledger, snap, monkeypatch):
    monkeypatch.setattr(main, "TURN_TIMEOUT_S", 0.3)
    ticket = _ticket()
    events = await asyncio.wait_for(_drain(_turn(TwoMeasuredThen(_hang), snap, ticket, "t-timeout")), timeout=10)
    assert next(d for ev, d in events if ev == "error")["code"] == "turn_timeout"
    assert ledger.settles == [{"request_id": REQUEST_ID, "used": MEASURED_2 + STEP, "refund": True, "model_calls": 3, "usage": USAGE_2}]


async def test_client_disconnect_mid_step_charges_inflight_and_keeps_turn(priced, ledger, snap):
    model = TwoMeasuredThen(_hang)
    ticket = _ticket()
    task = asyncio.create_task(_drain(_turn(model, snap, ticket, "t-sse-cut")))
    for _ in range(300):
        if len(model.seen) == 3:
            break
        await asyncio.sleep(0.01)
    assert len(model.seen) == 3
    task.cancel()  # sse_starlette hủy task khi client ngắt kết nối
    with contextlib.suppress(asyncio.CancelledError):
        await task
    # Người dùng tự ngắt sau khi model đã chạy: giữ hành vi cũ, không hoàn lượt; chi phí vẫn theo số đo.
    assert ledger.settles == [{"request_id": REQUEST_ID, "used": MEASURED_2 + STEP, "refund": False, "model_calls": 3, "usage": USAGE_2}]


async def test_client_closes_stream_between_steps_charges_only_measured(priced, ledger, snap):
    async def never():  # pragma: no cover - luồng bị đóng trước bước 3
        raise AssertionError("không được gọi")

    ticket = _ticket()
    gen = _turn(TwoMeasuredThen(never), snap, ticket, "t-sse-close")
    async for e in gen:
        if e["event"] == "step" and json.loads(e["data"]).get("phase") == "end":
            break  # bước 1 đã xong và đo được, client đóng luồng giữa hai bước
    await gen.aclose()
    assert ledger.settles == [{"request_id": REQUEST_ID, "used": MEASURED_1, "refund": False, "model_calls": 1, "usage": USAGE_1}]


async def test_successful_multi_step_turn_settles_measured_sum_without_refund(priced, ledger, snap):
    model = ScriptedModel([_measured_call("get_tasks", {"status": "unscheduled"}, "c1", U1), AIMessage("Xong.", usage_metadata=U2)])
    ticket = _ticket()
    events = await _drain(_turn(model, snap, ticket, "t-ok-2"))
    assert next(d for ev, d in events if ev == "final")["text"] == "Xong."
    assert ledger.settles == [{"request_id": REQUEST_ID, "used": MEASURED_2, "refund": False, "model_calls": 2, "usage": USAGE_2}]


def test_latest_settle_migration_allows_server_fault_refund_after_model_calls():
    from pathlib import Path

    migrations = sorted((Path(__file__).resolve().parents[2] / "supabase" / "migrations").glob("*.sql"))
    latest = [p for p in migrations if "function public.settle_beta_ai_turn(" in p.read_text(encoding="utf-8")][-1]
    body = latest.read_text(encoding="utf-8")
    assert "v_refund := p_refund and v_turn.trial_charged;" in body
    # Hoàn lượt không được làm giảm sổ chi phí: used_micros vẫn ghi đúng khoản đã tiêu.
    assert "set used_micros = p_used_micros" in body


async def test_next_step_budget_is_requested_while_the_model_is_still_thinking():
    """Lời xin mất 0,2 giây chạy cùng lúc với bước đang chạy 0,2 giây: bước sau không phải chờ thêm."""
    asked = 0

    async def slow_extend(_extra: int) -> bool:
        nonlocal asked
        asked += 1
        await asyncio.sleep(0.2)
        return True

    meter = TurnMeter(slow_extend)
    assert await meter.before_model_call()
    await asyncio.sleep(0.25)
    assert await meter.before_model_call()
    await asyncio.sleep(0)
    assert meter.quota_seconds < 0.1 and asked == 2
    await meter.close()


async def test_unused_rejection_does_not_mark_the_turn_as_stopped():
    async def no(_extra: int) -> bool:
        return False

    meter = TurnMeter(no)
    assert await meter.before_model_call()
    await asyncio.sleep(0)
    await meter.close()
    assert meter.budget_stopped is False
    # cần tới bước hai thì vẫn dừng đúng
    meter = TurnMeter(no)
    assert await meter.before_model_call()
    assert not await meter.before_model_call()
    assert meter.budget_stopped is True


async def test_answer_is_sent_before_settling_and_settling_survives_a_disconnect(priced, ledger, snap, monkeypatch):
    done: list[str] = []

    async def slow_settle(*_a, **_kw):
        await asyncio.sleep(0.1)
        done.append("settled")
        return QuotaInfo("free", 5, 1, 4)

    monkeypatch.setattr(main, "settle_turn", slow_settle)
    ticket = _ticket()
    gen = main._run(
        main.build_agent_graph(ScriptedModel([AIMessage("Chiều nay bạn trống.")])),
        _payload(snap),
        "t-fast",
        ticket=ticket,
        meter=_meter(ticket),
    )
    async for event in gen:
        if event["event"] == "final":
            assert done == []
            break
    await gen.aclose()  # người dùng đóng app ngay khi thấy câu trả lời: sổ vẫn phải khép
    assert done == ["settled"]


async def test_luot_dai_khong_cong_don_muc_xau_nhat_va_khong_vuot_khoan_da_giu(priced):
    """Mười bước đều đo được: giữ khoảng hai bước chứ không phải mười một, và luôn đủ cho mức xấu nhất của bước đang chạy."""
    held = STEP  # reserve_turn giữ sẵn một bước

    async def extend(extra: int) -> bool:
        nonlocal held
        held += extra
        return True

    meter = TurnMeter(extend, priced)
    for _ in range(10):
        assert await meter.before_model_call()
        await asyncio.sleep(0)
        assert held >= turn_micros(priced, meter)
        meter.record_result(AIMessage("x", usage_metadata=U1))
    await meter.close()
    assert held <= 2 * STEP + 9 * MEASURED_1


async def test_bi_tu_choi_xin_them_thi_khong_tinh_la_da_giu(priced):
    asked: list[int] = []

    async def extend(extra: int) -> bool:
        asked.append(extra)
        return len(asked) > 1

    meter = TurnMeter(extend, priced)
    assert await meter.before_model_call()
    await asyncio.sleep(0)
    assert not await meter.before_model_call()
    assert asked == [STEP] and meter._held == STEP
