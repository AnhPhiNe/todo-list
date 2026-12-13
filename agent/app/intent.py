"""Per-turn request ledger. Only reviewed drafts are allowed to reach approval.

The model reads the user's Vietnamese and fills structured fields; code only compares structure (IDs, actions, dates,
minutes) and word overlap. No wording is parsed here.
"""

from __future__ import annotations

import hashlib
import json
import re
from collections import Counter
from collections.abc import Collection
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

from .schemas import IsoDate, Op
from .timeparse import PERIODS, Period, fold
from .tools import BY_NAME, MAX_OPS, Clock, Ctx, Duration, run_tool

# Share of the quote's words that must appear in what the user said (current message, plus the open previous one).
QUOTE_OVERLAP = 0.6
_WORD = re.compile(r"[a-z]+|[0-9]+")
_LINE = re.compile(r"(?m)^\s*(?:[-*•]|\d+[.)])\s+(.+)$")

# Function words carry no evidence: a quote must overlap the user's message in content words.
_FILLER = frozenset({"minh", "luc", "gio", "mai", "nhe", "nha", "cho", "va", "la", "voi", "cua", "viec", "cai", "di", "giup", "ban", "thi"})

EXISTING = frozenset({"schedule", "move"})
SERIES_TIME = frozenset({"move_series", "reschedule_series"})
# Ops that satisfy a declared action. Placing an existing task may end as schedule or move; adding a new task never
# silently becomes moving an existing one (or the reverse). The single exception is adopt(): see TurnReview.
COMPATIBLE = {
    **dict.fromkeys(EXISTING, EXISTING),
    **dict.fromkeys(SERIES_TIME, SERIES_TIME),
    "plan": EXISTING,
}
MEMORY = frozenset({"remember", "forget"})
NON_RETRYABLE = frozenset({"NEED_CONFIRMATION", "DUPLICATE"})


class RequestItem(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    id: str = Field(pattern=r"^[a-zA-Z0-9_-]{1,24}$")
    quote: str = Field(min_length=1, max_length=1000, description="Lời người dùng cho yêu cầu này")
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
    scope: Literal["single", "group", "occurrence", "series"] = Field(
        "single", description="group: nhiều việc; occurrence: một buổi lặp; series: cả chuỗi"
    )
    target_id: str | None = Field(None, description="id lấy từ công cụ")
    date: IsoDate | None = Field(None, description="YYYY-MM-DD")
    through: IsoDate | None = Field(None, description="Ngày cuối khoảng, YYYY-MM-DD")
    start: Clock | None = Field(None, description="HH:MM")
    end: Clock | None = Field(None, description="HH:MM")
    period: Period | None = None
    duration: Duration | None = Field(None, description="Phút hoặc đúng cụm người dùng nói, vd '1,5 tiếng'")
    remind_before: int | None = Field(None, ge=-1, le=1440)
    needs_time: bool = Field(False, description="Phải có giờ cụ thể")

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


# Limits stay enforced by pydantic on every call; the model only needs names, types, enums and short hints.
_NOISE = frozenset({"default", "pattern", "minLength", "maxLength", "minItems", "maxItems", "minimum", "maximum", "additionalProperties"})


def compact_schema(node: Any, defs: dict[str, Any] | None = None) -> Any:
    """Drop schema noise: titles, null alternatives, defaults and limits; inline $defs."""
    if isinstance(node, list):
        return [compact_schema(value, defs) for value in node]
    if not isinstance(node, dict):
        return node
    if defs is None:
        defs = node.get("$defs", {})
    if "$ref" in node:
        return compact_schema(defs[node["$ref"].rsplit("/", 1)[-1]], defs)
    out: dict[str, Any] = {}
    for key, value in node.items():
        if key in _NOISE or key == "$defs" or (key == "title" and isinstance(value, str)):
            continue
        if key == "anyOf":
            options = [option for option in value if option != {"type": "null"}]
            if len(options) == 1:
                out.update(compact_schema(options[0], defs))
                continue
            value = options
        out[key] = compact_schema(value, defs)
    return out


def schema() -> dict[str, Any]:
    return {
        "type": "function",
        "function": {
            "name": "declare_requests",
            "strict": False,
            "description": "Mỗi yêu cầu thay đổi một mục; chỉ điền ràng buộc người dùng nói rõ.",
            "parameters": compact_schema(RequestList.model_json_schema()),
        },
    }


def words(text: str) -> set[str]:
    return set(_WORD.findall(fold(text)))


def content(text: str) -> set[str]:
    return words(text) - _FILLER


def overlap(part: set[str], whole: set[str]) -> float:
    return len(part & whole) / len(part) if part else 0.0


class UncoveredLine(ValueError):
    pass


def declare(raw: dict, message: str, previous: str = "", *, confirmed: bool = False, check_lines: bool = True) -> dict[str, dict]:
    """previous: the open previous user message. Memory requests may quote it only after an explicit yes (confirmed)."""
    items = RequestList.model_validate(raw).items
    if len({item.id for item in items}) != len(items):
        raise ValueError("Mỗi yêu cầu cần một id riêng.")
    current = content(message)
    carried = current | content(previous)
    requests = {}
    for item in items:
        said = carried if item.action not in MEMORY or confirmed else current
        # Paraphrase and reordering are fine; a quote mostly made of words the user never said is not.
        if overlap(content(item.quote), said) < QUOTE_OVERLAP:
            if item.action in MEMORY and previous and not confirmed:
                raise ValueError(f"{item.id}: người dùng chưa đồng ý ghi nhớ ở lượt này. Không ghi nhớ; trả lời theo câu hiện tại.")
            raise ValueError(f"quote của {item.id} phải lấy từ lời người dùng.")
        requests[item.id] = item.model_dump(exclude_none=True)
    lines = _LINE.findall(message)
    if check_lines and len(lines) > 1 and all(item.scope != "group" for item in items):
        quotes = [q for q in (content(item.quote) for item in items) if q]
        for line in lines:
            line_words = content(line)
            if len(line_words) < 2:
                continue
            if not any(len(line_words & q) >= QUOTE_OVERLAP * min(len(line_words), len(q)) for q in quotes):
                raise UncoveredLine("Dòng chưa có yêu cầu: " + line[:120] + ". Thêm mục cho dòng này, hoặc gọi lại nếu không cần.")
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


def mismatch(item: dict, op: Op, adopted: Collection[str] = ()) -> str | None:
    """adopted: existing task ids a propose_add_task for this request was redirected to (DUPLICATE) in this turn."""
    args = op.args
    action = action_of(op)
    allowed = COMPATIBLE.get(item["action"], {item["action"]})
    if item["action"] == "plan" and not item.get("target_id"):
        allowed = allowed | {"add_task"}
    # "Thêm X" where X already waits in the inbox: scheduling that exact task is the request. Moving a task that is
    # already on the calendar never is (the user asked for an extra one).
    if item["action"] == "add_task" and action == "schedule" and args.get("task_id") in adopted:
        allowed = {"schedule"}
    if action not in allowed:
        return f"Yêu cầu {item['action']}, bản nháp lại là {action}."
    if op.type not in ("remember", "forget"):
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


class TurnReview:
    """Persist JSON only in LangGraph. Invalid writes never become drafts."""

    def __init__(self, state: dict, require: bool, correct: bool = True):
        self.requests = dict(state.get("requests", {}))
        self.links = dict(state.get("links", {}))
        self.failures = dict(state.get("failures", {}))
        # Fingerprint of a declaration that left a list line uncovered; resending exactly it is accepted.
        self.lines_hint = state.get("lines_hint", "")
        self.adopted = {key: list(ids) for key, ids in (state.get("adopted") or {}).items()}
        self.require = require
        self.correct = correct
        self.stopped = False
        # User message of the previous turn while that turn is still open (unapproved drafts or a pending question).
        self.previous = ""
        # The current reply is an explicit yes to the previous question: memory requests may quote the previous message.
        self.confirmed = False
        # What propose_remember checks quotes against: the previous message is included only after an explicit yes.
        self.memory_message: str | None = None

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
                return failure("MISSING_INTENT", f"Thiếu {key}: {item['quote']}. Tạo nháp hoặc đưa vào deferred.", intent_id=key)
            if accounted[key] > 1 and item["scope"] != "group":
                return failure("DUPLICATE_INTENT", f"Yêu cầu {key} được xử lý nhiều lần.")
        return None

    def invoke(self, ctx: Ctx, name: str, args: dict) -> dict:
        raw = dict(args)
        if name == "declare_requests":
            if self.requests:
                return failure("ALREADY_DECLARED", "Đã khai báo yêu cầu. Dùng lại các ID cũ.", ids=list(self.requests))
            fingerprint = hashlib.sha256(json.dumps(raw, sort_keys=True, ensure_ascii=False).encode()).hexdigest()
            try:
                self.requests = declare(
                    raw, ctx.user_message, self.previous, confirmed=self.confirmed, check_lines=fingerprint != self.lines_hint
                )
            except UncoveredLine:
                # Structural hint only: resending the same declaration is accepted, so a list line can never block the turn.
                self.lines_hint = fingerprint
                raise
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
        ctx.declared_action = self.requests[key]["action"] if writing and key in self.requests else None
        before = len(ctx.ops)
        old_number = ctx.last_draft_number
        if name == "propose_remember" and self.memory_message is not None:
            said, ctx.user_message = ctx.user_message, self.memory_message
            try:
                result = run_tool(ctx, name, raw)
            finally:
                ctx.user_message = said
        else:
            result = run_tool(ctx, name, raw)
        if name == "withdraw_pending":
            self.links = {op.id: self.links[op.id] for op in ctx.ops if op.id in self.links}
        if name == "propose_add_task" and key and result.get("error_code") == "DUPLICATE":
            self.adopt(key, result)
        if writing and self.requests:
            added = ctx.ops[before:]
            for op in added:
                if reason := mismatch(self.requests[key], op, self.adopted.get(key, ())):
                    del ctx.ops[before:]
                    ctx.last_draft_number = old_number
                    return failure("INTENT_MISMATCH", reason, intent_id=key)
            self.links.update({op.id: key for op in added})
        return result

    def adopt(self, key: str, result: dict) -> None:
        """The tool redirected an add to an existing task: that exact task may now satisfy the add request."""
        existing = result.get("existing")
        ids = [existing["id"]] if isinstance(existing, dict) and existing.get("id") else []
        ids += [i for i in result.get("existing_ids") or [] if isinstance(i, str)]
        if ids:
            self.adopted[key] = sorted({*self.adopted.get(key, []), *ids})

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
            # Tools label their own failures; code never guesses a category from the message text.
            result["error_code"] = result.get("error_code") or "TOOL_REJECTED"
            result.setdefault("retryable", result["error_code"] not in NON_RETRYABLE)
        return result
