"""Chạy công cụ đề xuất và bước kiểm cuối cho test của app: đọc [{snapshot, calls}] từ stdin, in các mục sẽ lên thẻ.

Không có mô hình: chỉ phần mã, để app thử áp đúng thứ máy chủ gửi (tests/integration/agentApply.test.tsx)."""

import json
import sys

from app.guard import guard_ops
from app.schemas import Snapshot
from app.tools import Ctx, run_tool


def propose(case: dict) -> dict:
    snap = Snapshot.model_validate(case["snapshot"])
    cx = Ctx(snap=snap)
    results = [run_tool(cx, name, dict(args)) for name, args in case["calls"]]
    kept, notes = guard_ops(snap, cx.ops)
    return {"results": results, "ops": [o.model_dump(mode="json") for o in kept], "notes": notes}


if __name__ == "__main__":
    json.dump([propose(c) for c in json.load(sys.stdin)], sys.stdout, ensure_ascii=False)
