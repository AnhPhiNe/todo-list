"""v20: sửa hay dừng CẢ một chuỗi lặp (propose_update_series), kể cả nhiều chuỗi trong một lượt (cả thời khóa biểu)."""

import json

from langchain_core.messages import AIMessage, HumanMessage, ToolMessage

from app.graph import build_graph
from app.guard import guard_ops
from app.history import final_text
from app.messages import _BASE_REQUEST_BYTES, _msg_bytes, bound_schemas, prompt_messages, schema_budget
from app.prompts import STATIC
from app.schemas import Label, Snapshot, Task, TaskSeries
from app.tools import MAX_OPS, Ctx, check_slot, run_tool
from tests.scripted_model import ScriptedModel

TODAY = "2026-11-22"  # Chủ nhật
MAX_INPUT = 90_000  # MAX_MODEL_INPUT_BYTES trên Space, như tests/test_v17_timetable.py

# 13 chuỗi thời khóa biểu nhập hôm nay (bắt đầu thứ 2 23/11, 12 tuần), như test_v17_timetable
TIMETABLE = [
    ("10A13", [0, 2], 825),
    ("11A15", [0], 890),
    ("11A15", [4], 780),
    ("10A15", [2, 3], 780),
    ("10A09", [2, 4], 935),
    ("11A14", [2], 990),
    ("11A14", [3], 890),
    ("11A07", [3, 4], 420),
    ("11A05", [3], 535),
    ("11A05", [4], 465),
    ("11A09", [3], 935),
    ("11A09", [4], 825),
    ("10A11", [3], 990),
]


def teaching() -> list[TaskSeries]:
    return [
        TaskSeries(
            id=f"rp-tkb-{i}",
            title=title,
            label_id="viec",
            first_date="2026-11-23",
            until="2027-02-14",
            cadence="weekly",
            weekdays=days,
            start=start,
            duration=45,
        )
        for i, (title, days, start) in enumerate(TIMETABLE)
    ]


def other() -> list[TaskSeries]:
    return [
        TaskSeries(
            id="rp-run",
            title="Chạy bộ",
            label_id="canhan",
            first_date="2026-11-02",
            cadence="weekly",
            weekdays=[1, 5],
            start=360,
            duration=40,
        ),
        TaskSeries(
            id="rp-meet",
            title="Họp tổ chuyên môn",
            label_id="viec",
            first_date="2026-11-04",
            cadence="weekly",
            weekdays=[2],
            start=1020,
            duration=60,
        ),
    ]


def snapshot(**over) -> Snapshot:
    base = dict(
        today=TODAY,
        now_minutes=600,
        version="v20",
        labels=[Label(id="canhan", name="Cá nhân"), Label(id="viec", name="Công việc"), Label(id="hoc", name="Học")],
        task_series=teaching() + other(),
        supports_series=True,
        supports_remind_before=True,
        supports_series_update=True,
    )
    return Snapshot(**(base | over))


def call(name, args, i):
    return {"name": name, "args": args, "id": f"c{i}", "type": "tool_call"}


# ------------------------------------------------------------------ kiểm tra hợp lệ


def test_loi_hop_le_ro_rang():
    ctx = Ctx(snap=snapshot())
    run = lambda **a: run_tool(ctx, "propose_update_series", a)  # noqa: E731
    assert "get_tasks(series_only=true)" in run(series_id="khong-co", duration=50)["error"]
    assert "đã qua" in run(series_id="rp-tkb-0", from_date="2026-11-01", duration=50)["error"]
    assert "Chưa có thay đổi" in run(series_id="rp-tkb-0", duration=45)["error"]
    assert "Chưa có thay đổi" in run(series_id="rp-tkb-0", until="2027-02-14", title="  10A13 ")["error"]
    # dừng lặp bỏ qua trường sửa gửi kèm (model hay gửi lại giá trị hiện tại): không làm hỏng lượt xóa hàng loạt
    stopped = run(series_id="rp-tkb-0", stop=True, duration=50, title="10A13", until="", remind_before=10)
    assert stopped["ok"] and ctx.ops[-1].args["stop"] is True
    assert not {"duration", "title", "until", "remind_before"} & set(ctx.ops[-1].args)
    ctx.ops.clear()
    assert "từ 2026-11-23 trở đi" in run(series_id="rp-tkb-0", until="2026-11-20")["error"]
    assert "YYYY-MM-DD" in run(series_id="rp-tkb-0", until="mai")["error"]
    assert "Không có nhãn" in run(series_id="rp-tkb-0", label_id="xyz")["error"]
    assert "24:00" in run(series_id="rp-tkb-5", duration=600)["error"]  # 16:30 + 10 giờ
    assert "Tham số không hợp lệ" in run(series_id="rp-tkb-0", duration=3)["error"]
    assert not ctx.ops


def test_moi_chuoi_mot_de_xuat_trong_luot():
    ctx = Ctx(snap=snapshot())
    assert run_tool(ctx, "propose_update_series", {"series_id": "rp-tkb-0", "duration": 50})["ok"]
    again = run_tool(ctx, "propose_update_series", {"series_id": "rp-tkb-0", "title": "Lớp 10A13"})
    # cùng kiểu sửa: gộp vào một đề xuất, không mất phần đầu
    assert again["replaced"] == ["op1"] and len(ctx.ops) == 1
    assert (ctx.ops[0].args["duration"], ctx.ops[0].args["title"]) == (50, "Lớp 10A13")
    moved = run_tool(ctx, "propose_reschedule_series", {"series_id": "rp-tkb-0", "start": "15:00", "all_weekdays": True})
    assert ctx.ops[0].id in moved["error"] and "chỉ một đề xuất" in moved["error"]


def test_app_cu_bi_tu_choi():
    ctx = Ctx(snap=snapshot(supports_series_update=False))
    r = run_tool(ctx, "propose_update_series", {"series_id": "rp-tkb-0", "stop": True})
    assert "tải lại Nhịp" in r["error"] and not ctx.ops
    # guard cũng từ chối đề xuất do mô hình (hay máy khác) gửi cho app cũ
    ok = Ctx(snap=snapshot())
    run_tool(ok, "propose_update_series", {"series_id": "rp-tkb-0", "stop": True})
    kept, notes = guard_ops(snapshot(supports_series_update=False), ok.ops)
    assert not kept and "tải lại Nhịp" in notes[0]


# ------------------------------------------------------------------ đề xuất


def test_xem_truoc_gon_va_dieu_kien_tien_quyet():
    ctx = Ctx(snap=snapshot())
    r = run_tool(ctx, "propose_update_series", {"series_id": "rp-tkb-1", "duration": 50})
    assert r == {"ok": True, "op_id": "op1", "preview": "Cả chuỗi “11A15” từ 23/11: 45′ → 50′"}
    a = ctx.ops[0].args
    assert a["from_date"] == "2026-11-23"  # chuỗi chưa bắt đầu: từ buổi đầu
    assert a["source_duration"] == 45 and a["source_weekdays"] == [0] and a["source_until"] == "2027-02-14"
    assert "title" not in a and "until" not in a

    r = run_tool(
        ctx, "propose_update_series", {"series_id": "rp-run", "title": "Chạy bộ ở hồ", "until": "", "label_id": "hoc", "remind_before": 15}
    )
    assert r["preview"] == "Cả chuỗi “Chạy bộ” từ 22/11: tên “Chạy bộ ở hồ”, nhãn Học, nhắc trước 15 phút"
    assert "until" not in ctx.ops[1].args  # chuỗi vốn không có ngày kết thúc


def test_dung_chuoi_moi_la_xoa_han_chuoi_cu_la_dung_tu_ngay():
    ctx = Ctx(snap=snapshot())
    new = run_tool(ctx, "propose_update_series", {"series_id": "rp-tkb-0", "stop": True})
    assert new["preview"].startswith("Xóa chuỗi “10A13”") and "23/11" in new["preview"]
    r = run_tool(ctx, "propose_update_series", {"series_id": "rp-meet", "stop": True, "from_date": "2026-12-01"})
    assert r["preview"].startswith("Dừng lặp “Họp tổ chuyên môn” từ 1/12")
    assert "buổi đầu bị bỏ:" in r["preview"]
    assert ctx.ops[1].risk == "medium" and ctx.ops[1].args["stop"] is True


def test_keo_dai_bao_cho_trung_gon_theo_viec():
    ctx = Ctx(snap=snapshot())
    # 10A15 13:00–13:45 thứ 4, thứ 5; thứ 4 có 10A13 lúc 13:45: kéo dài thành 50 phút thì trùng mọi thứ 4
    r = run_tool(ctx, "propose_update_series", {"series_id": "rp-tkb-3", "duration": 50})
    assert r["conflicts"] == ["10A13 13:45–14:30: 12 buổi, từ T4 25/11"]
    assert "conflicts_all" not in ctx.ops[0].args and len(ctx.ops[0].args["conflicts"]) == 12
    assert ctx.ops[0].risk == "medium" and "note" in r
    # rút ngắn thì không cần kiểm trùng
    assert "conflicts" not in run_tool(ctx, "propose_update_series", {"series_id": "rp-tkb-0", "duration": 40})


def test_buoi_keo_dai_chiem_cho_cho_de_xuat_sau():
    ctx = Ctx(snap=snapshot())
    assert check_slot(ctx, "2026-11-23", 870, 15) is None  # 14:30–14:45 thứ 2 còn trống (10A13 tới 14:30)
    run_tool(ctx, "propose_update_series", {"series_id": "rp-tkb-0", "duration": 60})
    assert "10A13" in check_slot(ctx, "2026-11-23", 870, 15)
    # dừng chuỗi thì giờ của nó trống ra cho đề xuất sau
    ctx2 = Ctx(snap=snapshot())
    assert "10A13" in check_slot(ctx2, "2026-11-23", 825, 30)
    run_tool(ctx2, "propose_update_series", {"series_id": "rp-tkb-0", "stop": True})
    assert check_slot(ctx2, "2026-11-23", 825, 30) is None


def test_buoi_sua_rieng_khong_bi_tinh_lai():
    edited = Task(
        id="rp-tkb-3:2026-11-25",
        title="10A15",
        label_id="viec",
        duration=45,
        status="scheduled",
        date="2026-11-25",
        start=720,
        repeat_series_id="rp-tkb-3",
        repeat_on="2026-11-25",
    )
    ctx = Ctx(snap=snapshot(tasks=[edited]))
    r = run_tool(ctx, "propose_update_series", {"series_id": "rp-tkb-3", "duration": 50})
    assert r["conflicts"] == ["10A13 13:45–14:30: 11 buổi, từ T4 2/12"]


def test_guard_kiem_lai_va_giu_nguyen_de_xuat():
    ctx = Ctx(snap=snapshot())
    run_tool(ctx, "propose_update_series", {"series_id": "rp-tkb-3", "duration": 50})
    run_tool(ctx, "propose_update_series", {"series_id": "rp-meet", "stop": True})
    kept, notes = guard_ops(snapshot(), ctx.ops)
    assert not notes and [o.model_dump() for o in kept] == [o.model_dump() for o in ctx.ops]
    # chuỗi đã bị xóa (ảnh chụp mới) thì guard bỏ đề xuất
    kept, notes = guard_ops(snapshot(task_series=other()), ctx.ops)
    assert [o.args["series_id"] for o in kept] == ["rp-meet"] and len(notes) == 1


# ------------------------------------------------------------------ nhiều chuỗi một lượt


def test_get_tasks_liet_ke_chuoi_gon():
    r = run_tool(Ctx(snap=snapshot()), "get_tasks", {"series_only": True})
    assert r["count"] == 15 and set(r) == {"count", "series"}
    assert r["series"][0] | {} == {
        "series_id": "rp-tkb-0",
        "title": "10A13",
        "label": "Công việc",
        "weekdays": [0, 2],
        "days": r["series"][0]["days"],
        "duration": 45,
        "first_date": "2026-11-23",
        "until": "2027-02-14",
        "start": "13:45",
    }
    assert len(json.dumps(r, ensure_ascii=False).encode()) < 4_000


def _bulk_round(snap: Snapshot, args_for):
    ctx = Ctx(snap=snap)
    listed = run_tool(ctx, "get_tasks", {"series_only": True})
    calls = [(f"u{i}", args_for(s)) for i, s in enumerate(snap.task_series[:13])]
    results = [(cid, a, run_tool(ctx, "propose_update_series", a)) for cid, a in calls]
    msgs = [
        HumanMessage("Đổi tất cả tiết thành 50 phút"),
        AIMessage("", tool_calls=[call("get_tasks", {"series_only": True}, 0)]),
        ToolMessage(json.dumps(listed, ensure_ascii=False), tool_call_id="c0", name="get_tasks"),
        AIMessage("", tool_calls=[{"name": "propose_update_series", "args": a, "id": cid, "type": "tool_call"} for cid, a, _ in results]),
        *[ToolMessage(json.dumps(r, ensure_ascii=False), tool_call_id=cid, name="propose_update_series") for cid, _, r in results],
    ]
    return ctx, results, msgs


def test_doi_ca_thoi_khoa_bieu_mot_vong_vua_dau_vao():
    snap = snapshot()
    ctx, results, msgs = _bulk_round(snap, lambda s: {"series_id": s.id, "duration": 50})
    assert all(r.get("ok") for *_, r in results) and len(ctx.ops) == 13 <= MAX_OPS
    sent = prompt_messages(snap, msgs, max_input_bytes=MAX_INPUT)
    assert not any('"truncated"' in m.content for m in sent if isinstance(m, ToolMessage))
    used = _BASE_REQUEST_BYTES + sum(_msg_bytes(m) for m in sent)
    margin = MAX_INPUT - used
    print(f"v20 bulk 13 series: used {used} B, margin {margin} B")
    assert margin > 20_000
    production = schema_budget(bound_schemas())
    actual = prompt_messages(snap, msgs, max_input_bytes=MAX_INPUT, extra_bytes=production - _BASE_REQUEST_BYTES)
    assert not any('"truncated"' in m.content for m in actual if isinstance(m, ToolMessage))
    assert MAX_INPUT - production - sum(_msg_bytes(m) for m in actual) > 20_000


def test_ket_qua_moi_de_xuat_nho():
    snap = snapshot()
    _, results, _ = _bulk_round(snap, lambda s: {"series_id": s.id, "duration": 50})
    sizes = [len(json.dumps(r, ensure_ascii=False).encode()) for *_, r in results]
    assert max(sizes) < 900, sizes


# ------------------------------------------------------------------ "Xóa toàn bộ lịch dạy" (mô hình giả theo kịch bản)


async def test_xoa_toan_bo_lich_day_chi_de_xuat_dung_13_chuoi():
    snap = snapshot()
    ids = [s.id for s in teaching()]
    model = ScriptedModel(
        [
            AIMessage("", tool_calls=[call("get_tasks", {"series_only": True}, 1)]),
            AIMessage(
                "", tool_calls=[call("propose_update_series", {"series_id": sid, "stop": True}, 10 + i) for i, sid in enumerate(ids)]
            ),
            AIMessage("Mình đề xuất xóa 13 chuỗi lịch dạy, giữ Chạy bộ và Họp tổ chuyên môn."),
        ]
    )
    g = build_graph(model)
    cfg = {"configurable": {"thread_id": "xoa-tkb"}}
    state = {"messages": [HumanMessage("Xóa toàn bộ lịch dạy")], "snapshot": snap.model_dump(), "ops": [], "steps": 0}
    await g.ainvoke(state, cfg)
    st = await g.aget_state(cfg)
    assert st.next == ("approve",)
    ops = st.values["ops"]
    assert [o["args"]["series_id"] for o in ops] == ids
    assert all(o["type"] == "update_series" and o["args"]["stop"] is True for o in ops)
    assert all(o["preview"].startswith("Xóa chuỗi “") for o in ops)
    assert "13 chuỗi" in final_text(st.values["messages"])
    # mô hình thấy danh sách chuỗi gọn (có nhãn, ngày bắt đầu) để chọn đúng các chuỗi
    listed = json.loads(model.seen[1][-1].content)
    assert listed["count"] == 15 and {s["first_date"] for s in listed["series"][:13]} == {"2026-11-23"}


def test_loi_nhac_v20():
    assert "propose_update_series" in STATIC and "series_only=true" in STATIC and "dừng hay xóa chuỗi" in STATIC
    assert "Chưa chắc chuỗi nào thuộc yêu cầu thì liệt kê và hỏi" in STATIC


# ------------------------------------------------------------------ ô tùy chọn để trống
# live 07/12: skip_dates=[] gửi kèm làm hỏng 17 đề xuất dừng chuỗi


def test_o_tuy_chon_de_trong_khong_phai_yeu_cau():
    ctx = Ctx(snap=snapshot(supports_series_skip=True))
    # dừng chuỗi kèm mọi ô rỗng model hay điền cho đủ lược đồ
    empty = {"skip_dates": [], "title": "", "label_id": "", "from_date": None}
    r = run_tool(ctx, "propose_update_series", {"series_id": "rp-tkb-0", "stop": True} | empty)
    assert r["ok"] and ctx.ops[-1].args["stop"] is True and "skip_dates" not in ctx.ops[-1].args
    # sửa thời lượng kèm tên, nhãn rỗng: chỉ đổi thời lượng
    r = run_tool(ctx, "propose_update_series", {"series_id": "rp-tkb-1", "duration": 50, "title": " ", "label_id": "", "skip_dates": []})
    assert r["ok"] and ctx.ops[-1].args["duration"] == 50 and "title" not in ctx.ops[-1].args and "label_id" not in ctx.ops[-1].args


def test_chuoi_rong_co_nghia_van_giu():
    ctx = Ctx(snap=snapshot())
    # until='' = bỏ ngày kết thúc: vẫn là một thay đổi thật
    r = run_tool(ctx, "propose_update_series", {"series_id": "rp-tkb-0", "until": "", "skip_dates": []})
    assert r["ok"] and ctx.ops[-1].args["until"] == ""
    # tham số bắt buộc để trống vẫn báo đúng ô sai
    assert "series_id" in run_tool(ctx, "propose_update_series", {"series_id": None, "stop": True})["error"]


# ------------------------------------------------------------------ gọi cả nhóm bằng tên chung
# live 07/12: "xóa toàn bộ lịch dạy" trả lời "không có lịch dạy" vì tên chuỗi là mã lớp (10A13...)


def test_goi_ca_nhom_khong_ket_luan_la_khong_co():
    ctx = Ctx(snap=snapshot())
    r = run_tool(ctx, "get_tasks", {"series_only": True, "query": "lịch dạy"})
    assert r["count"] == len(TIMETABLE) + len(other()) and "không chuỗi nào có tên hay nhãn khớp" in r["note"].lower()
    r = run_tool(ctx, "get_tasks", {"query": "lịch dạy"})
    assert "series" not in r and "get_tasks(series_only=true)" in r["note"]
    # khớp tên nhãn thì chỉ trả đúng nhóm, không kèm lời dặn
    r = run_tool(ctx, "get_tasks", {"series_only": True, "query": "Công việc"})
    viec = [x for x in teaching() + other() if x.label_id == "viec"]
    assert r["count"] == len(viec) >= len(TIMETABLE) and "note" not in r
    # khớp tên chuỗi như cũ
    r = run_tool(ctx, "get_tasks", {"series_only": True, "query": "10A13"})
    assert [x["title"] for x in r["series"]] == ["10A13"]
