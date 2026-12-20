"""Khóa nội dung gửi cho mô hình: mô tả công cụ, lời nhắc cố định, lời nhắc theo ảnh chụp mẫu và kết quả của một loạt lời gọi
công cụ tiêu biểu. Refactor (dời mã, đổi tên nội bộ) không được làm đổi một byte nào ở đây; đổi hành vi có chủ đích thì tạo lại:

    python -m tests.model_input_lock --write
"""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
LOCK = Path(__file__).resolve().parent / "fixtures" / "model_input.lock.json"

# (tên công cụ, tham số) chạy lần lượt trên CÙNG một ngữ cảnh, như một lượt thật
CALLS: list[tuple[str, dict[str, Any]]] = [
    ("get_tasks", {"query": "slide"}),
    ("get_tasks", {"query": "Mặt Trăng"}),
    ("get_tasks", {"series_only": True}),
    ("resolve_when", {"weekday": 2, "weeks_ahead": 1, "period": "chieu"}),
    ("get_calendar", {"date_from": "2026-11-23", "date_to": "2026-11-24"}),
    ("find_free_slots", {"date": "2026-11-23", "duration": 60}),
    ("get_day_brief", {"date": "2026-11-23"}),
    ("get_missed", {}),
    ("get_week_load", {"date_from": "2026-11-23", "days": 7}),
    ("get_focus_stats", {"days": 7}),
    ("get_habits", {}),
    ("get_goals", {}),
    ("propose_schedule", {"task_id": "t3", "date": "2026-11-23", "start": "10:00", "user_specified": True}),
    ("propose_schedule", {"task_id": "t3", "date": "2026-11-23", "start": "15:00"}),
    ("propose_schedule", {"task_id": "t1", "date": "2026-11-22", "start": "15:15"}),
    ("propose_move", {"task_id": "t20", "date": "2026-11-24", "start": "09:00"}),
    ("propose_add_task", {"title": "Đọc sách", "date": "2026-11-23", "start": "20:00", "duration": 90}),
    ("propose_add_task", {"title": "Gia hạn thẻ thư viện"}),
    ("propose_add_task", {"title": "Viết tài liệu", "duration": "1.5 tiếng"}),
    ("propose_update_task", {"task_id": "t2", "duration": 90, "urgent": False}),
    ("propose_complete", {"task_id": "t4"}),
    ("propose_week_plan", {"date_from": "2026-11-24", "date_to": "2026-11-27", "task_ids": ["t5", "t6"]}),
    ("propose_remember", {"text": "Không xếp việc sau 21:00", "rule_type": "no_after", "end": "21:00"}),
    ("propose_add_series", {"title": "Học piano", "first_date": "2026-11-24", "weekdays": [1, 3], "start": "19:00", "end": "20:00"}),
    ("propose_update_series", {"series_id": "khong-co", "stop": True}),
    ("propose_forget", {"memory_id": "khong-co"}),
    ("withdraw_pending", {"draft_ids": ["op99"], "reason": "thử"}),
    ("withdraw_pending", {"draft_ids": ["op10"], "reason": "người dùng đổi ý"}),
    ("finalize_plan", {"ready_ids": ["op2", "op3"], "deferred": [{"title": "Gọi bác An", "reason": "needs_time"}]}),
]
USER_MESSAGE = "Mai xếp slide lúc 10h, đọc sách 20h trong 1 tiếng rưỡi, và từ giờ đừng xếp việc sau 21h nhé"


def build() -> dict[str, Any]:
    from app.messages import bound_schemas
    from app.prompts import static_prompt, system_prompt
    from app.schemas import Snapshot
    from app.tools import Ctx, run_tool

    snap = Snapshot.model_validate(json.loads((ROOT / "fixtures" / "seed-snapshot.json").read_text(encoding="utf-8")))
    ctx = Ctx(snap=snap, user_message=USER_MESSAGE)
    results = [{"call": name, "args": args, "result": run_tool(ctx, name, dict(args))} for name, args in CALLS]
    return {
        "tool_schemas": bound_schemas(),
        "static_prompt": static_prompt(),
        "system_prompt": system_prompt(snap),
        "tool_results": results,
        "ops": [op.model_dump() for op in ctx.ops],
    }


def dump(data: dict[str, Any]) -> str:
    return json.dumps(data, ensure_ascii=False, indent=1, default=str) + "\n"


if __name__ == "__main__":
    if "--write" not in sys.argv:
        sys.exit("Dùng --write để tạo lại tệp khóa.")
    LOCK.parent.mkdir(exist_ok=True)
    LOCK.write_text(dump(build()), encoding="utf-8")
    print(f"Đã ghi {LOCK.relative_to(ROOT)}")
