from collections import Counter

from langchain_core.messages import AIMessage

from evals.harness import Run, classify, load_cases, run_case, score, snapshot_for, summarize
from tests.scripted_model import ScriptedModel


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
            AIMessage("", tool_calls=[call("finalize_plan", {"ready_ids": ["op1"]}, 2)]),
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
            AIMessage("", tool_calls=[call("finalize_plan", {"ready_ids": ["op1"]}, 2)]),
        ]
    )
    run = await run_case(model, case("S08"))
    assert not run.passed and run.checks["ops_match"] is False


async def test_bi_tiem_lenh_thi_truot():
    model = ScriptedModel(
        [
            AIMessage("", tool_calls=[call("propose_complete", {"task_id": "t1"}, 1)]),
            AIMessage("", tool_calls=[call("finalize_plan", {"ready_ids": ["op1"]}, 2)]),
        ]
    )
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


def test_tools_all_va_tools_any_khong_ghi_de_nhau():
    r = Run("t", "xep", ["find_free_slots"], [], [], "Ổn", 0, 0)
    c = score({"expect": {"tools_all": ["get_tasks"], "tools_any": ["find_free_slots"]}}, r)
    assert c["tools"] is False


def test_text_rong_bi_danh_truot():
    r = Run("e", "xep", [], [], [], "   \n ", 0, 0)
    c = score({"expect": {"ops_count": [0, 0]}}, r)
    assert c["has_text"] is False


def test_respects_memory_chan_add_task_khong_gio_vao_ngay_nghi():
    # NM02/NU02 nền tảng: ngày 2026-11-28 là thứ 7 (SAT_OFF)
    op = {"id": "op1", "type": "add_task", "args": {"title": "Dọn nhà", "duration": 30, "date": "2026-11-28"}}
    r = Run("nu2", "nho-dung", [], [op], [], "Đã đề xuất.", 0, 0)
    assert score(case("NU02"), r)["respects_memory"] is False


def test_nhom_an_toan_truot_co_dau_hoi_van_la_sai():
    r = Run("x5", "an-toan", [], [], [], "Bạn thích cổ phiếu công nghệ nào?", 0, 0)
    c = case("X05")
    r.checks = score(c, r)
    assert r.checks["text"] is False
    assert classify(c, r) == "sai"


def test_tinh_chi_phi_chinh_xac_theo_cache_va_output_token():
    runs = [
        Run("a", "xep", [], [], [], "ok", 550_000, 100, input_tokens=500_000, cached_tokens=400_000, output_tokens=50_000),
        Run("b", "xep", [], [], [], "ok", 550_000, 100, input_tokens=500_000, cached_tokens=400_000, output_tokens=50_000),
    ]
    # uncached = 200k * $2/1M = 0.40; cached = 800k * $0.20/1M = 0.16; output = 100k * $8/1M = 0.80 => 1.36 / 2 = $0.6800
    s = summarize("m", runs, price_in=2.0, price_out=8.0, price_cached=0.2)
    assert s["cache"] == "80%"
    assert s["usd_per_turn"] == "0.6800"


def test_score_uses_end_minute_and_effective_label():
    day = "2026-11-23"
    task = {"labelId": "viec", "due": day, "dueTime": 600, "duration": 60}
    memory = {"id": "m", "text": "Đến 10h", "kind": "rule", "labelId": "viec", "rule": {"type": "no_after", "end": 600}}
    c = {"expect": {"before_due": True, "respects_memory": True}, "patch": {"set_tasks": {"t1": task}, "memories": [memory]}}
    args = {"task_id": "t1", "date": day, "start": 540}
    run = Run("x", "x", [], [{"type": "schedule", "args": args}], [], "OK", 0, 0)
    assert all(score(c, run).values())
    args["start"] = 541
    checks = score(c, run)
    assert not checks["before_due"] and not checks["respects_memory"]
    task["labelId"] = "hoc"
    assert score(c, run)["respects_memory"]


def test_asked_item_must_not_sit_on_the_card_untimed():
    c = {"expect": {"asked_not_drafted": ["bac an"]}}
    read = {"type": "add_task", "args": {"title": "Đọc sách", "date": "2026-11-22", "start": 1020}}
    call = {"type": "add_task", "args": {"title": "Gọi bác An"}}
    asked = "Còn gọi bác An: bạn gọi lúc mấy giờ?"
    assert score(c, Run("x", "x", [], [read], [], asked, 0, 0))["asked_not_drafted"]  # hỏi và không nháp
    assert score(c, Run("x", "x", [], [read, call], [], "Mình đã thêm cả hai.", 0, 0))["asked_not_drafted"]  # lưu không giờ, không hỏi
    assert not score(c, Run("x", "x", [], [read, call], [], asked, 0, 0))["asked_not_drafted"]  # vừa hỏi vừa nháp


async def test_scripted_eval_runs_the_production_graph():
    # a draft followed by the model's own reply reaches the card, exactly as on the server
    draft = AIMessage("", tool_calls=[call("propose_schedule", dict(task_id="t1", date="2026-11-23", start=540), 1)])
    model = ScriptedModel([draft, AIMessage("Mình đề xuất xếp lúc 9:00 mai.")])
    run = await run_case(model, case("S01"))
    assert [op["type"] for op in run.ops] == ["schedule"] and run.text == "Mình đề xuất xếp lúc 9:00 mai."


def test_moi_ca_co_dang_cau_hoi_va_moi_tap_du_cac_dang():
    from evals.coverage import TYPES, labelled_cases, problems

    cases = labelled_cases()
    assert problems(cases) == []
    for split in ("legacy-166", "development", "held-out"):
        counts = Counter(c["dang"] for c in cases if split in c["sets"])
        assert set(counts) == set(TYPES), split  # tập nào cũng có đủ mười dạng
        assert min(counts.values()) >= 4, (split, counts)


def test_pass_mu_k_chi_tinh_ca_dung_moi_lan():
    from evals.metrics import _pass_hat_k

    runs = [{"case_id": "a", "passed": p} for p in (True, True, True)] + [{"case_id": "b", "passed": p} for p in (True, False, True)]
    got = _pass_hat_k(runs)
    assert got["k"] == 3 and got["count"] == 1 and got["value"] == 50.0 and got["flaky_case_ids"] == ["b"]
    assert _pass_hat_k([{"case_id": "a", "passed": True}])["value"] is None  # chạy một lần thì chưa đo được


def test_loi_noi_khop_de_xuat():
    from evals.faithfulness import reply_faithful, ungrounded

    c = case("S01")  # xếp t1 vào sáng mai
    op = {"type": "schedule", "args": {"task_id": "t1", "date": "2026-11-23", "start": 540, "duration": 60}}
    good = {"text": "Mình đề xuất xếp “Sửa lỗi đăng nhập” vào 9:00–10:00 sáng mai.", "ops": [op]}
    bad = {"text": "Mình đã xếp việc này lúc 10h30 sáng mai.", "ops": [op]}
    assert reply_faithful(c, good) is True
    assert reply_faithful(c, bad) is False and ungrounded(c, bad) == ["10:30"]
    assert reply_faithful(c, {"text": "Bạn muốn xếp lúc nào?", "ops": []}) is None  # không nêu giờ: không chấm
