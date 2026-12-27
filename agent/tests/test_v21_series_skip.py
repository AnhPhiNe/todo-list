"""v21: nghỉ mọi buổi của chuỗi lặp trong những ngày người dùng nói (lễ, Tết, tuần nghỉ) bằng skip_dates của propose_update_series."""

import json
from datetime import date, timedelta

from langchain_core.messages import AIMessage, HumanMessage, ToolMessage

from app.graph import build_graph
from app.guard import guard_ops
from app.history import final_text
from app.messages import _BASE_REQUEST_BYTES, _msg_bytes, prompt_messages
from app.prompts import PROMPT_VERSION, STATIC
from app.schemas import Task, TaskSeries
from app.tools import MAX_OPS, Ctx, check_slot, run_tool
from tests.scripted_model import ScriptedModel

from .test_v20_series_update import MAX_INPUT, _bulk_round, call, other, snapshot, teaching

BREAK = "2026-12-21/2027-01-03"  # hai tuần nghỉ cuối năm (T2 21/12 – CN 3/1)


def snap(**over):
    return snapshot(supports_series_skip=True, version="v21", **over)


def skip(ctx: Ctx, series_id: str, dates: list[str], **extra):
    return run_tool(ctx, "propose_update_series", {"series_id": series_id, "skip_dates": dates, **extra})


def occ(series_id: str, title: str, day: str, **over) -> Task:
    base = dict(
        id=f"{series_id}:{day}",
        title=title,
        label_id="viec",
        duration=45,
        status="scheduled",
        date=day,
        start=825,
        repeat_series_id=series_id,
        repeat_on=day,
    )
    return Task(**(base | over))


# ------------------------------------------------------------------ kiểm tra hợp lệ


def test_loi_hop_le_ro_rang():
    ctx = Ctx(snap=snap())
    assert "YYYY-MM-DD/YYYY-MM-DD" in skip(ctx, "rp-tkb-0", ["21/12"])["error"]
    assert "YYYY-MM-DD/YYYY-MM-DD" in skip(ctx, "rp-tkb-0", ["2026-02-30"])["error"]
    assert "ngày cuối trước ngày đầu" in skip(ctx, "rp-tkb-0", ["2027-01-03/2026-12-21"])["error"]
    # skip_dates rỗng là ô để trống, không phải yêu cầu nghỉ: không kèm gì khác thì không có thay đổi nào
    assert "Chưa có thay đổi" in skip(ctx, "rp-tkb-0", [])["error"]
    assert "Tối đa 8" in skip(ctx, "rp-tkb-0", [f"2026-12-{d:02d}" for d in range(1, 10)])["error"]
    assert "120 ngày" in skip(ctx, "rp-tkb-0", ["2026-12-01/2027-04-30"])["error"]
    assert "đã qua" in skip(ctx, "rp-tkb-0", ["2026-11-01/2026-11-21"])["error"]
    # cuối tuần: chuỗi T2, T4 không có buổi nào -> báo rõ, mô hình bỏ qua chuỗi này
    none = skip(ctx, "rp-tkb-0", ["2026-12-26/2026-12-27"])["error"]
    assert "không có buổi nào trong 26/12–27/12" in none and "Thứ 2, Thứ 4" in none and "bỏ qua chuỗi này" in none
    # sau ngày kết thúc của chuỗi
    assert "không có buổi nào" in skip(ctx, "rp-tkb-0", ["2027-02-15/2027-02-21"])["error"]
    # dừng và nghỉ không đi cùng nhau; sửa thật gửi kèm thì báo, phần sửa để lượt sau
    assert "stop" in skip(ctx, "rp-tkb-0", [BREAK], stop=True)["error"]
    both = skip(ctx, "rp-tkb-0", [BREAK], duration=50, title="Lớp 10A13")["error"]
    assert "tên, thời lượng" in both and "lượt sau" in both
    assert "Không có chuỗi" in skip(ctx, "khong-co", [BREAK])["error"]
    assert not ctx.ops


def test_bo_qua_truong_gui_lai_dung_gia_tri_hien_tai():
    ctx = Ctx(snap=snap())
    r = skip(
        ctx,
        "rp-tkb-0",
        [BREAK],
        title=" 10A13 ",
        duration=45,
        label_id="viec",
        until="2027-02-14",
        remind_before=-1,
        from_date="2026-12-21",
    )
    assert r == {"ok": True, "op_id": "op1", "preview": "Nghỉ “10A13” 21/12–3/1 (4 buổi)"}
    a = ctx.ops[0].args
    assert not {"title", "duration", "label_id", "until", "remind_before", "from_date", "stop"} & set(a)
    assert a["skip_dates"] == [BREAK] and a["source_until"] == "2027-02-14" and a["source_weekdays"] == [0, 2]
    assert ctx.ops[0].risk == "medium"
    # chuỗi không ngày kết thúc: until '' là giá trị hiện tại
    assert skip(ctx, "rp-run", [BREAK], until="")["ok"]


def test_app_cu_bi_tu_choi():
    old = Ctx(snap=snapshot())  # có sửa chuỗi (v20) nhưng chưa có nghỉ khoảng ngày
    assert "tải lại Nhịp" in skip(old, "rp-tkb-0", [BREAK])["error"] and not old.ops
    assert run_tool(old, "propose_update_series", {"series_id": "rp-tkb-0", "stop": True})["ok"]  # sửa, dừng vẫn được
    ok = Ctx(snap=snap())
    skip(ok, "rp-tkb-0", [BREAK])
    kept, notes = guard_ops(snapshot(), ok.ops)
    assert not kept and "tải lại Nhịp" in notes[0]


# ------------------------------------------------------------------ xem trước và đếm buổi


def test_xem_truoc_dem_buoi_va_chuan_hoa_khoang():
    ctx = Ctx(snap=snap())
    # 10A15 thứ 4, thứ 5: hai ngày lẻ
    assert skip(ctx, "rp-tkb-3", ["2026-12-24", "2026-12-31"])["preview"] == "Nghỉ “10A15” 24/12, 31/12 (2 buổi)"
    assert ctx.ops[-1].args["skip_dates"] == ["2026-12-24", "2026-12-31"]
    # ngày liền nhau gộp thành một khoảng; chuỗi không ngày kết thúc (Chạy bộ thứ 3, thứ 7)
    assert skip(ctx, "rp-run", ["2027-05-01", "2027-04-30"])["preview"] == "Nghỉ “Chạy bộ” 30/4–1/5 (1 buổi)"
    assert ctx.ops[-1].args["skip_dates"] == ["2027-04-30/2027-05-01"]
    # khoảng bắt đầu trước hôm nay: phần đã qua giữ nguyên
    assert skip(ctx, "rp-tkb-0", ["2026-11-16/2026-11-29"])["preview"] == "Nghỉ “10A13” 22/11–29/11 (2 buổi)"
    assert ctx.ops[-1].args["skip_dates"] == ["2026-11-22/2026-11-29"]
    # Tết vượt quá ngày kết thúc của chuỗi: chỉ đếm buổi chuỗi còn có (T4 10/2)
    assert skip(ctx, "rp-tkb-5", ["2027-02-08/2027-02-21"])["preview"] == "Nghỉ “11A14” 8/2–21/2 (1 buổi)"


def test_buoi_da_sua_rieng_da_xong_da_doi_ra_ngoai():
    tasks = [
        occ("rp-tkb-0", "10A13", "2026-12-21", status="done"),  # đã xong: giữ
        occ("rp-tkb-0", "10A13", "2026-12-23", date="2026-12-18"),  # đã dời ra trước kỳ nghỉ: giữ
        occ("rp-tkb-0", "10A13", "2026-12-28", start=600),  # đổi giờ nhưng vẫn trong kỳ nghỉ: nghỉ
    ]
    ctx = Ctx(snap=snap(tasks=tasks))
    assert skip(ctx, "rp-tkb-0", [BREAK])["preview"] == "Nghỉ “10A13” 21/12–3/1 (2 buổi)"
    # cả bốn buổi đều đã được xử lý riêng (xong, dời ra ngoài) thì không còn gì để nghỉ
    gone = [occ("rp-tkb-0", "10A13", d, status="done") for d in ("2026-12-21", "2026-12-23", "2026-12-28", "2026-12-30")]
    assert "không có buổi nào" in skip(Ctx(snap=snap(tasks=gone)), "rp-tkb-0", [BREAK])["error"]


def test_chuoi_cach_tuan_va_hang_thang():
    extra = [
        TaskSeries(
            id="rp-2w",
            title="Họp phụ huynh",
            label_id="viec",
            first_date="2026-11-24",
            cadence="weekly",
            weekdays=[1],
            interval=2,
            start=1140,
            duration=60,
        ),
        TaskSeries(
            id="rp-month",
            title="Đóng học phí",
            label_id="canhan",
            first_date="2026-12-15",
            cadence="weekly",
            weekdays=[1],
            month_day=15,
            start=1200,
            duration=15,
        ),
    ]
    ctx = Ctx(snap=snap(task_series=teaching() + other() + extra))
    # cách tuần: 24/11, 8/12, 22/12, 5/1… -> chỉ 22/12 trong 14/12–27/12; tuần nghỉ 28/12–3/1 không có buổi
    assert skip(ctx, "rp-2w", ["2026-12-14/2026-12-27"])["preview"] == "Nghỉ “Họp phụ huynh” 14/12–27/12 (1 buổi)"
    assert "không có buổi nào" in skip(Ctx(snap=ctx.snap), "rp-2w", ["2026-12-28/2027-01-03"])["error"]
    # hằng tháng ngày 15
    assert skip(ctx, "rp-month", ["2027-01-01/2027-01-31"])["preview"] == "Nghỉ “Đóng học phí” 1/1–31/1 (1 buổi)"
    assert ctx.ops[-1].args["source_month_day"] == 15
    assert "không có buổi nào" in skip(Ctx(snap=ctx.snap), "rp-month", ["2027-01-16/2027-02-14"])["error"]


def test_tran_ngay_bo_qua_cua_chuoi():
    full = TaskSeries(
        id="rp-day",
        title="Uống thuốc",
        label_id="canhan",
        first_date="2025-01-01",
        cadence="daily",
        skipped=[(date(2025, 1, 1) + timedelta(days=i)).isoformat() for i in range(500)],
        start=420,
        duration=5,
    )
    r = skip(Ctx(snap=snap(task_series=[full])), "rp-day", ["2026-12-01/2026-12-20"])
    assert "quá nhiều buổi" in r["error"]


# ------------------------------------------------------------------ chỗ trống cho đề xuất sau, một đề xuất mỗi chuỗi


def test_nghi_giai_phong_cho_cho_de_xuat_sau():
    edited = occ("rp-tkb-0", "10A13", "2026-12-28", start=600)
    ctx = Ctx(snap=snap(tasks=[edited]))
    assert "10A13" in check_slot(ctx, "2026-12-21", 825, 30)
    assert "10A13" in check_slot(ctx, "2026-12-28", 600, 30)
    assert ctx.task("rp-tkb-0:2026-12-21")
    skip(ctx, "rp-tkb-0", [BREAK])
    assert check_slot(ctx, "2026-12-21", 825, 30) is None
    assert check_slot(ctx, "2026-12-28", 600, 30) is None  # buổi đã sửa riêng trong kỳ nghỉ cũng nhường chỗ
    assert ctx.task("rp-tkb-0:2026-12-21") is None
    # ngoài kỳ nghỉ chuỗi vẫn chiếm chỗ
    assert "10A13" in check_slot(ctx, "2027-01-04", 825, 30)


def test_moi_chuoi_mot_de_xuat_trong_luot():
    ctx = Ctx(snap=snap())
    assert skip(ctx, "rp-tkb-0", [BREAK])["ok"]
    # nghỉ thêm một ngày: gộp vào đề xuất nghỉ đang có
    assert skip(ctx, "rp-tkb-0", ["2027-01-04"])["replaced"] == ["op1"] and len(ctx.ops) == 1
    assert ctx.ops[0].args["skip_dates"] == [f"{BREAK.partition('/')[0]}/2027-01-04"]
    assert "chỉ một đề xuất" in run_tool(ctx, "propose_update_series", {"series_id": "rp-tkb-0", "stop": True})["error"]
    other_ctx = Ctx(snap=snap())
    run_tool(other_ctx, "propose_update_series", {"series_id": "rp-tkb-0", "duration": 50})
    assert "chỉ một đề xuất" in skip(other_ctx, "rp-tkb-0", [BREAK])["error"]


def test_guard_kiem_lai_va_giu_nguyen_de_xuat():
    ctx = Ctx(snap=snap())
    skip(ctx, "rp-tkb-0", [BREAK])
    skip(ctx, "rp-tkb-3", ["2026-12-24", "2026-12-31"])
    kept, notes = guard_ops(snap(), ctx.ops)
    assert not notes and [o.model_dump() for o in kept] == [o.model_dump() for o in ctx.ops]
    # buổi đã xong hết trong ảnh chụp mới: guard bỏ đề xuất không còn buổi nào
    done = [occ("rp-tkb-3", "10A15", d, status="done", start=780) for d in ("2026-12-24", "2026-12-31")]
    kept, notes = guard_ops(snap(tasks=done), ctx.ops)
    assert [o.args["series_id"] for o in kept] == ["rp-tkb-0"] and len(notes) == 1


# ------------------------------------------------------------------ cả thời khóa biểu một vòng


def test_nghi_ca_thoi_khoa_bieu_mot_vong_vua_dau_vao():
    s = snap()
    ctx, results, msgs = _bulk_round(s, lambda x: {"series_id": x.id, "skip_dates": [BREAK]})
    assert all(r.get("ok") for *_, r in results) and len(ctx.ops) == 13 <= MAX_OPS
    sent = prompt_messages(s, msgs, max_input_bytes=MAX_INPUT)
    assert not any('"truncated"' in m.content for m in sent if isinstance(m, ToolMessage))
    used = _BASE_REQUEST_BYTES + sum(_msg_bytes(m) for m in sent)
    margin = MAX_INPUT - used
    print(f"v21 bulk skip 13 series: used {used} B, margin {margin} B")
    assert margin > 20_000
    assert max(len(json.dumps(r, ensure_ascii=False).encode()) for *_, r in results) < 300


async def test_lich_day_nghi_tet_de_xuat_dung_cac_chuoi_co_buoi():
    """“Lịch dạy nghỉ Tết từ 9/2 đến 22/2”: chuỗi chỉ có thứ 2 (11A15) không còn buổi nào trước khi kết thúc 14/2 nên bị bỏ qua."""
    s = snap()
    ids = [x.id for x in teaching()]
    model = ScriptedModel(
        [
            AIMessage("", tool_calls=[call("get_tasks", {"series_only": True}, 1)]),
            AIMessage(
                "",
                tool_calls=[
                    call("propose_update_series", {"series_id": sid, "skip_dates": ["2027-02-09/2027-02-22"]}, 10 + i)
                    for i, sid in enumerate(ids)
                ],
            ),
            AIMessage("Mình đề xuất nghỉ 12 chuỗi lịch dạy từ 9/2 đến 22/2; 11A15 thứ 2 không có buổi nào trong kỳ nghỉ."),
        ]
    )
    g = build_graph(model)
    cfg = {"configurable": {"thread_id": "nghi-tet"}}
    state = {"messages": [HumanMessage("Lịch dạy nghỉ Tết từ 9/2 đến 22/2")], "snapshot": s.model_dump(), "ops": [], "steps": 0}
    await g.ainvoke(state, cfg)
    st = await g.aget_state(cfg)
    assert st.next == ("approve",)
    ops = st.values["ops"]
    assert [o["args"]["series_id"] for o in ops] == [i for i in ids if i != "rp-tkb-1"]
    assert all(o["type"] == "update_series" and o["args"]["skip_dates"] == ["2027-02-09/2027-02-22"] for o in ops)
    assert all(o["preview"].startswith("Nghỉ “") and o["preview"].endswith("buổi)") for o in ops)
    assert ops[0]["preview"] == "Nghỉ “10A13” 9/2–22/2 (1 buổi)"
    assert "12 chuỗi" in final_text(st.values["messages"])
    errors = [json.loads(m.content) for m in model.seen[2] if isinstance(m, ToolMessage) and "error" in m.content]
    assert len(errors) == 1 and "“11A15”" in errors[0]["error"] and "bỏ qua chuỗi này" in errors[0]["error"]


def test_loi_nhac_v21():
    assert PROMPT_VERSION == "v42"
    assert "skip_dates" in STATIC and "hỏi ngày, không tự suy" in STATIC
