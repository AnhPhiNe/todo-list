"""Chấm lại các lượt đã chạy với bộ kỳ vọng hiện tại, không gọi mô hình: python -m evals.rescore results/a.json ..."""

from __future__ import annotations

import argparse
import json
from dataclasses import fields
from pathlib import Path

from .harness import Run, classify, load_cases, score, summarize


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("files", type=Path, nargs="+")
    parser.add_argument("--out-dir", type=Path, help="Write new copies with recomputed scores")
    args = parser.parse_args()
    cases = {c["id"]: c for c in load_cases(split="development")}
    for path in args.files:
        data = json.loads(path.read_text(encoding="utf-8-sig"))
        models = {data["model"]: data["runs"]} if isinstance(data.get("runs"), list) else data
        for model, rows in models.items():
            runs = []
            for r in rows:
                case = cases[r["case_id"]]
                run = Run(**{f.name: r[f.name] for f in fields(Run) if f.name in r})
                run.checks = score(case, run)
                run.outcome = classify(case, run)
                if r.get("checks") != run.checks or r.get("outcome") != run.outcome:
                    print(
                        f"{run.case_id}: {r.get('outcome')} -> {run.outcome}",
                        {k: v for k, v in run.checks.items() if r.get("checks", {}).get(k) != v},
                    )
                r.update(checks=run.checks, outcome=run.outcome, passed=run.passed)
                runs.append(run)
            s = summarize(model, runs)
            fails = [f"{r.case_id}[{r.outcome}]" for r in runs if not r.passed]
            version = next((r.get("prompt_version") for r in rows if r.get("prompt_version")), "chưa ghi")
            head = f"{Path(path).name} {model} (lời nhắc {version}): đúng {s['pass']} · hỏi lại {s['ask']} · sai {s['wrong']}"
            head += f" · chính xác khi đề xuất {s['precision']}"
            print(f"{head} · p50 {s['p50_ms']} ms · p95 {s['p95_ms']} ms · token {s['avg_tokens']} · trượt {fails}")

        if args.out_dir:
            args.out_dir.mkdir(exist_ok=True, parents=True)
            with (args.out_dir / path.name).open("x", encoding="utf-8") as output:
                json.dump(data, output, ensure_ascii=False, indent=1)


if __name__ == "__main__":
    main()
