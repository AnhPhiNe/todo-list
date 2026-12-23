"""v39: mọi thay đổi trên cùng một việc nằm trong MỘT đề xuất, và không đề xuất nào duyệt xong mà không đổi gì."""

from itertools import permutations

import pytest

from app.guard import guard_ops
from app.schemas import Memory, Op, Rule, TaskSeries
from app.tools import Ctx, run_tool

TODAY = "2026-11-22"
MOVE = ("propose_schedule", {"task_id": "t30", "date": "2026-11-27", "start": "10:00", "user_specified": True})


def upd(task_id="t30", **args):
    return "propose_update_task", {"task_id": task_id, **args}


def run(snap, *calls):
    cx = Ctx(snap=snap)
    out = [run_tool(cx, name, dict(args)) for name, args in calls]
    return cx, out


# ------------------------------------------------------------------ dời kèm sửa


@pytest.mark.parametrize(
    "extra", [{"end": "11:30"}, {"duration": 90}, {"end": "11:30", "duration": 90}], ids=["gio-ket-thuc", "so-phut", "ca-hai"]
)
def test_doi_kem_do_dai(snap, extra):
    cx, (r,) = run(snap, (MOVE[0], MOVE[1] | extra))
    assert r["ok"] and len(cx.ops) == 1
    a = cx.ops[0].args
    # duration là độ dài lúc Trợ lý đọc (app dùng để nhận ra việc đã đổi), set_duration là độ dài mới
    assert (a["date"], a["start"], a["duration"], a["set_duration"]) == ("2026-11-27", 600, 60, 90)
    assert "10:00–11:30 (90 phút)" in r["preview"]
    kept, notes = guard_ops(snap, cx.ops)
    assert not notes and kept[0].args["set_duration"] == 90


@pytest.mark.parametrize("extra", [{"end": "09:30"}, {"end": "11:30", "duration": 60}, {"end": "10:02"}])
def test_gio_ket_thuc_sai_thi_bao_loi(snap, extra):
    cx, (r,) = run(snap, (MOVE[0], MOVE[1] | extra))
    assert "error" in r and not cx.ops


def test_do_dai_nhu_cu_thi_khong_tinh_la_doi(snap):
    cx, _ = run(snap, (MOVE[0], MOVE[1] | {"duration": 60}))
    assert "set_duration" not in cx.ops[0].args


CALLS = [MOVE, upd(due="2026-11-28", duration=90), upd(label_id="viec", urgent=True), upd(title="Đề 4 bản đầy đủ", remind_before=30)]


@pytest.mark.parametrize("order", list(permutations(range(4))), ids=lambda o: "".join(map(str, o)))
def test_moi_thu_tu_goi_deu_ra_mot_de_xuat_du_phan(snap, order):
    cx, out = run(snap, *(CALLS[i] for i in order))
    assert all(r.get("ok") for r in out), out
    (op,) = cx.ops
    assert op.type == "move" and (op.args["date"], op.args["start"], op.args["set_duration"]) == ("2026-11-27", 600, 90)
    assert op.args["edits"] == {"due": "2026-11-28", "label_id": "viec", "urgent": True, "title": "Đề 4 bản đầy đủ", "remind_before": 30}
    # app so lại đúng các trường sắp ghi đè; tên nhận dạng vẫn là tên cũ
    assert op.args["title"] == "Đề 4" and set(op.args["original"]) == {*op.args["edits"], "due_time"}
    for text in ("hạn Thứ 7 28/11", "nhãn Công việc", "đánh dấu gấp", "Đề 4 bản đầy đủ", "10:00–11:30"):
        assert text in op.preview
    # phần sửa đứng trước " sang ": app thay phần sau khi người dùng sửa giờ trên thẻ
    assert op.preview.rindex(" sang ") > op.preview.index("nhãn Công việc")
    kept, notes = guard_ops(snap, cx.ops)
    assert not notes and kept[0].args["edits"] == op.args["edits"]


def test_viec_chua_co_gio_cung_gop(snap):
    cx, out = run(
        snap, upd("t4", due="2026-11-25", duration=45), ("propose_schedule", {"task_id": "t4", "date": "2026-11-24", "start": "09:00"})
    )
    assert out[1]["replaced"] == [out[0]["op_id"]] and [o.type for o in cx.ops] == ["schedule"]
    assert cx.ops[0].args["set_duration"] == 45 and cx.ops[0].args["edits"] == {"due": "2026-11-25"}


def test_trung_gio_va_tai_ngay_tinh_theo_do_dai_moi(snap):
    # t23 bận 14:00–15:30 thứ 5: Đề 4 lúc 13:00 dài 60 phút thì lọt, 90 phút thì trùng
    at13 = {"task_id": "t30", "date": "2026-11-26", "start": "13:00"}
    cx, (r,) = run(snap, ("propose_schedule", at13))
    assert r["ok"] and "conflicts" not in r
    cx, (r,) = run(snap, ("propose_schedule", at13 | {"duration": 90}))
    assert r["error_code"] == "TIME_CONFLICT" and not cx.ops
    cx, (r,) = run(snap, ("propose_schedule", at13 | {"duration": 90, "user_specified": True}))
    assert r["conflicts"][0]["title"] == "Thuyết trình môn Marketing"
    assert guard_ops(snap, cx.ops)[0][0].args["conflicts"]
    # đề xuất sau trong cùng lượt thấy độ dài mới của đề xuất trước
    cx, out = run(
        snap, (MOVE[0], MOVE[1] | {"end": "12:00"}), ("propose_schedule", {"task_id": "t6", "date": "2026-11-27", "start": "11:30"})
    )
    assert out[1]["error_code"] == "TIME_CONFLICT" and "Đề 4" in out[1]["error"]


def test_keo_dai_sau_khi_da_chon_gio_thi_kiem_lai_va_giu_ban_cu_neu_vuong(snap):
    cx, out = run(snap, ("propose_schedule", {"task_id": "t30", "date": "2026-11-26", "start": "13:00"}), upd(duration=90))
    assert out[1]["error_code"] == "TIME_CONFLICT" and out[0]["op_id"] in out[1]["error"] and "CHƯA" in out[1]["error"]
    assert [o.id for o in cx.ops] == [out[0]["op_id"]] and "set_duration" not in cx.ops[0].args


def test_han_moi_quyet_dinh_co_sau_han(snap):
    # t3 hạn 26/11: xếp 27/11 là sau hạn, trừ khi hạn cũng được dời
    place = ("propose_schedule", {"task_id": "t3", "date": "2026-11-27", "start": "09:00", "user_specified": True})
    _, (r,) = run(snap, place)
    assert r["after_due"] == "2026-11-26"
    for calls in ([upd("t3", due="2026-11-28"), place], [place, upd("t3", due="2026-11-28")], [place, upd("t3", due="")]):
        cx, out = run(snap, *calls)
        assert "after_due" not in out[-1] and "after_due" not in guard_ops(snap, cx.ops)[0][0].args
    cx, out = run(snap, place, upd("t3", due="2026-11-25"))
    assert out[-1]["after_due"] == "2026-11-25" and guard_ops(snap, cx.ops)[0][0].args["after_due"] == "2026-11-25"


def test_luat_theo_nhan_xet_nhan_moi(snap):
    rule = Rule.model_validate({"type": "no_before", "start": 660})
    snap.memories.append(Memory(id="m1", text="Việc công ty không trước 11h", kind="rule", rule=rule, label_id="viec"))
    cx, out = run(snap, MOVE, upd(label_id="viec"))
    assert "breaks_rule" not in out[0] and out[1]["breaks_rule"] == "Việc công ty không trước 11h"
    assert guard_ops(snap, cx.ops)[0][0].args["breaks_rule"]


def test_dung_gio_cu_ma_doi_do_dai_la_sua_viec(snap):
    same = {"task_id": "t30", "date": "2026-11-24", "start": "19:00"}
    cx, (r,) = run(snap, ("propose_schedule", same | {"end": "20:30"}))
    assert r["ok"] and cx.ops[0].type == "update_task" and cx.ops[0].args["duration"] == 90
    assert not guard_ops(snap, cx.ops)[1]


def test_doi_y_ve_do_dai_cu(snap):
    cx, out = run(snap, (MOVE[0], MOVE[1] | {"duration": 90}), upd(duration=60))
    assert out[1]["ok"] and "set_duration" not in cx.ops[0].args and cx.ops[0].args["start"] == 600


def test_buoi_lap_doi_rieng_kem_do_dai(snap):
    snap.task_series.append(
        TaskSeries(id="y", title="Yoga", label_id="sk", duration=60, start=1080, first_date="2026-11-02", cadence="weekly", weekdays=[2])
    )
    cx, (r,) = run(snap, ("propose_schedule", {"task_id": "y:2026-11-25", "date": "2026-11-27", "start": "18:00", "end": "19:30"}))
    a = cx.ops[0].args
    assert r["ok"] and (a["source_series_id"], a["source_date"], a["set_duration"]) == ("y", "2026-11-25", 90)
    assert not guard_ops(snap, cx.ops)[1]


# ------------------------------------------------------------------ thay đổi trái nhau, app cũ


@pytest.mark.parametrize("later", [{"status": "later"}, {"clear_time": True}, {"discard": "task"}])
def test_trai_nhau_thi_noi_ro_phan_chua_lam(snap, later):
    for calls in ([MOVE, upd(**later)], [upd(**later), MOVE]):
        cx, out = run(snap, *calls)
        assert out[1]["error_code"] == "DUPLICATE" and "CHƯA được tạo" in out[1]["error"] and out[0]["op_id"] in out[1]["error"]
        assert [o.id for o in cx.ops] == [out[0]["op_id"]]


def test_bo_gio_kem_sua_han(snap):
    cx, (r,) = run(snap, upd(clear_time=True, due="2026-11-27"))
    assert r["ok"] and "giữ ngày" in r["preview"] and "hạn" in r["preview"] and not guard_ops(snap, cx.ops)[1]


def test_app_cu_khong_nhan_phan_sua_kem(snap):
    snap.supports_place_edits = False
    cx, out = run(snap, (MOVE[0], MOVE[1] | {"duration": 90}), MOVE, upd(due="2026-11-28"))
    assert "CHƯA làm" in out[0]["error"] and out[1]["ok"] and "CHƯA làm" in out[2]["error"]
    assert "edits" not in cx.ops[0].args and "set_duration" not in cx.ops[0].args
    assert "error" in run(snap, upd(clear_time=True, due="2026-11-27"))[1][0]


def test_guard_khong_tin_phan_sua_la(snap):
    cx, _ = run(snap, MOVE)
    for bad in ({"edits": {"status": "later"}}, {"edits": {"label_id": "khong-co"}}, {"set_duration": 2}, {"set_duration": True}):
        op = cx.ops[0].model_copy(update={"args": cx.ops[0].args | bad})
        kept, notes = guard_ops(snap, [op])
        assert not kept and notes


def test_app_cu_chi_xoa_mot_viec_va_noi_ro_viec_chua_xoa(snap):
    snap.supports_multi_discard = False
    cx, out = run(snap, upd("t5", discard="task"), upd("t6", discard="task"))
    assert out[1]["error_code"] == "DUPLICATE" and "“Đặt lịch khám răng” CHƯA được xóa" in out[1]["error"] and not out[1]["retryable"]
    assert len(cx.ops) == 1


# ------------------------------------------------------------------ xóa nhiều việc


def test_xoa_nhieu_viec_lan_voi_thao_tac_khac(snap):
    add = ("propose_add_task", {"title": "Mua sữa", "duration": 30})
    cx, out = run(snap, upd("t5", discard="task"), MOVE, upd("t6", discard="task"), add, upd("t120", discard="task"))
    assert all(r.get("ok") for r in out), out
    assert [o.args.get("task_id") for o in cx.ops if o.args.get("discard")] == ["t5", "t6", "t120"]
    kept, notes = guard_ops(snap, cx.ops)
    assert not notes and len(kept) == 5


def test_xoa_mot_ten_khong_co_van_xoa_duoc_viec_kia(snap):
    cx, out = run(snap, upd("khong-co", discard="task"), upd("t6", discard="task"))
    assert out[0]["error_code"] == "NOT_FOUND" and out[1]["ok"] and len(cx.ops) == 1


def test_xoa_hai_lan_cung_viec_chi_mot_de_xuat(snap):
    cx, out = run(snap, upd("t5", discard="task"), upd("t5", discard="task"))
    assert len(cx.ops) == 1 and not guard_ops(snap, cx.ops)[1]


def test_xoa_nhieu_buoi_lap_va_viec_thuong(snap):
    snap.task_series.append(
        TaskSeries(id="y", title="Yoga", label_id="sk", duration=60, start=1080, first_date="2026-11-02", cadence="weekly", weekdays=[2])
    )
    calls = [upd("y:2026-11-25", discard="occurrence"), upd("y:2026-12-02", discard="occurrence"), upd("t5", discard="task")]
    cx, out = run(snap, *calls)
    assert all(r.get("ok") for r in out), out
    assert [o.args.get("source_date") for o in cx.ops] == ["2026-11-25", "2026-12-02", None] and not guard_ops(snap, cx.ops)[1]
    # xóa buổi lặp như một việc thường thì bị từ chối: phải nói rõ là một buổi
    assert "error" in run(snap, upd("y:2026-11-25", discard="task"))[1][0]


def test_xoa_viec_thi_gio_cua_no_trong(snap):
    at = {"task_id": "t30", "date": "2026-11-26", "start": "14:00"}  # đúng giờ buổi thuyết trình
    assert run(snap, ("propose_schedule", at))[1][0]["error_code"] == "TIME_CONFLICT"
    cx, out = run(snap, upd("t23", discard="task"), ("propose_schedule", at))
    assert out[1]["ok"] and "conflicts" not in out[1] and not guard_ops(snap, cx.ops)[1]


def test_xoa_viec_cu_roi_them_viec_cung_ten(snap):
    add = ("propose_add_task", {"title": "Đi chợ", "duration": 30, "date": "2026-11-24", "start": "09:00"})
    assert "error" in run(snap, add)[1][0]
    cx, out = run(snap, upd("t27", discard="task"), add)
    assert out[1]["ok"] and not guard_ops(snap, cx.ops)[1]


# ------------------------------------------------------------------ kế hoạch tuần


def test_ke_hoach_tuan_chon_gio_theo_viec_sau_khi_sua(snap):
    plan = ("propose_week_plan", {"date_from": "2026-11-26", "date_to": "2026-11-26", "task_ids": ["t30"], "period": "chieu"})
    cx, out = run(snap, upd(duration=120, due="2026-11-28"), plan)
    (op,) = cx.ops
    assert out[1]["replaced"] == [out[0]["op_id"]] and op.args["set_duration"] == 120 and op.args["edits"] == {"due": "2026-11-28"}
    p = out[1]["placed"][0]
    assert (p["start"], p["end"]) == ("15:45", "17:45")  # sau buổi thuyết trình 14:00–15:30, vừa đủ 120 phút
    assert not guard_ops(snap, cx.ops)[1]


def test_ke_hoach_tuan_khong_xep_duoc_thi_giu_ban_sua(snap):
    plan = ("propose_week_plan", {"date_from": "2026-11-26", "date_to": "2026-11-26", "task_ids": ["t30"], "period": "trua"})
    cx, out = run(snap, upd(duration=200), plan)
    assert out[1]["unplaced"] and [o.id for o in cx.ops] == [out[0]["op_id"]]


# ------------------------------------------------------------------ duyệt xong không đổi gì


def _best_slot(snap, task_id, day):
    cx, (r,) = run(snap, ("propose_week_plan", {"date_from": day, "date_to": day, "task_ids": [task_id]}))
    return cx.ops[0].args["start"], r


def test_ke_hoach_tuan_ve_dung_gio_cu_thi_khong_tao(snap):
    start, _ = _best_slot(snap, "t30", "2026-11-25")
    t = next(t for t in snap.tasks if t.id == "t30")
    t.date, t.start = "2026-11-25", start
    plan = ("propose_week_plan", {"date_from": "2026-11-25", "date_to": "2026-11-25", "task_ids": ["t30", "t4"]})
    cx, (r,) = run(snap, plan)
    assert [u["id"] for u in r["unchanged"]] == ["t30"] and "giữ nguyên" in r["unchanged_note"]
    assert [o.args["task_id"] for o in cx.ops] == ["t4"] and [p["id"] for p in r["placed"]] == ["t4"]


NOTHING = [
    ("propose_schedule", {"task_id": "t30", "date": "2026-11-24", "start": "19:00"}),
    ("propose_schedule", {"task_id": "t30", "date": "2026-11-24", "start": "19:00", "duration": 60}),
    ("propose_schedule", {"task_id": "t30", "date": "2026-11-24", "start": "19:00", "end": "20:00", "user_specified": True}),
    upd(duration=60),
    upd(title=" Đề  4 ", label_id="hoc", urgent=False, due="", remind_before=-1),
    upd("t4", status="inbox"),
    ("propose_complete", {"task_id": "t120b"}),
    ("propose_move_series", {"task_id": "y:2026-11-25", "date": "2026-11-25", "start": "18:00"}),
    ("propose_reschedule_series", {"series_id": "y", "start": "18:00"}),
    ("propose_update_series", {"series_id": "y", "title": "Yoga", "duration": 60}),
    ("propose_remember", {"text": "Thích học buổi sáng", "replaces": "m1"}),
    ("propose_remember", {"text": "Thích học buổi sáng"}),
]


@pytest.mark.parametrize(("name", "args"), NOTHING)
def test_khong_cong_cu_nao_tao_de_xuat_khong_doi_gi(snap, name, args):
    done = next(t for t in snap.tasks if t.id == "t120").model_copy(update={"id": "t120b", "status": "done"})
    snap.tasks.append(done)
    snap.task_series.append(
        TaskSeries(id="y", title="Yoga", label_id="sk", duration=60, start=1080, first_date="2026-11-02", cadence="weekly", weekdays=[2])
    )
    snap.memories.append(Memory(id="m1", text="Thích học buổi sáng", kind="pref"))
    cx, (r,) = run(snap, (name, args))
    assert "error" in r and not cx.ops and r["error_code"] in ("DUPLICATE", "INVALID_ARGUMENT")


@pytest.mark.parametrize(
    ("kind", "args"),
    [
        ("move", {"date": "2026-11-24", "start": 1140, "duration": 60, "original_date": "2026-11-24", "original_start": 1140}),
        (
            "move",
            {"date": "2026-11-24", "start": 1140, "duration": 60, "set_duration": 60, "edits": {"label_id": "hoc"}}
            | {"original_date": "2026-11-24", "original_start": 1140},
        ),
        ("update_task", {"duration": 60}),
    ],
)
def test_guard_bo_de_xuat_khong_doi_gi(snap, kind, args):
    op = Op(id="op1", type=kind, args={"task_id": "t30", "title": "Đề 4"} | args, preview="Dời “Đề 4”", risk="medium")
    kept, notes = guard_ops(snap, [op])
    assert not kept and len(notes) == 1


def test_doi_ca_chuoi_ve_cho_cua_buoi_da_doi_rieng_van_la_thay_doi(snap):
    # buổi 25/11 đã dời riêng sang thứ 5 19:00; "từ buổi này trở đi" đổi các buổi sau nên vẫn có đề xuất
    snap.task_series.append(
        TaskSeries(id="y", title="Yoga", label_id="sk", duration=60, start=1080, first_date="2026-11-02", cadence="weekly", weekdays=[2])
    )
    moved = snap.tasks[0].model_copy(
        update={"id": "y1", "title": "Yoga", "status": "scheduled", "date": "2026-11-26", "start": 420, "duration": 60}
        | {"repeat_series_id": "y", "repeat_on": "2026-11-25", "due": None}
    )
    snap.tasks.append(moved)
    cx, (r,) = run(snap, ("propose_move_series", {"task_id": "y1", "date": "2026-11-26", "start": "07:00"}))
    assert r.get("ok"), r


# ------------------------------------------------------------------ thứ trùng hôm nay mà giờ đã qua


@pytest.mark.parametrize(
    ("args", "day"),
    [
        ({"start": "20:00"}, "2026-11-22"),
        ({"start": "09:00"}, "2026-11-29"),
        ({"period": "toi"}, "2026-11-22"),
        ({"period": "sang"}, "2026-11-29"),
        ({}, "2026-11-22"),
    ],
)
def test_thu_trung_hom_nay_ma_gio_da_qua_thi_la_tuan_sau(snap, args, day):
    # hôm nay Chủ nhật 22/11, 14:30
    _, (r,) = run(snap, ("resolve_when", {"weekday": 6} | args))
    assert r["date"] == day


def test_bo_cham_biet_do_dai_moi():
    """Lời trả lời "9:00–10:30" là đúng khi đề xuất dời kèm đổi độ dài thành 90 phút."""
    from evals.faithfulness import reply_faithful

    args = {"date": "2026-11-27", "start": 540, "duration": 60, "set_duration": 90, "original_date": "2026-11-24", "original_start": 1140}
    run_ = {"ops": [{"args": args}], "text": "Mình dời Đề 4 từ 19:00 sang 9:00–10:30."}
    assert reply_faithful({"message": "Đề 4 sang sáng thứ 6, học tới 10 rưỡi"}, run_)
    assert not reply_faithful({"message": "Đề 4 sang sáng thứ 6"}, run_ | {"text": "Mình dời sang 9:00–11:15."})
