"""Chạy công cụ đề xuất và bước kiểm cuối cho test của app: đọc [{snapshot, calls, history?}] từ stdin, in các mục sẽ lên thẻ.

Không có mô hình: chỉ phần mã, để app thử áp đúng thứ máy chủ gửi (tests/integration/agentApply.test.tsx)."""

import json
import sys

from langchain_core.messages import HumanMessage

from app.guard import guard_ops
from app.history import history_messages, pending_cards
from app.schemas import Snapshot
from app.tools import Ctx, run_tool


def propose(case: dict) -> dict:
    snap = Snapshot.model_validate(case["snapshot"])
    # như một lượt thật: mã các mục thẻ cũ còn chờ nằm trong ghi chú app gửi kèm lịch sử
    messages = [*history_messages(case.get("history", [])), HumanMessage("x")]
    cx = Ctx(snap=snap, pending_cards=pending_cards(messages))
    results = [run_tool(cx, name, dict(args)) for name, args in case["calls"]]
    kept, notes = guard_ops(snap, cx.ops, cx.withdrawn_ids)
    return {"results": results, "ops": [o.model_dump(mode="json") for o in kept], "notes": notes, "withdrawn": cx.withdrawn_ids}


if __name__ == "__main__":
    json.dump([propose(c) for c in json.load(sys.stdin)], sys.stdout, ensure_ascii=False)
