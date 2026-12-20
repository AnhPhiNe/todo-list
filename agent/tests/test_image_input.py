"""Ảnh gửi kèm câu hỏi: kiểm tra đầu vào, chỉ gửi model ở bước đầu, dự trù ngân sách và giới hạn byte."""

from __future__ import annotations

import base64
import json
import struct
from decimal import Decimal

import httpx
import pytest
from httpx import Request
from langchain_core.messages import AIMessage, HumanMessage, SystemMessage
from openai._utils._json import openapi_dumps
from pydantic import SecretStr, ValidationError

from app import main
from app.budget import TurnMeter, current_meter, image_reserve_micros, reserve_micros, step_reserve_micros, turn_micros
from app.config import Settings
from app.images import (
    IMAGE_DETAIL,
    IMAGE_PLACEHOLDER,
    MAX_IMAGE_BYTES,
    current_image,
    image_size,
    validate_image_data_url,
    with_turn_image,
)
from app.llm import ScriptedModel, make_model
from app.messages import _fit_messages, _msg_bytes, prompt_messages
from app.schemas import ChatRequest
from app.supabase_auth import ConsumeResult, QuotaInfo, VerifiedUser, clear_token_cache

REQUEST_ID = "5b0c2c1e-8f43-4a43-9d7a-2f7e4a2b9c11"
STEP = 177620  # xem test_beta_budget: (128000 + 4096) * 1,25 + 2500 * 5
IMAGE_EXTRA = 7680  # 6144 token ảnh * 1,25 (giá ghi đệm, cao nhất)


# ---- dựng phần đầu tệp ảnh (đủ để đọc kích thước, không cần thư viện ảnh) ----


def png(w: int = 1200, h: int = 900, pad: int = 2000) -> bytes:
    return b"\x89PNG\r\n\x1a\n" + struct.pack(">I", 13) + b"IHDR" + struct.pack(">II", w, h) + b"\x08\x02\x00\x00\x00" + b"\0" * pad


def jpeg(w: int = 1600, h: int = 1200, pad: int = 2000) -> bytes:
    app0 = b"\xff\xe0" + struct.pack(">H", 16) + b"JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00"
    sof0 = b"\xff\xc0" + struct.pack(">HBHHB", 11, 8, h, w, 1) + b"\x01\x11\x00"
    return b"\xff\xd8" + app0 + sof0 + b"\0" * pad + b"\xff\xd9"


def webp_vp8x(w: int = 1000, h: int = 700) -> bytes:
    chunk = b"VP8X" + struct.pack("<I", 10) + b"\0\0\0\0" + (w - 1).to_bytes(3, "little") + (h - 1).to_bytes(3, "little")
    return b"RIFF" + struct.pack("<I", 4 + len(chunk)) + b"WEBP" + chunk + b"\0" * 100


def webp_vp8l(w: int = 640, h: int = 480) -> bytes:
    bits = (w - 1) | ((h - 1) << 14)
    chunk = b"VP8L" + struct.pack("<I", 5) + b"\x2f" + bits.to_bytes(4, "little")
    return b"RIFF" + struct.pack("<I", 4 + len(chunk)) + b"WEBP" + chunk + b"\0" * 100


def webp_vp8(w: int = 800, h: int = 600) -> bytes:
    chunk = b"VP8 " + struct.pack("<I", 10) + b"\0\0\0" + b"\x9d\x01\x2a" + w.to_bytes(2, "little") + h.to_bytes(2, "little")
    return b"RIFF" + struct.pack("<I", 4 + len(chunk)) + b"WEBP" + chunk + b"\0" * 100


def data_url(data: bytes, mime: str = "image/jpeg") -> str:
    return f"data:{mime};base64," + base64.b64encode(data).decode()


GOOD = data_url(jpeg())


# ---- kiểm tra đầu vào ----


def test_reads_size_of_every_supported_format():
    assert image_size(jpeg(1600, 1200), "image/jpeg") == (1600, 1200)
    assert image_size(png(1200, 900), "image/png") == (1200, 900)
    assert image_size(webp_vp8x(1000, 700), "image/webp") == (1000, 700)
    assert image_size(webp_vp8l(640, 480), "image/webp") == (640, 480)
    assert image_size(webp_vp8(800, 600), "image/webp") == (800, 600)
    # nội dung không khớp định dạng đã khai
    assert image_size(png(), "image/jpeg") is None
    assert image_size(jpeg(), "image/webp") is None


@pytest.mark.parametrize(
    "url",
    [GOOD, data_url(png(), "image/png"), data_url(webp_vp8x(), "image/webp"), data_url(jpeg(2048, 1536))],
)
def test_accepts_jpeg_png_webp(url, snap):
    req = ChatRequest.model_validate({"message": "Thêm lịch này giúp mình", "snapshot": snap.model_dump(), "image": url})
    assert req.image == url


@pytest.mark.parametrize(
    ("url", "msg"),
    [
        (data_url(b"GIF89a" + b"\0" * 100, "image/gif"), "JPEG, PNG hoặc WebP"),
        ("data:image/svg+xml;base64," + base64.b64encode(b"<svg/>").decode(), "JPEG, PNG hoặc WebP"),
        ("https://example.com/tkb.jpg", "JPEG, PNG hoặc WebP"),
        ("data:image/jpeg;base64,@@@notbase64@@@", "bị hỏng"),
        ("data:image/jpeg;base64,QUJD=", "bị hỏng"),  # sai độ dài/đệm base64
        ("data:image/jpeg;base64,", "bị hỏng"),
        ("data:image/jpeg,rawbytes", "bị hỏng"),
        (data_url(png(), "image/jpeg"), "Không đọc được ảnh"),  # khai JPEG mà là PNG
        (data_url(jpeg(pad=MAX_IMAGE_BYTES)), "quá lớn"),
        (data_url(jpeg(4000, 3000)), "2048 px"),
    ],
)
def test_rejects_bad_images_with_vietnamese_message(url, msg):
    with pytest.raises(ValueError, match=msg):
        validate_image_data_url(url)


def test_schema_rejects_bad_image(snap):
    with pytest.raises(ValidationError, match="bị hỏng"):
        ChatRequest.model_validate({"message": "Xem ảnh", "snapshot": snap.model_dump(), "image": "data:image/png;base64,%%%"})


# ---- máy chủ: từ chối trước khi giữ chỗ, dự trù có phần ảnh ----


@pytest.fixture
def priced(monkeypatch):
    monkeypatch.setattr(main.settings, "agent_fake", False)
    monkeypatch.setattr(main.settings, "input_usd_per_million", Decimal(1))
    monkeypatch.setattr(main.settings, "output_usd_per_million", Decimal(5))
    monkeypatch.setattr(main.settings, "cached_usd_per_million", None)
    return main.settings


@pytest.fixture
def authed(monkeypatch, priced):
    clear_token_cache()
    monkeypatch.setattr(main.settings, "require_auth", True)
    monkeypatch.setattr(main.settings, "supabase_url", "https://example.supabase.co")
    reserved: list[int] = []
    settles: list[int] = []
    extends: list[int] = []
    credits_seen: list[int] = []

    async def fake_verify(_token, _settings):
        return VerifiedUser(user_id="u-1")

    async def fake_reserve(_ticket, _dev, _ip, micros, _settings, *, credits=1):
        reserved.append(micros)
        credits_seen.append(credits)
        return ConsumeResult(True, None, QuotaInfo("free", 5, 1, 4))

    async def fake_settle(_ticket, used, _refund, _settings, **_kw):
        settles.append(used)
        return QuotaInfo("free", 5, 1, 4)

    async def fake_extend(_ticket, extra, _settings):
        extends.append(extra)
        return True

    monkeypatch.setattr(main, "verify_user_token", fake_verify)
    monkeypatch.setattr(main, "reserve_turn", fake_reserve)
    monkeypatch.setattr(main, "settle_turn", fake_settle)
    monkeypatch.setattr(main, "extend_turn", fake_extend)
    return {"reserved": reserved, "extends": extends, "credits": credits_seen}


async def _post(body: dict) -> httpx.Response:
    transport = httpx.ASGITransport(app=main.app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        return await client.post("/agent/chat", headers={"Authorization": "Bearer tok", "X-Nhip-Device": "dev"}, json=body)


async def test_bad_image_is_rejected_before_any_reservation(authed, snap):
    body = {"request_id": REQUEST_ID, "message": "Xem ảnh", "snapshot": snap.model_dump(), "image": data_url(b"GIF89a", "image/gif")}
    r = await _post(body)
    assert r.status_code == 422
    assert r.json() == {"error": "Chỉ gửi kèm được ảnh JPEG, PNG hoặc WebP.", "code": "invalid_image"}
    assert authed["reserved"] == []


async def test_other_validation_errors_keep_default_shape(authed):
    r = await _post({"request_id": REQUEST_ID, "message": "", "snapshot": {}})
    assert r.status_code == 422 and "detail" in r.json()
    assert authed["reserved"] == []


async def test_body_limit_fits_one_max_image_but_not_more():
    big = data_url(jpeg(pad=MAX_IMAGE_BYTES - 200))
    assert len(big) + 600_000 < main.CHAT_BODY_LIMIT_BYTES
    transport = httpx.ASGITransport(app=main.app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
        r = await client.post("/agent/chat", content=b'{"message":"' + b"a" * (main.CHAT_BODY_LIMIT_BYTES + 1) + b'"}')
    assert r.status_code == 413


async def test_text_part_has_own_limit_even_without_image(authed, snap):
    # chỉ có chữ: 700 KB vượt TEXT_BODY_LIMIT_BYTES dù còn dưới trần tổng (chỗ dành cho ảnh), chặn trước khi giữ chỗ lượt
    pad = "x" * 700_000
    body = {"request_id": REQUEST_ID, "message": "Chào", "snapshot": snap.model_dump(), "pad": pad}
    assert len(json.dumps(body)) < main.CHAT_BODY_LIMIT_BYTES
    r = await _post(body)
    assert r.status_code == 413 and r.json() == {"detail": "Dữ liệu gửi tới Trợ lý quá lớn."}
    assert authed["reserved"] == []
    # ảnh 1,4 MB không bị tính vào phần chữ
    assert not main.text_part_too_large(json.dumps({"message": "a", "image": "d" * 1_900_000}).encode())
    assert main.text_part_too_large(json.dumps({"message": "a", "image": "d" * 1_000, "pad": pad}).encode())
    assert main.text_part_too_large(b"x" * 700_000)


async def test_image_near_cap_with_small_text_is_accepted(authed, snap):
    prev = getattr(main.app.state, "graph", None)
    main.app.state.graph = main.build_agent_graph(ScriptedModel([AIMessage("Xong.")]))
    big = data_url(jpeg(pad=1_400_000))
    try:
        r = await _post({"request_id": REQUEST_ID, "message": "Thêm thời khóa biểu", "snapshot": snap.model_dump(), "image": big})
    finally:
        main.app.state.graph = prev
    assert len(big) > main.TEXT_BODY_LIMIT_BYTES
    assert r.status_code == 200
    assert authed["reserved"] == [STEP + IMAGE_EXTRA]


async def test_image_turn_reserves_image_tokens_on_every_step(authed, snap):
    prev = getattr(main.app.state, "graph", None)
    model = ScriptedModel(
        [AIMessage("", tool_calls=[{"name": "get_tasks", "args": {}, "id": "c1", "type": "tool_call"}]), AIMessage("Xong.")]
    )
    main.app.state.graph = main.build_agent_graph(model)
    try:
        r = await _post({"request_id": REQUEST_ID, "message": "Thêm thời khóa biểu", "snapshot": snap.model_dump(), "image": GOOD})
        r2 = await _post({"request_id": "6b0c2c1e-8f43-4a43-9d7a-2f7e4a2b9c12", "message": "Chào", "snapshot": snap.model_dump()})
    finally:
        main.app.state.graph = prev
    assert r.status_code == 200 and r2.status_code == 200
    # lượt có ảnh: giữ chỗ bước đầu và gia hạn bước 2 đều kèm phần ảnh; lượt thường như cũ
    assert authed["reserved"] == [STEP + IMAGE_EXTRA, STEP]
    assert authed["extends"] == [STEP + IMAGE_EXTRA]
    # lượt có ảnh trừ 2 lượt, lượt thường 1
    assert authed["credits"] == [main.IMAGE_TURN_CREDITS, 1] and main.IMAGE_TURN_CREDITS == 2
    assert image_reserve_micros(main.settings) == IMAGE_EXTRA
    assert all(_human_with_image(seen) for seen in model.seen[:2])
    assert not _human_with_image(model.seen[2])  # lượt sau (không ảnh) không còn ảnh


# ---- đồ thị: ảnh tới mọi lần gọi model của lượt, không sang lượt sau, không vào checkpoint ----


def _human_with_image(messages) -> list:
    return [
        m
        for m in messages
        if isinstance(m, HumanMessage) and isinstance(m.content, list) and any(p.get("type") == "image_url" for p in m.content)
    ]


def _has_data_url(obj) -> bool:
    return "data:image/" in json.dumps(obj, ensure_ascii=False, default=str)


async def test_image_reaches_every_model_call_of_its_turn_and_never_the_checkpoint(snap):
    model = ScriptedModel(
        [
            AIMessage("", tool_calls=[{"name": "get_tasks", "args": {"status": "unscheduled"}, "id": "c1", "type": "tool_call"}]),
            AIMessage("", tool_calls=[{"name": "resolve_when", "args": {"weekday": 0, "weeks_ahead": 1}, "id": "c2", "type": "tool_call"}]),
            AIMessage("Mình đã đọc thời khóa biểu."),
        ]
    )
    graph = main.build_agent_graph(model)
    payload = {
        "messages": [HumanMessage("Trước đó"), AIMessage("Ừ."), HumanMessage("Thêm lịch trong ảnh giúp mình")],
        "snapshot": snap.model_dump(),
        "ops": [],
        "steps": 0,
        "guard_notes": [],
        "decisions": None,
        "image_turn": True,
    }
    events = [e async for e in main._run(graph, payload, "t-img", image=GOOD)]
    assert any(e["event"] == "final" for e in events)
    assert len(model.seen) == 3

    first = _human_with_image(model.seen[0])
    assert len(first) == 1
    content = first[0].content
    assert content[0] == {"type": "text", "text": "Thêm lịch trong ảnh giúp mình"}
    assert content[1] == {"type": "image_url", "image_url": {"url": GOOD, "detail": IMAGE_DETAIL}}
    assert IMAGE_DETAIL == "high"
    # câu cũ của lịch sử không bị đụng
    assert model.seen[0][1].content == "Trước đó"

    # bước 2, 3: vẫn đúng một ảnh, ở đúng vị trí cũ, nên phần đầu danh sách giống hệt bước trước (trúng đệm prompt)
    for prev, cur in zip(model.seen, model.seen[1:], strict=False):
        assert len(_human_with_image(cur)) == 1
        assert cur[: len(prev)] == prev
    assert any(isinstance(m, AIMessage) and m.tool_calls for m in model.seen[2])

    # trạng thái lưu của đồ thị (checkpoint) không chứa ảnh
    state = await graph.aget_state({"configurable": {"thread_id": "t-img"}})
    assert not _has_data_url([m.content for m in state.values.get("messages", [])])
    assert current_image.get() is None


def test_later_turn_or_missing_image_gets_placeholder():
    msgs = [HumanMessage("Lượt trước [đã gửi kèm 1 ảnh]"), AIMessage("Ừ."), HumanMessage("Thêm nốt thứ 7")]
    # lượt không có ảnh: giữ nguyên
    assert with_turn_image(msgs, False) == msgs
    # lượt khai có ảnh nhưng ngữ cảnh không còn ảnh: dòng ghi chú, không gửi gì khác
    token = current_image.set(None)
    try:
        out = with_turn_image(msgs, True)
    finally:
        current_image.reset(token)
    assert out[2].content == [{"type": "text", "text": "Thêm nốt thứ 7"}, {"type": "text", "text": IMAGE_PLACEHOLDER}]
    # câu cũ còn phần ảnh (không nên xảy ra) cũng bị thay
    stale = [HumanMessage(content=[{"type": "text", "text": "cũ"}, {"type": "image_url", "image_url": {"url": GOOD}}]), HumanMessage("mới")]
    token = current_image.set(GOOD)
    try:
        out = with_turn_image(stale, True)
    finally:
        current_image.reset(token)
    assert out[0].content[1] == {"type": "text", "text": IMAGE_PLACEHOLDER}
    assert out[1].content[1]["type"] == "image_url"


def test_fit_messages_counts_image_as_small_and_keeps_it(snap):
    big = data_url(jpeg(pad=MAX_IMAGE_BYTES - 200))
    human = HumanMessage(
        content=[{"type": "text", "text": "Thêm lịch"}, {"type": "image_url", "image_url": {"url": big, "detail": "high"}}]
    )
    assert _msg_bytes(human) < 1000
    old = [HumanMessage("x" * 30_000), AIMessage("y" * 30_000)]
    out = _fit_messages(SystemMessage("s"), [*old, human], 40_000, overhead_bytes=0)
    # lượt cũ bị bỏ vì phần chữ, câu có ảnh còn nguyên vẹn
    assert out == [human]
    msgs = prompt_messages(snap, [human], max_input_bytes=80_000)
    assert any(m is human for m in msgs)


# ---- ngân sách ----


def _priced(**kw) -> Settings:
    return Settings(_env_file=None, agent_fake=False, input_usd_per_million=Decimal(1), output_usd_per_million=Decimal(5), **kw)


def test_step_reserve_includes_image_tokens_only_when_asked():
    s = _priced()
    assert step_reserve_micros(s) == STEP
    assert step_reserve_micros(s, image=True) == STEP + IMAGE_EXTRA
    assert reserve_micros(s, image=True) == STEP + IMAGE_EXTRA
    assert reserve_micros(s) == STEP
    # khai giá ghi đệm riêng thấp hơn giá đầu vào: ảnh tính theo giá đầu vào (cao nhất)
    assert image_reserve_micros(_priced(cache_write_usd_per_million=Decimal("0.5"))) == 6144
    assert image_reserve_micros(Settings(_env_file=None, agent_fake=True)) == 0


def test_beta_values_on_space_pass_startup_check():
    # MAX_MODEL_INPUT_BYTES=80000, trần ngày 1,5 USD: mỗi bước của lượt có ảnh (80000 + 4096 + 6144) * 1,25 + 2500 * 5
    s = _priced(
        deployment="beta",
        supabase_url="https://example.supabase.co",
        supabase_service_role_key=SecretStr("sb_secret_test"),
        ip_hash_salt=SecretStr("x" * 24),
        allowed_origins="https://nhip.example",
        openai_api_key=SecretStr("local-test"),
        max_model_input_bytes=80_000,
        beta_daily_cap_micros=1_500_000,
    )
    assert step_reserve_micros(s, image=True) == 125_300
    assert step_reserve_micros(s, image=True) <= 1_500_000 * 0.25
    s.validate_deployment()


def test_every_unmeasured_image_step_is_charged_with_image_reserve():
    s = _priced()
    meter = TurnMeter(image_micros=image_reserve_micros(s), has_image=True)
    meter.model_calls = 2  # hai bước (đều có ảnh) đã gửi, chưa đo được
    assert turn_micros(s, meter) == 2 * (STEP + IMAGE_EXTRA)
    # bước 1 đo được: token thật; bước 2 chưa đo: mức xấu nhất kèm phần ảnh
    meter = TurnMeter(image_micros=image_reserve_micros(s), has_image=True)
    meter.model_calls = 1
    meter.record_result(AIMessage("x", usage_metadata={"input_tokens": 3000, "output_tokens": 100, "total_tokens": 3100}))
    meter.model_calls = 2
    assert turn_micros(s, meter) == 3000 + 500 + STEP + IMAGE_EXTRA


# ---- giới hạn byte gửi nhà cung cấp ----


async def test_provider_guard_excludes_one_image_but_bounds_text():
    settings = Settings(_env_file=None, openai_api_key=SecretStr("local-test"), max_model_input_bytes=80_000)
    model = make_model(settings, bounded=True)
    client = model.http_async_client
    big = data_url(jpeg(pad=MAX_IMAGE_BYTES - 200))
    try:
        human = HumanMessage(
            content=[{"type": "text", "text": "Thêm lịch"}, {"type": "image_url", "image_url": {"url": big, "detail": "high"}}]
        )
        payload = model._get_request_payload([SystemMessage("s"), human])
        part = payload["input"][-1]["content"][1]
        assert part == {"type": "input_image", "image_url": big, "detail": "high"}
        body = openapi_dumps(payload)
        assert len(body) > 80_000
        guard = client.event_hooks["request"][0]
        await guard(Request("POST", "https://api.openai.com/v1/responses", content=body))  # một ảnh: qua
        two = openapi_dumps(model._get_request_payload([SystemMessage("s"), human, human]))
        with pytest.raises(ValueError, match="input_too_large"):
            await guard(Request("POST", "https://api.openai.com/v1/responses", content=two))
        long_text = openapi_dumps(
            model._get_request_payload([HumanMessage(content=[*human.content, {"type": "text", "text": "x" * 80_000}])])
        )
        with pytest.raises(ValueError, match="input_too_large"):
            await guard(Request("POST", "https://api.openai.com/v1/responses", content=long_text))
        # chữ người dùng giống data URL không được trừ khỏi phần chữ
        spoof = openapi_dumps(model._get_request_payload([HumanMessage(f'"image_url":"{big}"')]))
        with pytest.raises(ValueError, match="input_too_large"):
            await guard(Request("POST", "https://api.openai.com/v1/responses", content=spoof))

        # ảnh được đi cùng mọi bước của lượt đã khai có ảnh, không được đi cùng lượt không khai
        async def under(meter: TurnMeter) -> None:
            token = current_meter.set(meter)
            try:
                await guard(Request("POST", "https://api.openai.com/v1/responses", content=body))
            finally:
                current_meter.reset(token)

        first = TurnMeter(has_image=True)
        first.model_calls = 1
        await under(first)
        later = TurnMeter(has_image=True)
        later.model_calls = 5
        await under(later)
        undeclared = TurnMeter()
        undeclared.model_calls = 1
        with pytest.raises(ValueError, match="input_too_large"):
            await under(undeclared)
    finally:
        await client.aclose()
