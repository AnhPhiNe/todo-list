"""Quy tắc xếp lịch, khớp với src/lib/calendar.ts và src/lib/schedule.ts của app.

Ứng dụng vẫn là nơi quyết định cuối khi áp đề xuất; ở đây kiểm sớm để mô hình tự sửa trước khi người dùng thấy.
"""

from __future__ import annotations

import math
from collections.abc import Iterable
from dataclasses import dataclass

from .schemas import Task

GRID_START = 0  # 00:00; 24:00 is the end boundary
GRID_END = 1440  # 24:00, cuối lưới Lịch: giờ người dùng tự chọn được tới đây (khớp slotError của src/lib/agentOps.ts)
DAY_END = 1320  # 22:00, mốc cuối MẶC ĐỊNH khi Trợ lý tự tìm giờ trống (như nextFreeStart của app)
SNAP = 15


@dataclass(frozen=True)
class Ev:
    id: str
    title: str
    date: str
    start: int
    duration: int
    done: bool


def to_ev(t: Task) -> Ev | None:
    if t.date is None or t.start is None or t.status not in ("scheduled", "done"):
        return None
    return Ev(t.id, t.title, t.date, t.start, t.duration, t.status == "done")


def events_of(tasks: Iterable[Task], day: str) -> list[Ev]:
    out = [e for t in tasks if (e := to_ev(t)) and e.date == day]
    return sorted(out, key=lambda e: (e.start, -e.duration))


def overlaps(a_start: int, a_dur: int, b_start: int, b_dur: int) -> bool:
    return a_start < b_start + b_dur and b_start < a_start + a_dur


def ceil15(m: int) -> int:
    return math.ceil(m / SNAP) * SNAP


def next_free_start(events: list[Ev], frm: int, duration: int, ignore_id: str | None = None, to: int = DAY_END, gap: int = 0) -> int | None:
    others = [e for e in events if e.id != ignore_id]
    s = ceil15(frm)
    while s + duration <= to:
        if not any(overlaps(o.start - gap, o.duration + 2 * gap, s, duration) for o in others):
            return s
        s += SNAP
    return None


def free_slots(events: list[Ev], frm: int, to: int = DAY_END, min_len: int = 15) -> list[tuple[int, int]]:
    """Các khoảng trống [đầu, cuối) trong ngày từ `frm`."""
    slots: list[tuple[int, int]] = []
    cursor = frm
    for e in sorted(events, key=lambda x: x.start):
        if e.start - cursor >= min_len and cursor < to:
            slots.append((cursor, min(e.start, to)))
        cursor = max(cursor, e.start + e.duration)
    if to - cursor >= min_len:
        slots.append((cursor, to))
    return slots


def fmt_clock(m: int) -> str:
    return f"{m // 60:02d}:{m % 60:02d}"
