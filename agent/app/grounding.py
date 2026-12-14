"""Đọc lời người dùng để NHẮC kiểm tra lại, không để chặn.

Các mẫu ở đây đọc chữ tiếng Việt (buổi, "trước/sau", "mai", "đừng thêm", đơn vị thời lượng) nên có thể đọc sai hay bỏ
sót cách nói lạ ("7 rưỡi tối", "10 giờ kém 15"). Vì vậy kết quả chỉ thành cờ `recheck` trên đề xuất: giao diện để trống
ô chọn và ghi lý do, người dùng tự quyết. Không dùng kết quả ở đây để bỏ đề xuất, gỡ cờ hay từ chối lời khai. Lớp chặn
dựa trên cấu trúc và chữ số người dùng viết (intent.start_digits_error, memory.rule_digits_error, sổ yêu cầu).
"""

from __future__ import annotations

import re
from datetime import date, timedelta
from typing import Any

from .memory import USUAL_DAY
from .scheduling import fmt_clock
from .timeparse import fold

_CLOCK = re.compile(r"(?<![\w.,])(\d{1,2})(?::(\d\d)|h(\d{1,2})?|\s+gio(?:\s+(\d\d))?)\b(?:\s*(sang|chieu|toi|khuya|dem|trua)\b)?")
_DURATION = re.compile(r"(?<![\w.,])(?:\d+[.,]\d+\s*(?:h|gio|tieng)|\d+\s*tieng(?:\s+(?:ruoi|\d+\s*phut))?|\d+\s*(?:phut|min|p))\b")
_RELATIVE = re.compile(r"\b(hom nay|ngay mai|mai|ngay kia)\b")
_DATE = re.compile(r"(?<![\d/])(\d{1,2})/(\d{1,2})(?:/(\d{4}))?(?![\d/])")
# Explicit cancellation of an action. Do not interpret "không xếp sau 18h" as cancelling the whole plan.
_CANCEL = re.compile(r"\b(?:đừng(?:\s+có)?|không(?:\s+cần)?|khỏi)\s+(?:thêm|tạo|xóa|xoá|dời|chuyển|lưu|ghi nhớ|nhớ|đánh dấu)\b", re.I)
_JOIN = re.compile(r"\s+(?:và|rồi)\s+|[;\n]+", re.I)
_COMMA = re.compile(r"(?<!\d),|,(?!\d)")
_BOUND = re.compile(r"\b(trước|sau)\s+(?:lúc\s+)?(?=\d)", re.I)
_REMINDER = re.compile(r"\bnhắc(?:\s+(?:mình|tôi|tui))?\s+(?:đúng giờ|trước\s+(\d+)\s*(?:phút|p|min))\b", re.I)
_RANGE = re.compile(r"(?<=\d)\s*(?:–|-)\s*(?=\d)|\b(?:đến|tới)\s+(?=\d)", re.I)

TASK_ACTIONS = frozenset({"add_task", "schedule", "move", "update_task"})


def clocks(text: str) -> list[tuple[str, set[int]]]:
    result = []
    for m in _CLOCK.finditer(text):
        hour = int(m[1])
        minute = int(m[2] or m[3] or m[4] or 0)
        if hour > 24 or minute > 59 or re.match(r"\s*(?:kem|ruoi|phut)\b", text[m.end() :]):
            continue
        if re.search(r"\b(?:trong|keo dai|mat|danh|lam|nhac truoc)\s*$", text[: m.start()]):
            continue
        start = hour * 60 + minute
        options = {start}
        if 1 <= hour < 12 and not m[5] and not m[2] and not m[1].startswith("0"):
            options.add(start + 720)
        elif m[5] in {"chieu", "toi", "khuya", "dem", "trua"} and 1 <= hour < 12:
            options = {start + 720}
        elif hour == 12 and m[5] in {"dem", "khuya"}:
            options = {minute, 1440} if not minute else {minute}
        result.append((m[0], options))
    return result


def _words(text: str) -> set[str]:
    return set(re.findall(r"\w+", fold(text)))


def _clock_text(options: set[int]) -> str:
    return " hoặc ".join(fmt_clock(o) for o in sorted(options))


def rule_problem(source: str, rule: dict) -> str | None:
    """Luật có vẻ đảo trước/sau hay khác giờ trong lời người dùng (lời nhắc cho người dùng, không chặn)."""
    text = fold(source)
    kind = rule.get("type")
    if kind not in {"no_before", "no_after", "busy"}:
        return None
    facts = clocks(text)
    if kind != "busy":
        # A restriction owns the clock immediately after its boundary, not a later availability.
        boundary = re.search(r"\b(?:truoc|sau)\s+(?:luc\s+)?(?=\d)", text)
        if boundary:
            facts = clocks(text[boundary.end() :])[:1]
    if kind != "busy" and len(facts) == 1:
        direction = re.search(r"\b(truoc|sau)\s+(?:luc\s+)?\d", text)
        if direction and (direction[1] == "truoc") != (kind == "no_before"):
            return "luật có thể bị đảo trước/sau so với lời bạn."
    keys = {"no_after": ["end"], "no_before": ["start"], "busy": ["start", "end"]}[kind]
    if len(keys) == len(facts):
        for key, (_, options) in zip(keys, facts, strict=True):
            if rule.get(key) not in options:
                return f"lời bạn có giờ {_clock_text(options)}."
    return None


def source_for(message: str, quote: str) -> str:
    """Recover the original clause so a shortened quote cannot drop negation or minutes."""
    if not message:
        return ""
    if fold(quote) == fold(message):
        return message
    # Keep surrounding words, even when the quote spans several clauses.
    index = message.lower().find(quote.lower())
    if index >= 0 and message.lower().count(quote.lower()) == 1:
        left, right = 0, len(message)
        for split in re.finditer(r"(?<!\d)[,.]|[,.](?!\d)|" + _JOIN.pattern, message, re.I):
            if split.end() <= index:
                left = split.end()
            if split.start() >= index + len(quote):
                right = split.start()
                break
        clause = message[left:right]
        # A reminder may be a trailing clause of the same request.
        reminder = _REMINDER.match(message[right:].lstrip(" ,;.")) if right < len(message) else None
        return clause + (" " + reminder[0] if reminder else "")
    return message


def without_reminder(source: str) -> str:
    return _REMINDER.sub(" ", source)


def duration_phrase(source: str) -> str | None:
    """A single duration with units, excluding reminder offsets and ambiguous clock tokens."""
    text = fold(source)
    phrases = list(_DURATION.finditer(text))
    if not phrases:
        phrases = list(re.finditer(r"(?<=\s)(?:\d+\s*(?:h|gio)(?:\s*(?:ruoi|\d{1,2}(?:\s*phut)?))?)\b", text))
        phrases = [m for m in phrases if re.search(r"\b(?:trong|keo dai|mat|danh|lam)\s*$", text[: m.start()])]
    if len(phrases) == 1:
        part = phrases[0]
        if not re.search(r"(?:nhac|truoc|sau|[0-9]h|[0-9] gio)\s*$", text[: part.start()]):
            return part[0]
    return None


def relative_day(text: str, today: date) -> str | None:
    relative = set(_RELATIVE.findall(fold(text)))
    if len(relative) != 1 or _DATE.search(text):
        return None
    offset = {"hom nay": 0, "mai": 1, "ngay mai": 1, "ngay kia": 2}[relative.pop()]
    return (today + timedelta(days=offset)).isoformat()


def member_quote(quote: str, args: dict, today: date) -> str:
    """Prefer a unique day for repeated titles, otherwise locate the named task."""
    if args.get("date"):
        parts = _JOIN.split(quote)
        if len(parts) > 1 and all(relative_day(part, today) for part in parts):
            matches = [part for part in parts if relative_day(part, today) == args["date"]]
            if len(matches) == 1:
                return matches[0]
    return source_for(quote, args["title"]).strip() if args.get("title") else quote


def clauses(source: str) -> list[str]:
    return _JOIN.split(source)


def compound(source: str) -> bool:
    """Câu có thể gồm nhiều vế: chỉ dùng để KHÔNG đi đường tắt (simple_turn), không để từ chối."""
    return bool(_JOIN.search(source) or _COMMA.search(source))


def start_facts(source: str, action: str) -> list[tuple[str, set[int]]]:
    if action == "move":
        dest = re.search(r"\b(?:sang|thành|qua|đến)\s+(?:lúc\s+)?(?=\d)", source, re.I)
        if dest:
            source = source[dest.end() :]
    # Mask constraint clocks locally. Never skip all the other fields because one is a deadline.
    source = re.sub(r"\b(?:tuần|tháng|năm|ngày)\s+(?:sau|trước)\b(?!\s+\d)", " ", source, flags=re.I)
    source = re.sub(r"\b(?:hạn|deadline|nhắc|trước|sau)\s+(?:lúc\s+)?\d{1,2}(?::\d\d|h\d{0,2}|\s+giờ)\b", " ", source, flags=re.I)
    return clocks(fold(source))


def recheck(item: dict[str, Any], source: str, today: date, *, reminders: bool = True) -> str | None:
    """Một lý do ngắn cho người dùng khi đề xuất có vẻ khác lời họ; None nếu không thấy gì hay không đọc được câu."""
    action = item["action"]
    if (cancel := _CANCEL.search(source)) and action != "forget":
        return f"câu có “{cancel[0]}”."
    if action == "remember":
        return rule_problem(source, {**item, "type": item.get("rule_type")})
    if action not in TASK_ACTIONS:
        return None
    reminder = _REMINDER.search(source)
    source = without_reminder(source)
    start = item.get("start")
    duration = item.get("duration") or 0
    if action in {"add_task", "schedule"} and start is not None:
        for bound in _BOUND.finditer(source):
            tail = fold(source[bound.end() :])
            if not _CLOCK.match(tail) or re.match(r"\d+\s*(?:h|gio)\s+nua\b", tail):
                continue
            times = clocks(tail)
            if not times or not tail.startswith(times[0][0]):
                continue
            _, options = times[0]
            # Do not turn ambiguous 3h into a guessed morning/afternoon cutoff.
            if len(options) > 1 and min(options) < USUAL_DAY[0]:
                continue
            limit = min(options)
            negated = re.search(r"\b(?:không|đừng)(?:\s+(?:xếp|đặt)(?:\s+việc)?)?\s*$", source[: bound.start()], re.I)
            upper = (bound[1].lower() == "trước") != bool(negated)
            if upper and start + duration > limit:
                return f"bạn muốn xong trước {fmt_clock(limit)}."
            if not upper and start < limit:
                return f"bạn muốn bắt đầu từ {fmt_clock(limit)}."

    if action in {"add_task", "schedule", "move"}:
        facts = start_facts(source, action)
        interval = len(facts) == 2 and _RANGE.search(source)
        if len(facts) == 1 or interval:
            if start is not None and start not in facts[0][1]:
                return f"lời bạn có giờ {_clock_text(facts[0][1])}."
            if interval and start is not None and duration and start + duration not in facts[1][1]:
                return f"lời bạn có giờ kết thúc {_clock_text(facts[1][1])}."
        elif len(facts) > 1 and _JOIN.search(source):
            return "câu có nhiều mốc giờ, xem đã đủ việc chưa."
        elif not facts and item.get("user_specified") and start is not None:
            return "chưa thấy giờ cụ thể trong lời bạn."
    if action in {"add_task", "schedule"} and item.get("date"):
        # Keep names such as “gọi Mai” distinct from explicit relative dates.
        calendar = re.sub(r"(?<=\s)Mai\b", " ", source)
        calendar = re.sub(r"\b(?:hạn|deadline|trước|sau)\s+(?:ngày\s+)?(?:mai|hôm nay|\d+/\d+(?:/\d+)?)\b", " ", calendar, flags=re.I)
        if (said := relative_day(calendar, today)) and item["date"] != said:
            d = date.fromisoformat(said)
            return f"ngày bạn nói là {d.day}/{d.month}."
    if duration and (phrase := duration_phrase(source)):
        from .tools import _duration_minutes

        expected = _duration_minutes(re.sub(r"p$", " phut", phrase))
        if isinstance(expected, int) and expected != duration:
            return f"thời lượng bạn nói là {expected} phút."
    if reminder and action == "add_task" and reminders:
        minutes = int(reminder[1] or 0)
        if item.get("remind_before") != minutes:
            return "bạn dặn nhắc đúng giờ." if not minutes else f"bạn dặn nhắc trước {minutes} phút."
    if action in {"add_task", "schedule"} and item.get("title"):
        # A clause that shares no word with the drafted task may be a request nobody drafted.
        named = _words(item["title"])
        remaining = re.sub(re.escape(item["title"]), " ", source, count=1, flags=re.I)
        head, *joined = _JOIN.split(remaining)
        parts = joined + [part for part in _COMMA.split(head)[1:] if not re.search(r"\d", part)]
        for part in parts:
            words = _words(part)
            if len(words) >= 2 and not words & named:
                return f"câu còn “{part.strip(' ,.;')}”, xem đã đủ việc chưa."
    return None


def op_recheck(op_type: str, args: dict[str, Any], source: str, today: date, task: Any = None, *, reminders: bool = True) -> str | None:
    """recheck cho một đề xuất đã soạn (máy chủ tính lại ở guard, không tin cờ có sẵn)."""
    if not source:
        return "chưa có lời xác nhận giờ bắt đầu." if args.get("user_specified") else None
    if op_type == "remember":
        rule = args.get("rule") or {}
        item = {"action": "remember", "rule_type": rule.get("type"), "start": rule.get("start"), "end": rule.get("end")}
    elif op_type in TASK_ACTIONS:
        item = {
            "action": op_type,
            "title": args.get("title") or (task.title if task is not None else None),
            "date": args.get("date"),
            "start": args.get("start"),
            "duration": args.get("duration") or (task.duration if task is not None else None),
            "remind_before": args.get("remind_before"),
            "user_specified": args.get("user_specified"),
        }
    else:
        return None
    return recheck(item, source, today, reminders=reminders)
