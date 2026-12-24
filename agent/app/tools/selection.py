"""Việc cùng tên: mô hình hiểu câu và chọn việc; mã chỉ liệt kê các việc cùng tên (peer_ids) để thẻ và app kiểm, không đọc câu chữ."""

from __future__ import annotations

from datetime import date, timedelta
from typing import Any

from ..scheduling import (
    fmt_clock,
)
from ..schemas import Task
from .base import Ctx, norm, short_date, valid_date
from .common import day_label, task_at

# ------------------------------------------------------------------ đúng việc: việc cùng tên
#
# Mô hình hiểu câu và chọn việc. Mã không đọc câu người dùng: chỉ tìm các việc trùng hệt tên với việc được chọn, để thẻ nêu
# điểm phân biệt và app để trống ô chọn (người dùng tự tích), app từ chối áp nếu tập việc cùng tên đã đổi.

# buổi lặp ảo cùng tên được tính là việc cùng tên trong khoảng này quanh hôm nay (và quanh ngày của việc được chọn)
PEER_PAST_DAYS = 7
PEER_AHEAD_DAYS = 21


def _peer_days(ctx: Ctx, t: Task) -> list[str]:
    days = {ctx.today + timedelta(days=i) for i in range(-PEER_PAST_DAYS, PEER_AHEAD_DAYS)}
    if t.date and valid_date(t.date):
        d = date.fromisoformat(t.date)
        days |= {d + timedelta(days=i) for i in range(-7, 8)}
    return sorted(d.isoformat() for d in days)


def peers(ctx: Ctx, t: Task, kind: str | None = None, sessions: bool = False) -> list[Task]:
    """Việc chưa xong (và buổi lặp ảo trong khoảng xét) cùng tên đã bỏ dấu với t, trừ chính t.
    kind="schedule": chỉ việc chưa có giờ (xếp giờ chỉ áp cho việc chưa có giờ); kind="plan": cùng trạng thái giờ với t.
    sessions=True: tính cả các buổi khác của cùng chuỗi lặp (thẻ để trống ô chọn để người dùng xem đúng buổi)."""
    key = norm(t.title)
    # Khi tìm việc, các buổi của CÙNG một chuỗi lặp khác nhau ở ngày, không phải việc cùng tên khác nhau.
    own = None if sessions else t.repeat_series_id or (t.id.split(":", 1)[0] if ":" in t.id else None)

    def sibling(x: Task) -> bool:
        return own is not None and (x.repeat_series_id == own or x.id.startswith(f"{own}:"))

    out = [x for x in ctx.snap.tasks if x.id != t.id and x.status != "done" and norm(x.title) == key and not sibling(x)]
    if any(norm(s.title) == key for s in ctx.snap.task_series):
        seen = {x.id for x in out}
        for day in _peer_days(ctx, t):
            out += [v for v in ctx.virtual_on(day) if v.id != t.id and v.id not in seen and norm(v.title) == key and not sibling(v)]
    timed = t.status == "scheduled" and t.start is not None
    if kind == "schedule" or (kind == "plan" and not timed):
        out = [x for x in out if not (x.status == "scheduled" and x.start is not None)]
    elif kind == "plan":
        out = [x for x in out if x.status == "scheduled" and x.start is not None]
    return out


def interchangeable(a: Task, b: Task) -> bool:
    """Hai bản cùng tên, cùng nhãn, thời lượng, hạn, cờ gấp và đều chưa có ngày giờ: chọn bản nào cũng như nhau."""
    same = (a.label_id, a.duration, a.due, bool(a.urgent)) == (b.label_id, b.duration, b.due, bool(b.urgent))
    return same and not (a.date or b.date) and a.start is None and b.start is None


def distinct_peers(ctx: Ctx, t: Task, kind: str | None = None) -> list[Task]:
    return [p for p in peers(ctx, t, kind) if not interchangeable(t, p)]


def pick_peer_ids(ctx: Ctx, t: Task) -> list[str]:
    """Việc cùng tên, kể cả các buổi khác của cùng chuỗi lặp: chọn một trong số đó thì người dùng tự tích sau khi xem."""
    return [p.id for p in peers(ctx, t, sessions=True)]


def peer_args(ctx: Ctx, t: Task, group: bool = False) -> dict[str, Any]:
    """peer_ids: việc cùng tên (và buổi cùng chuỗi) lúc đề xuất, chỉ khi có. App để trống ô chọn cho mục này và từ chối áp
    nếu tập này đã đổi. Chọn cả nhóm cùng tên (group) thì không có gì để xác nhận."""
    return twin_flags(pick_peer_ids(ctx, t), group)


def twin_flags(ids: list[str], group: bool) -> dict[str, Any]:
    """peer_ids kèm pick_unconfirmed cho app bản cũ (trước v35 chỉ để trống ô chọn khi có cờ này). Bỏ cờ khi app cũ hết."""
    if not ids:
        return {}
    return {"peer_ids": ids} | ({} if group else {"pick_unconfirmed": True})


def task_detail(ctx: Ctx, t: Task, peer_ids: list[str] | None = None) -> str:
    """Phần sau tên việc trên thẻ: ngày giờ gốc; có việc cùng tên thì thêm thời lượng, nhãn, hạn, ngày tạo, buổi lặp."""
    if not peer_ids:
        return task_at(t, ctx.today)
    parts = [
        (day_label(t.date, ctx.today) + (f" {fmt_clock(t.start)}" if t.start is not None else ", chưa có giờ"))
        if t.date
        else "chưa có ngày"
    ]
    parts += [f"{t.duration} phút", ctx.label_name(t.label_id)]
    if t.due and valid_date(t.due):
        parts.append(f"hạn {short_date(t.due)}")
    if t.created_at and valid_date(t.created_at[:10]):
        parts.append(f"tạo {short_date(t.created_at[:10])}")
    if t.repeat_series_id:
        parts.append("buổi lặp")
    return f" ({' · '.join(parts)})"


def is_missed(ctx: Ctx, t: Task) -> bool:
    """Việc chưa xong mà ngày giờ đã qua: đúng thứ người dùng gọi là việc lỡ."""
    if t.status == "done" or not t.date:
        return False
    if t.date != ctx.snap.today:
        return t.date < ctx.snap.today
    return t.start is not None and t.start + t.duration <= ctx.snap.now_minutes


def plan_group(ctx: Ctx, t: Task, chosen: set[str] | None) -> bool:
    """Không phải chọn giữa các việc cùng tên: kế hoạch gồm cả nhóm cùng tên (cùng trạng thái giờ), hay để trống task_ids (mọi
    việc chưa xếp). Kế hoạch chỉ một việc là một lần chọn như propose_schedule.
    Dời một loạt việc lỡ: việc cùng tên còn ở phía trước không phải việc lỡ nên không thể nhầm, chỉ xét các bản cũng lỡ."""
    if chosen is None:
        return True
    if len(chosen) < 2:
        return False
    same = distinct_peers(ctx, t, "plan")
    picked = [ctx.task(i) for i in chosen]
    if all(p is not None and is_missed(ctx, p) for p in picked):
        # tính cả các buổi lỡ khác của cùng chuỗi lặp: lỡ hai buổi mà chỉ dời một thì vẫn là một lần chọn
        same = [p for p in peers(ctx, t, "plan", sessions=True) if is_missed(ctx, p)]
    return all(p.id in chosen for p in same)
