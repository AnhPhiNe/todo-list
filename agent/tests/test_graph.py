import asyncio
import json
import time

import pytest
from fastapi.testclient import TestClient
from langchain_core.messages import AIMessage, HumanMessage, SystemMessage, ToolMessage
from langgraph.types import Command

from app import main
from app.graph import build_graph
from app.guard import guard_ops
from app.history import final_text, text_of
from app.messages import _fit_messages
from app.schemas import Op
from tests.scripted_model import ScriptedModel

TOMORROW = "2026-11-23"


def call(name, args, i=1):
    return {"name": name, "args": args, "id": f"c{i}", "type": "tool_call"}


def xep_t1_script():
    return [
        AIMessage("", tool_calls=[call("get_tasks", {"status": "unscheduled"}, 1)]),
        AIMessage("", tool_calls=[call("find_free_slots", {"date": TOMORROW, "duration": 60}, 2)]),
        AIMessage("", tool_calls=[call("propose_schedule", {"task_id": "t1", "date": TOMORROW, "start": 540}, 3)]),
        AIMessage("Mình đề xuất xếp “Sửa lỗi đăng nhập trên app” vào 9:00 mai, bạn duyệt nhé."),
    ]


def start(snap, msg="Xếp việc sửa lỗi đăng nhập vào sáng mai"):
    return {"messages": [HumanMessage(msg)], "snapshot": snap.model_dump(), "ops": [], "steps": 0, "guard_notes": [], "decisions": None}


async def test_vong_lap_de_xuat_roi_cho_duyet(snap):
    model = ScriptedModel(xep_t1_script())
    g = build_graph(model)
    cfg = {"configurable": {"thread_id": "a"}}
    await g.ainvoke(start(snap), cfg)
    st = await g.aget_state(cfg)
    assert st.next == ("approve",)  # dừng chờ người dùng
    ops = st.values["ops"]
    assert len(ops) == 1 and ops[0]["type"] == "schedule" and ops[0]["args"]["start"] == 540
    assert "đề xuất" in final_text(st.values["messages"])
    # mô hình nhận lời nhắc cố định (luật về dữ liệu không đáng tin, không có ngày) rồi khối bối cảnh có ngày hôm nay
    # đứng ngay trước câu người dùng (v16)
    sys, ctx, human = model.seen[0]
    assert isinstance(sys, SystemMessage) and "DỮ LIỆU" in text_of(sys.content) and "2026-11-22" not in text_of(sys.content)
    assert isinstance(ctx, SystemMessage) and "2026-11-22" in ctx.content and isinstance(human, HumanMessage)
    # kết quả công cụ quay lại mô hình dưới dạng JSON
    assert any(getattr(m, "name", None) == "get_tasks" for m in model.seen[1])
    await g.ainvoke(Command(resume=[{"op_id": "op1", "accept": True}]), cfg)
    st = await g.aget_state(cfg)
    assert not st.next and st.values["decisions"] == [{"op_id": "op1", "accept": True}]


@pytest.mark.parametrize("keep", [False, True], ids=["bo-het", "bo-mot-phan"])
async def test_buoc_kiem_cuoi_bo_de_xuat_thi_noi_them_vao_cau_tra_loi(snap, monkeypatch, keep):
    """Câu trả lời do mô hình viết trước khi mã kiểm lại: bỏ đề xuất nào thì nối một dòng lưu ý vào đúng câu đó, không nhân đôi."""
    import app.graph as graph

    def dropping(snapshot, ops, withdrawn=()):
        return (ops[:1] if keep else []), ["Bỏ đề xuất “x”: lỗi"]

    monkeypatch.setattr(graph, "guard_ops", dropping)
    first, *rest = xep_t1_script()
    also = AIMessage("", tool_calls=[call("propose_add_task", {"title": "Gọi mẹ", "duration": 15})])
    model = ScriptedModel([first, also, *rest])
    g = build_graph(model)
    cfg = {"configurable": {"thread_id": f"drop-{keep}"}}
    await g.ainvoke(start(snap), cfg)
    st = await g.aget_state(cfg)
    replies = [m for m in st.values["messages"] if isinstance(m, AIMessage) and not m.tool_calls]
    text = graph.DROPPED_SOME_TEXT if keep else graph.DROPPED_ALL_TEXT
    note = text.partition("{names}")[2]
    # nêu tên đúng các mục bị bỏ: câu trả lời của mô hình vẫn đang nói tới chúng
    assert "Xếp “Sửa lỗi" in replies[0].content and ("Gọi mẹ" in replies[0].content) == (not keep)
    assert len(replies) == 1 and replies[0].content.endswith(note) and replies[0].content.startswith("Mình đề xuất xếp")
    assert len(st.values["ops"]) == (1 if keep else 0) and (st.next == ("approve",)) == keep


async def test_chi_doc_thi_khong_cho_duyet(snap):
    model = ScriptedModel([AIMessage("", tool_calls=[call("get_review", {"days": 7})]), AIMessage("Tuần này bạn tập trung khá đều.")])
    g = build_graph(model)
    cfg = {"configurable": {"thread_id": "b"}}
    await g.ainvoke(start(snap, "Tuần này mình tập trung thế nào?"), cfg)
    st = await g.aget_state(cfg)
    assert not st.next and not st.values["ops"]


async def test_loi_cong_cu_tra_ve_de_mo_hinh_tu_sua(snap):
    model = ScriptedModel(
        [
            AIMessage("", tool_calls=[call("propose_schedule", {"task_id": "t1", "date": "2026-11-22", "start": 900})]),  # trùng giờ
            AIMessage("", tool_calls=[call("propose_schedule", {"task_id": "t1", "date": "2026-11-22", "start": 945}, 2)]),
            AIMessage("Xong."),
        ]
    )
    g = build_graph(model)
    cfg = {"configurable": {"thread_id": "c"}}
    await g.ainvoke(start(snap), cfg)
    err = json.loads(model.seen[1][-1].content)
    assert "Trùng giờ" in err["error"]
    st = await g.aget_state(cfg)
    assert [o["args"]["start"] for o in st.values["ops"]] == [945]


async def test_gioi_han_so_buoc(snap):
    loop = [AIMessage("", tool_calls=[call("get_review", {}, i)]) for i in range(10)]
    g = build_graph(ScriptedModel(loop), max_steps=3)
    cfg = {"configurable": {"thread_id": "d"}}
    await g.ainvoke(start(snap), cfg)
    st = await g.aget_state(cfg)
    assert st.values["steps"] == 3
    assert "nhiều bước hơn" in final_text(st.values["messages"])


async def test_mo_hinh_dung_ma_khong_viet_cau_tra_loi_thi_co_cau_du_phong(snap):
    """Mô hình kết thúc bằng câu trả lời rỗng: có đề xuất thì nói đã soạn đề xuất, không có thì nhờ nhắn lại."""
    script = xep_t1_script()[:-1] + [AIMessage("")]
    g = build_graph(ScriptedModel(script))
    cfg = {"configurable": {"thread_id": "rong"}}
    await g.ainvoke(start(snap), cfg)
    st = await g.aget_state(cfg)
    assert st.next == ("approve",) and "mới soạn được 1 đề xuất" in final_text(st.values["messages"])
    g = build_graph(ScriptedModel([AIMessage("")]))
    cfg = {"configurable": {"thread_id": "rong2"}}
    await g.ainvoke(start(snap), cfg)
    st = await g.aget_state(cfg)
    assert not st.next and "nhắn lại" in final_text(st.values["messages"])


def test_guard_bo_de_xuat_sai(snap):
    ops = [
        Op(id="op1", type="schedule", args={"task_id": "t1", "date": TOMORROW, "start": 540, "duration": 60}, preview="a"),
        Op(id="op2", type="schedule", args={"task_id": "t4", "date": TOMORROW, "start": 570, "duration": 60}, preview="b"),  # trùng op1
        Op(id="op3", type="move", args={"task_id": "t1", "date": TOMORROW, "start": 720, "duration": 60}, preview="c"),  # cùng việc
        Op(
            id="op4", type="schedule", args={"task_id": "t2", "date": TOMORROW, "start": 720, "duration": 999}, preview="d"
        ),  # sai thời lượng
        Op(id="op5", type="complete", args={"task_id": "t22"}, preview="e"),  # đã xong
        Op(id="op6", type="add_task", args={"title": "X", "duration": 30, "date": TOMORROW, "start": 600}, preview="f"),
    ]
    kept, notes = guard_ops(snap, ops)
    assert [o.id for o in kept] == ["op1", "op6"]
    assert len(notes) == 4


# ------------------------------------------------------------------ máy chủ


def sse_events(text):
    out = []
    for block in text.replace("\r\n", "\n").split("\n\n"):
        ev = data = None
        for line in block.split("\n"):
            if line.startswith("event:"):
                ev = line[6:].strip()
            elif line.startswith("data:"):
                data = json.loads(line[5:].strip())
        if ev:
            out.append((ev, data))
    return out


def test_app_cu_gui_kem_anh_bi_tu_choi_ro_rang_truoc_khi_goi_mo_hinh(snap):
    """App bản cũ còn gửi kèm ảnh: không bỏ ảnh trong im lặng rồi trả lời như không có ảnh; báo rõ, không gọi mô hình."""
    model = ScriptedModel([AIMessage("không được gọi")])
    main.app.state.graph = main.build_agent_graph(model)
    body = {
        "message": "Thêm lịch từ ảnh này",
        "snapshot": json.loads(snap.model_dump_json(by_alias=True)),
        "image": "data:image/jpeg;base64,AAAA",
    }
    r = TestClient(main.app).post("/agent/chat", json=body)
    assert r.status_code == 422 and r.json()["code"] == "image_unsupported" and not model.seen


def test_api_chat_va_duyet(snap):
    main.app.state.graph = main.build_agent_graph(ScriptedModel(xep_t1_script()))
    client = TestClient(main.app)
    body = {"message": "Xếp việc sửa lỗi vào sáng mai", "snapshot": json.loads(snap.model_dump_json(by_alias=True))}
    r = client.post("/agent/chat", json=body)
    assert r.status_code == 200
    evs = sse_events(r.text)
    kinds = [e for e, _ in evs]
    assert kinds.count("step") >= 6  # 3 công cụ, mỗi cái bắt đầu và kết thúc
    proposal = next(d for e, d in evs if e == "proposal")
    final = next(d for e, d in evs if e == "final")
    assert proposal["ops"][0]["type"] == "schedule"
    assert final["pending"] is True and "đề xuất" in final["text"]
    r2 = client.post("/agent/resume", json={"thread_id": final["thread_id"], "decisions": [{"op_id": "op1", "accept": True}]})
    assert r2.json() == {"ok": True, "accepted": 1}
    r3 = client.post("/agent/resume", json={"thread_id": final["thread_id"], "decisions": []})
    assert r3.json()["ok"] is False  # không duyệt hai lần


def test_api_tu_choi_du_lieu_sai(snap):
    client = TestClient(main.app)
    assert client.post("/agent/chat", json={"message": "", "snapshot": {}}).status_code == 422


def test_luot_xong_hoac_qua_han_bi_xoa_khoi_bo_nho(snap):
    from tests.scripted_model import ScriptedModel as SM

    main.app.state.graph = main.build_agent_graph(SM([AIMessage("Chào bạn!")]))
    client = TestClient(main.app)
    body = {"message": "Chào", "snapshot": json.loads(snap.model_dump_json(by_alias=True))}
    final = next(d for e, d in sse_events(client.post("/agent/chat", json=body).text) if e == "final")
    saver = main.app.state.graph.checkpointer
    assert not saver.storage.get(final["thread_id"])  # lượt không chờ duyệt: xóa ngay
    # lượt chờ duyệt quá hạn bị dọn khi có lượt mới
    main.app.state.graph = main.build_agent_graph(SM(xep_t1_script() + [AIMessage("ok")]))
    final = next(d for e, d in sse_events(client.post("/agent/chat", json=body).text) if e == "final")
    assert final["thread_id"] in main.pending_threads
    main._purge_expired(main.app.state.graph, now=main.pending_threads[final["thread_id"]] + main.PENDING_TTL_S + 1)
    assert final["thread_id"] not in main.pending_threads


async def test_huy_luong_sse_xoa_checkpointer_va_van_cong_token(snap):
    waiting = asyncio.Event()

    class HangingModel:
        def __init__(self):
            self.n = 0

        def bind_tools(self, tools):
            return self

        async def ainvoke(self, messages):
            self.n += 1
            if self.n == 1:
                return AIMessage(
                    "",
                    tool_calls=[call("get_tasks", {"status": "unscheduled"}, 1)],
                    usage_metadata={"input_tokens": 30, "output_tokens": 12, "total_tokens": 42},
                )
            waiting.set()
            await asyncio.sleep(10)
            return AIMessage("ok")

    g = build_graph(HangingModel())
    tid = "tid-cancel"
    old_tokens = main.usage.tokens

    async def consume():
        async for _ in main._run(g, start(snap), tid):
            pass

    task = asyncio.create_task(consume())
    try:
        await waiting.wait()
        task.cancel()
        with pytest.raises(asyncio.CancelledError):
            await task
        assert main.usage.tokens == old_tokens + 42
        assert not g.checkpointer.storage.get(tid)
        assert tid not in main.pending_threads
    finally:
        if not task.done():
            task.cancel()
        main.usage.tokens = old_tokens
        main.pending_threads.pop(tid, None)


def test_api_resume_het_han_khoa_dong_thoi_va_gioi_han_luot(snap):
    main.limiter._storage.reset()
    main.app.state.graph = main.build_agent_graph(ScriptedModel(xep_t1_script()))
    client = TestClient(main.app)
    try:
        body = {"message": "Xếp việc sửa lỗi vào sáng mai", "snapshot": json.loads(snap.model_dump_json(by_alias=True))}
        final = next(d for e, d in sse_events(client.post("/agent/chat", json=body).text) if e == "final")
        tid = final["thread_id"]
        assert tid in main.pending_threads

        # hết hạn TTL thì resume phải từ chối và dọn checkpointer
        main.pending_threads[tid] = time.time() - main.PENDING_TTL_S - 5
        expired = client.post("/agent/resume", json={"thread_id": tid, "decisions": [{"op_id": "op1", "accept": True}]})
        assert expired.status_code == 200 and expired.json()["ok"] is False
        assert tid not in main.pending_threads and not main.app.state.graph.checkpointer.storage.get(tid)

        # cùng thread đang được xử lý thì chặn gọi trùng
        main.resuming_threads.add("tid-busy")
        try:
            busy = client.post("/agent/resume", json={"thread_id": "tid-busy", "decisions": []})
            assert busy.status_code == 200 and "đang được xử lý" in busy.json()["error"]
        finally:
            main.resuming_threads.discard("tid-busy")

        # vượt rate_limit trên /agent/resume bị chặn 429
        cap = int(main.settings.rate_limit.split("/")[0])
        statuses = [client.post("/agent/resume", json={"thread_id": "none", "decisions": []}).status_code for _ in range(cap + 1)]
        assert 429 in statuses
    finally:
        main.limiter._storage.reset()


def test_fit_messages_cat_lich_su_va_tool_cu_giu_luot_hien_tai():
    sys_msg = SystemMessage("system")
    old_h = HumanMessage("câu cũ " + "a" * 2000)
    old_a = AIMessage("trả lời cũ " + "b" * 2000)
    cur_h = HumanMessage("câu hiện tại")
    call_1 = AIMessage("", tool_calls=[call("get_tasks", {}, 1)])
    tool_1 = ToolMessage(content=json.dumps({"tasks": [{"title": "x" * 2500}]}), tool_call_id="c1", name="get_tasks")
    call_2 = AIMessage("", tool_calls=[call("get_review", {}, 2)])
    tool_2 = ToolMessage(content=json.dumps({"habits": ["h1"]}), tool_call_id="c2", name="get_review")

    # Cắt lịch sử cũ trước để giữ lại câu hỏi và vòng công cụ hiện tại
    trimmed_hist = _fit_messages(sys_msg, [old_h, old_a, cur_h], max_input_bytes=1200, overhead_bytes=0)
    assert len(trimmed_hist) == 1 and trimmed_hist[0].content == "câu hiện tại"

    # Khi chỉ còn vòng hiện tại mà vẫn dài, rút gọn ToolMessage của bước trước nhưng giữ nguyên ToolMessage vừa gọi
    trimmed_tools = _fit_messages(sys_msg, [old_h, old_a, cur_h, call_1, tool_1, call_2, tool_2], max_input_bytes=1800, overhead_bytes=0)
    assert trimmed_tools[0].content == "câu hiện tại"
    compacted = json.loads(trimmed_tools[2].content)
    assert compacted["truncated"] is True and compacted["tool"] == "get_tasks"
    assert json.loads(trimmed_tools[-1].content) == {"habits": ["h1"]}


def test_ban_nhap_den_truoc_the_duyet_va_khop_voi_the(snap, monkeypatch):
    recorded = []
    monkeypatch.setattr(main, "record_event", lambda _, event: recorded.append(event))
    main.app.state.graph = main.build_agent_graph(ScriptedModel(xep_t1_script()))
    body = {"message": "Xếp việc sửa lỗi", "snapshot": snap.model_dump(by_alias=True)}
    events = sse_events(TestClient(main.app).post("/agent/chat", json=body).text)
    names = [name for name, _ in events]
    assert names.count("draft") == 1  # bước chỉ đọc lịch không gửi bản nháp rỗng
    assert names.index("draft") < names.index("proposal")
    draft, proposal = (next(data for name, data in events if name == want) for want in ("draft", "proposal"))
    assert draft["ops"] == proposal["ops"]
    assert "thread_id" not in draft  # không duyệt được từ bản nháp
    assert 0 <= recorded[0]["draft_ready_ms"] <= recorded[0]["proposal_ready_ms"]


def test_ban_nhap_hong_khong_lam_hong_luot(snap, monkeypatch):
    def broken(*_):
        raise ValueError("hỏng")

    monkeypatch.setattr(main, "guard_ops", broken)
    main.app.state.graph = main.build_agent_graph(ScriptedModel(xep_t1_script()))
    body = {"message": "Xếp việc sửa lỗi", "snapshot": snap.model_dump(by_alias=True)}
    names = [name for name, _ in sse_events(TestClient(main.app).post("/agent/chat", json=body).text)]
    assert "draft" not in names and names[-2:] == ["proposal", "final"]


def test_chat_records_stage_times_and_client_approval(snap, monkeypatch):
    recorded = []
    monkeypatch.setattr(main, "record_event", lambda _, event: recorded.append(event))
    main.app.state.graph = main.build_agent_graph(ScriptedModel(xep_t1_script()))
    client = TestClient(main.app)
    body = {"message": "Xếp việc sửa lỗi", "snapshot": snap.model_dump(by_alias=True)}
    response = client.post("/agent/chat", json=body)
    proposal = next(data for event, data in sse_events(response.text) if event == "proposal")
    turn = recorded[0]
    assert 0 <= turn["proposal_ready_ms"] <= turn["latency_ms"]
    assert turn["tool_failures"] == 0
    assert all(turn[k] >= 0 for k in ("tools_ms", "guard_ms", "model_ms", "quota_ms"))
    client.post(
        "/agent/resume",
        json={
            "thread_id": proposal["thread_id"],
            "decisions": [{"op_id": "op1", "accept": True, "applied": True}],
            "apply_ms": 7,
            "proposal_ms": 1500,
        },
    )
    assert recorded[-1]["apply_ms"] == 7 and recorded[-1]["proposal_ms"] == 1500


def test_duyet_gan_ket_qua_vao_vet_cua_luot(snap, monkeypatch):
    """Lượt có đề xuất nhớ mã vết gốc; bước duyệt gắn kết quả vào đúng mã đó rồi quên mã khi xong."""
    sent = []
    monkeypatch.setattr(main, "record_decision", lambda run_id, accepted, total, applied: sent.append((run_id, accepted, total, applied)))
    main.app.state.graph = main.build_agent_graph(ScriptedModel(xep_t1_script()))
    client = TestClient(main.app)
    body = {"message": "Xếp việc sửa lỗi vào sáng mai", "snapshot": json.loads(snap.model_dump_json(by_alias=True))}
    final = next(d for e, d in sse_events(client.post("/agent/chat", json=body).text) if e == "final")
    run_id = main.thread_runs[final["thread_id"]]
    decisions = [{"op_id": "op1", "accept": True, "applied": True}]
    assert client.post("/agent/resume", json={"thread_id": final["thread_id"], "decisions": decisions}).json()["ok"]
    assert sent == [(run_id, 1, 1, 1)]
    assert final["thread_id"] not in main.thread_runs
