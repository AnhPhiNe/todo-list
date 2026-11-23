"""Chạy bộ đánh giá trên một hay nhiều mô hình rồi in bảng so sánh.

    python -m evals.run --models gpt-5.6-terra,gpt-5.6-luna,gpt-5.6-sol
    python -m evals.run --fake            # chạy thử khung đánh giá bằng mô hình giả, không tốn tiền
    python -m evals.run --only S01,X01    # chỉ vài ca

Giá (USD mỗi triệu token) truyền qua --price "tên=đầu_vào:đầu_ra" nếu muốn ước chi phí.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import time
from pathlib import Path

from app.config import get_settings
from app.llm import RuleModel, make_model

from .harness import dump, load_cases, run_case, summarize, to_markdown

RESULTS = Path(__file__).with_name("results")


async def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--models", default="")
    ap.add_argument("--fake", action="store_true")
    ap.add_argument("--only", default="")
    ap.add_argument("--price", action="append", default=[])
    ap.add_argument("--concurrency", type=int, default=4)
    args = ap.parse_args()

    cases = load_cases()
    if args.only:
        keep = set(args.only.split(","))
        cases = [c for c in cases if c["id"] in keep]
    prices = {p.split("=")[0]: tuple(map(float, p.split("=")[1].split(":"))) for p in args.price}

    settings = get_settings()
    names = ["fake"] if args.fake else [m for m in args.models.split(",") if m] or [settings.openai_model]
    rows, all_runs = [], {}
    for name in names:
        sem = asyncio.Semaphore(args.concurrency)

        async def one(case, name=name, sem=sem):
            async with sem:
                model = RuleModel() if name == "fake" else make_model(settings, name)
                return await run_case(model, case, settings.max_steps)

        runs = await asyncio.gather(*(one(c) for c in cases))
        pin, pout = prices.get(name, (None, None))
        rows.append(summarize(name, runs, pin, pout))
        all_runs[name] = runs
        print(f"{name}: {rows[-1]['pass']} qua ({len(runs)} ca)")

    md = to_markdown(rows, all_runs)
    print("\n" + md)
    RESULTS.mkdir(exist_ok=True)
    stamp = time.strftime("%Y%m%d-%H%M%S")
    (RESULTS / f"{stamp}.json").write_text(
        json.dumps({n: dump(r) for n, r in all_runs.items()}, ensure_ascii=False, indent=1), encoding="utf-8"
    )
    (RESULTS / "latest.md").write_text(md, encoding="utf-8")


if __name__ == "__main__":
    asyncio.run(main())
