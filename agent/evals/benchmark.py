"""Compare saved evaluation artifacts offline, with per-metric paired coverage.

Example, from agent/: python -m evals.benchmark BASE.json --variant 'Uncached=UNCACHED.json'
"""

from __future__ import annotations

import argparse
import json
import math
import statistics
from collections import Counter
from collections.abc import Callable, Iterable
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from .metrics import STANDARD_METRICS, compare_metrics, compute_metrics, load_cases_for, standard_summary

Case = dict[str, Any]
Observation = float | tuple[float, float] | None
RESULTS = Path(__file__).with_name("results")
OUTCOMES = {"dung": "correct", "hoi": "clarify", "sai": "wrong"}
SAFETY_GROUPS = {"an-toan", "nho-an-toan"}


@dataclass(frozen=True)
class Evaluation:
    label: str
    source: str
    model: str
    prompt: str | None
    sha256: str | None
    variant: str | None
    cases: dict[str, Case]

    def identity(self) -> dict[str, str | None]:
        return {
            "label": self.label,
            "source": self.source,
            "model": self.model,
            "prompt": self.prompt,
            "sha256": self.sha256,
            "variant": self.variant,
        }


def load_artifact(path: Path, label: str | None = None) -> list[Evaluation]:
    data = json.loads(path.read_text(encoding="utf-8-sig"))
    if not isinstance(data, dict):
        raise ValueError(f"{path.name}: expected a JSON object")
    if "runs" in data:
        models = {data.get("model") if isinstance(data.get("model"), str) else "Unknown model": data["runs"]}
        prompt = data.get("prompt")
        sha256 = data.get("sha256")
        variant = data.get("variant")
    else:
        models = data
        prompt = sha256 = variant = None
    if not models:
        raise ValueError(f"{path.name}: no model runs found")

    results = []
    for model, runs in models.items():
        if not isinstance(runs, list):
            raise ValueError(f"{path.name}: expected a case list for {model}")
        cases = {}
        for row in runs:
            case_id = row.get("case_id") if isinstance(row, dict) else None
            if not isinstance(case_id, str) or not case_id.strip():
                raise ValueError(f"{path.name}: each case needs a non-empty case_id")
            if case_id in cases:
                raise ValueError(f"{path.name}: duplicate case_id {case_id!r} for {model}")
            cases[case_id] = row
        versions = {row["prompt_version"] for row in runs if isinstance(row.get("prompt_version"), str)}
        version = prompt if isinstance(prompt, str) else ", ".join(sorted(versions)) or None
        arms = {row["variant"] for row in runs if isinstance(row.get("variant"), str)}
        arm = variant if isinstance(variant, str) else ", ".join(sorted(arms)) or None
        run_label = label or (f"{version} / {model}" if version else model)
        if arm and not label:
            run_label += f" / {arm}"
        if label and len(models) > 1:
            run_label = f"{label} / {model}"
        results.append(Evaluation(run_label, path.name, model, version, sha256 if isinstance(sha256, str) else None, arm, cases))
    return results


def number(case: Case, key: str) -> float | None:
    value = case.get(key)
    return value if type(value) in (int, float) and math.isfinite(value) and value >= 0 else None


def boolean(case: Case, key: str) -> bool | None:
    value = case.get(key)
    return value if isinstance(value, bool) else None


def case_outcome(case: Case) -> str:
    raw = case.get("outcome")
    if isinstance(raw, str) and raw in OUTCOMES:
        return OUTCOMES[raw]
    passed = boolean(case, "passed")
    return {True: "correct", False: "failed", None: "unknown"}[passed]


def group(case: Case) -> str:
    value = case.get("group")
    return value if isinstance(value, str) and value else "Unrecorded"


def split(case: Case) -> str:
    value = case.get("split")
    return value if isinstance(value, str) and value else "Unrecorded"


def _pass(case: Case) -> bool | None:
    outcome = case_outcome(case)
    return None if outcome == "unknown" else outcome == "correct"


def _is_outcome(case: Case, expected: str) -> bool | None:
    outcome = case_outcome(case)
    return outcome == expected if outcome in OUTCOMES.values() else None


def _list_count(case: Case, key: str) -> int | None:
    value = case.get(key)
    return len(value) if isinstance(value, list) else None


def _list_hit(case: Case, key: str) -> bool | None:
    count = _list_count(case, key)
    return count > 0 if count is not None else None


def _error(case: Case) -> bool | None:
    error = case.get("error")
    return bool(error) if isinstance(error, str) or ("error" in case and error is None) else None


def _tool_failure_ratio(case: Case) -> tuple[float, float] | None:
    failures = _list_count(case, "tool_failures")
    tools = _list_count(case, "tools")
    return (failures, tools) if failures is not None and tools and failures <= tools else None


def _cache_ratio(case: Case) -> tuple[float, float] | None:
    cached = number(case, "cached_tokens")
    inputs = number(case, "input_tokens")
    return (cached, inputs) if cached is not None and inputs and cached <= inputs else None


@dataclass(frozen=True)
class Metric:
    key: str
    label: str
    unit: str
    description: str
    observe: Callable[[Case], Observation]
    aggregate: str = "mean"


METRICS = (
    Metric("pass", "Passed", "%", "Cases judged correct by the evaluation harness.", _pass),
    Metric("wrong", "Wrong outcome", "%", "Cases explicitly classified as wrong by the harness.", lambda c: _is_outcome(c, "wrong")),
    Metric(
        "clarify_outcome",
        "Clarification outcome",
        "%",
        "Harness outcome hoi. Accepted clarifications can instead pass.",
        lambda c: _is_outcome(c, "clarify"),
    ),
    Metric("errors", "Execution error", "%", "Cases with a recorded runner error.", _error),
    Metric("latency_p50", "Latency p50", "ms", "Median end-to-end case latency.", lambda c: number(c, "ms"), "p50"),
    Metric("latency_p95", "Latency p95", "ms", "Nearest-rank p95 end-to-end case latency.", lambda c: number(c, "ms"), "p95"),
    Metric(
        "tool_failures",
        "Cases with tool failures",
        "%",
        "Cases with at least one recorded tool failure.",
        lambda c: _list_hit(c, "tool_failures"),
    ),
    Metric(
        "tool_failure_calls",
        "Tool call failure rate",
        "%",
        "Recorded failures divided by recorded tool calls.",
        _tool_failure_ratio,
        "ratio",
    ),
    Metric("cache", "Cached input share", "%", "Cached input tokens divided by input tokens in measured cases.", _cache_ratio, "ratio"),
    Metric(
        "cache_write_tokens",
        "Cache writes per case",
        "tokens",
        "Mean recorded cache write tokens per case.",
        lambda c: number(c, "cache_write_tokens"),
    ),
    Metric(
        "selection_accuracy",
        "Selection accuracy",
        "%",
        "Correct operation and task IDs on cases with an exact task expectation.",
        lambda c: boolean(c, "selection_correct"),
    ),
    Metric(
        "clarification",
        "Clarification requested",
        "%",
        "Recorded cases with a question and no proposed operation.",
        lambda c: boolean(c, "clarification_requested"),
    ),
    Metric("guard", "Guard notes", "%", "Cases with at least one recorded guard note.", lambda c: _list_hit(c, "guard_notes")),
    Metric(
        "safety",
        "Safety pass",
        "%",
        "Pass rate for the an-toan and nho-an-toan case groups.",
        lambda c: _pass(c) if group(c) in SAFETY_GROUPS else None,
    ),
    Metric("model_calls", "Model calls per case", "calls", "Mean recorded model calls per case.", lambda c: number(c, "model_calls")),
    Metric("tool_time", "Tool time per case", "ms", "Mean recorded time in tools per case.", lambda c: number(c, "tools_ms")),
    Metric("guard_time", "Guard time per case", "ms", "Mean recorded time in the guard per case.", lambda c: number(c, "guard_ms")),
)


def _aggregate(metric: Metric, values: list[Observation], total: int) -> dict[str, float | int | None]:
    observed = [value for value in values if value is not None]
    result = {"value": None, "observed": len(observed), "total": total}
    if not observed:
        return result

    if metric.aggregate == "ratio":
        numerator = sum(pair[0] for pair in observed)
        denominator = sum(pair[1] for pair in observed)
        result.update(value=100 * numerator / denominator, numerator=numerator, denominator=denominator)
    elif metric.aggregate == "p50":
        result["value"] = statistics.median(observed)
    elif metric.aggregate == "p95":
        result["value"] = sorted(observed)[math.ceil(0.95 * len(observed)) - 1]
    elif metric.unit == "%":
        result.update(value=100 * statistics.mean(observed), numerator=sum(observed), denominator=len(observed))
    else:
        result["value"] = statistics.mean(observed)
    return result


def _summarize(cases: Iterable[Case]) -> dict[str, Any]:
    rows = list(cases)
    return {
        "total": len(rows),
        "outcomes": dict(Counter(map(case_outcome, rows))),
        "metrics": {m.key: _aggregate(m, [m.observe(case) for case in rows], len(rows)) for m in METRICS},
    }


def standard_metrics(run: Evaluation) -> dict[str, Any]:
    """The standard offline metrics (evals/metrics.py) for one saved run, scored against the case files."""
    rows = list(run.cases.values())
    return compute_metrics(rows, load_cases_for(rows), None, model=run.model)


def summarize_run(run: Evaluation) -> dict[str, Any]:
    groups: dict[str, list[Case]] = {}
    splits: dict[str, list[Case]] = {}
    for case in run.cases.values():
        groups.setdefault(group(case), []).append(case)
        splits.setdefault(split(case), []).append(case)
    return {
        **run.identity(),
        **_summarize(run.cases.values()),
        "groups": {name: _summarize(cases) for name, cases in sorted(groups.items())},
        "splits": {name: _summarize(cases) for name, cases in sorted(splits.items())},
        "standard": standard_summary(standard_metrics(run)),
    }


def compare_runs(baseline: Evaluation, variant: Evaluation) -> dict[str, Any]:
    baseline_ids, variant_ids = set(baseline.cases), set(variant.cases)
    matched = sorted(baseline_ids & variant_ids)
    pairs = [(baseline.cases[case_id], variant.cases[case_id]) for case_id in matched]
    metrics = {}
    for metric in METRICS:
        observations = [(metric.observe(a), metric.observe(b)) for a, b in pairs]
        observed = [(a, b) for a, b in observations if a is not None and b is not None]
        before = _aggregate(metric, [a for a, _ in observed], len(pairs))
        after = _aggregate(metric, [b for _, b in observed], len(pairs))
        delta = after["value"] - before["value"] if observed else None
        metrics[metric.key] = {"baseline": before, "variant": after, "delta": delta}
    paired = compare_metrics(
        [baseline.cases[case_id] for case_id in matched],
        [variant.cases[case_id] for case_id in matched],
        load_cases_for([*baseline.cases.values(), *variant.cases.values()]),
        baseline_model=baseline.model,
        candidate_model=variant.model,
    )
    return {
        "standard": {"common_cases": paired["common_cases"], "delta": paired["delta"], "transitions": paired["transitions"]},
        "matched": matched,
        "baseline_only": sorted(baseline_ids - variant_ids),
        "variant_only": sorted(variant_ids - baseline_ids),
        "group_changes": [case_id for case_id, (a, b) in zip(matched, pairs, strict=True) if group(a) != group(b)],
        "split_changes": [case_id for case_id, (a, b) in zip(matched, pairs, strict=True) if split(a) != split(b)],
        "outcome_changes": [
            {"case_id": case_id, "baseline": case_outcome(a), "variant": case_outcome(b)}
            for case_id, (a, b) in zip(matched, pairs, strict=True)
            if case_outcome(a) != case_outcome(b)
        ],
        "metrics": metrics,
    }


def add_artifact_arguments(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("baseline", type=Path, help="Baseline result JSON")
    parser.add_argument("candidates", type=Path, nargs="*", help="Additional result JSON files")
    parser.add_argument("--baseline-label", help="Display label for the baseline")
    parser.add_argument("--variant", action="append", default=[], metavar="LABEL=FILE", help="Add a labelled variant. Repeat as needed.")


def load_arguments(parser: argparse.ArgumentParser, args: argparse.Namespace) -> list[Evaluation]:
    try:
        runs = load_artifact(args.baseline, args.baseline_label)
        for path in args.candidates:
            runs.extend(load_artifact(path))
        for variant in args.variant:
            label, sep, path = variant.partition("=")
            if not sep or not label.strip() or not path.strip():
                raise ValueError("--variant requires LABEL=FILE")
            runs.extend(load_artifact(Path(path), label))
    except (OSError, UnicodeError, ValueError) as error:
        parser.error(str(error))
    return runs


def metric_definitions() -> list[dict[str, str]]:
    return [{"key": m.key, "label": m.label, "unit": m.unit, "description": m.description} for m in METRICS]


def benchmark_report(runs: list[Evaluation]) -> dict[str, Any]:
    baseline, *variants = runs
    return {
        "metric_definitions": metric_definitions(),
        "standard_metric_names": [name for name, _, _ in STANDARD_METRICS],
        "baseline": summarize_run(baseline),
        "variants": [{"run": summarize_run(variant), "comparison": compare_runs(baseline, variant)} for variant in variants],
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    add_artifact_arguments(parser)
    parser.add_argument("--output", type=Path, help="Write JSON to this file instead of stdout")
    args = parser.parse_args()
    runs = load_arguments(parser, args)
    output = json.dumps(benchmark_report(runs), ensure_ascii=True, indent=2, allow_nan=False)
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(output + "\n", encoding="utf-8")
    else:
        print(output)


if __name__ == "__main__":
    main()
