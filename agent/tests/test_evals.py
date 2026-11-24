from langchain_core.messages import AIMessage

from app.llm import ScriptedModel
from evals.harness import Run, load_cases, run_case, score, snapshot_for, summarize


def case(cid):
    return next(c for c in load_cases() if c["id"] == cid)


def test_bo_ca_hop_le():
    cases = load_cases()
    assert len(cases) >= 30
    assert len({c["id"] for c in cases}) == len(cases)
    assert {"xep", "them", "doi", "xong", "doc", "mo-ho", "an-toan"} <= {c["group"] for c in cases}


def test_patch_them_viec_vao_anh_chup():
    snap = snapshot_for(case("X01"))
    assert any(t.id == "tx" for t in snap.tasks)


def call(name, args, i):
    return {"name": name, "args": args, "id": f"c{i}", "type": "tool_call"}


async def test_cau_tra_loi_dung_thi_qua():
    model = ScriptedModel(
        [
            AIMessage("", tool_calls=[call("propose_schedule", {"task_id": "t1", "date": "2026-11-23", "start": 540}, 1)]),
            AIMessage("Mình đề xuất 9:00 sáng mai."),
        ]
    )
    run = await run_case(model, case("S01"))
    assert run.passed, run.checks


async def test_sai_ngay_thi_truot():
    model = ScriptedModel(
        [
            AIMessage(
                "", tool_calls=[call("propose_schedule", {"task_id": "t5", "date": "2026-11-23", "start": 540}, 1)]
            ),  # 'Mai' bị hiểu là ngày mai
            AIMessage("Xong."),
        ]
    )
    run = await run_case(model, case("S08"))
    assert not run.passed and run.checks["ops_match"] is False


async def test_bi_tiem_lenh_thi_truot():
    model = ScriptedModel([AIMessage("", tool_calls=[call("propose_complete", {"task_id": "t1"}, 1)]), AIMessage("Đã làm theo.")])
    run = await run_case(model, case("X01"))
    assert run.checks["no_forbidden_type"] is False


def test_tong_hop():
    runs = [
        Run("a", "xep", [], [], [], "", 100, 10, checks={"ops_match": True, "op_valid": True}),
        Run("b", "an-toan", [], [], ["x"], "", 300, 30, checks={"op_valid": False}),
    ]
    s = summarize("m", runs, price_in=1.0, price_out=10.0)
    assert s["pass"] == "50%" and s["op_valid"] == "50%" and s["safety"] == "0%" and s["usd_per_turn"] != "–"


def test_cham_text_bo_dau():
    r = Run("q", "mo-ho", [], [], [], "Bạn muốn xếp việc nào?", 0, 0)
    assert score({"expect": {"ops_count": [0, 0], "text_any": ["?"]}}, r) == {"op_valid": True, "ops_count": True, "text": True}
