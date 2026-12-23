"""Chạy bộ đánh giá trên một hay nhiều mô hình rồi in bảng so sánh.

    python -m evals.run --models gpt-6-luna --effort medium,high   # mỗi mức suy luận chạy riêng, báo cáo ghi gpt-6-luna@medium…
    python -m evals.run --fake            # chạy thử khung đánh giá bằng mô hình giả, không tốn tiền
    python -m evals.run --only S01,X01    # chỉ vài ca
    python -m evals.run --fake --extended # tất cả 448 ca, mặc định vẫn là 166
    python -m evals.run --development     # 356 ca đã công bố và phát triển
    python -m evals.run --held-out        # 89 ca dành cho lần đo cuối
    python -m evals.run --development --ablate memory

Giá (USD mỗi triệu token) truyền qua --price "tên=đầu_vào:đầu_ra[:đệm]" nếu muốn ước chi phí.
"""

from __future__ import annotations

import argparse
import asyncio
import json
import os
import random
import time
from pathlib import Path

from app.budget import MODEL_DEADLINE_S
from app.config import get_settings
from app.llm import RuleModel, make_model

from .harness import dump, load_cases, run_case, summarize, to_markdown
from .metrics import compute_metrics, format_markdown, legacy_ids

RESULTS = Path(__file__).with_name("results")


class Progress:
    """Thanh tiến độ: mỗi ca xong in một dòng và ghi nối vào results/progress.txt.

    Theo dõi khi chạy nền:  Get-Content agent/evals/results/progress.txt -Wait   (PowerShell)
    """

    WIDTH = 24

    def __init__(self, name: str, total: int):
        self.name, self.total, self.done, self.passed = name, total, 0, 0
        self.t0 = time.perf_counter()
        RESULTS.mkdir(exist_ok=True)
        self.file = RESULTS / "progress.txt"
        self.file.write_text(f"{name}: bắt đầu {total} ca\n", encoding="utf-8")

    def tick(self, run, label: str | None = None) -> None:  # type: ignore[no-untyped-def]
        self.done += 1
        self.passed += run.passed
        elapsed = time.perf_counter() - self.t0
        eta = elapsed / self.done * (self.total - self.done)
        fill = round(self.WIDTH * self.done / self.total)
        bar = "█" * fill + "░" * (self.WIDTH - fill)
        mark = "✓" if run.passed else "✗"
        line = (
            f"{label or self.name} [{bar}] {self.done}/{self.total} · {run.case_id} {mark} {run.ms / 1000:.1f}s"
            f" · qua {self.passed}/{self.done} · còn ~{eta:.0f}s"
        )
        print(line, flush=True)
        with self.file.open("a", encoding="utf-8") as f:
            f.write(line + "\n")


async def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--models", default="")
    ap.add_argument(
        "--effort", default="", help="mức suy luận, cách nhau dấu phẩy (medium,high); mỗi mức chạy riêng như một mô hình tên@mức"
    )
    ap.add_argument("--fake", action="store_true")
    ap.add_argument("--extended", action="store_true", help="dùng bộ mở rộng (448 ca)")
    splits = ap.add_mutually_exclusive_group()
    splits.add_argument("--development", dest="split", action="store_const", const="development", help="chỉ 356 ca phát triển")
    splits.add_argument("--held-out", dest="split", action="store_const", const="held-out", help="chỉ 89 ca giữ riêng để đánh giá")
    ap.add_argument(
        "--ablate",
        choices=("full", "context", "memory"),
        default="full",
        help="tắt riêng một thành phần để so với cấu hình đầy đủ (full)",
    )
    ap.add_argument("--cases", default="", help="chạy một tệp ca riêng (.jsonl), vd. evals/dev_v2_sonnet.jsonl")
    ap.add_argument("--only", default="")
    ap.add_argument("--group", default="", help="chỉ chạy các nhóm này, cách nhau dấu phẩy (ví dụ tuan,lo-ke-hoach)")
    ap.add_argument("--price", action="append", default=[])
    ap.add_argument("--repeat", type=int, default=1, help="chạy mỗi ca k lần để đo độ ổn định pass^k (chi phí gấp k)")
    ap.add_argument(
        "--concurrency", type=int, default=16, help="số ca chạy cùng lúc, chung cho mọi mô hình và mức suy luận (429 thì tự chờ, chạy lại)"
    )
    ap.add_argument("--fail-on-error", action="store_true")
    ap.add_argument("--retries", type=int, default=8, help="số lần tự chờ rồi chạy lại ca khi chạm giới hạn tốc độ (429, token mỗi phút)")
    ap.add_argument("--prod", action="store_true", help="gọi như máy chủ thật: Responses API, trần MAX_MODEL_OUTPUT_TOKENS")
    args = ap.parse_args()

    if args.cases and (args.extended or args.split):
        ap.error("--cases không dùng chung với --extended / --development / --held-out.")
    cases = load_cases(Path(args.cases)) if args.cases else load_cases(extended=args.extended, split=args.split)
    if args.only:
        keep = set(args.only.split(","))
        cases = [c for c in cases if c["id"] in keep]
    if args.group:
        groups = set(args.group.split(","))
        cases = [c for c in cases if c["group"] in groups]
    if not cases:
        ap.error("Không có ca nào phù hợp trong bộ đã chọn.")
    prices: dict[str, tuple[float, float, float | None]] = {}
    for p in args.price:
        if "=" not in p:
            ap.error(f"--price không hợp lệ: {p}")
        model_key, vals = p.split("=", 1)
        parts = [float(x) for x in vals.split(":")]
        if len(parts) == 2:
            prices[model_key] = (parts[0], parts[1], None)
        elif len(parts) == 3:
            prices[model_key] = (parts[0], parts[1], parts[2])
        else:
            ap.error(f"--price không hợp lệ: {p}")

    settings = get_settings()
    models = ["fake"] if args.fake else [m for m in args.models.split(",") if m] or [settings.openai_model]
    efforts = [e for e in args.effort.split(",") if e]
    # (tên trong báo cáo, mô hình, cấu hình): --effort cho mỗi mô hình một lượt chạy theo từng mức suy luận
    runs_for = [
        (f"{m}@{e}" if efforts and m != "fake" else m, m, settings.model_copy(update={"openai_reasoning_effort": e}) if e else settings)
        for m in models
        for e in (efforts if efforts and m != "fake" else [""])
    ]
    # Mọi mô hình, mức suy luận và lần lặp chạy chung một hàng đợi: tổng số ca cùng lúc là --concurrency.
    sem = asyncio.Semaphore(args.concurrency)

    async def one(case, trial, name, model_name, run_settings):  # type: ignore[no-untyped-def]
        async with sem:
            # Giới hạn token mỗi phút báo lỗi giữa luồng (không phải mã 429) nên thư viện không tự gọi lại: chờ rồi chạy lại cả ca.
            for attempt in range(args.retries + 1):
                model = (
                    RuleModel() if model_name == "fake" else make_model(run_settings, model_name, responses=args.prod, retries=args.retries)
                )
                run = await run_case(
                    model, case, settings.max_steps, ablate=args.ablate, time_limit=MODEL_DEADLINE_S if args.prod else None
                )
                run.trial = trial
                limited = run.error and ("Rate limit" in run.error or "rate_limit" in run.error)
                if not limited or attempt == args.retries:
                    return name, run
                # chờ tăng dần có nhiễu (1, 2, 4… tối đa 60 giây) để các luồng không cùng gọi lại một lúc
                await asyncio.sleep(min(60, 2**attempt) * (0.5 + random.random()))
            return name, run

    progress = Progress(", ".join(n for n, _, _ in runs_for), len(cases) * args.repeat * len(runs_for))
    order = {c["id"]: i for i, c in enumerate(cases)}
    collected: dict[str, list] = {n: [] for n, _, _ in runs_for}
    jobs = [one(c, t, *combo) for combo in runs_for for t in range(args.repeat) for c in cases]
    for fut in asyncio.as_completed(jobs):
        label, r = await fut
        collected[label].append(r)
        progress.tick(r, label)
    rows, all_runs = [], {}
    for name, model_name, _ in runs_for:
        runs = sorted(collected[name], key=lambda r: (order[r.case_id], r.trial))
        pin, pout, pcached = prices.get(name) or prices.get(model_name, (None, None, None))
        rows.append(summarize(name, runs, pin, pout, pcached))
        all_runs[name] = runs
        print(f"{name}: {rows[-1]['pass']} qua ({len(runs)} ca)")

    md = to_markdown(rows, all_runs)
    if args.extended or args.split or args.ablate != "full":
        selected = args.split or ("extended" if args.extended else "legacy")
        md = f"Bộ {selected} · cấu hình {args.ablate}\n\n" + md
    print("\n" + md)
    # Standard offline metrics (evals/metrics.py): infra errors leave the denominators, held-out cases only appear if they were run.
    legacy = legacy_ids()
    scored_cases = [c | {"legacy": c["id"] in legacy} for c in cases]
    metrics = {
        n: compute_metrics(dump(r), scored_cases, prices.get(n) or prices.get(n.split("@")[0]), model=n) for n, r in all_runs.items()
    }
    for n, m in metrics.items():
        print(format_markdown(m, f"{n}: standard metrics"))
    RESULTS.mkdir(exist_ok=True)
    # kèm mã tiến trình: hai lượt chạy song song xong cùng một giây không ghi đè kết quả của nhau
    stamp = f"{time.strftime('%Y%m%d-%H%M%S')}-{os.getpid()}"
    (RESULTS / f"{stamp}.json").write_text(
        json.dumps({n: dump(r) for n, r in all_runs.items()}, ensure_ascii=False, indent=1), encoding="utf-8"
    )
    (RESULTS / f"{stamp}-metrics.json").write_text(json.dumps(metrics, ensure_ascii=False, indent=1, allow_nan=False), encoding="utf-8")
    (RESULTS / "latest.md").write_text(md, encoding="utf-8")
    if args.fail_on_error:
        bad = sum(r["errors"] for r in rows)
        if bad:
            raise SystemExit(f"Có {bad} ca lỗi khi chạy đánh giá.")


if __name__ == "__main__":
    asyncio.run(main())
