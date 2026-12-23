"""v39: một lượt bị cắt, bị hỏng hay có mục bị bỏ thì người dùng vẫn thấy đúng điều đã xảy ra."""

import asyncio
import json
from decimal import Decimal

import anyio
import httpx
import pytest
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage
from pydantic import SecretStr

from app import main
from app.config import Settings
from app.graph import build_graph
from app.history import final_text
from app.llm import make_model
from app.schemas import ChatRequest
from app.supabase_auth import QuotaInfo, TurnTicket
from tests.scripted_model import ScriptedModel

TOMORROW = "2026-11-23"
MOVE_T20 = ("propose_schedule", {"task_id": "t20", "date": TOMORROW, "start": "09:00", "user_specified": True})


def step(*calls, text="", **kw):
    step.n = getattr(step, "n", 0)
    out = []
    for name, args in calls:
        step.n += 1
        out.append({"name": name, "args": args, "id": f"k{step.n}", "type": "tool_call"})
    return AIMessage(text, tool_calls=out, **kw)


CARD = AIMessage("Mình đề xuất.\n\n[Kết quả: người dùng chưa duyệt các đề xuất của lượt này: 7.op1: Xếp “Đề 4” vào Thứ 4]")


def payload(snap, msg="x", history=()):
    return {
        "messages": [*history, HumanMessage(msg)],
        "snapshot": snap.model_dump(),
        "ops": [],
        "steps": 0,
        "guard_notes": [],
        "decisions": None,
    }


async def go(snap, model, history=(), **kw):
    if isinstance(model, list):
        model = ScriptedModel(model)
    graph = build_graph(model, **kw)
    cfg = {"configurable": {"thread_id": "t"}}
    await graph.ainvoke(payload(snap, history=history), cfg)
    return (await graph.aget_state(cfg)).values, model


def results(values):
    return [json.loads(m.content) for m in values["messages"] if isinstance(m, ToolMessage)]


# ---------------------------------------------------------------- luồng thật của nhà cung cấp (giả lập đường truyền)


def _response(status, output, rid="resp"):
    usage = {"input_tokens": 10, "output_tokens": 5, "total_tokens": 15}
    usage |= {"input_tokens_details": {"cached_tokens": 0}, "output_tokens_details": {"reasoning_tokens": 0}}
    return {
        "id": rid,
        "object": "response",
        "created_at": 1,
        "model": "gpt-6-luna",
        "status": status,
        "output": output,
        "parallel_tool_calls": True,
        "tool_choice": "auto",
        "tools": [],
        "error": None,
        "incomplete_details": {"reason": "max_output_tokens"} if status == "incomplete" else None,
        "instructions": None,
        "metadata": {},
        "temperature": 1,
        "top_p": 1,
        "usage": usage if status != "in_progress" else None,
    }


def _sse(events):
    return "".join(
        f"event: {kind}\ndata: {json.dumps({'type': kind, 'sequence_number': i, **data}, ensure_ascii=False)}\n\n"
        for i, (kind, data) in enumerate(events)
    )


def calls_stream(status, *calls, tag="a"):
    """calls: (tên công cụ, chữ tham số đúng như nhà cung cấp gửi, đã gửi xong chưa)."""
    events, output = [("response.created", {"response": _response("in_progress", [], f"resp_{tag}")})], []
    for i, (name, args, done) in enumerate(calls):
        item = {"type": "function_call", "id": f"fc_{tag}{i}", "call_id": f"call_{tag}{i}", "name": name, "arguments": ""}
        events.append(("response.output_item.added", {"output_index": i, "item": item | {"status": "in_progress"}}))
        for j in range(0, len(args), 7):
            delta = {"item_id": item["id"], "output_index": i, "delta": args[j : j + 7]}
            events.append(("response.function_call_arguments.delta", delta))
        full = item | {"arguments": args, "status": "completed" if done else "incomplete"}
        output.append(full)
        if done:
            events.append(("response.output_item.done", {"output_index": i, "item": full}))
    events.append(
        ("response.completed" if status == "completed" else "response.incomplete", {"response": _response(status, output, f"resp_{tag}")})
    )
    return _sse(events)


def text_stream(text):
    part = {"type": "output_text", "text": text, "annotations": []}
    item = {"type": "message", "id": "msg", "role": "assistant", "status": "completed", "content": [part]}
    where = {"item_id": "msg", "output_index": 0, "content_index": 0}
    return _sse(
        [
            ("response.created", {"response": _response("in_progress", [])}),
            ("response.output_item.added", {"output_index": 0, "item": item | {"content": [], "status": "in_progress"}}),
            ("response.content_part.added", where | {"part": part | {"text": ""}}),
            ("response.output_text.delta", where | {"delta": text, "logprobs": []}),
            ("response.completed", {"response": _response("completed", [item])}),
        ]
    )


async def over_wire(snap, *bodies):
    st = Settings(
        _env_file=None,
        openai_api_key=SecretStr("x"),
        openai_base_url="http://mock.invalid/v1",
        input_usd_per_million=Decimal(1),
        output_usd_per_million=Decimal(5),
    )
    queue, sent = list(bodies), []

    def handle(request):
        sent.append(json.loads(request.content))
        return httpx.Response(200, headers={"content-type": "text/event-stream"}, content=queue.pop(0).encode())

    model = make_model(st, bounded=True)
    model.http_async_client._transport = httpx.MockTransport(handle)
    model.http_async_client._mounts = {}
    values, _ = await go(snap, model)
    return values, sent


PAINT = ("propose_add_task", '{"title":"Mua sơn","duration":30}', True)


async def test_loi_goi_bi_cat_giua_chung_khong_thanh_viec_cut_ten(snap):
    """Thư viện tự vá JSON bị cắt thành lời gọi trông như đúng: “Gọi thợ điện sửa đ” từng lên thẻ như một việc thật."""
    values, sent = await over_wire(
        snap,
        calls_stream("incomplete", PAINT, ("propose_add_task", '{"duration":60,"title":"Gọi thợ điện sửa đ', False)),
        calls_stream("completed", ("propose_add_task", '{"title":"Gọi thợ điện sửa đèn","duration":60}', True), tag="b"),
        text_stream("Mình đề xuất 2 việc."),
    )
    assert [o["args"]["title"] for o in values["ops"]] == ["Mua sơn", "Gọi thợ điện sửa đèn"]
    # mọi lời gọi gửi lại đều có kết quả đi kèm, nếu không nhà cung cấp từ chối cả lượt
    items = sent[1]["input"]
    assert [i["call_id"] for i in items if i.get("type") == "function_call"] == ["call_a0"]
    assert [i["call_id"] for i in items if i.get("type") == "function_call_output"] == ["call_a0"]


async def test_tham_so_hong_khong_bi_cat_thi_mo_hinh_duoc_bao(snap):
    values, sent = await over_wire(
        snap,
        calls_stream("completed", PAINT, ("propose_add_task", '{"title":"Gọi thợ","duration":}', True)),
        calls_stream("completed", ("propose_add_task", '{"title":"Gọi thợ","duration":60}', True), tag="b"),
        text_stream("Mình đề xuất 2 việc."),
    )
    assert [o["args"]["title"] for o in values["ops"]] == ["Mua sơn", "Gọi thợ"]
    outputs = [i for i in sent[1]["input"] if i.get("type") == "function_call_output"]
    assert len(outputs) == 2 and "CHƯA chạy" in str(outputs[1]["output"])


# ---------------------------------------------------------------- mục bị bỏ, thẻ cũ


async def test_ban_nhap_mat_cho_thi_mo_hinh_biet_ngay_va_cau_tra_loi_neu_ten(snap):
    """t1 xếp vào chỗ t21 vừa rời đi; rồi t21 được đổi lại về chỗ cũ: t1 không còn chỗ."""
    t21 = next(t for t in snap.tasks if t.id == "t21")
    clock = f"{t21.start // 60:02d}:{t21.start % 60:02d}"
    values, model = await go(
        snap,
        [
            step(("propose_schedule", {"task_id": "t21", "date": TOMORROW, "start": "09:00", "user_specified": True})),
            step(("propose_schedule", {"task_id": "t1", "date": t21.date, "start": clock})),
            step(("propose_schedule", {"task_id": "t21", "date": t21.date, "start": clock, "duration": t21.duration + 15})),
            AIMessage("Mình đề xuất cả hai."),
        ],
    )
    last = results(values)[-1]
    kept = {o["args"]["task_id"] for o in values["ops"]}
    if "t1" in kept:
        pytest.fail("ca này cần một bản nháp mất chỗ")
    assert [d["op_id"] for d in last["drafts_now_invalid"]] and last["drafts_note"]
    assert "Sửa lỗi đăng nhập" in final_text(values["messages"])


async def test_luot_do_dang_khong_dong_the_cu(snap):
    """Mô hình rút mục trên thẻ cũ rồi hết bước trước khi soạn bản thay: thẻ cũ phải còn duyệt được."""
    withdraw = step(("withdraw_pending", {"pending_ids": ["7.op1"]}))
    values, _ = await go(snap, [withdraw, step(("get_tasks", {"status": "all"})), AIMessage("")], [CARD], max_steps=2)
    assert values["ops"] == [] and values["unfinished"]
    assert not values.get("withdraw_pending") and not values.get("withdrawn_ids")


async def test_rut_the_cu_khi_nguoi_dung_doi_y_van_chay(snap):
    said = AIMessage("Mình đã rút lại, chưa xếp gì.")
    values, _ = await go(snap, [step(("withdraw_pending", {"pending_ids": ["7.op1"]})), said], [CARD])
    assert values["withdraw_pending"] and not values["unfinished"]


async def test_cau_hoi_viet_kem_loi_goi_khong_mat(snap):
    values, _ = await go(snap, [step(MOVE_T20, text="Bạn muốn giữ 45 phút không?"), AIMessage("")])
    assert "giữ 45 phút không?" in final_text(values["messages"])


async def test_loi_tung_gap_duoc_thu_lai_khi_lich_gia_dinh_da_khac(snap):
    """Xếp trùng bị từ chối, dời việc kia đi, rồi gọi lại y nguyên: phải được, không bị chặn vì "đã lỗi"."""
    put = ("propose_schedule", {"task_id": "t1", "date": "2026-11-24", "start": "19:00"})  # chỗ của t30
    away = ("propose_schedule", {"task_id": "t30", "date": "2026-11-25", "start": "19:00", "user_specified": True})
    values, _ = await go(snap, [step(put), step(put), step(away), step(put), AIMessage("Xong.")])
    first, again, moved, last = results(values)
    assert first.get("error") and again.get("error") and moved.get("ok") and last.get("ok"), last


async def test_ngoai_le_trong_cong_cu_khong_lam_mat_ban_nhap(snap):
    values, _ = await go(snap, [step(MOVE_T20, ("get_week_load", {"date_from": "9999-12-31"})), AIMessage("Mình đề xuất.")])
    assert len(values["ops"]) == 1
    assert results(values)[1]["error"]


def test_nua_emoji_trong_yeu_cau_khong_lam_hong_ca_luot(snap):
    """App cũ cắt chữ theo đơn vị UTF-16 nên có thể gửi nửa emoji; JSON hợp lệ nhưng pydantic từ chối."""
    raw = json.dumps(
        {"message": "chào", "history": [{"role": "assistant", "content": "Thêm “Họp \ud83c — đã áp"}], "snapshot": snap.model_dump()}
    )
    request = ChatRequest.model_validate(json.loads(raw))
    assert request.history[0].content.startswith("Thêm “Họp ")
    request.history[0].content.encode("utf-8")


async def test_mat_ket_noi_luc_dang_hoan_luot_van_hoan_xong(snap, monkeypatch):
    class Down(ScriptedModel):
        async def ainvoke(self, _messages):
            raise RuntimeError("provider down")

    done, started = [], asyncio.Event()

    async def settle(_ticket, _used, refund, _settings, **_kw):
        started.set()
        await asyncio.sleep(0.05)
        done.append(refund)
        return QuotaInfo("free", 0, 0, 3)

    monkeypatch.setattr(main, "settle_turn", settle)

    async def run():
        graph = main.build_agent_graph(Down([]))
        async for _ in main._run(graph, payload(snap), "t9", ticket=TurnTicket("u", "r", "l"), meter=main.TurnMeter()):
            pass

    async with anyio.create_task_group() as group:  # sse-starlette hủy luồng bằng nhóm việc của anyio
        group.start_soon(run)
        await started.wait()
        group.cancel_scope.cancel()
    assert done == [True]
