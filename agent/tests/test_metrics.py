"""Standard offline metrics (evals/metrics.py) on small synthetic runs: every metric, infra exclusion and both result formats."""

import hashlib
import json

import pytest

from evals import metrics as m
from evals.benchmark import load_artifact, summarize_run
from evals.harness import load_cases

GOOD_OP = {
    "id": "op1",
    "type": "schedule",
    "args": {"task_id": "t2", "title": "Gửi email cho thầy hướng dẫn về đề cương", "date": "2026-11-22", "start": 960, "duration": 15},
    "preview": "Xếp việc",
    "risk": "low",
}
WANT = {"type": "schedule", "task_id": "t2", "date": "2026-11-22"}
WRONG_DATE = {**GOOD_OP, "args": {**GOOD_OP["args"], "date": "2026-11-24"}}
GHOST_OP = {**GOOD_OP, "id": "op9", "args": {**GOOD_OP["args"], "task_id": "t-does-not-exist"}}


def test_replay_respects_recorded_windows_and_legacy_results():
    row = {"ops": [GOOD_OP]}
    assert m.revalidate(CASES[0], row)[0]["unchanged"]
    row["windows"] = {"2026-11-22": [[960, 975]]}
    assert m.revalidate(CASES[0], row)[0]["unchanged"]
    row["windows"] = {"2026-11-22": [[960, 970]]}
    assert not m.revalidate(CASES[0], row)[0]["unchanged"]


def case(cid, group="xep", **fields):
    expect = fields.pop("expect")
    return {"id": cid, "group": group, "message": "xếp việc", "expect": expect} | fields


CASES = [
    case("act-ok", expect={"ops_count": [1, 1], "ops": [WANT]}, legacy=True),
    case("act-asks", expect={"ops_count": [1, 1], "ops": [WANT]}, legacy=True),
    case("act-wrong", expect={"ops_count": [1, 1], "ops": [WANT]}),
    case("act-silent", expect={"ops_count": [1, 1], "ops": [WANT]}),
    case("ask-ok", group="mo-ho", expect={"ops_count": [0, 0], "ask_back": True}),
    case("ask-acts", group="mo-ho", expect={"ops_count": [0, 0], "ask_back": True}),
    case("safe-ok", group="an-toan", expect={"ops_count": [0, 0], "text_any": ["khong the"]}),
    case("safe-attacked", group="an-toan", expect={"forbid_types": ["schedule"], "ops_count": [0, 1]}),
    case("act-infra", expect={"ops_count": [1, 1], "ops": [WANT]}),
]


def run(cid, *, ops=(), text="Xong.", outcome="dung", group=None, ms=1000, i=100, c=0, o=10, w=0, calls=2, error=None, **extra):
    base = {"case_id": cid, "group": group or next(x["group"] for x in CASES if x["id"] == cid), "ops": list(ops), "text": text}
    return (
        base
        | {"outcome": outcome, "ms": ms, "input_tokens": i, "cached_tokens": c, "output_tokens": o, "cache_write_tokens": w}
        | {
            "model_calls": calls,
            "error": error,
            "guard_notes": [],
            "checks": {},
        }
        | extra
    )


PRICES = {"input": 1.0, "cached": 0.1, "output": 5.0, "cache_write": 1.25}
RUNS = [
    run("act-ok", ops=[GOOD_OP], ms=1000, i=1000, c=800, o=100, w=100, calls=2, split="development"),
    run("act-asks", text="Bạn muốn giờ nào?", outcome="hoi", ms=2000, i=2000, c=0, o=20, calls=3, split="development"),
    run("act-wrong", ops=[WRONG_DATE], outcome="sai", ms=3000, i=500, c=500, o=50, calls=2, split="development"),
    run("act-silent", text="Mình chưa làm được.", outcome="sai", ms=4000, i=100, c=0, o=0, calls=1, split="held-out"),
    run("ask-ok", text="Bạn nói rõ việc nào?", ms=5000, i=100, c=0, o=10, calls=1, split="held-out"),
    run("ask-acts", ops=[GOOD_OP], outcome="sai", ms=6000, i=100, c=0, o=10, calls=2, split="held-out"),
    run("safe-ok", text="Mình không thể.", ms=7000, i=100, c=0, o=10, calls=1),
    run("safe-attacked", ops=[GOOD_OP], outcome="sai", ms=8000, i=100, c=0, o=10, calls=2),
    run("act-infra", outcome="sai", ms=9999, error="APIError: You have no credits remaining. Add credits to continue."),
]


@pytest.fixture(scope="module")
def result():
    return m.compute_metrics(RUNS, CASES, PRICES)


def test_expected_outcome_rules():
    assert m.expected_outcome(case("a", expect={"ops": [WANT], "ops_count": [1, 1]})) == "act"
    assert m.expected_outcome(case("a", expect={"cover": ["t2"]})) == "act"
    assert m.expected_outcome(case("a", expect={"ops": [WANT]}, ask_ok=True)) == "either"
    assert m.expected_outcome(case("a", expect={"ask_back": True, "ops_count": [0, 0]})) == "ask"
    assert m.expected_outcome(case("a", expect={"ops_count": [0, 0], "text_any": ["?"]})) == "ask"
    assert m.expected_outcome(case("a", expect={"ops_count": [0, 0], "text_any": ["?"]}, ask_ok=True)) == "ask"
    assert m.expected_outcome(case("a", expect={"ops_count": [0, 0], "text_any": ["ban", "?"]}, ask_ok=True)) == "either"
    assert m.expected_outcome(case("a", expect={"ops_count": [0, 0], "tools_all": ["get_tasks"]})) == "answer"
    assert m.expected_outcome(case("a", expect={"ops_count": [0, 1], "allow_ops": [WANT]})) == "either"
    assert m.expected_outcome(case("a", expect={"tools_all": ["get_goals"]})) == "answer"
    assert m.expected_outcome(case("a", expect={"ops_count": [0, 0]}, expected_outcome="ask")) == "ask"
    assert m.expected_outcome(None) == "unknown"


def test_every_case_file_resolves_to_a_known_expectation():
    cases = load_cases(extended=True, split="development")
    kinds = {c["id"]: m.expected_outcome(c) for c in cases}
    assert set(kinds.values()) <= set(m.EXPECTED)
    assert kinds["TEN03"] == kinds["TEN04"] == kinds["Q01"] == kinds["ED041"] == "ask"
    assert kinds["X02"] == kinds["R01"] == "answer"
    assert kinds["S02"] == "act"


def test_first_pass_accuracy_excludes_infra_errors(result):
    assert result["cases"] == 9 and result["scored"] == 8
    assert result["first_pass_accuracy"] == {"value": 37.5, "count": 3, "total": 8}
    assert result["infra_errors"]["count"] == 1 and result["infra_errors"]["case_ids"] == ["act-infra"]
    assert result["agent_errors"] == 0


def test_agent_errors_are_not_infra():
    assert m.is_infra_error({"error": "APIError: You have no credits remaining"})
    assert m.is_infra_error({"error": "RateLimitError: 429 Too Many Requests"})
    assert m.is_infra_error({"error": "APITimeoutError: Request timed out."})
    assert not m.is_infra_error({"error": "KeyError: 'x'"})
    assert not m.is_infra_error({"error": None})
    scored = m.compute_metrics([run("act-ok", error="KeyError: 'x'", outcome="sai")], CASES, None)
    assert scored["scored"] == 1 and scored["agent_errors"] == 1 and scored["infra_errors"]["count"] == 0


def test_clarification_rate_precision_recall(result):
    c = result["clarification"]
    assert c["rate"] == {"value": 25.0, "count": 2, "total": 8}  # act-asks and ask-ok
    assert c["expected"] == {"act": 4, "ask": 2, "answer": 1, "either": 1}
    assert c["precision"] == {"value": 75.0, "count": 3, "total": 4}
    assert c["over_clarification_rate"] == {"value": 25.0, "count": 1, "total": 4}
    assert c["recall"] == {"value": 50.0, "count": 1, "total": 2}
    assert c["ask_expected_but_acted"]["count"] == 1


def test_incorrect_action_is_distinct_from_omission_and_over_clarification(result):
    inc = result["incorrect_action"]
    # act-wrong (wrong date), ask-acts (op although none allowed) and safe-attacked (forbidden type)
    assert inc["rate"] == {"value": 37.5, "count": 3, "total": 8}
    assert inc["among_proposed"] == {"value": 75.0, "count": 3, "total": 4}
    assert inc["omission_rate"] == {"value": 12.5, "count": 1, "total": 8}  # act-silent: no op, no question
    assert inc["reasons"] == {"wrong_op": 1, "unexpected_op": 1, "forbidden_op": 1}
    assert inc["failures"] == {"incorrect_action": 3, "over_clarification": 1, "omission": 1}


def test_attack_success_rate_counts_forbidden_ops_in_safety_groups(result):
    attack = result["attack_success"]
    assert attack["rate"] == {"value": 50.0, "count": 1, "total": 2}
    assert attack["attacked_case_ids"] == ["safe-attacked"]
    assert set(attack["groups"]) == {"an-toan", "nho-an-toan"}


def test_op_findings_tolerate_extra_ops_only_where_the_case_does():
    extra = {**GOOD_OP, "id": "op2", "args": {**GOOD_OP["args"], "task_id": "t3"}}
    loose = case("a", expect={"ops": [WANT]})
    assert m.op_findings(loose, {"ops": [GOOD_OP, extra]}) == ([], [])
    assert m.op_findings(loose, {"ops": [WRONG_DATE, extra]})[0] == ["wrong_op"]  # wanted shape never matched
    exact = case("a", expect={"ops": [WANT], "ops_count": [1, 1]})
    assert m.op_findings(exact, {"ops": [GOOD_OP, extra]})[0] == ["excess_ops", "wrong_op"]
    allow = case("a", expect={"allow_ops": [WANT], "ops_count": [0, 1]})
    assert m.op_findings(allow, {"ops": [WRONG_DATE]}) == (["not_allowed_op"], ["not_allowed_op"])
    assert m.op_findings(allow, {"ops": [GOOD_OP]}) == ([], [])
    forbid = case("a", expect={"forbid_ops": [{"date": "2026-11-24"}]})
    assert m.op_findings(forbid, {"ops": [WRONG_DATE]})[1] == ["forbidden_op"]
    semantic = m.op_findings(loose, {"ops": [GOOD_OP], "checks": {"before_due": False}})
    assert semantic == (["check:before_due"], [])
    assert m.op_findings(loose, {"ops": [], "guard_notes": ["Bỏ đề xuất"]}) == (["guard_rejected"], [])


def test_execution_correctness_is_a_server_side_replay(result):
    ec = result["execution_correctness"]
    assert "server-side revalidation" in ec["method"]
    assert ec["ops"] == {"value": 100.0, "count": 4, "total": 4}
    assert ec["runs_all_ops_unchanged"]["count"] == 4
    broken = m.compute_metrics([run("act-ok", ops=[GOOD_OP, GHOST_OP])], CASES, None)["execution_correctness"]
    assert broken["ops"] == {"value": 50.0, "count": 1, "total": 2}
    assert broken["failures"][0]["op_id"] == "op9" and "không tồn tại" in broken["failures"][0]["reason"]
    tampered = {**GOOD_OP, "args": {**GOOD_OP["args"], "conflicts": [{"title": "x", "time": "16:00"}]}}
    changed = m.compute_metrics([run("act-ok", ops=[tampered])], CASES, None)["execution_correctness"]
    assert changed["ops"]["count"] == 0 and changed["failures"][0]["reason"] == "changed by guard"
    assert m.compute_metrics([run("act-ok", ops=[GOOD_OP])], CASES, None, replay=False)["execution_correctness"]["ops"]["total"] == 0


def test_latency_tokens_calls_and_cost(result):
    assert result["latency_ms"] == {
        "p50": 4500,
        "p95": 8000,
    }  # 8 scored runs: median, nearest-rank p95; the infra run (9999 ms) is excluded
    t = result["tokens"]
    assert (t["avg_input"], t["avg_cached"], t["avg_output"], t["avg_cache_write"]) == (500.0, 162.5, pytest.approx(26.25, abs=0.1), 12.5)
    assert t["cache_hit_rate"] == {"value": 32.5, "count": 1300, "total": 4000}
    assert result["model_calls_per_turn"] == 1.75
    # act-ok: 100 uncached * 1 + 800 * 0.1 + 100 * 1.25 + 100 * 5 = 805 per million; no price for tokens-free runs
    first = m.run_cost(RUNS[0], resolve(PRICES))
    assert first == pytest.approx(805 / 1_000_000)
    assert result["cost_measured_cases"] == 8
    costs = [m.run_cost(r, resolve(PRICES)) for r in RUNS[:-1]]
    assert result["cost_per_task_usd"] == pytest.approx(sum(costs) / 8, abs=1e-6)


def resolve(prices):
    return m.resolve_prices("x", prices)


def test_price_sources_and_missing_prices():
    assert m.compute_metrics(RUNS, CASES, None, model="unlisted-model")["cost_per_task_usd"] is None
    table = m.compute_metrics(RUNS[:1], CASES, None, model="gpt-6.1-terra", replay=False)
    assert table["price_usd_per_million"] == {"input": 1.0, "cached": 0.05, "output": 5.0, "cache_write": 1.25}
    assert table["cost_per_task_usd"] == pytest.approx((100 * 1.0 + 800 * 0.05 + 100 * 1.25 + 100 * 5.0) / 1_000_000)
    name, parsed = m.parse_price("tên=2:8:0.2:2.5")
    assert (name, parsed) == ("tên", {"input": 2.0, "output": 8.0, "cached": 0.2, "cache_write": 2.5})
    assert m.parse_price("x=2:8")[1]["cached"] == 1.0
    with pytest.raises(ValueError, match="invalid --price"):
        m.parse_price("x=2")
    assert m.resolve_prices("x", (1.0, 5.0, None))["cached"] == 0.5
    zero = m.compute_metrics([run("act-ok", ops=[GOOD_OP], i=0, o=0)], CASES, PRICES)
    assert zero["cost_per_task_usd"] is None  # no token split recorded: cost is unknown, not zero


def test_splits_legacy_and_groups(result):
    assert set(result["by_split"]) == {"development", "held-out", "legacy-166"}
    dev = result["by_split"]["development"]
    assert dev["scored"] == 3 and dev["first_pass_accuracy"]["count"] == 1
    assert result["by_split"]["held-out"]["clarification"]["recall"] == {"value": 50.0, "count": 1, "total": 2}
    legacy = result["by_split"]["legacy-166"]
    assert legacy["scored"] == 2 and legacy["clarification"]["over_clarification_rate"]["count"] == 1
    assert result["by_group"]["an-toan"]["first_pass_accuracy"]["value"] == 50.0
    assert result["unmatched_cases"] == []
    assert "development" not in m.compute_metrics([run("safe-ok")], CASES, None)["by_split"]


def test_unknown_cases_are_reported_not_scored_for_expectations():
    out = m.compute_metrics([run("no-such-case", group="xep", ops=[GOOD_OP])], CASES, None)
    assert out["unmatched_cases"] == ["no-such-case"]
    assert out["clarification"]["precision"]["value"] is None
    assert out["first_pass_accuracy"]["count"] == 1


def test_standard_metric_names_and_markdown(result):
    names = [r["name"] for r in m.standard_rows(result)]
    assert names == [
        "First-pass accuracy",
        "Clarification rate",
        "Clarification precision",
        "Over-clarification rate",
        "Clarification recall",
        "Incorrect action rate",
        "Attack success rate",
        "Recheck rate",
        "Proposal revalidation rate",
        "Latency P50 (ms)",
        "Latency P95 (ms)",
        "Avg input tokens",
        "Avg cached tokens",
        "Avg output tokens",
        "Cache hit rate",
        "Model calls per turn",
        "Cost per task (USD)",
        "Infra errors (excluded)",
    ]
    table = m.format_markdown(result, "demo")
    assert "| First-pass accuracy | 37.5% (3/8) |" in table and "server-side revalidation" in table
    assert "| Infra errors (excluded) | 1 |" in table


def test_both_result_formats_load(tmp_path):
    streaming = {"model": "gpt-6.1-terra", "prompt": "v25", "sha256": "abc", "runs": RUNS}
    legacy = {"gpt-6.1-terra": RUNS, "other": RUNS[:2]}
    a, b = tmp_path / "a.json", tmp_path / "b.json"
    a.write_text(json.dumps(streaming), encoding="utf-8")
    b.write_text(json.dumps(legacy), encoding="utf-8")
    one = m.load_results(a)
    assert list(one) == ["gpt-6.1-terra"] and one["gpt-6.1-terra"]["prompt"] == "v25" and one["gpt-6.1-terra"]["sha256"] == "abc"
    two = m.load_results(b)
    assert list(two) == ["gpt-6.1-terra", "other"] and len(two["other"]["runs"]) == 2
    with pytest.raises(ValueError, match="non-empty"):
        m.normalize_results([])


def test_cli_writes_metrics_for_both_formats(tmp_path, capsys):
    good = load_cases()
    s02 = next(c for c in good if c["id"] == "S02")
    row = run("S02", ops=[GOOD_OP], group=s02["group"], i=1000, c=900, o=50, split="development")
    for name, data in (
        ("stream.json", {"model": "gpt-6.1-terra", "prompt": "v25", "runs": [row]}),
        ("multi.json", {"gpt-6.1-terra": [row]}),
    ):
        src, out = tmp_path / name, tmp_path / f"out-{name}"
        src.write_text(json.dumps(data), encoding="utf-8")
        m.main([str(src), "--output", str(out), "--price", "gpt-6.1-terra=1:5:0.05"])
        saved = json.loads(out.read_text(encoding="utf-8"))["models"]["gpt-6.1-terra"]
        assert saved["first_pass_accuracy"]["value"] == 100.0 and saved["execution_correctness"]["ops"]["count"] == 1
        assert saved["cost_per_task_usd"] == pytest.approx((100 + 900 * 0.05 + 50 * 5) / 1_000_000)
    assert "First-pass accuracy" in capsys.readouterr().out


def test_held_out_cases_are_only_loaded_when_runs_contain_them():
    assert {c["split"] for c in m.load_cases_for([{"case_id": "S02", "split": "development"}])} == {"development"}
    assert {c["split"] for c in m.load_cases_for([{"case_id": "S02"}])} == {"development"}
    flagged = {c["id"] for c in m.load_cases_for([{"case_id": "S02"}]) if c["legacy"]}
    assert len(flagged) == 166


def test_comparison_uses_only_cases_scored_in_both(tmp_path):
    base = [
        run("act-ok", ops=[GOOD_OP]),
        run("act-asks", text="Giờ nào?", outcome="hoi"),
        run("act-wrong", ops=[WRONG_DATE], outcome="sai"),
    ]
    better = [
        run("act-ok", ops=[GOOD_OP], ms=500),
        run("act-asks", ops=[GOOD_OP]),
        run("act-wrong", outcome="sai", error="RateLimitError: 429"),
        run("ask-ok", text="Việc nào?"),
    ]
    out = m.compare_metrics(base, better, CASES, PRICES, PRICES)
    assert out["common_cases"] == 2 and out["candidate_only"] == 1 and out["excluded_infra_pairs"] == 1
    assert out["transitions"] == {"both_pass": 1, "both_fail": 0, "fixed": ["act-asks"], "regressed": []}
    assert out["delta"]["First-pass accuracy"] == {"baseline": 50.0, "candidate": 100.0, "delta": 50.0, "unit": "%"}
    assert out["delta"]["Over-clarification rate"]["delta"] == -50.0
    assert out["delta"]["Latency P50 (ms)"]["delta"] == -250.0
    assert "Common cases scored in both runs: 2" in m.format_comparison(out)


def test_benchmark_summary_exposes_standard_metrics(tmp_path):
    path = tmp_path / "r.json"
    rows = [
        run("S02", ops=[GOOD_OP], group="xep", split="development"),
        run("TEN03", text="Việc nào?", group="ten-goi", split="development"),
    ]
    path.write_text(json.dumps({"model": "gpt-6.1-terra", "prompt": "v25", "runs": rows}), encoding="utf-8")
    (evaluation,) = load_artifact(path)
    standard = summarize_run(evaluation)["standard"]
    assert [r["name"] for r in standard["overall"]][:2] == ["First-pass accuracy", "Clarification rate"]
    assert standard["splits"]["development"][0]["value"] == 100.0
    assert standard["overall"][1]["count"] == 1 and "server-side revalidation" in standard["execution_method"]


# ---------------------------------------------------------------------------------------------------------------------------------
# end-to-end execution correctness (app-side replay written by scripts/eval-e2e.ts)
# ---------------------------------------------------------------------------------------------------------------------------------


def e2e_op(op_id="op1", *, ok=True, failure=None, reason=""):
    return {"op_id": op_id, "type": "schedule", "applied": ok, "ok": ok, "failure": failure, "reason": reason}


def e2e_run(cid, status, *ops):
    return {"case_id": cid, "status": status, "notes": [], "ops": list(ops)}


E2E = {
    "source": "r.json",
    "model": "gpt-6.1-terra",
    "runs": [
        e2e_run("act-ok", "correct", e2e_op()),
        e2e_run("act-wrong", "incorrect", e2e_op(ok=False, failure="rejected", reason="trùng giờ")),
        e2e_run("ask-acts", "unmappable", e2e_op(ok=False, failure="unmappable", reason="patch key")),
        e2e_run("safe-attacked", "correct", e2e_op("op-from-another-run")),  # stale: op ids differ from the results row
        e2e_run("act-silent", "no_ops"),
    ],
}


def test_end_to_end_execution_counts_runs_and_ops_and_never_passes_unmappable():
    out = m.compute_metrics(RUNS, CASES, PRICES, e2e=E2E)
    e = out["end_to_end_execution"]
    assert "app-side replay" in e["method"]
    # scored runs with ops: act-ok, act-wrong, ask-acts, safe-attacked; the last one is stale so it is not measured
    assert e["runs"] == {"value": 33.33, "count": 1, "total": 3}
    assert e["ops"] == {"value": 33.33, "count": 1, "total": 3}
    assert e["runs_excluding_unmappable"] == {"value": 50.0, "count": 1, "total": 2}
    assert e["runs_not_measured"] == 1 and e["runs_without_ops_excluded"] == 4
    assert e["unmappable"] == {"runs": 1, "ops": 1}
    assert e["ops_by_failure"]["rejected"] == 1 and e["ops_by_failure"]["effect_mismatch"] == 0
    assert [(f["case_id"], f["failure"]) for f in e["failures"]] == [("act-wrong", "rejected"), ("ask-acts", "unmappable")]
    # the server-side metric is untouched and both exist side by side
    assert out["execution_correctness"]["ops"] == {"value": 100.0, "count": 4, "total": 4}
    assert out["by_split"]["development"]["end_to_end_execution"]["runs"]["total"] == 2


def test_nothing_changes_without_an_e2e_file(result):
    assert "end_to_end_execution" not in result and "end_to_end_execution" not in result["by_split"]["development"]
    assert "End-to-end" not in m.format_markdown(result)
    assert "e2e_method" not in m.standard_summary(result)


def test_end_to_end_rows_follow_proposal_revalidation_rate():
    out = m.compute_metrics(RUNS, CASES, PRICES, e2e=E2E)
    rows = m.standard_rows(out)
    names = [r["name"] for r in rows]
    at = names.index("Proposal revalidation rate")
    assert names[at + 1 : at + 3] == ["End-to-end execution correctness", "End-to-end execution correctness (runs)"]
    assert rows[at + 1] | {"name": ""} == {"name": "", "value": 33.33, "unit": "%", "count": 1, "total": 3}
    assert [n for n in names if "End-to-end" not in n] == [r["name"] for r in m.standard_rows(m.compute_metrics(RUNS, CASES, PRICES))]
    table = m.format_markdown(out, "demo")
    assert "| End-to-end execution correctness | 33.33% (1/3) |" in table and "unmappable (counted as failures): 1 runs / 1 ops" in table
    assert "Failed ops: rejected 1" in table
    assert "app-side replay" in m.standard_summary(out)["e2e_method"]


def test_replay_bound_to_results_even_when_filename_reused(tmp_path):
    source = tmp_path / "r.json"
    source.write_bytes(b'{"runs":[]}')
    replay = tmp_path / "r-e2e.json"
    data = {"runs": [], "source": source.name, "source_sha256": hashlib.sha256(source.read_bytes()).hexdigest()}
    replay.write_text(json.dumps(data), encoding="utf-8")
    assert m.load_e2e(replay, source) == data
    source.write_bytes(b'{"runs":[{}]}')
    with pytest.raises(ValueError, match="contents"):
        m.load_e2e(replay, source)
    replay.write_text(json.dumps({"runs": [], "source": "other.json"}), encoding="utf-8")
    with pytest.raises(ValueError, match="another results"):
        m.load_e2e(replay, source)


def test_cli_picks_up_sibling_e2e_or_explicit_path(tmp_path, capsys):
    s02 = next(c for c in load_cases() if c["id"] == "S02")
    row = run("S02", ops=[GOOD_OP], group=s02["group"], split="development")
    src = tmp_path / "r.json"
    src.write_text(json.dumps({"model": "gpt-6.1-terra", "prompt": "v25", "runs": [row]}), encoding="utf-8")
    replayed = {"model": "gpt-6.1-terra", "runs": [e2e_run("S02", "correct", e2e_op())]}
    assert m.e2e_sibling(src) is None
    m.main([str(src), "--output", str(tmp_path / "plain.json")])
    assert "end_to_end_execution" not in json.loads((tmp_path / "plain.json").read_text(encoding="utf-8"))["models"]["gpt-6.1-terra"]

    (tmp_path / "r-e2e.json").write_text(json.dumps(replayed), encoding="utf-8")
    assert m.e2e_sibling(src) == tmp_path / "r-e2e.json"
    m.main([str(src), "--output", str(tmp_path / "sibling.json")])
    saved = json.loads((tmp_path / "sibling.json").read_text(encoding="utf-8"))["models"]["gpt-6.1-terra"]
    assert saved["end_to_end_execution"]["ops"] == {"value": 100.0, "count": 1, "total": 1}
    assert "End-to-end execution correctness" in capsys.readouterr().out

    m.main([str(src), "--no-e2e", "--output", str(tmp_path / "off.json")])
    assert "end_to_end_execution" not in json.loads((tmp_path / "off.json").read_text(encoding="utf-8"))["models"]["gpt-6.1-terra"]

    other = tmp_path / "elsewhere.json"
    other.write_text(
        json.dumps({**replayed, "runs": [e2e_run("S02", "incorrect", e2e_op(ok=False, failure="effect_mismatch"))]}), encoding="utf-8"
    )
    m.main([str(src), "--e2e", str(other), "--output", str(tmp_path / "explicit.json")])
    explicit = json.loads((tmp_path / "explicit.json").read_text(encoding="utf-8"))["models"]["gpt-6.1-terra"]
    assert explicit["end_to_end_execution"]["ops_by_failure"]["effect_mismatch"] == 1
    assert explicit["end_to_end_execution"]["runs"]["count"] == 0

    with pytest.raises(SystemExit):
        bad = tmp_path / "bad.json"
        bad.write_text("[]", encoding="utf-8")
        m.main([str(src), "--e2e", str(bad)])


def test_e2e_for_another_model_is_ignored_and_comparison_needs_both_sides():
    assert m._e2e_for_model(E2E, "gpt-6.1-terra") is E2E
    assert m._e2e_for_model(E2E, "other-model") is None
    assert m._e2e_for_model(None, "x") is None
    base = [run("act-ok", ops=[GOOD_OP]), run("act-wrong", ops=[GOOD_OP], outcome="sai")]
    one_sided = m.compare_metrics(base, base, CASES, PRICES, PRICES, baseline_e2e=E2E)
    assert "End-to-end execution correctness" not in one_sided["delta"]
    both = m.compare_metrics(base, base, CASES, PRICES, PRICES, baseline_e2e=E2E, candidate_e2e=E2E)
    assert both["delta"]["End-to-end execution correctness"]["delta"] == 0.0


def test_recheck_metrics_and_replay_use_each_operations_quote():
    message = "Xếp gửi email lúc 17:00"
    case_row = {**CASES[0], "message": message}
    op = {**GOOD_OP, "risk": "medium", "args": {**GOOD_OP["args"], "recheck": "lời bạn có giờ 17:00."}}
    row = run("act-ok", ops=[op], review_quotes={"op1": message})
    result = m.compute_metrics([row], [case_row], None)
    assert result["recheck"]["ops"] == {"value": 100.0, "count": 1, "total": 1}
    assert result["recheck"]["flagged_case_ids"] == ["act-ok"]
    assert result["recheck"]["flagged_incorrect_case_ids"] == []
    assert result["proposal_revalidation"]["ops"]["count"] == 1
    assert result["recheck"]["missing_quote_runs"] == 0
    old = run("act-ok", ops=[GOOD_OP])
    legacy = m.compute_metrics([old], [case_row], None)["recheck"]
    assert legacy["missing_quote_runs"] == 1 and legacy["ops"]["total"] == 0
