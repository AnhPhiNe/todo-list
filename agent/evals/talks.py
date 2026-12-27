"""Đo Trợ lý qua các cuộc chat nhiều lượt với mô hình thật, bằng đúng mã app và mã máy chủ (tests/talks/).

    python -m evals.talks --out evals/results/talks-v42 --repeat 3 --cap 0.4
    python -m evals.talks --root C:/ban-sao-v41 --out ...    # đo một bản khác (thư mục gốc có cả src/ và agent/)
    python -m evals.talks --fake --out ...                   # thử khung bằng mô hình giả, không tốn tiền

Tự dừng khi chi phí ước tính (telemetry của máy chủ) chạm --cap USD. Không ghi vết LangSmith.
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import time
import urllib.request
from pathlib import Path

from dotenv import dotenv_values

HERE = Path(__file__).resolve().parents[2]


def spent(path: Path) -> tuple[float, int]:
    if not path.exists():
        return 0.0, 0
    rows = [json.loads(x) for x in path.read_text(encoding="utf-8").splitlines() if '"turn"' in x]
    return sum(r.get("estimated_usd") or 0 for r in rows), len(rows)


def report(out: Path, usd: float) -> str:
    rows = [json.loads(x) for x in (out / "talks.jsonl").read_text(encoding="utf-8").splitlines()]
    good = [r for r in rows if not r["infra"]]
    by_id: dict[str, list[dict]] = {}
    for r in good:
        by_id.setdefault(r["id"], []).append(r)
    ms = sorted(t["ms"] for r in good for t in r["turns"])
    lines = [
        f"Cuộc chat đúng: {sum(r['ok'] for r in good)}/{len(good)} (lỗi hạ tầng {len(rows) - len(good)})",
        f"Đúng ở mọi lần chạy: {sum(all(r['ok'] for r in rs) for rs in by_id.values())}/{len(by_id)}",
    ]
    for key, name in (("clash", "tự gây trùng giờ"), ("twice", "tạo hai lần"), ("other", "đụng việc khác"), ("mismatch", "chữ khác thẻ")):
        lines.append(f"{name}: {sum(bool(r[key]) for r in good)}")
    lines.append(f"hỏi thừa: {sum(bool(r['asked']) for r in good)} lần chạy, ở {len({r['id'] for r in good if r['asked']})} cuộc")
    if ms:
        lines.append(
            f"mỗi lượt: giữa {ms[len(ms) // 2] / 1000:.1f}s, 5% chậm nhất từ {ms[int(len(ms) * 0.95)] / 1000:.1f}s · {len(ms)} lượt"
        )
    lines.append(f"chi phí ước tính: {usd:.4f} USD")
    for r in sorted(good, key=lambda r: (r["id"], r["trial"])):
        if not r["ok"]:
            why = [*r["wrong"], *(["hỏi thừa"] if r["asked"] else []), *(f"trùng {x}" for x in r["clash"])]
            why += [f"hai lần {x}" for x in r["twice"]] + [f"đụng {x}" for x in r["other"]] + r["mismatch"]
            lines.append(f"- {r['id']} #{r['trial']}: {'; '.join(why)}")
    return "\n".join(lines)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", type=Path, default=HERE)
    ap.add_argument("--out", type=Path, required=True)
    ap.add_argument("--repeat", type=int, default=1)
    ap.add_argument("--shards", type=int, default=6)
    ap.add_argument("--port", type=int, default=8123)
    ap.add_argument("--cap", type=float, default=0.4)
    ap.add_argument("--only", default="")
    ap.add_argument("--fake", action="store_true")
    a = ap.parse_args()
    root, out = a.root.resolve(), a.out.resolve()
    out.mkdir(parents=True, exist_ok=True)
    for name in ("talks.jsonl", "telemetry.jsonl", "stop"):
        (out / name).unlink(missing_ok=True)
    # khóa đọc từ agent/.env của kho này, truyền qua biến môi trường: bản sao để đo không cần chép .env
    keys = {k: v for k, v in dotenv_values(HERE / "agent" / ".env").items() if v and not k.startswith("LANG")}
    env = (
        os.environ
        | keys
        | {
            "LANGSMITH_TRACING": "false",
            "LANGCHAIN_TRACING_V2": "false",
            "PYTHONUTF8": "1",
            "RATE_LIMIT": "1000/minute",
            # giá gpt-6-luna (telemetry.MODEL_PRICING_PER_1M): thiếu giá thì máy chủ báo lỗi ở bước tính tiền
            "INPUT_USD_PER_MILLION": "0.10",
            "OUTPUT_USD_PER_MILLION": "0.50",
            "CACHED_USD_PER_MILLION": "0.01",
            "DAILY_TOKEN_CAP": "1000000000",
            "ALLOW_LOCAL_PAID_AI": "true",
            "TELEMETRY_PATH": str(out / "telemetry.jsonl"),
            **({"AGENT_FAKE": "1"} if a.fake else {}),
        }
    )
    shards = [root / "tests" / "integration" / f"talks-tam-{i}.test.tsx" for i in range(a.shards)]
    with (out / "server.log").open("w", encoding="utf-8") as log, (out / "vitest.log").open("w", encoding="utf-8") as vlog:
        cmd = [sys.executable, "-m", "uvicorn", "app.main:app", "--port", str(a.port), "--log-level", "warning"]
        server = subprocess.Popen(cmd, cwd=root / "agent", env=env, stdout=log, stderr=log)
        try:
            url = f"http://127.0.0.1:{a.port}"
            for _ in range(60):
                try:
                    urllib.request.urlopen(f"{url}/health", timeout=2).read()
                    break
                except OSError:
                    time.sleep(0.5)
            for i, f in enumerate(shards):
                f.write_text(f"import {{ shard }} from '../talks/run';\n\nshard({i}, {a.shards});\n", encoding="utf-8")
            venv = env | {
                "VITE_AGENT_URL": url, "NHIP_TALKS_OUT": str(out / "talks.jsonl"), "NHIP_TALKS_STOP": str(out / "stop"),
                "NHIP_TALKS_REPEAT": str(a.repeat), **({"NHIP_TALKS_ONLY": a.only} if a.only else {}),
            }  # fmt: skip
            vitest = ["node", "node_modules/vitest/vitest.mjs", "run", "tests/integration/talks-tam", f"--maxWorkers={a.shards}"]
            runner = subprocess.Popen(vitest, cwd=root, env=venv, stdout=vlog, stderr=vlog)
            while runner.poll() is None:
                usd, turns = spent(out / "telemetry.jsonl")
                if usd >= a.cap and not (out / "stop").exists():
                    (out / "stop").write_text(f"{usd}", encoding="utf-8")
                    print(f"Chạm trần {a.cap} USD sau {turns} lượt, dừng.", flush=True)
                time.sleep(2)
        finally:
            server.terminate()
            for f in shards:
                f.unlink(missing_ok=True)
    text = report(out, spent(out / "telemetry.jsonl")[0])
    (out / "bao-cao.md").write_text(text + "\n", encoding="utf-8")
    print(text)


if __name__ == "__main__":
    main()
