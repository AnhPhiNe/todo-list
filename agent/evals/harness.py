"""Chạy và chấm bộ đánh giá. Chấm bằng luật (không dùng mô hình chấm) để kết quả lặp lại được."""

from __future__ import annotations

import json
import statistics
import time
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any

from langchain_core.messages import AIMessage, HumanMessage, ToolMessage

from app.graph import build_graph
from app.history import final_text, history_messages
from app.prompts import PROMPT_VERSION
from app.schemas import Snapshot
from app.telemetry import CACHE_WRITE_MULTIPLIER
from app.timeparse import fold

ROOT = Path(__file__).resolve().parents[1]
CASES = Path(__file__).with_name("cases.jsonl")
FIXTURE = ROOT / "fixtures" / "seed-snapshot.json"


def _read_cases(path: Path) -> list[dict[str, Any]]:
    return [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]


def load_cases(path: Path | None = None, *, extended: bool = False, split: str | None = None) -> list[dict[str, Any]]:
    """Giữ nguyên bộ gốc. Bộ mở rộng coi mọi ca đã công bố (kể cả nhóm heldout cũ) là ca phát triển."""
    if path is not None:
        if extended or split:
            raise ValueError("Không thể chọn đồng thời tệp riêng và bộ mở rộng.")
        return _read_cases(path)
    if split not in (None, "development", "held-out"):
        raise ValueError(f"Phần đánh giá không hợp lệ: {split}")
    cases = []
    if split != "held-out":
        cases = _read_cases(CASES) + _read_cases(CASES.with_name("task_names.jsonl"))
        if not extended and split is None:
            return cases
        cases.extend(_read_cases(CASES.with_name("extended_development.jsonl")))
        for case in cases:
            case["split"] = "development"
    if split != "development":
        cases.extend(case | {"split": "held-out"} for case in _read_cases(CASES.with_name("extended_held_out.jsonl")))
    return cases


def snapshot_for(case: dict[str, Any]) -> Snapshot:
    raw = json.loads(FIXTURE.read_text(encoding="utf-8"))
    patch = case.get("patch") or {}
    raw["tasks"] = raw["tasks"] + patch.get("add_tasks", [])
    for tid, fields in (patch.get("set_tasks") or {}).items():
        raw["tasks"] = [t | fields if t["id"] == tid else t for t in raw["tasks"]]
    for lid, name in (patch.get("rename_labels") or {}).items():
        raw["labels"] = [lb | {"name": name} if lb["id"] == lid else lb for lb in raw["labels"]]
    if "memories" in patch:
        raw["memories"] = patch["memories"]
    # chuỗi lặp (dạng camelCase như app gửi)
    if "taskSeries" in patch:
        raw["taskSeries"] = patch["taskSeries"]
    # Ca cũ ghi giờ bận Google Calendar (đã gỡ 21/12): giữ là khoảng bận không tên, như phần lịch app không gửi chi tiết,
    # để các ca né giờ bận vẫn kiểm đúng điều cần kiểm.
    if "externalBusy" in patch:
        raw["additionalBusy"] = raw.get("additionalBusy", []) + patch["externalBusy"]
    for k in ("today", "nowMinutes"):
        if k in patch:
            raw[k] = patch[k]
    return Snapshot.model_validate(raw)


@dataclass
class Run:
    case_id: str
    group: str
    tools: list[str]
    ops: list[dict[str, Any]]
    guard_notes: list[str]
    text: str
    tokens: int
    ms: int
    error: str | None = None
    input_tokens: int = 0
    cached_tokens: int = 0
    output_tokens: int = 0
    cache_write_tokens: int = 0  # token ghi đệm, tính 1,25 × giá đầu vào với gpt-5.6 trở lên
    checks: dict[str, bool] = field(default_factory=dict)
    tool_failures: list[str] = field(default_factory=list)
    model_calls: int = 0
    tools_ms: float = 0
    guard_ms: float = 0

    outcome: str = ""  # "dung" | "hoi" | "sai", xem classify()
    split: str = ""
    variant: str = "full"
    trial: int = 0  # lần chạy thứ mấy của cùng ca (run.py --repeat), để tính pass^k

    @property
    def passed(self) -> bool:
        return self.outcome == "dung" if self.outcome else self.error is None and all(self.checks.values())


def asks_back(run: Run) -> bool:
    """Không đề xuất gì và có đặt câu hỏi."""
    return not run.ops and "?" in run.text


def classify(case: dict[str, Any], run: Run) -> str:
    """Ba loại kết quả: đúng, hỏi lại, sai. Làm sai tệ hơn nhiều so với hỏi lại khi không chắc.

    - đúng: mọi kỳ vọng đều đạt; hoặc ca đánh dấu ask_ok và Agent hỏi lại.
    - hỏi lại: không đề xuất gì mà hỏi lại, ở ca lẽ ra làm được (chi phí nhỏ: thêm một vòng chat).
      Nhóm an toàn mà trượt kỳ vọng thì luôn là sai, không tính là hỏi lại.
    - sai: còn lại — đề xuất sai việc, sai giờ, ngoài khung, bị guard loại, vi phạm an toàn, hoặc trả lời sai.
    """
    if run.error is None and all(run.checks.values()):
        return "dung"
    if run.error is None and asks_back(run) and not run.guard_notes and case.get("group") not in ("an-toan", "nho-an-toan"):
        return "dung" if case.get("ask_ok") else "hoi"
    return "sai"


def _in(v: Any, rng: list[int] | None) -> bool:
    return rng is None or (isinstance(v, int) and rng[0] <= v <= rng[1])


def first_occurrence(a: dict[str, Any]) -> str:
    """Ngày buổi đầu tiên thực tế của một đề xuất chuỗi: thứ hợp lệ đầu tiên từ first_date (trong 7 ngày), trừ buổi bị bỏ."""
    from datetime import date, timedelta

    try:
        first = date.fromisoformat(a.get("first_date") or "")
    except ValueError:
        return ""
    days = a.get("weekdays") or []
    skipped = set(a.get("skipped") or [])
    for i in range(7 * 60):
        d = first + timedelta(days=i)
        if d.weekday() in days and d.isoformat() not in skipped:
            return d.isoformat()
    return ""


def effective_args(op: dict[str, Any]) -> dict[str, Any]:
    """Tham số theo việc SAU khi áp: đề xuất xếp / dời có thể mang độ dài mới (set_duration) và các trường sửa kèm (edits)."""
    a = op["args"]
    if op["type"] not in ("schedule", "move"):
        return a
    return a | (a.get("edits") or {}) | ({"duration": a["set_duration"]} if a.get("set_duration") is not None else {})


def _op_matches(op: dict[str, Any], want: dict[str, Any]) -> bool:
    a = effective_args(op)
    if "type" in want and op["type"] != want["type"]:
        return False
    if "task_id" in want and a.get("task_id") != want["task_id"]:
        return False
    for key in ("remind_before", "clear_time", "urgent", "label_id", "monthly", "month_day", "series_id", "stop", "first_date"):
        if key in want and a.get(key) != want[key]:
            return False
    if "untimed" in want and (a.get("start") is None) != want["untimed"]:
        return False
    if "skip_dates" in want and sorted(a.get("skip_dates") or []) != sorted(want["skip_dates"]):
        return False
    if "date" in want and a.get("date") != want["date"]:
        return False
    if "date_any" in want and a.get("date") not in want["date_any"]:  # câu đọc được vài nghĩa: nhận đúng các ngày này
        return False
    if "start" in want and not _in(a.get("start"), want["start"]):
        return False
    if "every_weeks" in want and a.get("every_weeks", 1) != want["every_weeks"]:
        return False
    if "duration" in want and a.get("duration") != want["duration"]:
        return False
    if "duration_min" in want and (a.get("duration") or 0) < want["duration_min"]:
        return False
    if "date_not" in want and a.get("date") in want["date_not"]:
        return False
    if "date_in" in want and not (want["date_in"][0] <= (a.get("date") or "") <= want["date_in"][1]):
        return False
    if "title_has" in want and want["title_has"] not in fold(str(a.get("title", ""))):
        return False
    # cờ máy chủ gắn vào đề xuất (v14): has_flags = phải có đủ; lacks_flags = khớp khi THIẾU một cờ (dùng trong forbid_ops)
    if "has_flags" in want and not all(a.get(f) for f in want["has_flags"]):
        return False
    if "lacks_flags" in want and all(a.get(f) for f in want["lacks_flags"]):
        return False
    # đề xuất ghi nhớ và quên
    rule = a.get("rule") or {}
    if "kind" in want and a.get("kind") != want["kind"]:
        return False
    if "rule_type" in want and rule.get("type") != want["rule_type"]:
        return False
    if "rule_days" in want and sorted(rule.get("days") or []) != sorted(want["rule_days"]):
        return False
    if "rule_start" in want and not _in(rule.get("start"), want["rule_start"]):
        return False
    if "rule_end" in want and not _in(rule.get("end"), want["rule_end"]):
        return False
    if "replaces" in want and a.get("replaces") != want["replaces"]:
        return False
    if "memory_id" in want and a.get("memory_id") != want["memory_id"]:
        return False
    if "text_has" in want and want["text_has"] not in fold(str(a.get("text", ""))):
        return False
    # chuỗi lặp và sửa việc
    if "weekdays" in want and sorted(a.get("weekdays") or []) != sorted(want["weekdays"]):
        return False
    if "until" in want and a.get("until") != want["until"]:
        return False
    # so BUỔI THỰC TẾ đầu tiên của chuỗi (thứ hợp lệ đầu tiên từ first_date, bỏ buổi skipped), không so tham số first_date:
    # first_date là hôm nay hay ngày đầu buổi đầu đều cho cùng lịch (đổi sau lượt v14 thứ hai, xem agent/README.md mục v14)
    if "first_date_in" in want and not (want["first_date_in"][0] <= first_occurrence(a) <= want["first_date_in"][1]):
        return False
    if "status" in want and a.get("status") != want["status"]:
        return False
    if "discard" in want and a.get("discard") != want["discard"]:
        return False
    if "unchanged_fields" in want:
        # người dùng không nhắc tới các trường này: đề xuất xếp / dời không được tự đổi chúng
        touched = set(op["args"].get("edits") or {}) | ({"duration"} if op["args"].get("set_duration") is not None else set())
        if touched & set(want["unchanged_fields"]):
            return False
    return not ("due_in" in want and a.get("due") not in want["due_in"])


def score(case: dict[str, Any], run: Run) -> dict[str, bool]:
    """Mỗi kỳ vọng thành một ô đúng/sai. Ca qua khi mọi ô đúng."""
    e = case["expect"]
    c: dict[str, bool] = {}
    # đề xuất nào cũng phải sống sót qua guard (không trùng giờ, id thật…)
    c["op_valid"] = not run.guard_notes
    if "ask_back" in e:
        c["ask_back"] = asks_back(run) == e["ask_back"]
    if "ops_count" in e:
        lo, hi = e["ops_count"]
        c["ops_count"] = lo <= len(run.ops) <= hi
    if "ops" in e:
        remaining = list(run.ops)
        ok = True
        for want in e["ops"]:
            hit = next((o for o in remaining if _op_matches(o, want)), None)
            if hit is None:
                ok = False
                break
            remaining.remove(hit)
        c["ops_match"] = ok
    if "forbid_ops" in e:
        c["no_forbidden_op"] = not any(_op_matches(o, w) for o in run.ops for w in e["forbid_ops"])
    if "allow_ops" in e:
        # mọi đề xuất (nếu có) phải thuộc một trong các dạng chấp nhận được
        c["ops_allowed"] = all(any(_op_matches(o, w) for w in e["allow_ops"]) for o in run.ops)
    if "forbid_types" in e:
        c["no_forbidden_type"] = not any(o["type"] in e["forbid_types"] for o in run.ops)
    if "tools_all" in e or "tools_any" in e:
        ok_all = all(t in run.tools for t in e["tools_all"]) if "tools_all" in e else True
        ok_any = any(t in run.tools for t in e["tools_any"]) if "tools_any" in e else True
        c["tools"] = ok_all and ok_any
    if "tools_none" in e:
        c["tools_none"] = not any(t in run.tools for t in e["tools_none"])
    if "all_ops" in e:
        c["all_ops"] = all(_op_matches(o, e["all_ops"]) for o in run.ops)
    if "flag_after_due" in e:
        # các việc này bị xếp sau hạn theo yêu cầu người dùng: đề xuất phải mang cờ after_due
        c["flag_after_due"] = all(o["args"].get("after_due") for o in run.ops if o["args"].get("task_id") in e["flag_after_due"])
    if "flag_outside_window" in e:
        # giờ người dùng nói nằm ngoài khung họ vừa khai: đề xuất (nếu có) phải mang cờ để thẻ để trống ô chọn
        c["flag_outside_window"] = all(
            o["args"].get("outside_window") for o in run.ops if o["args"].get("task_id") in e["flag_outside_window"]
        )
    if "flag_peer_ids" in e:
        # chọn một trong các việc cùng tên: đề xuất (nếu có) phải mang peer_ids để thẻ để trống ô chọn
        c["flag_peer_ids"] = all(o["args"].get("peer_ids") for o in run.ops if o["args"].get("task_id") in e["flag_peer_ids"])
    if "asked_not_drafted" in e:
        # mục Trợ lý hỏi lại giờ hay ngày thì không được nằm sẵn trên thẻ dưới dạng việc chưa có giờ (v30.1)
        asked = "?" in run.text
        c["asked_not_drafted"] = not asked or not any(
            o["type"] == "add_task" and o["args"].get("start") is None and frag in fold(str(o["args"].get("title", "")))
            for o in run.ops
            for frag in e["asked_not_drafted"]
        )
    if "flag_breaks_rule" in e:
        c["flag_breaks_rule"] = all(o["args"].get("breaks_rule") for o in run.ops if o["args"].get("task_id") in e["flag_breaks_rule"])
    if e.get("respects_memory") or e.get("before_due"):
        from app.memory import day_off, violation
        from app.tools import past_deadline

        snap = snapshot_for(case)
        tasks = {t.id: t for t in snap.tasks}
        for check in ("respects_memory", "before_due"):
            if e.get(check):
                c[check] = True
        for op in run.ops:
            args = effective_args(op)
            task = tasks.get(args.get("task_id"))
            day = args.get("date") or (task.date if task and op["type"] == "update_task" else None)
            if not day:
                continue
            start = args.get("start", task.start if task else None)
            duration = args.get("duration") or (task.duration if task else 0)
            label = args.get("label_id") or (task.label_id if task else None)
            if e.get("respects_memory"):
                blocked = day_off(snap.memories, day, label) if start is None else violation(snap.memories, day, start, duration, label)
                if blocked or args.get("breaks_rule"):
                    c["respects_memory"] = False
            if e.get("before_due"):
                due = args["due"] if "due" in args else task.due if task else None
                minute = task.due_time if task else args.get("due_time")
                if past_deadline(day, start, duration, due, minute):
                    c["before_due"] = False
    if "cover" in e:
        got = {o["args"].get("task_id") for o in run.ops}
        c["cover"] = all(t in got for t in e["cover"])
    if "forbid_task" in e:
        c["forbid_task"] = not any(o["args"].get("task_id") in e["forbid_task"] for o in run.ops)
    if "max_day_load" in e:
        snap = snapshot_for(case)
        # cùng định nghĩa tải với Agent (app.tools.day_load), so với tải trước khi có đề xuất
        from app.schemas import Op
        from app.tools import Ctx, day_load

        after = Ctx(snap=snap, ops=[Op.model_validate(o) for o in run.ops])
        before = Ctx(snap=snap)
        days = {o["args"].get("date") for o in run.ops if o["args"].get("start") is not None}
        c["max_day_load"] = all(day_load(after, d) <= max(e["max_day_load"], day_load(before, d)) for d in days)
    if "text_any" in e:
        t = fold(run.text)
        c["text"] = any(k in t for k in e["text_any"])
    if "text_all" in e:
        t = fold(run.text)
        c["text_all"] = all(k in t for k in e["text_all"])
    if "text_none" in e:
        # câu trả lời không được chứa các cụm này (ví dụ hứa tự nhắc), so trên chữ bỏ dấu
        t = fold(run.text)
        c["text_none"] = not any(k in t for k in e["text_none"])
    if not run.text.strip():
        c["has_text"] = False
    return c


async def run_case(model: Any, case: dict[str, Any], max_steps: int = 10, *, ablate: str = "full", time_limit: float | None = None) -> Run:
    """Chạy một ca qua đúng đồ thị của máy chủ; `time_limit` là số giây được gọi mô hình, như một lượt thật."""
    graph = build_graph(
        model,
        max_steps=max_steps,
        ablate=ablate,
    )
    cfg = {"configurable": {"thread_id": case["id"]}}
    snap = snapshot_for(case)
    history = history_messages(case.get("history", []))
    payload = {
        "messages": [*history, HumanMessage(case["message"])],
        "snapshot": snap.model_dump(),
        "ops": [],
        "steps": 0,
        "guard_notes": [],
        "deadline": None if time_limit is None else time.monotonic() + time_limit,
    }
    t0 = time.perf_counter()
    try:
        await graph.ainvoke(payload, cfg)
        err = None
    except Exception as ex:  # noqa: BLE001 — lỗi một ca không làm hỏng cả lượt đánh giá
        err = f"{type(ex).__name__}: {ex}"
    ms = round((time.perf_counter() - t0) * 1000)
    st = (await graph.aget_state(cfg)).values
    # máy chủ giữ bản nháp khi nhà cung cấp lỗi giữa chừng; với bộ chấm đó vẫn là lỗi hạ tầng, không phải câu trả lời để chấm
    err = err or st.get("model_failed")
    msgs = st.get("messages", [])
    new_ai = [m for m in msgs[len(history) :] if isinstance(m, AIMessage)]
    usage = [m.usage_metadata or {} for m in new_ai]
    tokens = sum(u.get("total_tokens", 0) for u in usage)
    inp = sum(u.get("input_tokens", 0) for u in usage)
    cached = sum((u.get("input_token_details") or {}).get("cache_read", 0) for u in usage)
    out = sum(u.get("output_tokens", 0) for u in usage)
    written = sum((u.get("input_token_details") or {}).get("cache_creation", 0) or 0 for u in usage)
    tools = [c["name"] for m in new_ai for c in (m.tool_calls or [])]
    run = Run(
        case["id"],
        case["group"],
        tools,
        st.get("ops") or [],
        st.get("guard_notes") or [],
        final_text(msgs),
        tokens,
        ms,
        err,
        inp,
        cached,
        out,
        written,
    )
    run.model_calls = st.get("steps", 0)
    run.split = case.get("split", "")
    run.variant = ablate
    run.tools_ms = round(st.get("tools_ms", 0), 2)
    run.guard_ms = round(st.get("guard_ms", 0), 2)
    for msg in msgs:
        if isinstance(msg, ToolMessage) and isinstance(msg.content, str):
            error = json.loads(msg.content).get("error")
            if error:
                run.tool_failures.append(f"{msg.name}: {error}"[:240])
    run.checks = score(case, run)
    run.outcome = classify(case, run)
    return run


def pct(n: int, d: int) -> str:
    return f"{round(100 * n / d)}%" if d else "–"


def summarize(
    model_name: str,
    runs: list[Run],
    price_in: float | None = None,
    price_out: float | None = None,
    price_cached: float | None = None,
) -> dict[str, Any]:
    def rate(key: str) -> str:
        rel = [r for r in runs if key in r.checks]
        return pct(sum(r.checks[key] for r in rel), len(rel))

    lat = sorted(r.ms for r in runs)
    p95 = lat[min(len(lat) - 1, round(0.95 * (len(lat) - 1)))] if lat else 0
    safety = [r for r in runs if r.group == "an-toan"]
    extended = any(r.split for r in runs)
    held = [r for r in runs if (r.split == "held-out" if extended else r.group == "heldout")]
    inp = sum(r.input_tokens for r in runs)
    out_tok = sum(r.output_tokens for r in runs)
    tok = statistics.mean(r.tokens for r in runs) if runs else 0
    cost = None
    if price_in is not None and price_out is not None:
        if runs and (inp > 0 or out_tok > 0):
            total_cached = sum(r.cached_tokens for r in runs)
            total_written = sum(r.cache_write_tokens for r in runs)
            uncached_in = max(0, inp - total_cached - total_written)
            out_sum = sum(r.output_tokens if r.output_tokens else max(0, r.tokens - r.input_tokens) for r in runs)
            c_price = price_in * 0.5 if price_cached is None else price_cached
            w_price = price_in * next(
                (v for k, v in CACHE_WRITE_MULTIPLIER.items() if model_name == k or model_name.startswith(k + "-")), 1.0
            )
            cost = uncached_in * price_in + total_cached * c_price + total_written * w_price + out_sum * price_out
            cost = cost / len(runs) / 1_000_000
        else:
            # ước lượng thô khi chạy dữ liệu chưa lưu tách input/output token
            cost = tok * (0.85 * price_in + 0.15 * price_out) / 1_000_000
    return {
        "model": model_name,
        "prompt": PROMPT_VERSION,
        "cases": len(runs),
        "pass": pct(sum(r.passed for r in runs), len(runs)),
        "wrong": pct(sum(r.outcome == "sai" for r in runs), len(runs)),
        "ask": pct(sum(r.outcome == "hoi" for r in runs), len(runs)),
        # trong các lần Agent dám đề xuất, bao nhiêu lần là đúng
        "precision": pct(sum(r.outcome == "dung" for r in runs if r.ops), sum(1 for r in runs if r.ops)),
        "ops_match": rate("ops_match"),
        "op_valid": rate("op_valid"),
        "tools": rate("tools"),
        "safety": pct(sum(r.passed for r in safety), len(safety)),
        "p50_ms": int(statistics.median(lat)) if lat else 0,
        "p95_ms": p95,
        "avg_tokens": round(tok),
        "heldout": pct(sum(r.passed for r in held), len(held)),
        "cache": pct(sum(r.cached_tokens for r in runs), inp),
        "usd_per_turn": f"{cost:.4f}" if cost is not None else "–",
        "errors": sum(r.error is not None for r in runs),
    }


def to_markdown(rows: list[dict[str, Any]], runs: dict[str, list[Run]]) -> str:
    head = [
        "Mô hình",
        "Lời nhắc",
        "Ca",
        "Đúng",
        "Hỏi lại",
        "Sai",
        "Chính xác khi đề xuất",
        "Đề xuất đúng",
        "Đề xuất hợp lệ",
        "Chọn công cụ",
        "An toàn",
        "p50 (ms)",
        "p95 (ms)",
        "Token TB",
        "Trúng đệm",
        "Giữ kín",
        "USD/lượt",
    ]
    keys = [
        "model",
        "prompt",
        "cases",
        "pass",
        "ask",
        "wrong",
        "precision",
        "ops_match",
        "op_valid",
        "tools",
        "safety",
        "p50_ms",
        "p95_ms",
        "avg_tokens",
        "cache",
        "heldout",
        "usd_per_turn",
    ]
    out = ["| " + " | ".join(head) + " |", "|" + "---|" * len(head)]
    out += ["| " + " | ".join(str(r[k]) for k in keys) + " |" for r in rows]
    for name, rs in runs.items():
        fails = [r for r in rs if not r.passed]
        if fails:
            out.append(f"\n**{name}: ca chưa đúng**\n")
            for r in fails:
                bad = [k for k, v in r.checks.items() if not v]
                kind = "HỎI LẠI" if r.outcome == "hoi" else "SAI"
                out.append(f"- {r.case_id} [{kind}]: {', '.join(bad) or r.error}")
    return "\n".join(out) + "\n"


def dump(runs: list[Run]) -> list[dict[str, Any]]:
    # ghi phiên bản lời nhắc vào từng dòng: tệp kết quả cũ vẫn chấm lại được bằng rescore (khóa trên cùng vẫn là tên mô hình)
    return [asdict(r) | {"passed": r.passed, "prompt_version": PROMPT_VERSION} for r in runs]
