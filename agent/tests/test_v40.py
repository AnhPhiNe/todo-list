"""v40: các lựa chọn sau đợt rà soát 23/12 (tên gần giống, xóa cả loạt, hạn mới, luật riêng, Chủ nhật, AI lỗi giữa chừng)."""

import json

import pytest
from langchain_core.messages import AIMessage, ToolMessage

from app import main
from app.guard import guard_ops
from app.history import final_text
from app.prompts import STATIC
from app.schemas import Memory, Rule
from app.supabase_auth import QuotaInfo, TurnTicket
from app.tools import Ctx, run_tool
from tests.scripted_model import ScriptedModel
from tests.test_v39_turn import MOVE_T20, go, payload, step

ADD, REMEMBER, UPDATE = "propose_add_task", "propose_remember", "propose_update_task"


def call(snap, *calls):
    cx = Ctx(snap=snap)
    return [run_tool(cx, name, dict(args)) for name, args in calls], cx


# ---------------------------------------------------------------- tên gần giống: báo, không chặn


@pytest.mark.parametrize("title, want", [("Khám răng", "t6"), ("Gia hạn thẻ", "t8"), ("Đọc Atomic Habits", "t7")])
def test_them_viec_ten_gan_giong_kem_viec_da_co(snap, title, want):
    (r,), cx = call(snap, (ADD, {"title": title}))
    assert r["ok"] and len(cx.ops) == 1  # bản nháp vẫn còn
    assert r["similar_existing"][0]["id"] == want and cx.ops[0].id in r["similar_note"]


@pytest.mark.parametrize("args", [{"title": "Tưới cây"}, {"title": "Khám răng", "duplicate_ok": True}])
def test_khong_co_viec_gan_giong_hay_nguoi_dung_da_ro_thi_khong_nhac(snap, args):
    (r,), _ = call(snap, (ADD, args))
    assert r["ok"] and "similar_existing" not in r


def test_viec_da_xong_hay_dang_xoa_khong_tinh_la_gan_giong(snap):
    snap.tasks = [t.model_copy(update={"status": "done"}) if t.id == "t6" else t for t in snap.tasks]
    (r,), _ = call(snap, (ADD, {"title": "Khám răng"}))
    assert "similar_existing" not in r
    out, _ = call(snap, (UPDATE, {"task_id": "t8", "discard": "task"}), (ADD, {"title": "Gia hạn thẻ"}))
    assert "similar_existing" not in out[1]


# ---------------------------------------------------------------- hạn mới sớm hơn ngày đã xếp


def test_han_moi_truoc_ngay_da_xep_thi_noi_ro(snap):
    (r,), cx = call(snap, (UPDATE, {"task_id": "t30", "due": "2026-11-23"}))
    assert r["ok"] and "24/11" in r["scheduled_after_new_due"] and "sau hạn mới" in cx.ops[0].preview
    assert len(guard_ops(snap, cx.ops)[0]) == 1


@pytest.mark.parametrize("extra", [{"due": "2026-11-24"}, {"due": ""}, {"due": "2026-11-23", "status": "inbox"}])
def test_han_hop_le_hay_viec_roi_ngay_do_thi_khong_canh_bao(snap, extra):
    (r,), _ = call(snap, (UPDATE, {"task_id": "t30"} | extra))
    assert "scheduled_after_new_due" not in r


# ---------------------------------------------------------------- luật riêng đứng cạnh luật chung


def _rule(kind="no_after", **kw):
    key = "end" if kind == "no_after" else "start"
    return Memory(id="m1", text="Luật chung", kind="rule", rule=Rule(**({"type": kind, key: 1260 if key == "end" else 480} | kw)))


def _new(kind, clock, days=None, **kw):
    return (
        {"text": "Luật riêng", "rule_type": kind, "end" if kind == "no_after" else "start": clock} | ({"days": days} if days else {}) | kw
    )


@pytest.mark.parametrize(
    "old, new, ok",
    [
        (_rule(), _new("no_after", "18:00", ["t7"]), True),  # hẹp hơn và chặt hơn: cả hai cùng áp là đúng ý
        (_rule(), _new("no_after", "22:00", ["t7"]), False),  # nới ra: luật chung vẫn chặn, phải thay
        (_rule(), _new("no_after", "18:00"), False),  # cùng phạm vi: là đổi luật
        (_rule("no_before"), _new("no_before", "10:00", ["cn"]), True),
        (_rule("no_before"), _new("no_before", "07:00", ["cn"]), False),
        (_rule(), _new("no_after", "20:00", valid_until="2026-11-29"), True),  # chỉ tuần này
        (_rule(days=["t7"], end=1080), _new("no_after", "22:00"), True),  # luật chung thêm sau luật riêng
        (_rule(days=["t2", "t3"]), _new("no_after", "20:00", ["t3", "t4"]), False),  # chỉ giao nhau một phần
    ],
)
def test_luat_rieng_dung_canh_luat_chung(snap, old, new, ok):
    snap.memories = [old]
    (r,), cx = call(snap, (REMEMBER, new))
    assert bool(r.get("ok")) == ok, r
    assert len(guard_ops(snap, cx.ops)[0]) == ok


def test_thay_luat_chung_bang_luat_rieng_chat_hon_thi_nhac_dung_thay(snap):
    snap.memories = [_rule()]
    (r,), _ = call(snap, (REMEMBER, _new("no_after", "18:00", ["t7"], replaces="m1")))
    assert r["ok"] and "không truyền replaces" in r["note"]
    (same,), _ = call(snap, (REMEMBER, _new("no_after", "20:00", replaces="m1")))
    assert same["ok"] and "note" not in same


# ---------------------------------------------------------------- Chủ nhật nói "thứ X tuần sau"


@pytest.mark.parametrize(
    "today, day, note", [("2026-11-22", "2026-11-25", "T4 2/12"), ("2026-11-22", "2026-11-29", ""), ("2026-11-24", "2026-11-25", "")]
)
def test_chu_nhat_kem_ngay_cung_thu_cua_tuan_ke(snap, today, day, note):
    snap.today = today
    for name, args in (
        (ADD, {"title": "Họp tổ", "date": day, "start": "08:00"}),
        ("propose_schedule", {"task_id": "t4", "date": day, "start": "15:00"}),
    ):
        (r,), _ = call(snap, (name, args))
        assert r["ok"] and (note in r["date_note"] if note else "date_note" not in r)


# ---------------------------------------------------------------- xóa cả loạt


def test_xoa_ca_loat_chi_khi_co_pham_vi():
    assert "Xóa cả loạt có phạm vi rõ" in STATIC and "Không có phạm vi" in STATIC and "việc đã xong" in STATIC


# ---------------------------------------------------------------- nhà cung cấp AI lỗi khi đã soạn một phần


class FailsAfter(ScriptedModel):
    async def ainvoke(self, messages):
        if not self.replies:
            raise RuntimeError(self.reason)
        return await super().ainvoke(messages)

    reason = "provider down"


async def test_ai_loi_giua_chung_van_giu_phan_da_soan(snap):
    values, _ = await go(snap, FailsAfter([step(MOVE_T20)]))
    assert [o["args"]["task_id"] for o in values["ops"]] == ["t20"]
    assert "1 đề xuất" in final_text(values["messages"]) and values["unfinished"]


@pytest.mark.parametrize("replies", [[], [step(("get_tasks", {}))]], ids=["loi-ngay", "moi-doc-chua-soan"])
async def test_ai_loi_khi_chua_soan_gi_thi_bao_loi_nhu_cu(snap, replies):
    with pytest.raises(RuntimeError):
        await go(snap, FailsAfter(replies))


async def test_het_ngan_sach_ai_van_bao_ro_du_da_soan(snap):
    model = FailsAfter([step(MOVE_T20)])
    model.reason = "Error code: 429 insufficient_quota"
    with pytest.raises(RuntimeError):
        await go(snap, model)


async def test_ai_loi_giua_chung_van_hoan_luot(snap, monkeypatch):
    refunds = []

    async def settle(_ticket, _used, refund, _settings, **_kw):
        refunds.append(refund)
        return QuotaInfo("free", 0, 0, 3)

    monkeypatch.setattr(main, "settle_turn", settle)
    for model, want in ((FailsAfter([step(MOVE_T20)]), True), (ScriptedModel([step(MOVE_T20), AIMessage("Mình đề xuất dời.")]), False)):
        refunds.clear()
        graph = main.build_agent_graph(model)
        meter = main.TurnMeter()
        events = [e async for e in main._run(graph, payload(snap), f"t{want}", ticket=TurnTicket("u", "r", "l"), meter=meter)]
        assert refunds == [want]
        assert [e["event"] for e in events][-2:] == ["proposal", "final"]


async def test_bo_cham_coi_ai_loi_giua_chung_la_loi_ha_tang(snap):
    from evals.harness import run_case

    class Limited(FailsAfter):
        async def ainvoke(self, messages):
            if self.replies:
                return self.replies.pop(0)
            err = RuntimeError("Rate limit reached")
            err.code = "rate_limit_exceeded"
            raise err

    case = {"id": "x", "group": "g", "message": "x", "expect": {"ops_count": [1, 1]}}
    run = await run_case(Limited([step(MOVE_T20)]), case)
    assert run.error == "RuntimeError rate_limit_exceeded" and run.ops


# ---------------------------------------------------------------- đổi chỗ hai việc


def _swap(*starts):
    ids = ("t27", "t28")
    return [
        step(("propose_schedule", {"task_id": i, "date": "2026-11-22", "start": s, "user_specified": True}))
        for i, s in zip(ids, starts, strict=True)
    ]


async def test_doi_cho_hai_viec_thi_mo_hinh_biet_khong_con_trung_gio(snap):
    values, _ = await go(snap, ScriptedModel([*_swap("20:30", "17:00"), AIMessage("Mình đề xuất đổi chỗ.")]))
    first, second = [json.loads(m.content) for m in values["messages"] if isinstance(m, ToolMessage)]
    assert first["conflicts"] and "clash_settled" not in first
    assert second["clash_settled"] == ["op1"] and len(values["ops"]) == 2


async def test_viec_kia_doi_di_cho_khac_ma_van_chong_len_thi_khong_noi_het_trung(snap):
    values, _ = await go(snap, ScriptedModel([*_swap("20:30", "20:45"), AIMessage("Mình đề xuất.")]))
    second = json.loads([m for m in values["messages"] if isinstance(m, ToolMessage)][1].content)
    assert "clash_settled" not in second
