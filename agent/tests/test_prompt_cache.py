"""Tiền tố gửi OpenAI phải ổn định để trúng đệm prompt (đệm theo tiền tố chính xác, khối 128 token).

Dựng payload THẬT của langchain_openai (không gọi mạng, khóa giả) rồi so byte:
- phần cố định (định nghĩa công cụ + message hệ thống đầu) giống hệt giữa hai người dùng, hai thời điểm;
- trong một lượt nhiều bước, payload bước sau bắt đầu đúng bằng toàn bộ payload bước trước;
- lượt sau của cùng cuộc trò chuyện dùng lại phần lịch sử chung.
"""

import json
import re

import pytest
from langchain_core.messages import AIMessage, HumanMessage, SystemMessage
from pydantic import SecretStr

from app.config import Settings
from app.graph import build_graph
from app.history import text_of
from app.llm import make_model
from app.messages import STATIC_BREAKPOINT, prompt_messages
from app.prompts import PROMPT_CACHE_KEY, PROMPT_VERSION, static_prompt
from app.schemas import Memory
from app.tools import openai_tool_schemas
from tests.scripted_model import ScriptedModel

TOMORROW = "2026-11-23"


def _dump(value) -> bytes:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":")).encode("utf-8")


@pytest.fixture(params=[True, False], ids=["responses", "chat_completions"])
def openai_model(request):
    settings = Settings(_env_file=None, openai_api_key=SecretStr("local-test"))
    model = make_model(settings, bounded=request.param)
    yield model
    client = getattr(model, "http_async_client", None)
    if request.param and client is not None:
        import asyncio

        asyncio.run(client.aclose())


def _payload(model, messages) -> dict:
    bound = model.bind_tools(openai_tool_schemas())
    return model._get_request_payload(messages, **bound.kwargs)


def _messages(payload: dict) -> list:
    return payload["input"] if "input" in payload else payload["messages"]


def _other_user(snap):
    """Người dùng khác, thời điểm khác: ngày, giờ, nhãn, điều đã nhớ, việc đều khác."""
    lan = Memory.model_validate(
        {"id": "m9", "text": "Lan không làm việc sau 21:00", "kind": "rule", "rule": {"type": "no_after", "end": 1260}}
    )
    return snap.model_copy(
        update={
            "today": "2026-12-03",
            "now_minutes": 615,
            "labels": [lb.model_copy(update={"name": f"{lb.name} của Lan"}) for lb in snap.labels],
            "memories": [lan],
            "tasks": snap.tasks[:2],
        }
    )


def test_tien_to_co_dinh_giong_het_byte_giua_hai_nguoi_dung_va_hai_thoi_diem(snap, openai_model):
    other = _other_user(snap)
    a = _payload(openai_model, prompt_messages(snap, [HumanMessage("Xếp việc sửa lỗi đăng nhập vào sáng mai")]))
    b = _payload(openai_model, prompt_messages(other, [HumanMessage("dời buổi họp nhóm sang 3h chiều thứ 5 nhé")]))

    # định nghĩa công cụ (cả thứ tự công cụ và thứ tự khóa) và message hệ thống đầu: giống hệt byte
    assert _dump(a["tools"]) == _dump(b["tools"])
    assert _dump(_messages(a)[0]) == _dump(_messages(b)[0])
    # mọi khóa khác ngoài nội dung hội thoại cũng giống (model, khóa đệm…)
    rest = lambda p: {k: v for k, v in p.items() if k not in ("input", "messages")}  # noqa: E731
    assert _dump(rest(a)) == _dump(rest(b))
    assert a["prompt_cache_key"] == PROMPT_CACHE_KEY == f"nhip-agent-{PROMPT_VERSION}"

    # phần thay đổi chỉ nằm ở message bối cảnh ngay trước câu người dùng, sau phần cố định
    ctx_a, ctx_b = _messages(a)[1], _messages(b)[1]
    assert ctx_a["role"] == "system" and "2026-11-22" in json.dumps(ctx_a, ensure_ascii=False)
    assert "2026-12-03" in json.dumps(ctx_b, ensure_ascii=False) and "của Lan" in json.dumps(ctx_b, ensure_ascii=False)
    assert _messages(a)[2]["role"] == "user"


def test_loi_nhac_co_dinh_khong_chua_du_lieu_nguoi_dung(snap):
    static = static_prompt()
    assert not re.search(r"\d{4}-\d{2}-\d{2}", static)
    for leak in ("Bây giờ:", "Hôm nay:", "Lịch ngày (mã đã tính", "Điều đã nhớ (", snap.labels[0].name):
        assert leak not in static
    # lời nhắc cố định gửi đi đúng bằng static_prompt, không phụ thuộc ảnh chụp
    assert prompt_messages(snap, [HumanMessage("x")])[0].content[0]["text"] == static
    assert prompt_messages(_other_user(snap), [HumanMessage("y")])[0].content[0]["text"] == static


def test_may_chu_beta_goi_qua_responses_api():
    """Điểm lưu đệm tường minh chỉ có ở Responses API: máy chủ có xác thực (bounded) phải luôn dùng nó."""
    assert make_model(Settings(_env_file=None, openai_api_key=SecretStr("local-test")), bounded=True).use_responses_api is True


def test_diem_luu_dem_tuong_minh_o_cuoi_phan_co_dinh(snap, openai_model):
    """Khi chưa có lịch sử, tin cố định và tin bối cảnh nối liền nhau ở đầu; nếu không có điểm tường minh thì điểm tra đệm
    ngầm định rơi sau bối cảnh (khác nhau giữa người dùng) và lần gọi đầu của mỗi lượt không trúng đệm."""
    payload = _payload(openai_model, prompt_messages(snap, [HumanMessage("x")]))
    msgs = _messages(payload)
    first = msgs[0]
    parts = first["content"]
    assert isinstance(parts, list) and len(parts) == 1
    assert parts[0]["text"] == static_prompt()
    # máy chủ beta luôn dùng bản có giới hạn (Responses API): phải mang điểm lưu đệm, đổi API thì test này báo đỏ
    if openai_model.use_responses_api:
        assert "input" in payload
        assert parts[0]["type"] == "input_text" and parts[0]["prompt_cache_breakpoint"] == STATIC_BREAKPOINT
    # chỉ một điểm tường minh: tin bối cảnh không mang điểm nào
    assert "prompt_cache_breakpoint" not in json.dumps(msgs[1:], ensure_ascii=False)


def _call(name, args, i):
    return {"name": name, "args": args, "id": f"c{i}", "type": "tool_call"}


async def test_tien_to_buoc_sau_bat_dau_bang_toan_bo_buoc_truoc(snap, openai_model):
    script = ScriptedModel(
        [
            AIMessage("", tool_calls=[_call("get_tasks", {"status": "unscheduled"}, 1)]),
            AIMessage("", tool_calls=[_call("find_free_slots", {"date": TOMORROW, "duration": 60}, 2)]),
            AIMessage("", tool_calls=[_call("propose_schedule", {"task_id": "t1", "date": TOMORROW, "start": 540}, 3)]),
            AIMessage("Mình đề xuất xếp việc vào 9:00 mai."),
        ]
    )
    g = build_graph(script)
    history = [HumanMessage("Mai mình bận gì?"), AIMessage("Mai bạn có 2 việc đã xếp.")]
    state = {"messages": [*history, HumanMessage("Xếp việc sửa lỗi đăng nhập vào sáng mai")], "snapshot": snap.model_dump()}
    await g.ainvoke(state | {"ops": [], "steps": 0, "guard_notes": [], "decisions": None}, {"configurable": {"thread_id": "p"}})
    assert len(script.seen) == 4

    payloads = [_payload(openai_model, msgs) for msgs in script.seen]
    for prev, nxt in zip(payloads, payloads[1:], strict=False):
        before, after = _messages(prev), _messages(nxt)
        assert len(after) > len(before)
        assert _dump(after[: len(before)]) == _dump(before)
        assert _dump(prev["tools"]) == _dump(nxt["tools"])
    # lịch sử đứng trước bối cảnh: [cố định, lịch sử…, bối cảnh, câu hiện tại, …]
    first = script.seen[0]
    assert isinstance(first[0], SystemMessage) and first[1:3] == history
    assert isinstance(first[3], SystemMessage) and "2026-11-22" in text_of(first[3].content)
    assert first[4].content.startswith("Xếp việc")


def test_luot_sau_dung_lai_lich_su_chung(snap, openai_model):
    """Lượt 3 bắt đầu bằng phần của lượt 2 trước khối bối cảnh: lịch sử cũ được đệm dù giờ hiện tại đã đổi."""
    u1, a1, u2, a2 = (
        HumanMessage("Mai mình bận gì?"),
        AIMessage("Mai bạn có 2 việc."),
        HumanMessage("Còn thứ 4?"),
        AIMessage("Thứ 4 trống."),
    )
    later = snap.model_copy(update={"now_minutes": snap.now_minutes + 7})
    turn2 = _messages(_payload(openai_model, prompt_messages(snap, [u1, a1, u2])))
    turn3 = _messages(_payload(openai_model, prompt_messages(later, [u1, a1, u2, a2, HumanMessage("Xếp đọc sách vào đó")])))
    shared = 3  # cố định + u1 + a1
    assert _dump(turn3[:shared]) == _dump(turn2[:shared])
    assert turn2[shared]["role"] == "system"  # bối cảnh của lượt 2 đứng ngay sau phần dùng chung
