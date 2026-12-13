"""Build a standalone HTML dashboard from saved evaluation JSON files.

From agent/:
    python -m evals.dashboard evals/results/full166-20261212-163943.json
    python -m evals.dashboard BASE.json --variant 'No retrieval=CANDIDATE.json'
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
from pathlib import Path
from string import Template
from typing import Any

from .benchmark import (
    RESULTS,
    Case,
    Evaluation,
    add_artifact_arguments,
    case_outcome,
    compare_runs,
    group,
    load_arguments,
    metric_definitions,
    number,
    split,
    summarize_run,
)
from .metrics import STANDARD_METRICS

ASSETS = Path(__file__).with_name("dashboard")
DETAIL_KEYS = (
    "text",
    "error",
    "checks",
    "ops",
    "tools",
    "tool_failures",
    "guard_notes",
    "model_calls",
    "input_tokens",
    "cached_tokens",
    "cache_write_tokens",
    "output_tokens",
    "tools_ms",
    "guard_ms",
    "selection_correct",
    "clarification_requested",
)


def _case_payload(case: Case) -> dict[str, Any]:
    return {
        "id": case["case_id"],
        "group": group(case),
        "split": split(case),
        "outcome": case_outcome(case),
        "ms": number(case, "ms"),
        "details": {key: case[key] for key in DETAIL_KEYS if key in case},
    }


def dashboard_payload(runs: list[Evaluation]) -> dict[str, Any]:
    return {
        "metrics": metric_definitions(),
        "standard_metric_names": [name for name, _, _ in STANDARD_METRICS],
        "runs": [{**summarize_run(run), "cases": [_case_payload(case) for case in run.cases.values()]} for run in runs],
        "comparisons": {str(index): compare_runs(runs[0], run) for index, run in enumerate(runs) if index},
    }


def _hash(content: str) -> str:
    return base64.b64encode(hashlib.sha256(content.encode("utf-8")).digest()).decode("ascii")


def render_dashboard(runs: list[Evaluation]) -> str:
    css = (ASSETS / "report.css").read_text(encoding="utf-8")
    script = (ASSETS / "report.js").read_text(encoding="utf-8")
    template = Template((ASSETS / "report.html").read_text(encoding="utf-8"))
    payload = json.dumps(dashboard_payload(runs), ensure_ascii=False, separators=(",", ":"), allow_nan=False)
    payload = payload.replace("&", r"\u0026").replace("<", r"\u003c").replace(">", r"\u003e")
    return template.substitute(styles=css, styles_hash=_hash(css), script=script, script_hash=_hash(script), payload=payload)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    add_artifact_arguments(parser)
    parser.add_argument("--output", type=Path, default=RESULTS / "dashboard.html", help="Destination HTML file")
    args = parser.parse_args()
    runs = load_arguments(parser, args)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(render_dashboard(runs), encoding="utf-8", newline="\n")
    print(f"Dashboard written to {args.output}")


if __name__ == "__main__":
    main()
