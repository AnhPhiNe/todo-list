"""v17: thời khóa biểu giáo viên (giờ tiết lẻ 5 phút, ~15 chuỗi) đề xuất trọn trong một lượt, kết quả gọn trong cỡ đầu vào."""

import json

from langchain_core.messages import AIMessage, HumanMessage, ToolMessage

from app.messages import _msg_bytes, prompt_messages
from app.tools import MAX_OPS, Ctx, run_tool

# (tên, các thứ, giờ bắt đầu): thứ 2 = 0. Cùng lớp cùng giờ ở nhiều thứ đã gộp thành một chuỗi.
TIMETABLE = [
    ("Dạy 10A13", [0, 2], "13:45"),
    ("Dạy 11A15", [0], "14:50"),
    ("Dạy 11A15", [4], "13:00"),
    ("Dạy 10A15", [2, 3], "13:00"),
    ("Dạy 10A09", [2, 4], "15:35"),
    ("Dạy 11A14", [2], "16:30"),
    ("Dạy 11A14", [3], "14:50"),
    ("Dạy 11A07", [3, 4], "07:00"),
    ("Dạy 11A05", [3], "08:55"),
    ("Dạy 11A05", [4], "07:45"),
    ("Dạy 11A09", [3], "15:35"),
    ("Dạy 11A09", [4], "13:45"),
    ("Dạy 10A11", [3], "16:30"),
    ("Dạy 10A11", [4], "14:50"),
]
MAX_INPUT = 90_000  # MAX_MODEL_INPUT_BYTES trên Space (80 000 → 90 000 từ v19: thêm lặp tháng, nhắc riêng, ảnh)


def _calls(snap):
    ctx = Ctx(snap=snap)
    results = []
    for i, (title, days, start) in enumerate(TIMETABLE):
        args = {"title": title, "first_date": "2026-11-23", "weekdays": days, "start": start, "duration": 45, "user_specified": True}
        results.append((f"c{i}", args, run_tool(ctx, "propose_add_series", args)))
    return ctx, results


def test_thoi_khoa_bieu_gio_le_5_phut_de_xuat_tron_mot_luot(snap):
    ctx, results = _calls(snap)
    # mọi tiết đều thành đề xuất: giờ lẻ 5 phút hợp lệ, cùng lớp khác giờ là hai chuỗi riêng
    errors = [(a["title"], a["start"], r.get("error")) for _, a, r in results if not r.get("ok")]
    assert not errors
    assert len(ctx.ops) == len(TIMETABLE) <= MAX_OPS


def test_goi_lai_dung_chuoi_do_van_bi_chan(snap):
    ctx = Ctx(snap=snap)
    args = {"title": "Dạy 11A15", "first_date": "2026-11-23", "weekdays": [0], "start": "14:50", "duration": 45}
    assert run_tool(ctx, "propose_add_series", dict(args))["ok"]
    assert "không đề xuất lại" in run_tool(ctx, "propose_add_series", dict(args))["error"]


def test_ket_qua_chuoi_vua_co_dau_vao_khong_bi_rut_gon(snap):
    _, results = _calls(snap)
    ai = AIMessage("", tool_calls=[{"name": "propose_add_series", "args": a, "id": cid} for cid, a, _ in results])
    tools = [ToolMessage(json.dumps(r, ensure_ascii=False), tool_call_id=cid, name="propose_add_series") for cid, _, r in results]
    msgs = prompt_messages(snap, [HumanMessage("Thêm lịch dạy hằng tuần giúp tui"), ai, *tools], max_input_bytes=MAX_INPUT)
    kept = [m for m in msgs if isinstance(m, ToolMessage)]
    assert len(kept) == len(results)
    assert not any('"truncated"' in m.content for m in kept), sum(map(_msg_bytes, msgs))


def test_toi_da_de_xuat_deu_trung_gio_van_khong_bi_rut_gon(snap):
    """Ca xấu nhất: đủ MAX_OPS chuỗi, chuỗi nào cũng trùng một việc ở mọi buổi. Kết quả gom chỗ trùng theo việc nên vẫn vừa."""
    from datetime import date, timedelta

    from app.schemas import Task

    for d in range(120):
        day = (date(2026, 11, 23) + timedelta(days=d)).isoformat()
        for st in (420, 780, 900):
            snap.tasks.append(
                Task(id=f"x{d}-{st}", title=f"Bận {st}", label_id="canhan", duration=120, status="scheduled", date=day, start=st)
            )
    ctx = Ctx(snap=snap)
    results = []
    for i in range(MAX_OPS):
        args = {
            "title": f"Ca {i + 1}",
            "first_date": "2026-11-23",
            "weekdays": [i % 6],
            "start": [420, 480, 780, 840, 900, 960][i % 6],
            "duration": 45,
            "user_specified": True,
        }
        results.append((f"c{i}", args, run_tool(ctx, "propose_add_series", args)))
    assert all(r.get("ok") and r.get("conflicts") for *_, r in results)
    ai = AIMessage("", tool_calls=[{"name": "propose_add_series", "args": a, "id": cid} for cid, a, _ in results])
    tools = [ToolMessage(json.dumps(r, ensure_ascii=False), tool_call_id=cid, name="propose_add_series") for cid, _, r in results]
    msgs = prompt_messages(snap, [HumanMessage("Thêm lịch làm hằng tuần"), ai, *tools], max_input_bytes=MAX_INPUT)
    assert not any('"truncated"' in m.content for m in msgs if isinstance(m, ToolMessage))
