"""Suy luận mã hóa gửi lại giữa các bước: đếm theo token, không làm hỏng lượt và không chiếm chỗ của lịch đã tra."""

from __future__ import annotations

import json

import pytest
from httpx import Request
from langchain_core.messages import AIMessage, HumanMessage, SystemMessage, ToolMessage
from pydantic import SecretStr

from app.config import Settings
from app.llm import make_model
from app.messages import _fit_messages, _msg_bytes, reasoning_excess

CAP = 8000
SYS = SystemMessage("system")


def step(i: int, encrypted: int, result: int = 3000) -> list:
    args = {"date": "2026-11-23"}
    ai = AIMessage(
        [
            {"type": "reasoning", "id": f"rs_{i}", "summary": [], "encrypted_content": "g" * encrypted},
            {"type": "function_call", "id": f"fc_{i}", "call_id": f"c{i}", "name": "get_calendar", "arguments": json.dumps(args)},
        ],
        tool_calls=[{"name": "get_calendar", "args": args, "id": f"c{i}"}],
    )
    return [ai, ToolMessage(json.dumps({"blocks": ["x" * 100] * (result // 100)}), tool_call_id=f"c{i}", name="get_calendar")]


def turn(steps: int, encrypted: int) -> list:
    return [HumanMessage("xếp cả tuần"), *(m for i in range(steps) for m in step(i, encrypted))]


def fit(msgs: list, limit: int) -> list:
    return _fit_messages(SYS, msgs, limit, overhead_bytes=0, reasoning_cap=CAP)


def has_reasoning(msg: AIMessage) -> bool:
    return any(b["type"] == "reasoning" for b in msg.content)


def test_khoi_suy_luan_khong_nang_hon_tran_dau_ra():
    small, big = step(0, CAP)[0], step(0, 60_000)[0]
    assert _msg_bytes(big, CAP) == _msg_bytes(small, CAP)


def test_nhieu_khoi_cua_mot_lan_tra_loi_tinh_chung_mot_tran():
    block = {"type": "reasoning", "encrypted_content": "g" * 9000}
    call = {"type": "function_call", "call_id": "c"}
    result = {"type": "function_call_output", "call_id": "c"}
    assert reasoning_excess([block, block, call, block], CAP) == 27_000 - CAP
    # hai lần trả lời thì mỗi lần một trần riêng
    assert reasoning_excess([block, call, result, block, call], CAP) == 2 * 1000


def test_luot_suy_luan_nang_van_giu_nguyen_moi_thu():
    msgs = turn(5, 50_000)
    assert fit(msgs, 90_000) == msgs


def test_qua_tran_thi_bo_suy_luan_cu_truoc_va_giu_lich_da_tra():
    out = fit(turn(4, 50_000), 35_000)
    ais = [m for m in out if isinstance(m, AIMessage)]
    assert [has_reasoning(m) for m in ais] == [False, False, True, True]
    assert not any("truncated" in m.content for m in out if isinstance(m, ToolMessage))
    # lời gọi mất khối suy luận thì không được mang mã của nhà cung cấp nữa, nhưng vẫn khớp kết quả qua call_id
    assert [b.get("id") for b in ais[0].content] == [None] and ais[0].content[0]["call_id"] == "c0"


def test_suy_luan_buoc_moi_nhat_chi_bo_khi_het_cach():
    out = fit(turn(1, 50_000), 6_000)
    assert len(out) == 3 and not has_reasoning(out[1])


async def test_chot_chan_dem_giong_ham_cat():
    settings = Settings(_env_file=None, openai_api_key=SecretStr("local-test"), max_model_input_bytes=30_000)
    client = make_model(settings, bounded=True).http_async_client
    guard = client.event_hooks["request"][0]

    def request(encrypted: int, text: int) -> Request:
        items = [{"type": "reasoning", "encrypted_content": "g" * encrypted}, {"role": "user", "content": "x" * text}]
        return Request("POST", "https://api.openai.com/v1/responses", content=json.dumps({"input": items}).encode())

    try:
        await guard(request(100_000, 10_000))
        with pytest.raises(ValueError, match="input_too_large"):
            await guard(request(100_000, 25_000))
    finally:
        await client.aclose()
