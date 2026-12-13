"""Check explicit, unambiguous facts. Never infer a new action from prose."""

from __future__ import annotations

import re
from datetime import date, timedelta

from .memory import USUAL_DAY
from .timeparse import fold

_CLOCK = re.compile(r"(?<![\w.,])(\d{1,2})(?::(\d\d)|h(\d{1,2})?|\s+gio(?:\s+(\d\d))?)\b(?:\s*(sang|chieu|toi|khuya|dem|trua)\b)?")
_DURATION = re.compile(r"(?<![\w.,])(?:\d+[.,]\d+\s*(?:h|gio|tieng)|\d+\s*tieng(?:\s+(?:ruoi|\d+\s*phut))?|\d+\s*(?:phut|min|p))\b")
_RELATIVE = re.compile(r"\b(hom nay|ngay mai|mai|ngay kia)\b")
_DATE = re.compile(r"(?<![\d/])(\d{1,2})/(\d{1,2})(?:/(\d{4}))?(?![\d/])")
# Explicit cancellation of an action. Do not interpret "không xếp sau 18h" as cancelling the whole plan.
_CANCEL = re.compile(r"\b(?:đừng(?:\s+có)?|không(?:\s+cần)?|khỏi)\s+(?:thêm|tạo|xóa|xoá|dời|chuyển|lưu|ghi nhớ|nhớ|đánh dấu)\b", re.I)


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


def rule_problem(source: str, rule: dict) -> str | None:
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
            return "Luật bị đảo trước/sau. Kiểm tra lại loại luật."
    keys = {"no_after": ["end"], "no_before": ["start"], "busy": ["start", "end"]}[kind]
    if len(keys) == len(facts):
        for key, (phrase, options) in zip(keys, facts, strict=True):
            if rule.get(key) not in options:
                return f"Giờ của luật không khớp “{phrase}”. Kiểm tra cả phút và buổi."
    return None


_JOIN = re.compile(r"\s+(?:và|rồi)\s+|[;\n]+", re.I)
_COMMA = re.compile(r"(?<!\d),|,(?!\d)")
_BOUND = re.compile(r"\b(trước|sau)\s+(?:lúc\s+)?(?=\d)", re.I)
_REMINDER = re.compile(r"\bnhắc(?:\s+(?:mình|tôi|tui))?\s+(?:đúng giờ|trước\s+(\d+)\s*(?:phút|p|min))\b", re.I)
_RANGE = re.compile(r"(?<=\d)\s*(?:–|-)\s*(?=\d)|\b(?:đến|tới)\s+(?=\d)", re.I)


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


def compound(source: str) -> bool:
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


def explicit_start(source: str, action: str, start: int | None) -> bool:
    facts = start_facts(source, action)
    if not isinstance(start, int) or not facts or (len(facts) != 1 and not (len(facts) == 2 and _RANGE.search(source))):
        return False
    # A bare 3h is ambiguous. Do not suppress the overnight warning without a clear clock.
    _, options = facts[0]
    if len(options) == 1:
        return start in options
    return start == min(options) and USUAL_DAY[0] <= start < USUAL_DAY[1]


def check_request(item: dict, source: str, today: date, *, draft: bool = False) -> str | None:
    action = item["action"]
    if _CANCEL.search(source) and action != "forget":
        return "Có lời từ chối thao tác. Tách phần không làm vào other hoặc hỏi lại."
    if action == "remember":
        return rule_problem(source, {**item, "type": item.get("rule_type")})
    if action not in {"add_task", "schedule", "move", "update_task"} or item.get("scope") == "group":
        return None
    reminder = _REMINDER.search(source)
    if reminder and action == "add_task":
        minutes = int(reminder[1] or 0)
        if (draft or item.get("remind_before") is not None) and item.get("remind_before") != minutes:
            return f"remind_before phải là {minutes} phút."
    source = without_reminder(source)
    # Conjunctions inside a single task title do not introduce a second action.
    remaining = source
    if draft and item.get("title"):
        remaining = re.sub(re.escape(item["title"]), " ", source, count=1, flags=re.I)
    if draft and action in {"add_task", "schedule"} and any(part.strip(" ,.") for part in _JOIN.split(remaining)[1:]):
        return "Tách từng vế thành yêu cầu riêng hoặc đưa điều kiện chung vào other."

    # A new title and a trailing clause require separate evidence. Ask before locking the ledger.
    if not draft and action == "add_task" and compound(source):
        head, *parts = _COMMA.split(source)
        if clocks(fold(head)) and any(part.strip(" .") and not re.search(r"\d", part) for part in parts):
            return "Tách phần sau dấu phẩy thành yêu cầu hoặc đưa vào other nếu chỉ là ngữ cảnh."

    text = fold(source)
    start = item.get("start")
    if draft and action in {"add_task", "schedule"} and start is not None:
        duration = item.get("duration") or 0
        for bound in _BOUND.finditer(source):
            tail = fold(source[bound.end() :])
            if not _CLOCK.match(tail) or re.match(r"\d+\s*(?:h|gio)\s+nua\b", tail):
                continue
            times = clocks(tail)
            if not times or not tail.startswith(times[0][0]):
                continue
            phrase, options = times[0]
            # Do not turn ambiguous 3h into a guessed morning/afternoon cutoff.
            if len(options) > 1 and min(options) < USUAL_DAY[0]:
                continue
            limit = min(options)
            negated = re.search(r"\b(?:không|đừng)(?:\s+(?:xếp|đặt)(?:\s+việc)?)?\s*$", source[: bound.start()], re.I)
            upper = (bound[1].lower() == "trước") != bool(negated)
            if upper and start + duration > limit:
                return f"Việc phải kết thúc trước hoặc đúng {phrase}."
            if not upper and start < limit:
                return f"Không xếp trước {phrase}."

    if action in {"add_task", "schedule", "move"}:
        facts = start_facts(source, action)
        interval = len(facts) == 2 and _RANGE.search(source)
        if len(facts) == 1 or interval:
            if (start is not None or draft) and start not in facts[0][1]:
                return f"start không khớp “{facts[0][0]}”."
            if interval and start is not None and item.get("duration") and start + item["duration"] not in facts[1][1]:
                return f"Giờ kết thúc không khớp “{facts[1][0]}”."
        elif len(facts) > 1 and _JOIN.search(source):
            return "Có nhiều mốc giờ. Tách từng yêu cầu hoặc hỏi lại."
    if action in {"add_task", "schedule"}:
        # Keep names such as “gọi Mai” distinct from explicit relative dates.
        calendar = re.sub(r"(?<=\s)Mai\b", " ", source)
        calendar = re.sub(r"\b(?:hạn|deadline|trước|sau)\s+(?:ngày\s+)?(?:mai|hôm nay|\d+/\d+(?:/\d+)?)\b", " ", calendar, flags=re.I)
        relative = set(_RELATIVE.findall(fold(calendar)))
        dates = _DATE.findall(calendar)
        if item.get("date") and len(relative) + len(dates) == 1:
            day = date.fromisoformat(item["date"])
            if relative:
                offset = {"hom nay": 0, "mai": 1, "ngay mai": 1, "ngay kia": 2}[relative.pop()]
                if day != today + timedelta(days=offset):
                    return "Sai ngày so với ngày hiện tại của người dùng."
            elif dates:
                d, m, y = dates[0]
                if (day.day, day.month) != (int(d), int(m)) or (y and day.year != int(y)):
                    return "Sai ngày so với lời người dùng."
    if item.get("duration") is not None:
        from .tools import _duration_minutes

        phrases = list(_DURATION.finditer(text))
        if not phrases:
            phrases = list(re.finditer(r"(?<=\s)(?:\d+\s*(?:h|gio)(?:\s*(?:ruoi|\d{1,2}(?:\s*phut)?))?)\b", text))
            phrases = [m for m in phrases if re.search(r"\b(?:trong|keo dai|mat|danh|lam)\s*$", text[: m.start()])]
        if len(phrases) == 1:
            part = phrases[0]
            if not re.search(r"(?:nhac|truoc|sau|[0-9]h|[0-9] gio)\s*$", text[: part.start()]):
                phrase = re.sub(r"p$", " phut", part[0])
                expected = _duration_minutes(phrase)
                if isinstance(expected, int) and expected != item["duration"]:
                    return f"duration phải là {expected} phút theo “{part[0]}”."
    return None
