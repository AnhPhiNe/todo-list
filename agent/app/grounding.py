"""Check explicit, unambiguous facts. Never infer a new action from prose."""

from __future__ import annotations

import re
from datetime import date, timedelta

from .timeparse import fold

_CLOCK = re.compile(r"(?<![\w.,])(\d{1,2})(?::(\d\d)|h(\d{1,2})?|\s+gio(?:\s+(\d\d))?)\b(?:\s*(sang|chieu|toi|khuya|dem|trua)\b)?")
_DURATION = re.compile(r"(?<![\w.,])(?:\d+[.,]\d+\s*(?:h|gio|tieng)|\d+\s*tieng(?:\s+(?:ruoi|\d+\s*phut))?|\d+\s*(?:phut|min|p))\b")
_RELATIVE = re.compile(r"\b(hom nay|ngay mai|mai|ngay kia)\b")
_DATE = re.compile(r"(?<![\d/])(\d{1,2})/(\d{1,2})(?:/(\d{4}))?(?![\d/])")
# Explicit cancellation of an action. Do not interpret "không xếp sau 18h" as cancelling the whole plan.
_CANCEL = re.compile(r"\b(?:đừng|không cần|khỏi)\s+(?:thêm|tạo|xóa|xoá|dời|chuyển|lưu|ghi nhớ|nhớ|đánh dấu)\b", re.I)


def clocks(text: str) -> list[tuple[str, set[int]]]:
    result = []
    for m in _CLOCK.finditer(text):
        hour = int(m[1])
        minute = int(m[2] or m[3] or m[4] or 0)
        if hour > 24 or minute > 59 or re.search(r"\s*(?:kem|ruoi|phut)\b", text[m.end() :]):
            continue
        if re.search(r"\b(?:trong|keo dai|mat|nhac truoc)\s*$", text[: m.start()]):
            continue
        start = hour * 60 + minute
        options = {start}
        if 1 <= hour <= 12 and not m[5]:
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


def check_request(item: dict, source: str, today: date) -> str | None:
    action = item["action"]
    if _CANCEL.search(source) and action != "forget":
        return "Có lời từ chối thao tác. Tách phần không làm vào other hoặc hỏi lại."
    if action == "remember":
        return rule_problem(source, {**item, "type": item.get("rule_type")})
    if action not in {"add_task", "schedule", "move", "update_task"} or item.get("scope") == "group":
        return None
    text = fold(source)
    if action == "move":
        destination = re.search(r"\b(?:sang|thành|qua|đến)\s+(?:lúc\s+)?(?=\d)", source, re.I)
        if destination:
            facts = clocks(fold(source[destination.end() :]))
            if len(facts) == 1 and item.get("start") is not None and item["start"] not in facts[0][1]:
                return f"Giờ dời đến không khớp “{facts[0][0]}”."
    if action in {"add_task", "schedule"} and not re.search(r"\b(?:hạn|deadline|trước|sau|từ|đến|nhắc|đổi|thay)\b", source, re.I):
        facts = clocks(text)
        if len(facts) == 1 and item.get("start") is not None and item["start"] not in facts[0][1]:
            return f"start không khớp “{facts[0][0]}”."
        if len(facts) > 1 and re.search(r"\b(?:va|roi)\b|[,;]", text) and not re.search(r"\b(?:hoac|hay)\b", text):
            return "Có nhiều mốc giờ. Tách từng yêu cầu hoặc hỏi lại."
        relative = set(_RELATIVE.findall(text))
        dates = _DATE.findall(text)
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
        if len(phrases) == 1:
            part = phrases[0]
            if not re.search(r"(?:nhac|truoc|sau|[0-9]h|[0-9] gio)\s*$", text[: part.start()]):
                phrase = re.sub(r"p$", " phut", part[0])
                expected = _duration_minutes(phrase)
                if isinstance(expected, int) and expected != item["duration"]:
                    return f"duration phải là {expected} phút theo “{part[0]}”."
    return None
