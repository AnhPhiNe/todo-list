"""Yêu cầu dài: bị cắt, hết bước hay hết giờ thì giữ phần đã soạn và làm tiếp, không ngắt ngang."""

from __future__ import annotations

import asyncio
import time
from typing import Any

import pytest
from langchain_core.messages import AIMessage, HumanMessage, SystemMessage
from langchain_openai.chat_models.base import _construct_responses_api_input
from pydantic import ValidationError

from app.graph import CUT_NOTE, EMPTY_TEXT, MAX_CUTS, TIMEOUT_TEXT, WRAP_UP_NOTE, build_graph
from app.history import final_text
from app.schemas import ChatRequest

CUT = {"status": "incomplete", "incomplete_details": {"reason": "max_output_tokens"}}
BROKEN = {"name": "propose_add_task", "args": '{"title":"Việc bị c', "id": "broken", "error": "cut", "type": "invalid_tool_call"}


class Script:
    """Mô hình đọc theo kịch bản; ghi lại những gì nhận được ở mỗi lần gọi."""

    def __init__(self, replies: list[AIMessage], delay: float = 0) -> None:
        self.replies, self.delay, self.seen = list(replies), delay, []

    def bind_tools(self, _tools: Any) -> Script:
        return self

    async def ainvoke(self, messages: list[Any]) -> AIMessage:
        self.seen.append(messages)
        if len(self.seen) > 1 and self.delay:
            await asyncio.sleep(self.delay)
        return self.replies.pop(0)


def add(*names: str, **kw: Any) -> AIMessage:
    calls = [{"name": "propose_add_task", "args": {"title": n, "duration": 30}, "id": n} for n in names]
    return AIMessage("", tool_calls=calls, **kw)


def notes(messages: list[Any]) -> list[str]:
    return [m.content for m in messages if isinstance(m, SystemMessage) and m.content in (CUT_NOTE, WRAP_UP_NOTE)]


async def run(model: Script, snap, **extra: Any) -> dict[str, Any]:
    graph = build_graph(model, max_steps=extra.pop("max_steps", 10))
    cfg = {"configurable": {"thread_id": "t"}}
    await graph.ainvoke({"messages": [HumanMessage("thêm nhiều việc")], "snapshot": snap.model_dump(), "ops": [], "steps": 0, **extra}, cfg)
    return (await graph.aget_state(cfg)).values


async def test_cut_after_good_calls_keeps_them_and_continues(snap):
    model = Script(
        [
            add("Mua sơn tường", "Gọi thợ điện", invalid_tool_calls=[BROKEN], response_metadata=CUT),
            add("Đo rèm cửa"),
            AIMessage("Mình đề xuất thêm 3 việc."),
        ]
    )
    values = await run(model, snap)
    assert [o["args"]["title"] for o in values["ops"]] == ["Mua sơn tường", "Gọi thợ điện", "Đo rèm cửa"]
    assert final_text(values["messages"]) == "Mình đề xuất thêm 3 việc." and values["unfinished"] is False
    # chỉ lần gọi ngay sau khi bị cắt mới có lời nhắc làm tiếp
    assert [notes(m) for m in model.seen] == [[], [CUT_NOTE], []]
    # API từ chối lời gọi công cụ không có kết quả: lời gọi hỏng không được gửi lại
    sent = _construct_responses_api_input(model.seen[1])
    calls = {x["call_id"] for x in sent if x.get("type") == "function_call"}
    assert calls == {x["call_id"] for x in sent if x.get("type") == "function_call_output"} == {"Mua sơn tường", "Gọi thợ điện"}


@pytest.mark.parametrize("content", ["", "Mình đề xuất thêm Mua sơn tường và"])
async def test_cut_without_calls_asks_again_instead_of_sending_a_broken_reply(snap, content):
    model = Script([add("Mua sơn tường"), AIMessage(content, response_metadata=CUT), AIMessage("Mình đề xuất thêm Mua sơn tường.")])
    values = await run(model, snap)
    assert final_text(values["messages"]) == "Mình đề xuất thêm Mua sơn tường." and len(values["ops"]) == 1
    assert not any(isinstance(m, AIMessage) and not m.content and not m.tool_calls for m in model.seen[2])


async def test_cut_every_time_stops_and_marks_the_turn_unfinished(snap):
    model = Script([AIMessage("", response_metadata=CUT) for _ in range(10)])
    values = await run(model, snap)
    assert len(model.seen) == MAX_CUTS
    assert final_text(values["messages"]) == EMPTY_TEXT and values["unfinished"] is True and not values["ops"]


async def test_last_step_is_told_to_answer_and_say_what_is_missing(snap):
    model = Script([add("Mua sơn tường"), add("Gọi thợ điện"), AIMessage("Mình đã thêm 2 việc, còn việc đo rèm chưa làm.")])
    values = await run(model, snap, max_steps=3)
    assert [notes(m) for m in model.seen] == [[], [], [WRAP_UP_NOTE]]
    assert "đo rèm" in final_text(values["messages"]) and len(values["ops"]) == 2


async def test_calls_made_on_the_last_step_still_count(snap):
    values = await run(Script([add("Mua sơn tường"), add("Gọi thợ điện")]), snap, max_steps=2)
    assert len(values["ops"]) == 2 and "2 đề xuất" in final_text(values["messages"])


async def test_out_of_time_returns_drafts(snap):
    model = Script([add("Mua sơn tường"), AIMessage("quá muộn")], delay=5)
    values = await run(model, snap, deadline=time.monotonic() + 0.5)
    assert notes(model.seen[1]) == [WRAP_UP_NOTE]
    assert len(values["ops"]) == 1 and "1 đề xuất" in final_text(values["messages"]) and values["timed_out"] is True


async def test_out_of_time_with_nothing_drafted_is_unfinished(snap):
    model = Script([AIMessage("", tool_calls=[{"name": "get_missed", "args": {}, "id": "m"}]), AIMessage("quá muộn")], delay=5)
    values = await run(model, snap, deadline=time.monotonic() + 0.5)
    assert final_text(values["messages"]) == TIMEOUT_TEXT and values["unfinished"] is True


def test_message_accepts_4000_characters(snap):
    assert len(ChatRequest(message="a" * 4000, snapshot=snap).message) == 4000
    with pytest.raises(ValidationError):
        ChatRequest(message="a" * 4001, snapshot=snap)
