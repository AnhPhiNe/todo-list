"""Per-turn request ledger. Only reviewed drafts are allowed to reach approval."""

from __future__ import annotations

import hashlib
import json
import re
from collections import Counter
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

from .schemas import IsoDate, Op
from .timeparse import PERIODS, Period, fold
from .tools import BY_NAME, MAX_OPS, Clock, Ctx, Duration, _duration_minutes, run_tool


class RequestItem(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    id: str = Field(pattern=r"^[a-zA-Z0-9_-]{1,24}$")
    quote: str = Field(min_length=1, max_length=1000)
    action: Literal[
        "add_task",
        "schedule",
        "move",
        "update_task",
        "complete",
        "discard",
        "remember",
        "forget",
        "add_series",
        "move_series",
        "reschedule_series",
        "update_series",
        "stop_series",
        "skip_series",
        "plan",
    ]
    scope: Literal["single", "group", "occurrence", "series"] = "single"
    target_id: str | None = None
    date: IsoDate | None = None
    through: IsoDate | None = None
    start: Clock | None = None
    end: Clock | None = None
    period: Period | None = None
    duration: Duration | None = None
    remind_before: int | None = Field(None, ge=-1, le=1440)
    needs_time: bool = False

    @model_validator(mode="after")
    def validate_times(self):
        if self.through and (not self.date or self.through < self.date):
            raise ValueError("Cần ngày bắt đầu và kết thúc đúng thứ tự.")
        if self.action == "plan":
            self.scope = "group"
        if self.start is not None and self.start >= 1440:
            raise ValueError("24:00 chỉ là mốc kết thúc.")
        if self.end is not None and self.start is not None:
            if self.end <= self.start or (self.duration is not None and self.duration != self.end - self.start):
                raise ValueError("Khoảng giờ và thời lượng không nhất quán.")
        return self


class RequestList(BaseModel):
    model_config = ConfigDict(extra="forbid")
    items: list[RequestItem] = Field(min_length=1, max_length=MAX_OPS)


def schema() -> dict[str, Any]:
    fields = RequestList.model_json_schema()
    return {
        "type": "function",
        "function": {
            "name": "declare_requests",
            "strict": False,
            "description": (
                "Khai báo trước propose_*. Mỗi ý: id, quote nguyên văn, action. "
                "Chỉ ghi ràng buộc đã nói. plan cho nhóm, needs_time nếu phải xếp giờ."
            ),
            "parameters": fields,
        },
    }


def normalize(text: str) -> str:
    return " ".join(fold(text).split())


def declare(raw: dict, message: str, previous: str = "") -> dict[str, dict]:
    items = RequestList.model_validate(raw).items
    if len({item.id for item in items}) != len(items):
        raise ValueError("Mỗi yêu cầu cần một id riêng.")
    source = normalize(message)
    requests = {}
    for item in items:
        can_carry = (
            previous and item.action in {"add_task", "schedule", "add_series", "plan"} and normalize(item.quote) in normalize(previous)
        )
        if normalize(item.quote) not in source and not can_carry:
            raise ValueError("quote phải trích từ câu người dùng hiện tại.")
        # Preserve explicit units independently from model-supplied numbers.
        if item.action in ("schedule", "move", "add_task", "update_task", "add_series", "update_series"):
            values = re.findall(r"(?<![\d.,])\d{1,2}[.,]\d+\s*(?:tieng|gio|h)\b", normalize(item.quote))
            if len(values) == 1:
                minutes = _duration_minutes(values[0])
                if not isinstance(minutes, int) or not 5 <= minutes <= 1440 or item.duration not in (None, minutes):
                    raise ValueError("Thời lượng khác câu gốc. Đổi số giờ sang phút trước khi lập lịch.")
                item.duration = minutes
        requests[item.id] = item.model_dump(exclude_none=True)
    bullets = re.findall(r"(?m)^\s*(?:[-*•]|\d+[.)])\s+(.+)$", message)
    if len(bullets) > 1 and all(item.scope != "group" for item in items):
        for bullet in bullets:
            if not any(normalize(item.quote) in normalize(bullet) or normalize(bullet) in normalize(item.quote) for item in items):
                raise ValueError("Còn dòng chưa phân rã: " + bullet[:120])
    return requests


def action_of(op: Op) -> str:
    if op.type == "update_task" and op.args.get("discard"):
        return "discard"
    if op.type == "update_series":
        if op.args.get("stop"):
            return "stop_series"
        if op.args.get("skip_dates"):
            return "skip_series"
    return op.type


def mismatch(item: dict, op: Op) -> str | None:
    args = op.args
    action = action_of(op)
    allowed = {"move", "schedule"} if item["action"] == "plan" else {item["action"]}
    if action not in allowed:
        return f"Yêu cầu {item['action']}, bản nháp lại là {action}."
    if item["scope"] == "occurrence" and (op.type.endswith("_series") or args.get("discard") == "task"):
        return "Chỉ một buổi được phép thay đổi."
    if item["scope"] == "series" and not op.type.endswith("_series"):
        return "Yêu cầu áp dụng cho cả chuỗi."
    if item.get("target_id") and item["target_id"] not in (
        args.get("task_id"),
        args.get("series_id"),
        args.get("source_series_id"),
        args.get("memory_id"),
    ):
        return "Sai đối tượng."
    if op.type == "remember":
        rule = args.get("rule") or {}
        for key in ("start", "end"):
            if key in item and item[key] != rule.get(key):
                return f"Luật không khớp {key} đã khai báo."
        if item.get("date") and item["date"] != args.get("valid_from"):
            return "Sai ngày bắt đầu hiệu lực."
        if item.get("through") and item["through"] != args.get("valid_until"):
            return "Sai ngày hết hiệu lực."
        return None
    day = args.get("date") or args.get("first_date") or args.get("from_date")
    if item.get("date") and (not day or not item["date"] <= day <= item.get("through", item["date"])):
        return "Sai ngày yêu cầu."
    for key in ("duration", "start", "remind_before"):
        if item.get(key) is not None and item[key] != args.get(key):
            return f"Sai {key}, cần {item[key]}."
    if item.get("needs_time") and args.get("start") is None:
        return "Yêu cầu xếp giờ chưa có giờ. Đưa vào deferred."
    if item.get("period") or item.get("end") is not None:
        start, duration = args.get("start"), args.get("duration")
        if start is None or duration is None:
            return "Thiếu giờ để kiểm tra."
        if item.get("period"):
            lo, hi = PERIODS[item["period"]]
            if start < lo or start + duration > hi:
                return "Sai buổi."
        if item.get("end") is not None and start + duration != item["end"]:
            return "Sai giờ kết thúc."
    return None


def failure(code: str, message: str, *, retry: bool = True, **details: Any) -> dict:
    return {"error": message, "error_code": code, "retryable": retry, **details}


def error_kind(message: str) -> str:
    msg = normalize(message)
    for term, code in (
        ("tham so", "INVALID_ARGUMENT"),
        ("trung gio", "TIME_CONFLICT"),
        ("nhieu viec", "AMBIGUOUS_TARGET"),
        ("xac nhan", "NEED_CONFIRMATION"),
        ("da co de xuat", "DUPLICATE"),
        ("khong co viec", "NOT_FOUND"),
        ("qua han", "DEADLINE"),
        ("khong du", "INSUFFICIENT_DATA"),
    ):
        if term in msg:
            return code
    return "TOOL_REJECTED"


class TurnReview:
    """Persist JSON only in LangGraph. Invalid writes never become drafts."""

    def __init__(self, state: dict, require: bool, correct: bool = True):
        self.requests = dict(state.get("requests", {}))
        self.links = dict(state.get("links", {}))
        self.failures = dict(state.get("failures", {}))
        self.require = require
        self.correct = correct
        self.stopped = False
        self.previous = state.get("pending_source", "")

    def review_final(self, ctx: Ctx, raw: dict) -> dict | None:
        if not self.requests:
            return None
        ready = set(raw.get("ready_ids") or []) | set(raw.get("save_without_time_ids") or [])
        accounted = Counter(self.links.get(op.id) for op in ctx.ops if op.id in ready)
        for item in raw.get("deferred") or []:
            linked = self.links.get(item.get("draft_id"))
            key = item.pop("intent_id", None) or linked or (next(iter(self.requests)) if len(self.requests) == 1 else None)
            if key not in self.requests or (linked and linked != key):
                return failure("INVALID_LINK", "Mỗi mục hoãn cần intent_id chính xác.")
            accounted[key] += 1
        for key, item in self.requests.items():
            if not accounted[key]:
                return failure("MISSING_INTENT", f"Thiếu {key}: {item['quote']}. Tạo nháp hoặc nêu lý do hoãn.", intent_id=key)
            if accounted[key] > 1 and item["scope"] != "group":
                return failure("DUPLICATE_INTENT", f"Yêu cầu {key} được xử lý nhiều lần.")
        return None

    def invoke(self, ctx: Ctx, name: str, args: dict) -> dict:
        raw = dict(args)
        if name == "declare_requests":
            if self.requests:
                return failure("ALREADY_DECLARED", "Đã khai báo yêu cầu. Dùng lại các ID cũ.", ids=list(self.requests))
            self.requests = declare(raw, ctx.user_message, self.previous)
            return {"ok": True, "ids": list(self.requests)}
        key = raw.pop("intent_id", None)
        writing = name in BY_NAME and BY_NAME[name].writes and not (name == "propose_week_plan" and raw.get("preview_only") is True)
        if self.require and writing and not self.requests:
            return failure("MISSING_INTENT", "Gọi declare_requests cho toàn bộ yêu cầu trước khi soạn nháp.")
        if self.requests and writing:
            if key is None and len(self.requests) == 1:
                key = next(iter(self.requests))
            if key not in self.requests:
                return failure("INVALID_LINK", "Cần intent_id đã khai báo cho đề xuất.", ids=list(self.requests))
        if name == "finalize_plan":
            raw["deferred"] = [dict(item) for item in raw.get("deferred") or []]
            if error := self.review_final(ctx, raw):
                return error
        before = len(ctx.ops)
        old_number = ctx.last_draft_number
        result = run_tool(ctx, name, raw)
        if name == "withdraw_pending":
            self.links = {op.id: self.links[op.id] for op in ctx.ops if op.id in self.links}
        if writing and self.requests:
            added = ctx.ops[before:]
            for op in added:
                if reason := mismatch(self.requests[key], op):
                    del ctx.ops[before:]
                    ctx.last_draft_number = old_number
                    return failure("INTENT_MISMATCH", reason, intent_id=key)
            self.links.update({op.id: key for op in added})
        return result

    def call(self, ctx: Ctx, name: str, args: dict) -> dict:

        if self.stopped:
            return failure("REPEATED_ERROR", "Đã dừng các thao tác trong lượt.", retry=False)
        signature = hashlib.sha256(
            json.dumps([name, args, self.links, list(self.requests)], sort_keys=True, ensure_ascii=False).encode()
        ).hexdigest()
        if self.correct and self.failures.get(signature, 0) >= 2:
            self.stopped = True
            return failure("REPEATED_ERROR", "Cùng lời gọi đã lỗi hai lần. Dừng để hỏi lại.", retry=False)
        try:
            result = self.invoke(ctx, name, args)
        except (ValidationError, ValueError, TypeError) as exc:
            result = failure("INVALID_ARGUMENT", str(exc)[:350])
        if result.get("error") and self.correct:
            self.failures[signature] = self.failures.get(signature, 0) + 1
            result.setdefault("error_code", error_kind(str(result["error"])))
            result.setdefault("retryable", result["error_code"] not in {"AMBIGUOUS_TARGET", "NEED_CONFIRMATION", "DUPLICATE"})
        return result
