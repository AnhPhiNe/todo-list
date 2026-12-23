"""v39: các ca biên tìm ra khi rà soát toàn bộ công cụ (thứ tự lời gọi, buổi lặp chưa có bản ghi, luật ghi nhớ, giờ đêm)."""

import random
from itertools import permutations

import pytest

from app.guard import guard_ops
from app.schemas import Memory, Rule, Snapshot, TaskSeries
from app.tools import Ctx, run_tool

S, U, Q, M = "propose_schedule", "propose_update_task", "propose_update_series", "propose_move_series"
T2, T3, T4, T5, T6 = "2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27"


def yoga(**kw):
    base = {"id": "y", "title": "Yoga", "label_id": "sk", "first_date": "2026-11-02", "cadence": "weekly", "weekdays": [2, 4]}
    return TaskSeries(**(base | {"start": 1080, "duration": 60} | kw))


@pytest.fixture
def snap_y(snap):
    snap.task_series = [yoga()]
    return snap


def run(snap, *calls):
    cx = Ctx(snap=snap)
    out = [run_tool(cx, name, dict(args)) for name, args in calls]
    return out, *guard_ops(snap, cx.ops)


def rule(id="m1", text="Không xếp sau 21:00", **kw):
    return Memory(id=id, text=text, kind="rule", rule=Rule(**({"type": "no_after", "end": 1260} | kw)))


# ---------------------------------------------------------------- thứ tự lời gọi không đổi kết quả


def test_xep_vao_cho_viec_vua_doi_di_roi_sua_viec_do(snap):
    """Sửa hạn của việc vừa dời từng khôi phục giờ cũ trong lịch giả định, làm việc xếp vào chỗ trống thành trùng giờ."""
    out, kept, notes = run(
        snap,
        (S, {"task_id": "t30", "date": T6, "start": "10:00", "user_specified": True}),
        (S, {"task_id": "t4", "date": T3, "start": "19:00"}),
        (U, {"task_id": "t30", "due": "2026-11-28"}),
    )
    assert all(r.get("ok") for r in out) and not notes
    assert len(kept) == 2 and not any(op.args.get("conflicts") for op in kept)


@pytest.mark.parametrize("order", list(permutations(range(2))))
def test_sua_ca_chuoi_va_doi_mot_buoi(snap_y, order):
    calls = [(Q, {"series_id": "y", "title": "Yoga sáng"}), (S, {"task_id": f"y:{T4}", "date": T4, "start": "20:30"})]
    out, kept, notes = run(snap_y, *(calls[i] for i in order))
    assert all(r.get("ok") for r in out) and not notes
    # buổi đứng trước chuỗi: app áp theo thứ tự thẻ, buổi phải còn khớp với chuỗi lúc Trợ lý đọc
    assert [op.type for op in kept] == ["move", "update_series"]


def test_hai_lan_sua_cung_chuoi_gop_mot_de_xuat(snap_y):
    _, kept, _ = run(snap_y, (Q, {"series_id": "y", "title": "Yoga sáng"}), (Q, {"series_id": "y", "duration": 45}))
    assert len(kept) == 1
    assert "Yoga sáng" in kept[0].preview and "45" in kept[0].preview


def test_goi_xep_tuan_lan_hai_thay_ban_nhap_cu(snap):
    plan = {"task_ids": ["t4"], "date_from": T3, "date_to": T3}
    out, kept, _ = run(snap, ("propose_week_plan", plan), ("propose_week_plan", plan | {"date_from": T4, "date_to": T4}))
    assert out[1]["replaced"] == ["op1"]
    assert [op.args["date"] for op in kept] == [T4]


def test_xoa_viec_da_co_ban_nhap_chi_con_mot_muc(snap):
    due, drop = (U, {"task_id": "t30", "due": "2026-11-28"}), (U, {"task_id": "t30", "discard": "task"})
    out, kept, _ = run(snap, due, drop, ("withdraw_pending", {"draft_ids": ["op1"]}), drop)
    assert "withdraw_pending" in out[1]["error"]  # không lặng lẽ thay ý cũ, nhưng chỉ rõ lối ra
    assert out[3].get("ok") and [op.args.get("discard") for op in kept] == ["task"]


def test_quen_luat_roi_xep_vao_gio_luat_do(snap):
    snap.memories = [rule()]
    _, kept, _ = run(
        snap,
        ("propose_forget", {"memory_id": "m1"}),
        (S, {"task_id": "t30", "date": T3, "start": "21:30", "user_specified": True}),
    )
    assert [op.type for op in kept] == ["forget", "move"]
    assert not kept[1].args.get("breaks_rule")


def test_nghi_mot_ngay_roi_xep_tuan_thi_tranh_ngay_do(snap):
    out, kept, _ = run(
        snap,
        ("propose_remember", {"text": "Thứ 2 nghỉ", "rule_type": "day_off", "days": ["t2"]}),
        ("propose_week_plan", {"task_ids": ["t4"], "date_from": T2, "date_to": T3}),
    )
    assert [p["date"] for p in out[1]["placed"]] == [T3]
    assert not any(op.args.get("incompatible_with") for op in kept)


# ---------------------------------------------------------------- buổi lặp


def test_doi_chuoi_sang_thu_da_co_buoi_khac(snap_y):
    """Dời các buổi thứ 4 sang thứ 6 của chính chuỗi: một ngày không thể có hai buổi của một chuỗi."""
    (r,), kept, _ = run(snap_y, (M, {"task_id": f"y:{T4}", "date": T6, "start": "19:00"}))
    assert r.get("error") and not kept


def test_chuoi_cach_tuan_bat_dau_dung_ngay(snap):
    (r,), kept, _ = run(snap, ("propose_add_series", {"title": "Lab", "weekdays": [0], "every_weeks": 2, "start": "08:00", "end": "09:00"}))
    assert r.get("ok") and kept[0].args["first_date"] == T2


def test_chuoi_khong_con_buoi_nao(snap):
    snap.task_series = [yoga(until="2026-11-20")]
    (r,), kept, _ = run(snap, (Q, {"series_id": "y", "stop": True}))
    assert not kept and not r.get("ok")


# ---------------------------------------------------------------- luật ghi nhớ


def test_luat_rieng_mot_ngay_khong_lam_mat_luat_chung(snap):
    """Đang nhớ "không sau 21:00", nói "thứ 2 cho tới 22h": thay thẳng thì sáu ngày còn lại mất luật mà không ai nói."""
    snap.memories = [rule()]
    monday = {"text": "Thứ 2 không sau 22:00", "rule_type": "no_after", "days": ["t2"], "end": "22:00"}
    others = {
        "text": "Các ngày khác không sau 21:00",
        "rule_type": "no_after",
        "days": ["t3", "t4", "t5", "t6", "t7", "cn"],
        "end": "21:00",
    }
    remember = "propose_remember"
    out, kept, _ = run(snap, (remember, monday), (remember, monday | {"replaces": "m1"}), (remember, others))
    assert 'replaces="m1"' in out[0]["error"] and "các thứ còn lại" in out[0]["error"]
    assert out[1].get("ok") and "giữ giờ cũ" in out[1]["note"] and out[2].get("ok") and len(kept) == 2


@pytest.mark.parametrize(
    "args",
    [
        {"text": "Không sau 24h", "rule_type": "no_after", "end": "24:00"},
        {"text": "Bận sáng thứ 2", "days": ["t2"], "start": "08:00", "end": "10:00"},
    ],
    ids=["khong-chan-gio-nao", "thieu-loai-luat"],
)
def test_luat_khong_co_tac_dung_bi_tu_choi(snap, args):
    (r,), kept, _ = run(snap, ("propose_remember", args))
    assert r.get("error") and not kept


def test_du_30_dieu_nhung_co_dieu_het_han_thi_chi_loi_ra(snap):
    snap.memories = [Memory(id=f"e{i}", text=f"Điều {i}", kind="pref", valid_until="2026-10-01") for i in range(30)]
    out, kept, _ = run(
        snap, ("propose_remember", {"text": "Thích cà phê"}), ("propose_remember", {"text": "Thích cà phê", "replaces": "e0"})
    )
    assert 'replaces="e0"' in out[0]["error"]
    assert out[1].get("ok") and len(kept) == 1


# ---------------------------------------------------------------- ngày giờ


def test_24_gio_la_dau_ngay_hom_sau(snap):
    out, kept, _ = run(
        snap,
        ("propose_add_task", {"title": "Ra sân bay", "date": "2026-11-22", "start": "24:00", "user_specified": True}),
        ("propose_add_task", {"title": "Ra sân bay", "date": T2, "start": "00:00", "user_specified": True}),
    )
    assert "NGÀY HÔM SAU" in out[0]["error"]
    assert out[1].get("ok") and kept[0].args["start"] == 0


def test_buoi_da_qua_hom_nay_noi_ro(snap):
    snap.now_minutes = 1330
    (r,), _, _ = run(snap, ("find_free_slots", {"date": "2026-11-22", "duration": 30, "period": "toi"}))
    assert not r["suggested_starts"] and "đã qua" in r["note"]


def test_ngay_kin_khong_goi_y_nua_dem(snap):
    snap.memories = [rule(), rule("w", "Đi làm", type="busy", days=["t3"], start=360, end=1230)]
    (r,), _, _ = run(snap, ("find_free_slots", {"date": T3, "duration": 60}))
    assert r["suggested_starts"] == [] and "đã kín" in r["note"]


def test_resolve_when_khong_nuot_tham_so(snap):
    (days, both), _, _ = run(
        snap,
        ("resolve_when", {"span": "days", "n_days": 3, "weeks_ahead": 1}),
        ("resolve_when", {"span": "week", "date": "2026-12-20"}),
    )
    assert (days["date_from"], days["date_to"]) == ("2026-11-23", "2026-11-25")
    assert both.get("error")


def test_ten_chi_co_emoji_khong_trung_nhau(snap):
    out, kept, _ = run(snap, ("propose_add_task", {"title": "🎉"}), ("propose_add_task", {"title": "🏃"}))
    assert all(r.get("ok") for r in out) and len(kept) == 2


# ---------------------------------------------------------------- bất biến: công cụ nói "được" thì lên thẻ


def random_calls(rng: random.Random, snap: Snapshot) -> list[tuple[str, dict]]:
    ids = [t.id for t in snap.tasks if t.status != "done"]
    sessions = ["y:2026-11-25", "y:2026-11-27", "y:2026-12-02"]

    def one():
        date, clock = f"2026-11-{rng.randint(23, 30)}", f"{rng.randint(8, 20):02d}:{rng.choice(('00', '15', '30'))}"
        task = {"task_id": rng.choice(ids + sessions)}
        place = {"date": date, "start": clock}
        said = {"user_specified": True} if rng.random() < 0.5 else {}
        return rng.choice(
            [
                (S, task | place | said),
                (S, task | place | said | {"duration": 45}),
                (U, task | {"due": rng.choice(["2026-11-30", ""])}),
                (U, task | {"title": "Tên mới"}),
                (U, task | {"discard": "occurrence" if ":" in task["task_id"] else "task"}),
                (U, task | {"status": "later"}),
                ("propose_complete", task),
                ("propose_add_task", {"title": f"Việc {rng.randint(1, 3)}", "duration": 30} | place | said),
                (Q, {"series_id": "y", "duration": rng.choice([30, 90])}),
                (Q, {"series_id": "y", "title": "Yoga sáng"}),
                (M, {"task_id": rng.choice(sessions)} | place),
                ("propose_week_plan", {"task_ids": rng.sample(ids, 2), "date_from": T2, "date_to": T6}),
                ("propose_remember", {"text": "Không sau 19:00", "rule_type": "no_after", "end": "19:00"}),
            ]
        )

    return [one() for _ in range(rng.randint(2, 5))]


def test_cong_cu_noi_duoc_thi_muc_do_len_the(snap_y):
    """Bước kiểm cuối dựng lại lịch từ đầu; mục công cụ vừa nhận mà nó bỏ là người dùng mất đề xuất."""
    rng = random.Random(20261223)
    lost = []
    for _ in range(400):
        calls = random_calls(rng, snap_y)
        cx = Ctx(snap=snap_y)
        for name, args in calls:
            run_tool(cx, name, dict(args))
        if notes := guard_ops(snap_y, [op.model_copy(deep=True) for op in cx.ops])[1]:
            lost.append((notes, calls))
    assert not lost
