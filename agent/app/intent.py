"""Per-turn request ledger. Only reviewed drafts are allowed to reach approval.

The model reads the user's Vietnamese and fills structured fields; code only compares structure (IDs, actions, dates,
minutes, digit tokens) and checks explicit evidence before accepting a declaration.

Invariant 4: every part of the user's message is either a declared request or a declared `other` part (question, context,
not doing), list lines are assigned to one request each, and a declaration can only grow during a turn. Invariant 5: a
short reply binds only to the confirmation record of the immediately previous assistant turn (see graph.binding).
"""

from __future__ import annotations

import hashlib
import json
import re
from collections import Counter
from collections.abc import Collection
from dataclasses import dataclass
from datetime import date
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

from .grounding import clauses, duration_phrase, member_quote, op_recheck, source_for, start_facts, without_reminder
from .memory import digit_tokens, hour_forms, take
from .scheduling import fmt_clock
from .schemas import DayCode, IsoDate, Op
from .timeparse import PERIODS, Period, fold
from .tools import BY_NAME, MAX_OPS, Clock, Ctx, Duration, run_tool

# Share of the quote's words that must appear in what the user said (current message, plus the open previous one).
QUOTE_OVERLAP = 0.6
# A reply this short (content words) in a carried turn need not be repeated inside a quote ("Buổi tối cơ").
TINY_REPLY = 3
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
NON_RETRYABLE = frozenset({"NEED_CONFIRMATION", "DUPLICATE", "CONFIRMED_REQUEST"})
# Actions whose quote may state a new duration; a duration numeral there must be declared.
DURATION_ACTIONS = frozenset({"add_task", "add_series", "update_task", "update_series"})
# Values a choose record fixes; the reply may only fill what the record left empty.
FIXED = (
    "date", "through", "start", "end", "period", "duration", "remind_before",
    "rule_type", "days", "temporary", "source_date", "source_start",
)  # fmt: skip


class RequestItem(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    id: str = Field(pattern=r"^[a-zA-Z0-9_-]{1,24}$")
    quote: str = Field(min_length=1, max_length=1000, description="Lời người dùng cho yêu cầu này, gồm ngày giờ")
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
    source_date: IsoDate | None = Field(None, description="Ngày gốc (việc trùng tên)")
    source_start: Clock | None = Field(None, description="HH:MM gốc")
    date: IsoDate | None = Field(None, description="YYYY-MM-DD")
    through: IsoDate | None = Field(None, description="Ngày cuối khoảng, YYYY-MM-DD")
    start: Clock | None = Field(None, description="HH:MM")
    end: Clock | None = Field(None, description="HH:MM")
    period: Period | None = None
    duration: Duration | None = Field(None, description="Phút hoặc đúng cụm người dùng nói, vd '1,5 tiếng'")
    remind_before: int | None = Field(None, ge=-1, le=1440)
    needs_time: bool = Field(False, description="Phải có giờ cụ thể")
    rule_type: Literal["no_after", "no_before", "day_off", "busy"] | None = None
    days: list[DayCode] | None = None
    temporary: bool | None = Field(None, description="nhớ tạm")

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


class OtherPart(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    quote: str = Field(min_length=1, max_length=1000)
    kind: Literal["question", "context", "not_doing"] = Field(description="not_doing: yêu cầu không làm lượt này")


class RequestList(BaseModel):
    model_config = ConfigDict(extra="forbid")
    items: list[RequestItem] = Field(default_factory=list, max_length=MAX_OPS)
    other: list[OtherPart] = Field(default_factory=list, max_length=MAX_OPS)


def record_intent(raw: dict[str, Any]) -> dict[str, Any]:
    """Validate a confirmation record's intent: a request item without id, normalized (minutes, durations)."""
    if len(json.dumps(raw, ensure_ascii=False)) > 2000:
        raise ValueError("Yêu cầu chờ xác nhận quá dài.")
    item = RequestItem.model_validate({**raw, "id": "c"})
    return item.model_dump(exclude_none=True, exclude={"id"})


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
            "description": "Mỗi yêu cầu thay đổi một mục; chỉ điền ràng buộc người dùng nói rõ; phần còn lại của câu vào other.",
            "parameters": compact_schema(RequestList.model_json_schema()),
        },
    }


def words(text: str) -> set[str]:
    return set(_WORD.findall(fold(text)))


def content(text: str) -> set[str]:
    """Words that carry evidence: no function words, no lone letters (the "h" of "9h")."""
    return {w for w in words(text) - _FILLER if len(w) > 1 or w.isdigit()}


def overlap(part: set[str], whole: set[str]) -> float:
    return len(part & whole) / len(part) if part else 0.0


def supported(quote: set[str], source: set[str]) -> bool:
    """Ledger quotes must be grounded; 09:00 may stand for 9h."""

    def normalized(tokens: set[str]) -> set[str]:
        return {w.lstrip("0") if w.isdigit() else w for w in tokens}

    return bool(quote & source) and normalized(quote) <= normalized(source) | {""}


def _clock_digits(minutes: int) -> set[str]:
    hour, minute = divmod(minutes, 60)
    out = {str(hour), f"{hour:02d}", f"{minute:02d}", str(minute)}
    if hour > 12:
        out.add(str(hour - 12))
    return out


RECHECK_NOTE = (
    "recheck: lời người dùng có vẻ khác đề xuất này. Nếu bạn hiểu sai thì rút bản nháp và soạn lại; nếu đúng thì giữ, "
    "giao diện để trống ô chọn và ghi lý do cho người dùng. Không hỏi chặn chỉ vì cờ này."
)


def explained_numbers(item: dict[str, Any], args: dict[str, Any], title: str, day: str | None) -> list[list[int]]:
    """Các số trong lời người dùng đã có chỗ khác ngoài giờ bắt đầu: ngày, thứ, thời lượng, nhắc trước, tên việc, giờ gốc.
    Mỗi mục là các cách viết của một số; mỗi chữ số người dùng viết chỉ được dùng một lần."""
    out: list[list[int]] = [[int(x)] for x in re.findall(r"[0-9]+", title or "")]
    if day:
        d = date.fromisoformat(day)
        out += [[d.day], [d.month]] + ([[d.weekday() + 2]] if d.weekday() < 6 else [])
    duration = args.get("duration") or item.get("duration")
    if duration:
        hours, rest = divmod(duration, 60)
        out += [[duration, hours]] + ([[rest, 5]] if rest == 30 else [[rest]] if rest else [])
    if args.get("remind_before") is not None:
        out.append([args["remind_before"]])
    if item.get("source_start") is not None:
        out.append(hour_forms(item["source_start"]))
        if item["source_start"] % 60:
            out.append([item["source_start"] % 60])
    return out


def start_digits_error(start: int, source: str, explained: list[list[int]]) -> str | None:
    """Giờ bắt đầu người dùng chọn phải có trong CHỮ SỐ họ viết: h hoặc h-12; 9:45 cũng có thể là "10 kém 15".

    Không đọc chữ: sau khi bỏ các số đã có chỗ (ngày, thời lượng, tên việc...) mà không còn số nào ≤ 24 thì bỏ qua (giờ
    nói bằng chữ, "bảy giờ tối", do cờ recheck nhắc người dùng)."""
    rest = digit_tokens(source)
    for forms in explained:
        take(rest, forms)
    rest = Counter({n: c for n, c in rest.items() if c > 0 and n <= 24})
    if not rest:
        return None
    if take(rest.copy(), hour_forms(start)):
        return None
    minute = start % 60
    if minute and rest[60 - minute] > 0 and take(rest.copy(), hour_forms(start + 60 - minute)):
        return None
    written = ", ".join(str(n) for n in sorted(rest))
    return (
        f"start {fmt_clock(start)} không có trong chữ số người dùng viết ({written}). Kiểm tra lại giờ; nếu bạn tự chọn giờ "
        "này thì bỏ user_specified."
    )


def declared_digits(item: dict[str, Any]) -> set[str]:
    """Tokens a declared field accounts for (digits, period code): the user's "17:00" is covered by start, not only by the quote."""
    out: set[str] = set()
    for key in ("date", "through", "source_date"):
        if item.get(key):
            _, month, day = item[key].split("-")
            out |= {str(int(month)), str(int(day))}
    for key in ("start", "end", "source_start"):
        if item.get(key) is not None:
            out |= _clock_digits(item[key])
    if item.get("duration"):
        minutes = item["duration"]
        out.add(str(minutes))
        hours, rest = divmod(minutes, 60)
        out |= {str(hours)} | ({"5"} if rest == 30 else {str(rest)} if rest else set())
    if item.get("remind_before") is not None:
        out.add(str(item["remind_before"]))
    if item.get("period"):
        out.add(item["period"])  # the period code is the folded word itself ("toi", "sang")
    return out


class UncoveredText(ValueError):
    pass


@dataclass(frozen=True)
class Carry:
    """What a declaration may cite besides the current message (graph.binding decides)."""

    previous: str = ""  # previous user message (open choose record or unapproved card), else ""
    record: dict[str, Any] | None = None  # open choose record intent: carried items keep its action, target and values
    memory: bool = False  # remember/forget may quote the previous message (the record concerns remembering)
    answer: bool = False  # the reply is short: every new item answers the choose record


def _bind_choice(data: dict[str, Any], record: dict[str, Any]) -> dict[str, Any]:
    """The reply fills only what the choose record left open; action, target and recorded values stay."""
    for key in ("action", "target_id"):
        if record.get(key) is not None and data.get(key, record[key]) != record[key]:
            raise ValueError(f"{data['id']}: câu trả lời chỉ điền phần còn trống của câu hỏi; giữ nguyên action và target_id đã hỏi.")
    merged = dict(data)
    for key in ("target_id", *FIXED):
        if key in record:
            if key in data and data[key] != record[key]:
                raise ValueError(f"{data['id']}: {key} đã có trong câu hỏi, câu trả lời chỉ điền phần còn trống.")
            merged[key] = record[key]
    return RequestItem.model_validate(merged).model_dump(exclude_none=True)


def undeclared_duration(item: dict[str, Any]) -> str | None:
    """A duration phrase in the quote ("1,5 tiếng", "45 phút") that no declared field accounts for."""
    if item["action"] not in DURATION_ACTIONS or item.get("duration") is not None:
        return None
    source = without_reminder(item["quote"])
    if item["scope"] != "group" and item.get("start") is None and item.get("end") is None:
        clocks = start_facts(source, item["action"])
        if len(clocks) == 1:
            return clocks[0][0]
    return duration_phrase(source)


def unclaimed(message: str, requests: dict[str, dict], others: list[dict]) -> list[str]:
    """Content words of the message no request or other part accounts for, in message order."""
    covered = set().union(*(content(item["quote"]) | declared_digits(item) for item in requests.values()))
    covered |= set().union(*(content(part["quote"]) for part in others))
    current = content(message)
    return [w for w in dict.fromkeys(_WORD.findall(fold(message))) if w in current - covered]


def partition(message: str, requests: dict[str, dict], others: list[dict], *, tiny_ok: bool = False) -> None:
    """List lines, times and clauses must belong to a declared request or to `other`."""
    parts = [(key, content(item["quote"]) | declared_digits(item), item["scope"]) for key, item in requests.items()]
    parts += [(f"other{i}", content(part["quote"]), part["kind"]) for i, part in enumerate(others)]
    # Times and dates belong to requests: a context part may not hold a number no request accounts for.
    numbers = {w for key, quote, _ in parts if key in requests for w in quote}
    for part in others:
        if part["kind"] == "context" and (loose := sorted(w for w in content(part["quote"]) if w.isdigit() and w not in numbers)):
            raise UncoveredText(f"context có số {', '.join(loose)}: nếu là ngày giờ của một yêu cầu thì khai báo mục cho yêu cầu đó.")
    current = content(message)
    if current and not (tiny_ok and len(current) <= TINY_REPLY):
        missing = unclaimed(message, requests, others)
        # An entire unassigned clause matters even when it is tiny relative to the rest.
        absent = set(missing)
        orphan = any(words and words <= absent for words in map(content, clauses(message)[1:]))
        reminder = (current - content(without_reminder(message))) & absent
        if orphan or reminder or any(w.isdigit() or w in PERIODS for w in missing):
            raise UncoveredText(
                "Phần lời chưa thuộc mục nào: "
                + " ".join(missing[:15])
                + ". Thêm mục cho yêu cầu đó, hoặc đưa vào other (question, context, not_doing)."
            )
    lines = _LINE.findall(message)
    if len(lines) < 2:
        return
    collected: Counter[str] = Counter()
    kinds = {key: kind for key, _, kind in parts}
    for line in lines:
        line_words = content(line)
        if len(line_words) < 2:
            continue
        # Assign the narrowest part that covers the whole line, preserving repeated entries.
        candidates = [(len(quote), collected[key], key) for key, quote, _ in parts if line_words <= quote]
        best = min(candidates)[2] if candidates else None
        if best is None:
            raise UncoveredText("Dòng chưa có mục: " + line[:120] + ". Thêm mục cho dòng này, hoặc đưa vào other.")
        if kinds[best] == "context":
            raise UncoveredText("Dòng danh sách là yêu cầu hoặc câu hỏi, không phải context: " + line[:120] + ".")
        collected[best] += 1
    for key, count in collected.items():
        if count > 1 and key in requests and requests[key]["scope"] != "group":
            raise UncoveredText(f"{key} gom {count} dòng. Tách ra: mỗi dòng một mục với quote của đúng dòng đó.")


def declare(
    raw: dict,
    message: str,
    carry: Carry | None = None,
    existing: dict[str, dict] | None = None,
    existing_other: list[dict] | None = None,
) -> tuple[dict[str, dict], list[dict]]:
    """Append-only: new ids are added, an id already declared in this turn must be sent unchanged (or left out)."""
    carry = carry or Carry()
    parsed = RequestList.model_validate(raw)
    if len({item.id for item in parsed.items}) != len(parsed.items):
        raise ValueError("Mỗi yêu cầu cần một id riêng.")
    requests = dict(existing or {})
    current = content(message)
    carried = current | content(carry.previous)
    for item in parsed.items:
        data = item.model_dump(exclude_none=True)
        if item.id in requests:
            if data != requests[item.id]:
                raise ValueError(f"{item.id} đã khai báo, không đổi được. Yêu cầu khác thì thêm id mới.")
            continue
        quote = content(item.quote)
        # A quoted field may be reordered, but must be traceable to this turn or its pending record.
        if not supported(quote, current):
            may_carry = bool(carry.previous) and (item.action not in MEMORY or carry.memory)
            if not may_carry or not supported(quote, carried):
                if item.action in MEMORY and carry.previous and not carry.memory:
                    raise ValueError(f"{item.id}: người dùng chưa đồng ý ghi nhớ ở lượt này. Không ghi nhớ; trả lời theo câu hiện tại.")
                raise ValueError(f"quote của {item.id} phải lấy từ lời người dùng.")
            if carry.record:
                data = _bind_choice(data, carry.record)
        elif carry.record and (carry.answer or (carry.record.get("target_id") and data.get("target_id") == carry.record["target_id"])):
            data = _bind_choice(data, carry.record)
        if phrase := undeclared_duration(data):
            raise ValueError(f"{item.id}: quote có “{phrase}” mà chưa khai báo. Thời lượng thì điền duration; giờ thì điền start hoặc end.")
        requests[item.id] = data
    others = [*(existing_other or []), *(part.model_dump() for part in parsed.other)]
    if not requests:
        raise ValueError("Khai báo ít nhất một yêu cầu thay đổi dữ liệu.")
    partition(message, requests, others, tiny_ok=bool(carry.previous))
    return requests, others


def action_of(op: Op) -> str:
    if op.type == "update_task" and op.args.get("discard"):
        return "discard"
    if op.type == "update_series":
        if op.args.get("stop"):
            return "stop_series"
        if op.args.get("skip_dates"):
            return "skip_series"
    return op.type


def _rule_mismatch(item: dict, args: dict) -> str | None:
    """remember: the drafted rule and validity must be exactly what the request declared, nothing more."""
    rule = args.get("rule") or {}
    if item.get("rule_type") != rule.get("type"):
        return "Loại luật khác yêu cầu đã khai báo (rule_type)."
    if set(item.get("days") or []) != set(rule.get("days") or []):
        return "Các thứ của luật khác yêu cầu đã khai báo (days)."
    for key in ("start", "end"):
        if item.get(key) != rule.get(key):
            return f"Luật không khớp {key} đã khai báo."
    valid_from, valid_until = args.get("valid_from"), args.get("valid_until")
    if item.get("date") and item["date"] != valid_from:
        return "Sai ngày bắt đầu hiệu lực."
    if item.get("through") and item["through"] != valid_until:
        return "Sai ngày hết hiệu lực."
    temporary = bool(item.get("temporary") or item.get("through"))
    if temporary and not valid_until:
        return "Yêu cầu nhớ tạm: cần valid_until."
    if not temporary and (valid_until or (valid_from and not item.get("date"))):
        return "Yêu cầu không nói nhớ tạm; bỏ valid_from, valid_until."
    return None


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
    if op.type == "add_task" and item["action"] == "add_task" and item.get("scope") != "group":
        title = content(args.get("title") or "")
        if title and not title.intersection(content(item["quote"])):
            return "Tên việc không có căn cứ trong câu trích. Dùng tên người dùng nói hoặc hỏi lại."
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
    for key, original in (("source_date", "original_date"), ("source_start", "original_start")):
        if item.get(key) is not None and original in args and args[original] != item[key]:
            return f"Việc được chọn không có {key} đã khai báo."
    if op.type == "remember":
        return _rule_mismatch(item, args)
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


def review_quotes(state: dict, today: date) -> dict[str, str]:
    """Same binding for the live guard and offline replay. Count only surviving drafts."""
    links, items = state.get("links", {}), state.get("requests", {})
    ops = state.get("ops", [])
    counts = Counter(links.get(op["id"]) for op in ops)
    return {
        op["id"]: member_quote(items[key]["quote"], op["args"], today) if counts[key] > 1 else items[key]["quote"]
        for op in ops
        if (key := links.get(op["id"])) in items
    }


class TurnReview:
    """Persist JSON only in LangGraph. Invalid writes never become drafts."""

    def __init__(self, state: dict, require: bool, correct: bool = True):
        self.requests = dict(state.get("requests", {}))
        self.other = list(state.get("other", []))
        self.links = dict(state.get("links", {}))
        self.failures = dict(state.get("failures", {}))
        self.adopted = {key: list(ids) for key, ids in (state.get("adopted") or {}).items()}
        self.require = require
        self.correct = correct
        self.stopped = False
        # The user's message of this turn; None: use ctx.user_message.
        self.current: str | None = None
        self.carry = Carry()
        # What propose_remember checks quotes against (graph.binding); None: ctx.user_message.
        self.memory_message: str | None = None
        # The user said yes to a confirm record: the ledger is exactly that request.
        self.fixed = False
        # Request of a confirm record the user did not accept: no draft may equal it.
        self.blocked: dict | None = None

    def bind(self, binding: Any) -> None:
        """Apply graph.Binding: what may be cited and which recorded request is seeded or closed."""
        record = binding.record
        self.current = binding.current
        self.memory_message = binding.memory_message
        choose = record["intent"] if record and record["kind"] == "choose" else None
        self.carry = Carry(
            previous=binding.previous, record=choose, memory=bool(choose and choose["action"] in MEMORY), answer=binding.short_reply
        )
        if binding.affirmed:
            self.fixed = True
            self.requests = self.requests or {"c": {**record["intent"], "id": "c"}}
        elif record and record["kind"] == "confirm":
            self.blocked = {**record["intent"], "id": "c"}

    @property
    def carried(self) -> bool:
        return bool(self.carry.previous or self.fixed or self.blocked)

    def said(self, ctx: Ctx) -> str:
        return ctx.user_message if self.current is None else self.current

    def source(self, ctx: Ctx, item: dict) -> str:
        if self.fixed:
            return item["quote"]
        return source_for(self.said(ctx), item["quote"])

    def review_final(self, ctx: Ctx, raw: dict) -> dict | None:
        if raw.get("confirm"):
            if error := self.review_record(ctx, raw):
                return error
        questions = [part["quote"] for part in self.other if part["kind"] == "question"]
        if questions and not (raw.get("follow_up") or "").strip():
            return failure("ANSWER_NEEDED", "Người dùng có hỏi: " + " / ".join(q[:120] for q in questions) + ". Trả lời trong follow_up.")
        raw["skipped"] = [part["quote"][:120] for part in self.other if part["kind"] == "not_doing"]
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

    def review_record(self, ctx: Ctx, raw: dict) -> dict | None:
        """A confirmation record must quote the user and name ids that exist; prose is rendered from it by code."""
        record = dict(raw["confirm"])
        try:
            record["intent"] = record_intent(record.get("intent") or {})
        except (ValidationError, ValueError) as exc:
            return failure("INVALID_ARGUMENT", "confirm.intent: " + str(exc)[:250])
        said = content(self.said(ctx)) | content(self.carry.previous)
        if not supported(content(record["intent"]["quote"]), said):
            return failure("INVALID_ARGUMENT", "confirm.intent.quote phải lấy từ lời người dùng.")
        target = record["intent"].get("target_id")
        known = {t.id for t in ctx.snap.tasks} | {s.id for s in ctx.snap.task_series} | {m.id for m in ctx.snap.memories}
        if target and target not in known:
            return failure("INVALID_ARGUMENT", "confirm.intent.target_id không có trong dữ liệu.")
        ready = set(raw.get("ready_ids") or []) | set(raw.get("save_without_time_ids") or [])
        if set(record.get("op_ids") or []) - ready:
            return failure("INVALID_ARGUMENT", "confirm.op_ids chỉ nhận op_id có trong ready_ids.")
        raw["confirm"] = record
        return None

    def invoke(self, ctx: Ctx, name: str, args: dict) -> dict:
        raw = dict(args)
        if name == "declare_requests":
            if self.fixed:
                return failure(
                    "CONFIRMED_REQUEST",
                    "Người dùng vừa đồng ý đúng yêu cầu đã hỏi; sổ đã có mục c. Soạn đúng mục này với intent_id c.",
                    retry=False,
                    ids=list(self.requests),
                )
            requests, other = declare(raw, self.said(ctx), self.carry, self.requests, self.other)
            self.requests, self.other = requests, other
            result: dict[str, Any] = {"ok": True, "ids": list(self.requests)}
            if missing := unclaimed(self.said(ctx), self.requests, self.other):
                # Report remaining words even without times: a forgotten short request can be appended with a new id.
                result["unclaimed"] = " ".join(missing[:15])
            return result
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
        ctx.declared_group = bool(writing and key in self.requests and self.requests[key]["scope"] == "group")
        if ctx.declared_group and raw.get("user_specified") and name in {"propose_add_task", "propose_schedule", "propose_move"}:
            # A group declaration does not grant every member the same time exception.
            from .tools import _clock_value

            task = ctx.task(raw["task_id"]) if isinstance(raw.get("task_id"), str) else None
            title = raw.get("title") or (task.title if task else None)
            source = self.source(ctx, self.requests[key])
            named = isinstance(title, str) and title and fold(source).count(fold(title)) == 1
            clause = source_for(source, title) if named else ""
            facts = start_facts(clause, name.removeprefix("propose_"))
            if len(facts) != 1 or facts[0][1] != {_clock_value(raw.get("start"))}:
                raw.pop("user_specified")
        # Compare explicit consent with the normalized arguments before generic rule validation.
        if self.fixed and name == "propose_remember" and key in self.requests:
            from .tools import ProposeRememberArgs

            parsed = ProposeRememberArgs.model_validate(raw)
            rule = {"type": parsed.rule_type, "days": parsed.days, "start": parsed.start, "end": parsed.end}
            if reason := _rule_mismatch(
                self.requests[key], {"rule": rule, "valid_from": parsed.valid_from, "valid_until": parsed.valid_until}
            ):
                return failure("INTENT_MISMATCH", reason, intent_id=key)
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
        if writing:
            added = ctx.ops[before:]
            for op in added:
                reason = mismatch(self.requests[key], op, self.adopted.get(key, ())) if self.requests else None
                if not reason and self.requests and op.type in {"schedule", "add_task", "move"}:
                    reason = self.digits_error(ctx, self.requests[key], op)
                if not reason and self.blocked and mismatch(self.blocked, op) is None:
                    reason = "Người dùng chưa đồng ý đề xuất đã hỏi ở lượt trước. Không tạo lại; làm theo câu hiện tại hoặc hỏi lại."
                if reason:
                    del ctx.ops[before:]
                    ctx.last_draft_number = old_number
                    return failure("INTENT_MISMATCH", reason, intent_id=key)
            if self.requests:
                self.links.update({op.id: key for op in added})
                # Language-dependent reading only warns: the guard sets the same flag and the card leaves the row unticked.
                for i, op in enumerate(ctx.ops[before:], start=before):
                    task = ctx.task(op.args.get("task_id", "")) if op.args.get("task_id") else None
                    reminders = ctx.snap.supports_remind_before
                    item = self.requests[key]
                    quote = member_quote(item["quote"], op.args, ctx.today) if ctx.declared_group else item["quote"]
                    source = source_for(self.source(ctx, item), quote)
                    if note := op_recheck(op.type, op.args, source, ctx.today, task, reminders=reminders):
                        ctx.ops[i] = op.model_copy(update={"args": op.args | {"recheck": note}, "risk": "medium"})
                        result = {**result, "recheck": note, "recheck_note": RECHECK_NOTE}
        return result

    def digits_error(self, ctx: Ctx, item: dict, op: Op) -> str | None:
        """Ngày dd/mm người dùng viết phải khớp đề xuất; giờ đánh dấu user_specified phải có trong chữ số họ viết.
        Không đọc chữ tiếng Việt: cách nói giờ bằng chữ để cờ recheck nhắc người dùng."""
        quote = member_quote(item["quote"], op.args, ctx.today) if item.get("scope") == "group" else item["quote"]
        source = source_for(self.source(ctx, item), quote)
        day = op.args.get("date")
        written = re.findall(r"(?<![\d/])(\d{1,2})/(\d{1,2})(?:/\d{4})?(?![\d/])", source)
        if day and len(written) == 1:
            d, m = (int(x) for x in written[0])
            _, month, dom = (int(x) for x in day.split("-"))
            if (dom, month) != (d, m):
                return f"date {day} không khớp ngày {d}/{m} người dùng viết."
        start = op.args.get("start")
        if not isinstance(start, int) or not op.args.get("user_specified"):
            return None
        task = ctx.task(op.args.get("task_id", "")) if op.args.get("task_id") else None
        title = op.args.get("title") or (task.title if task else "")
        return start_digits_error(start, source, explained_numbers(item, op.args, title, day))

    def adopt(self, key: str, result: dict) -> None:
        """The tool redirected an add to an existing task: that exact task may now satisfy the add request."""
        existing = result.get("existing")
        ids = [existing["id"]] if isinstance(existing, dict) and existing.get("id") else []
        ids += [i for i in result.get("existing_ids") or [] if isinstance(i, str)]
        if ids:
            self.adopted[key] = sorted({*self.adopted.get(key, []), *ids})

    def settle(self, ctx: Ctx, failing: str | None) -> None:
        """REPEATED_ERROR: keep drafts of the other requests, defer the failing one (and any request without a draft)."""
        if not self.requests:
            return
        ready, deferred, drafted = [], [], set()
        for op in ctx.ops:
            key = self.links.get(op.id)
            untimed = op.type == "add_task" and op.args.get("start") is None
            if key in self.requests and key != failing and not untimed:
                ready.append(op.id)
                drafted.add(key)
            else:
                deferred.append({"title": op.preview[:120], "reason": "needs_details", "draft_id": op.id})
        for key, item in self.requests.items():
            if key not in drafted and not any(self.links.get(d["draft_id"]) == key for d in deferred):
                deferred.append({"title": item["quote"][:120], "reason": "needs_details"})
        plan = {"ready_ids": ready, "deferred": deferred, "follow_up": "Bạn nói rõ giúp mình phần chưa chốt nhé?"}
        plan["skipped"] = [part["quote"][:120] for part in self.other if part["kind"] == "not_doing"]
        if run_tool(ctx, "finalize_plan", plan).get("error"):
            ctx.ops.clear()
            ctx.follow_up = None

    def call(self, ctx: Ctx, name: str, args: dict) -> dict:
        if self.stopped:
            return failure("REPEATED_ERROR", "Đã dừng các thao tác trong lượt.", retry=False)
        signature = hashlib.sha256(
            json.dumps([name, args, self.links, list(self.requests)], sort_keys=True, ensure_ascii=False).encode()
        ).hexdigest()
        if self.correct and self.failures.get(signature, 0) >= 2:
            self.stopped = True
            failing = args.get("intent_id") or (next(iter(self.requests)) if len(self.requests) == 1 else None)
            self.settle(ctx, failing if name != "finalize_plan" else None)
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
