"""Chấm lại các lượt đã chạy với bộ kỳ vọng hiện tại, không gọi mô hình: python -m evals.rescore results/a.json ..."""

from __future__ import annotations

import json
import sys
from pathlib import Path

from .harness import Run, classify, load_cases, score, summarize


def main() -> None:
    cases = {c["id"]: c for c in load_cases()}
    for path in sys.argv[1:]:
        data = json.loads(Path(path).read_text(encoding="utf-8"))
        for model, rows in data.items():
            runs = []
            for r in rows:
                run = Run(
                    r["case_id"],
                    r["group"],
                    r["tools"],
                    r["ops"],
                    r["guard_notes"],
                    r["text"],
                    r["tokens"],
                    r["ms"],
                    r["error"],
                    r.get("input_tokens", 0),
                    r.get("cached_tokens", 0),
                    r.get("output_tokens", 0),
                    r.get("cache_write_tokens", 0),
                )
                if r["case_id"] not in cases:
                    continue
                run.checks = score(cases[r["case_id"]], run)
                run.outcome = classify(cases[r["case_id"]], run)
                runs.append(run)
            s = summarize(model, runs)
            fails = [f"{r.case_id}[{r.outcome}]" for r in runs if not r.passed]
            version = next((r.get("prompt_version") for r in rows if r.get("prompt_version")), "chưa ghi")
            head = f"{Path(path).name} {model} (lời nhắc {version}): đúng {s['pass']} · hỏi lại {s['ask']} · sai {s['wrong']}"
            head += f" · chính xác khi đề xuất {s['precision']}"
            print(f"{head} · p50 {s['p50_ms']} ms · p95 {s['p95_ms']} ms · token {s['avg_tokens']} · trượt {fails}")


if __name__ == "__main__":
    main()
