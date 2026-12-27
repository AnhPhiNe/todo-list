"""v42: Trợ lý không tự xếp trùng giờ.

Ca đầu lấy từ lượt thật rạng sáng 27/12/2026 (hai việc liền nhau, chỉ nói giờ bắt đầu); tên việc đã thay."""

import json
import re

import pytest
from langchain_core.messages import AIMessage, ToolMessage

from app.guard import guard_ops
from app.main import _TurnStream
from app.prompts import STATIC
from app.schemas import PendingBlock, Snapshot, TaskSeries
from app.tools import Ctx, run_tool
from tests.scripted_model import ScriptedModel
from tests.test_v39_turn import go, step

ADD, SERIES, PLACE = "propose_add_task", "propose_add_series", "propose_schedule"
DAY = "2026-12-28"


@pytest.fixture
def empty() -> Snapshot:
    return Snapshot(version="x", today="2026-12-27", now_minutes=47, supports_series=True, supports_new_label=True)


def add(title, start, **kw):
    return ADD, {"title": title, "date": DAY, "start": start, "user_specified": True} | kw


def call(snap, *calls, **ctx):
    cx = Ctx(snap=snap, **ctx)
    out = [run_tool(cx, name, dict(args)) for name, args in calls]
    kept, notes = guard_ops(snap, cx.ops, cx.withdrawn_ids)
    return out, kept, notes


def spans(ops):
    return {o.args["title"]: (o.args["start"], o.args["start"] + o.args["duration"]) for o in ops}


# ---------------------------------------------------------------- độ dài ước lượng không lấn sang việc kế tiếp

REAL = [
    add("Làm báo cáo nhóm", "14:00", estimate=120),
    add("Dựng video giới thiệu", "15:00", estimate=120),
    add("Đón em", "09:00", estimate=30),
    add("Chữa đề đọc hiểu", "10:00", end="11:30"),
]


@pytest.mark.parametrize("order", [REAL, REAL[::-1]], ids=["thu-tu-noi", "thu-tu-nguoc"])
def test_luot_that_27_12_khong_con_trung(empty, order):
    out, kept, notes = call(empty, *order)
    assert all(r["ok"] for r in out) and not notes and len(kept) == 4
    assert not any(o.args.get("conflicts") for o in kept)
    got = spans(kept)
    assert got["Làm báo cáo nhóm"] == (840, 900) and got["Dựng video giới thiệu"] == (900, 1020)
    first = next(o for o in kept if o.args["start"] == 840)
    assert "(60 phút)" in first.preview and "14:00–15:00" in first.preview  # thẻ và câu trả lời cùng một giờ


def test_mo_hinh_duoc_bao_gio_moi_cua_viec_truoc(empty):
    out, _, _ = call(empty, REAL[0], REAL[1])
    assert "14:00–15:00" in out[1]["shortened_drafts"][0]["preview"] and out[1]["estimate_note"]


def test_do_dai_nguoi_dung_noi_thi_giu_nguyen_va_gan_co(empty):
    _, kept, _ = call(empty, add("A", "14:00", duration=120), add("B", "15:00", estimate=60))
    assert spans(kept)["A"] == (840, 960) and kept[1].args["conflicts"][0]["title"] == "A"


def test_uoc_luong_cung_ne_viec_co_san(snap):
    # t27 mẫu có giờ thật trong lịch: việc mới ngay trước nó dừng ở giờ bắt đầu của nó
    t = next(t for t in snap.tasks if t.id == "t27")
    args = {"title": "Dọn bàn", "date": t.date, "start": t.start - 30, "estimate": 90, "user_specified": True}
    (r,), kept, _ = call(snap, (ADD, args))
    assert r["ok"] and kept[0].args["duration"] <= 30


def test_gio_bat_dau_nam_trong_viec_khac_hay_con_qua_it_cho_thi_van_la_trung_that(empty):
    _, kept, _ = call(empty, add("A", "14:00", duration=60), add("B", "14:30", estimate=60))
    assert kept[1].args["duration"] == 60 and kept[1].args["conflicts"]
    _, kept, _ = call(empty, add("A", "14:00", estimate=60), add("B", "14:10", estimate=60))
    assert spans(kept)["A"] == (840, 900) and kept[1].args["conflicts"]


def test_xep_viec_co_san_vao_gio_nguoi_dung_noi_cung_rut_ngan_nhap_truoc(snap):
    calls = [(ADD, {"title": "Dọn bàn", "date": "2026-11-25", "start": "08:00", "estimate": 120, "user_specified": True})]
    calls.append((PLACE, {"task_id": "t4", "date": "2026-11-25", "start": "09:00", "user_specified": True}))
    out, kept, _ = call(snap, *calls)
    assert out[1]["ok"] and kept[0].args["duration"] == 60 and not kept[1].args.get("conflicts")


def test_loi_goi_hong_thi_khong_rut_ngan_nhap_truoc(empty):
    cx = Ctx(snap=empty)
    run_tool(cx, *add("A", "23:00", estimate=60))
    assert "error" in run_tool(cx, *add("B", "23:30", duration=90))  # qua nửa đêm
    assert cx.ops[0].args["duration"] == 60


# ---------------------------------------------------------------- Trợ lý tự chọn giờ


def test_tu_chon_gio_trung_thi_loi_kem_gio_trong(empty):
    out, kept, _ = call(empty, add("A", "09:00", duration=120), add("B", "09:30", estimate=60, user_specified=False))
    assert out[1]["error_code"] == "TIME_CONFLICT" and "11:00" in out[1]["error"] and len(kept) == 1


def test_lich_kin_thi_noi_ro_khong_con_cho(empty):
    out, _, _ = call(empty, add("A", "08:00", duration=360), add("B", "09:00", estimate=60, user_specified=False, task_period="sang"))
    assert "Không còn giờ trống" in out[1]["error"]


RUN = TaskSeries(id="s1", title="Chạy bộ", label_id="canhan", duration=60, start=1080, cadence="daily", first_date="2026-12-01")
GYM = {"title": "Gym", "weekdays": [0, 2], "start": "18:00", "estimate": 60}


def test_chuoi_tu_chon_gio_trung_thi_loi_kem_gio_trong_o_moi_buoi(empty):
    empty.task_series = [RUN]
    (r,), kept, _ = call(empty, (SERIES, GYM))
    assert r["error_code"] == "TIME_CONFLICT" and not kept and r["free_starts"]
    for start in r["free_starts"]:
        (ok,), kept, _ = call(empty, (SERIES, GYM | {"start": start}))
        assert ok["ok"] and len(kept) == 1 and "conflicts" not in kept[0].args


def test_chuoi_khong_co_gio_chung_thi_de_nguoi_dung_quyet(empty):
    empty.task_series = [RUN.model_copy(update={"start": 0, "duration": 1439})]
    (r,), _, _ = call(empty, (SERIES, GYM))
    assert r["free_starts"] == [] and "hỏi người dùng" in r["error"]


def test_chuoi_nguoi_dung_noi_gio_thi_giu_gio_va_gan_co(empty):
    empty.task_series = [RUN]
    (r,), kept, _ = call(empty, (SERIES, GYM | {"user_specified": True}))
    assert r["ok"] and kept[0].args["start"] == 1080 and kept[0].args["conflicts"]


def test_chuoi_uoc_luong_do_dai_thi_dung_truoc_viec_ke_tiep(empty):
    empty.task_series = [RUN]
    (r,), kept, _ = call(empty, (SERIES, GYM | {"start": "17:15", "estimate": 90, "user_specified": True}))
    assert "45 phút" in r["estimate_note"] and kept[0].args["duration"] == 45 and "conflicts" not in kept[0].args


def test_gio_nguoi_dung_noi_dung_ban_nhap_tu_chon_thi_bao_doi_ban_nhap(empty):
    mine, said = add("A", "14:00", estimate=60, user_specified=False), add("B", "14:00", duration=60)
    out, _, _ = call(empty, mine, said)
    assert out[1]["own_drafts_in_the_way"] == [out[0]["op_id"]]
    out, _, _ = call(empty, mine, (SERIES, GYM | {"weekdays": [0], "start": "14:30", "user_specified": True}))
    assert out[1]["own_drafts_in_the_way"] == [out[0]["op_id"]]
    # hai giờ đều do người dùng nói thì để họ quyết
    out, _, _ = call(empty, add("A", "14:00", duration=60), said)
    assert out[1]["conflicts"] and "own_drafts_in_the_way" not in out[1]


# ---------------------------------------------------------------- thẻ cũ chưa duyệt


def pending(snap, title="Gym", start=675, **kw):
    snap.pending_busy = [PendingBlock(key="12.op1", title=title, date=DAY, start=start, duration=60, **kw)]
    return snap


def test_tim_gio_ne_the_cu_chua_duyet(empty):
    find = ("find_free_slots", {"date": DAY, "duration": 60, "earliest": "11:15"})
    (before,), _, _ = call(empty, find)
    (after,), _, _ = call(pending(empty), find)
    assert before["spaced_starts"][0] == "11:15" and "11:15" not in after["spaced_starts"]
    (r,), _, _ = call(empty, add("Nấu ăn", "11:15", estimate=60, user_specified=False))
    assert "chưa duyệt" in r["error"] and "12.op1" in r["error"]


def test_nguoi_dung_noi_gio_hay_de_xuat_lai_hay_da_rut_thi_the_cu_khong_can(empty):
    pending(empty)
    for args, ctx in (
        (add("Nấu ăn", "11:15", estimate=60), {}),
        (add("gym", "11:30", estimate=60, user_specified=False), {}),
        (add("Nấu ăn", "11:15", estimate=60, user_specified=False), {"withdrawn_ids": ["12.op1"]}),
    ):
        (r,), kept, notes = call(empty, args, **ctx)
        assert r["ok"] and len(kept) == 1 and not notes and "conflicts" not in kept[0].args


def test_xep_lai_ca_nhom_thi_cho_cu_cua_nhom_khong_giu(snap):
    snap.pending_busy = [
        PendingBlock(key=f"3.op{i}", title=t, task_id=t, date="2026-11-25", start=s, duration=30)
        for i, (t, s) in enumerate((("t4", 480), ("t6", 510)))
    ]
    plan = {"task_ids": ["t4", "t6"], "date_from": "2026-11-25", "date_to": "2026-11-25"}
    (r,), kept, notes = call(snap, ("propose_week_plan", plan))
    assert len(r["placed"]) == len(kept) == 2 and not notes


def test_ban_nhap_xem_truoc_cung_biet_muc_the_cu_da_rut(empty):
    pending(empty)
    cx = Ctx(snap=empty, withdrawn_ids=["12.op1"])
    run_tool(cx, *add("Nấu ăn", "11:15", estimate=60, user_specified=False))
    stream = _TurnStream(0.0, empty.model_dump())
    assert list(stream._draft([o.model_dump() for o in cx.ops], cx.withdrawn_ids))


async def test_ma_the_cu_gui_nham_o_draft_ids_van_rut_duoc(empty):
    """Lượt thật 27/12: mô hình gửi 12.op1 vào draft_ids, công cụ báo lỗi và tốn thêm một vòng."""
    history = [{"role": "user", "content": "mai 9h đón em"}]
    note = "[Kết quả: người dùng chưa duyệt các đề xuất của lượt này: 12.op1: Thêm X]"
    history.append({"role": "assistant", "content": f"Mình đề xuất.\n\n{note}"})
    model = ScriptedModel([step(("withdraw_pending", {"draft_ids": ["12.op1"]})), AIMessage("Mình đã rút lại.")])
    values, _ = await go(empty, model, history=history)
    result = json.loads(next(m for m in values["messages"] if isinstance(m, ToolMessage)).content)
    assert result["ok"] and values["withdrawn_ids"] == ["12.op1"]


def test_doc_dung_du_lieu_app_gui_va_app_cu_khong_gui(empty):
    raw = empty.model_dump(by_alias=True) | {
        "pendingBusy": [{"key": "12.op2", "title": "Dọn bàn", "taskId": "a", "date": DAY, "start": 540, "duration": 45}]
    }
    assert Snapshot.model_validate(raw).pending_busy[0].task_id == "a"
    del raw["pendingBusy"]
    assert Snapshot.model_validate(raw).pending_busy == []


def test_vi_du_trong_loi_nhac_khai_gio_nguoi_dung_noi():
    """Ví dụ có start mà thiếu user_specified thì dạy mô hình khai sai: giờ người dùng nói sẽ bị từ chối khi trùng."""
    examples = [c for c in re.findall(r"propose_(?:schedule|add_series|add_task)\(([^()]*)\)", STATIC) if "start=" in c]
    assert len(examples) >= 2 and all("user_specified=true" in c for c in examples)
