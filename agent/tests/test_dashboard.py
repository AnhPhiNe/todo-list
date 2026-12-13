import hashlib
import json
import re
from base64 import b64encode

import pytest

from evals.benchmark import compare_runs, load_artifact, summarize_run
from evals.dashboard import render_dashboard


def write_result(tmp_path, name, data):
    path = tmp_path / name
    path.write_text(json.dumps(data), encoding="utf-8")
    return path


def test_saved_artifact_shapes_and_paired_metrics(tmp_path):
    left = write_result(
        tmp_path,
        "baseline.json",
        {
            "model": "model",
            "prompt": "v24",
            "runs": [
                {"case_id": "A", "outcome": "dung", "ms": 200, "input_tokens": 100, "cached_tokens": 80, "guard_notes": []},
                {"case_id": "B", "outcome": "hoi", "ms": 100, "tool_failures": [], "input_tokens": 300, "cached_tokens": 30},
                {"case_id": "C", "outcome": "dung"},
            ],
        },
    )
    right = write_result(
        tmp_path,
        "new.json",
        {
            "model": [
                {"case_id": "A", "passed": True, "ms": 400, "input_tokens": 200, "cached_tokens": 180, "selection_correct": False},
                {"case_id": "B", "outcome": "dung", "tool_failures": ["tool: issue"], "tools": ["tool"]},
                {"case_id": "D", "outcome": "sai", "ms": 10000},
            ]
        },
    )
    (base,) = load_artifact(left)
    (candidate,) = load_artifact(right, "No retrieval")
    assert candidate.label == "No retrieval"
    report = compare_runs(base, candidate)
    assert report["matched"] == ["A", "B"]
    assert report["baseline_only"] == ["C"]
    assert report["variant_only"] == ["D"]
    assert report["outcome_changes"] == [{"case_id": "B", "baseline": "clarify", "variant": "correct"}]
    metrics = report["metrics"]
    assert metrics["latency_p95"]["delta"] == 200
    assert metrics["latency_p95"]["baseline"]["observed"] == 1
    assert metrics["latency_p95"]["baseline"]["total"] == 2
    assert metrics["pass"]["delta"] == 50
    assert metrics["cache"]["delta"] == 10
    assert metrics["tool_failures"]["delta"] == 100
    assert metrics["tool_failure_calls"]["delta"] is None
    assert metrics["guard"]["baseline"]["value"] is None
    assert metrics["selection_accuracy"]["delta"] is None
    assert summarize_run(candidate)["metrics"]["selection_accuracy"]["value"] == 0
    assert summarize_run(base)["metrics"]["cache"]["value"] == 27.5


def test_measured_zero_differs_from_unavailable(tmp_path):
    source = write_result(
        tmp_path,
        "fake.json",
        {
            "fake": [
                {"case_id": "A", "guard_notes": [], "ms": 0, "tools": [], "tool_failures": [], "input_tokens": 0, "cached_tokens": 0},
                {"case_id": "B", "split": "held-out", "variant": "context", "input_tokens": 200, "cached_tokens": 0},
            ]
        },
    )
    (run,) = load_artifact(source)
    summary = summarize_run(run)
    assert run.variant == "context"
    assert summary["splits"]["held-out"]["total"] == 1
    assert summary["metrics"]["cache"]["value"] == 0
    assert summary["metrics"]["cache"]["observed"] == 1
    assert summary["metrics"]["latency_p95"]["value"] == 0
    assert summary["metrics"]["guard"]["value"] == 0
    assert summary["metrics"]["tool_failures"]["value"] == 0
    for key in ("tool_failure_calls", "wrong", "clarification", "pass"):
        assert summary["metrics"][key]["value"] is None


def test_duplicate_case_id_is_rejected(tmp_path):
    path = write_result(tmp_path, "duplicate.json", {"model": [{"case_id": "A"}, {"case_id": "A"}]})
    with pytest.raises(ValueError, match="duplicate case_id"):
        load_artifact(path)


def test_dashboard_embeds_data_as_json_and_hashes_executable_assets(tmp_path):
    untrusted = '</script><img src=x onerror="alert(1)"> & Việt'
    path = write_result(tmp_path, "unsafe.json", {"model": [{"case_id": "A", "text": untrusted}]})
    page = render_dashboard(load_artifact(path, untrusted))
    assert untrusted not in page
    payload = re.search(r'<script id="report-data" type="application/json">(.*?)</script>', page).group(1)
    data = json.loads(payload)
    assert data["runs"][0]["label"] == untrusted
    assert data["runs"][0]["cases"][0]["details"]["text"] == untrusted
    script = re.search(r"<script>(.*?)</script>", page, re.S).group(1)
    css = re.search(r"<style>(.*?)</style>", page, re.S).group(1)
    for asset in (script, css):
        digest = b64encode(hashlib.sha256(asset.encode("utf-8")).digest()).decode("ascii")
        assert f"'sha256-{digest}'" in page
