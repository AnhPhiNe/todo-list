"""Lời trả lời có khớp điều Trợ lý thật sự đề xuất và dữ liệu không (tương tự faithfulness của RAG, chấm bằng mã, không cần LLM).

Chỉ xét giờ trong lời trả lời ("9:00", "14h30", "9h"): mỗi giờ phải có gốc trong đề xuất (giờ bắt đầu, kết thúc, giờ cũ khi dời, luật),
trong ảnh chụp (việc, lịch bận, chuỗi lặp, luật đã nhớ, giờ hiện tại), trong khung giờ mặc định, khung người dùng vừa khai, hoặc trong
chính lời người dùng. Giờ không có gốc nào là dấu hiệu nói một đằng đề xuất một nẻo ("mình xếp lúc 9h" mà thẻ ghi 10:00).

Đây là mã của bộ đánh giá, không nằm trong Trợ lý: đọc chữ ở đây chỉ để chấm, không quyết định gì cho người dùng. Giới hạn đã biết:
giờ lấy từ kết quả công cụ mà không thuộc các nguồn trên (vd. một ô trống do find_free_slots tính) có thể bị coi là không có gốc;
"N giờ" trong lời Trợ lý không được xét vì hay là thời lượng ("bận hơn 10 giờ").
"""

from __future__ import annotations

import re
from typing import Any

from app.defaults import DAY_END, DEFAULT_EARLIEST, PERIODS

from .harness import snapshot_for

_CLOCK = re.compile(r"(?<![\d/:.])(\d{1,2}):(\d{2})(?![\d:])")
_H = re.compile(r"(?<![\d/:.])(\d{1,2})h(\d{2})?(?![\w])")
# lời người dùng: thêm "9 giờ", "9 giờ 30" (người dùng nói giờ theo kiểu nào cũng là gốc hợp lệ)
_GIO = re.compile(r"(?<![\d/:.])(\d{1,2})\s*giờ(?:\s*(\d{1,2}))?", re.IGNORECASE)
_TIME_KEYS = {"start", "end", "original_start", "deadline_minute", "due_time", "dueTime", "now_minutes", "nowMinutes"}


def _minutes(hour: str, minute: str | None) -> int | None:
    h, m = int(hour), int(minute or 0)
    return h * 60 + m if h <= 24 and m < 60 and h * 60 + m <= 1440 else None


def reply_times(text: str) -> set[int]:
    """Giờ (phút trong ngày) Trợ lý nêu trong lời trả lời."""
    found = {_minutes(h, m) for h, m in _CLOCK.findall(text)} | {_minutes(h, m) for h, m in _H.findall(text)}
    return {m for m in found if m is not None}


def _user_times(text: str) -> set[int]:
    found = reply_times(text) | {v for v in (_minutes(h, m) for h, m in _GIO.findall(text)) if v is not None}
    found |= {int(n) * 60 for n in re.findall(r"(?<![\d/:.])(\d{1,2})(?![\d/:])", text) if int(n) <= 24}
    return found


def _collect(value: Any, out: set[int]) -> None:
    if isinstance(value, dict):
        for key, item in value.items():
            if key in _TIME_KEYS and isinstance(item, int) and not isinstance(item, bool):
                out.add(item)
            _collect(item, out)
        start, duration = value.get("start"), value.get("duration")
        # dời kèm đổi độ dài: duration là độ dài cũ, set_duration là độ dài mới người dùng thấy trên thẻ
        length = value.get("set_duration", duration)
        if isinstance(start, int) and isinstance(length, int):
            out.add(start + length)
        original = value.get("original_start")
        if isinstance(original, int) and isinstance(duration, int):
            out.add(original + duration)
    elif isinstance(value, list):
        for item in value:
            _collect(item, out)


def _snapshot_part(case: dict[str, Any], days: set[str]) -> dict[str, Any]:
    """Phần ảnh chụp lời trả lời được phép nhắc tới. Lượt có đề xuất: chỉ việc và lịch bận của chính các ngày đó (nhắc chỗ trùng),
    cùng chuỗi lặp, luật đã nhớ và giờ hiện tại; lượt chỉ đọc: cả ảnh chụp."""
    snap = snapshot_for(case).model_dump()
    if not days:
        return snap
    dated = ("tasks", "additional_busy")
    # phiên tập trung, thói quen, mục tiêu không liên quan tới một đề xuất xếp lịch
    unrelated = ("focus", "habits", "goals")
    return {k: ([x for x in v if x.get("date") in days] if k in dated else v) for k, v in snap.items() if k not in unrelated}


def grounded_times(case: dict[str, Any], run: dict[str, Any]) -> set[int]:
    """Mọi giờ có gốc cho lượt này."""
    out: set[int] = {0, 1440, DEFAULT_EARLIEST, DAY_END}
    out |= {m for bounds in PERIODS.values() for m in bounds}
    ops = [op.get("args") or {} for op in run.get("ops") or []]
    _collect(ops, out)
    days = {a.get(k) for a in ops for k in ("date", "original_date", "source_date") if a.get(k)}
    _collect(_snapshot_part(case, days), out)
    said = " ".join([case.get("message", "")] + [t.get("content", "") for t in case.get("history") or []])
    return out | _user_times(said)


def reply_faithful(case: dict[str, Any] | None, run: dict[str, Any]) -> bool | None:
    """True/False khi lời trả lời có nêu giờ; None khi không nêu giờ nào (không chấm)."""
    if case is None:
        return None
    mentioned = reply_times(run.get("text") or "")
    if not mentioned:
        return None
    allowed = grounded_times(case, run)
    # "3:00 chiều" hay "8h tối" viết theo đồng hồ 12 giờ: chấp nhận cả giờ chiều tương ứng
    return all(m in allowed or (m < 720 and m + 720 in allowed) for m in mentioned)


def ungrounded(case: dict[str, Any], run: dict[str, Any]) -> list[str]:
    """Các giờ không có gốc, để xem lại bằng mắt."""
    allowed = grounded_times(case, run)
    return [f"{m // 60}:{m % 60:02d}" for m in sorted(reply_times(run.get("text") or "")) if m not in allowed and m + 720 not in allowed]
