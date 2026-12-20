"""Chọn đúng việc: việc trùng tên cần bằng chứng khớp dữ liệu đã lưu, buổi khác của cùng chuỗi lặp."""

from __future__ import annotations

from collections import defaultdict
from datetime import date, timedelta
from typing import Any

from pydantic import BaseModel, ConfigDict

from .. import memory
from ..scheduling import (
    fmt_clock,
)
from ..schemas import IsoDate, Task
from .base import MAX_FALLBACK, Clock, Ctx, Duration, norm, short_date, tool_error, valid_date
from .common import candidate_row, day_label, task_at

# ------------------------------------------------------------------ đúng việc: việc cùng tên, tên gần giống
#
# Mô hình đọc câu tiếng Việt và điền evidence (đoạn người dùng nói + ngày/giờ/thời lượng/nhãn/hạn HIỆN CÓ của việc nguồn).
# Mã chỉ so cấu trúc: trường đã lưu bằng nhau, chữ số có trong lời người dùng, độ trùng từ của đoạn trích. Không đọc câu.

EVIDENCE_KEYS = ("date", "start", "duration", "label_id", "due")
TARGET_OPS = ("schedule", "move", "complete", "update_task")
# buổi lặp ảo cùng tên được tính là việc cùng tên trong khoảng này quanh hôm nay (và quanh ngày của việc được chọn)
PEER_PAST_DAYS = 7
PEER_AHEAD_DAYS = 21


def _peer_days(ctx: Ctx, t: Task) -> list[str]:
    days = {ctx.today + timedelta(days=i) for i in range(-PEER_PAST_DAYS, PEER_AHEAD_DAYS)}
    if t.date and valid_date(t.date):
        d = date.fromisoformat(t.date)
        days |= {d + timedelta(days=i) for i in range(-7, 8)}
    return sorted(d.isoformat() for d in days)


def peers(ctx: Ctx, t: Task, kind: str | None = None) -> list[Task]:
    """Việc chưa xong (và buổi lặp ảo trong khoảng xét) cùng tên đã bỏ dấu với t, trừ chính t.
    kind="schedule": chỉ việc chưa có giờ (xếp giờ chỉ áp cho việc chưa có giờ); kind="plan": cùng trạng thái giờ với t."""
    key = norm(t.title)
    # Các buổi của CÙNG một chuỗi lặp khác nhau ở ngày (thẻ nêu rõ ngày giờ gốc), không phải việc cùng tên khác nhau.
    own = t.repeat_series_id or (t.id.split(":", 1)[0] if ":" in t.id else None)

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


def _number_forms(key: str, value: Any) -> list[list[int]]:
    """Các cách người dùng viết trường này bằng chữ số; mỗi phần tử là một nhóm số phải cùng có mặt."""
    if key in ("date", "due"):
        d = date.fromisoformat(value)
        return [[d.day]] + ([[d.weekday() + 2]] if d.weekday() < 6 else [])  # ngày trong tháng, hoặc "thứ 2".."thứ 7"
    if key == "start":
        minute = value % 60
        return [[h] + ([minute] if minute else []) for h in memory.hour_forms(value)]
    if key == "duration":
        h, minute = divmod(value, 60)
        forms = [[value]]
        if h:
            forms.append([h, minute] if minute else [h])
            if minute == 30:
                forms.append([h, 5])  # "1,5 tiếng"
        return forms
    return []


def _take_forms(pool: Any, forms: list[list[int]]) -> bool:
    for form in forms:
        need = defaultdict(int)
        for n in form:
            need[n] += 1
        if all(pool[n] >= c for n, c in need.items()):
            for n, c in need.items():
                pool[n] -= c
            return True
    return False


def _evidence_problem(ctx: Ctx, t: Task, cands: list[Task], evidence: dict[str, Any] | None, destination: dict[str, Any]) -> str | None:
    """Lý do evidence chưa chỉ ra đúng việc t trong cands, hoặc None. Chỉ so cấu trúc, không đọc chữ:
    (1) các trường evidence bằng đúng trường đã lưu của MỘT việc và đó là t (trường bằng giá trị đích như ngày giờ mới không bao
    giờ dùng để chọn việc nguồn); (2) khi lời người dùng còn chữ số (sau khi trừ các số của đích), trường có số phải có số đó
    trong lời họ. Ngày giờ nói bằng chữ ("thứ Ba", "buổi chiều") thì tin mô hình."""
    if not evidence:
        return (
            "Có việc cùng tên khác ngày giờ, thời lượng hay nhãn. Truyền evidence (trường hiện có người dùng nói về việc đó) hoặc hỏi lại."
        )
    pool = memory.digit_tokens(ctx.user_message)
    for key, value in destination.items():
        if key in ("date", "due", "start", "duration") and value not in (None, ""):
            _take_forms(pool, _number_forms(key, value))
    numeric = +pool
    usable: dict[str, Any] = {}
    for key in EVIDENCE_KEYS:
        value = evidence.get(key)
        if value is None or destination.get(key) == value:
            continue
        if getattr(t, key) != value:
            return f"evidence.{key} không khớp việc đã chọn (id {t.id}): evidence tả việc nguồn đúng như đang lưu."
        if key == "label_id" or not numeric or _take_forms(pool, _number_forms(key, value)):
            usable[key] = value
    if not usable:
        return "evidence chưa có trường nào người dùng thật sự nói về việc nguồn (ngày giờ đích không chỉ ra việc nguồn). Hỏi lại."
    if [c.id for c in cands if all(getattr(c, k) == v for k, v in usable.items())] != [t.id]:
        return "evidence chưa phân biệt được một việc duy nhất. Hỏi lại."
    return None


def _ask_which(ctx: Ctx, message: str, cands: list[Task], **details: Any) -> dict[str, Any]:
    return tool_error(
        "NEED_CONFIRMATION", message, candidates=[candidate_row(ctx, c, created=True) for c in cands[:MAX_FALLBACK]], **details
    )


def _siblings(ctx: Ctx, t: Task) -> list[Task]:
    """Các buổi khác (chưa xong) của cùng chuỗi lặp với buổi t, trong khoảng ngày quanh t."""
    own = t.repeat_series_id or (t.id.split(":", 1)[0] if ":" in t.id else None)
    if own is None:
        return []
    out = {x.id: x for x in ctx.snap.tasks if x.id != t.id and x.status != "done" and x.repeat_series_id == own}
    for day in _peer_days(ctx, t):
        out.update({v.id: v for v in ctx.virtual_on(day) if v.id != t.id and v.id.startswith(f"{own}:")})
    return [x for x in out.values() if x.date]


def sibling_error(ctx: Ctx, t: Task, destination: dict[str, Any]) -> dict[str, Any] | None:
    """Buổi lặp khác nhau ở ngày (thẻ nêu ngày giờ gốc), nên không cần evidence như việc cùng tên. Nhưng nếu sau khi trừ số của
    đích và của chính buổi t, lời người dùng còn số ngày hay thứ của MỘT buổi khác cùng chuỗi ("dời buổi thứ 3 sang thứ 5"
    mà chọn buổi thứ 5) thì hỏi lại."""
    if not ctx.user_message or not t.date or not valid_date(t.date):
        return None
    pool = memory.digit_tokens(ctx.user_message)
    for key, value in destination.items():
        if key in ("date", "start") and value not in (None, ""):
            _take_forms(pool, _number_forms(key, value))
    _take_forms(pool, _number_forms("date", t.date))
    named = [x for x in _siblings(ctx, t) if x.date != t.date and any(all(pool[n] > 0 for n in f) for f in _number_forms("date", x.date))]
    if not named:
        return None
    return _ask_which(ctx, "Người dùng nói ngày hay thứ của một buổi khác trong chuỗi này. Chọn đúng buổi đó hoặc hỏi lại.", [t, *named])


def selection_error(
    ctx: Ctx,
    task_id: Any,
    evidence: dict[str, Any] | None,
    group: bool = False,
    *,
    destination: dict[str, Any] | None = None,
    kind: str | None = None,
) -> dict[str, Any] | None:
    """Bất biến 1: không chọn giữa các việc cùng tên mà không có bằng chứng. Bản giống hệt (interchangeable) thì chọn bản nào
    cũng được; chọn cả nhóm (group) cũng được. Câu rỗng (gọi nội bộ, kiểm thử) thì bỏ qua: câu người dùng thật luôn có chữ."""
    if group or not ctx.user_message or not isinstance(task_id, str) or not (t := ctx.task(task_id)):
        return None
    others = distinct_peers(ctx, t, kind)
    if not others:
        return sibling_error(ctx, t, destination or {})
    if not (problem := _evidence_problem(ctx, t, [t, *others], evidence, destination or {})):
        return None
    return _ask_which(ctx, problem, [t, *others])


def target_error(
    ctx: Ctx,
    kind: str,
    task_id: Any,
    evidence: dict[str, Any] | None,
    group: bool = False,
    destination: dict[str, Any] | None = None,
) -> dict[str, Any] | None:
    """Chốt chặn chung (run_tool và guard_ops): chọn giữa các việc trùng tên phải có bằng chứng."""
    return selection_error(ctx, task_id, evidence, group, destination=destination, kind=kind)


def destination_of(kind: str, a: dict[str, Any]) -> dict[str, Any]:
    """Giá trị đích của đề xuất: không bao giờ được dùng làm bằng chứng cho việc nguồn."""
    if kind in ("schedule", "move"):
        return {"date": a.get("date"), "start": a.get("start")}
    if kind == "update_task":
        return {k: a[k] for k in ("duration", "due", "label_id") if a.get(k) not in (None, "")}
    return {}


def _pick_confirmed(ctx: Ctx, ev: dict[str, Any]) -> bool:
    """Việc được chọn giữa các việc cùng tên có số người dùng gõ khớp trường của nó (ngày, giờ, thời lượng). Chọn chỉ theo
    chữ ("thứ Ba", "bản dài") hay theo nhãn thì mã không xác nhận được: thẻ để người dùng tự tích."""
    pool = memory.digit_tokens(ctx.user_message)
    return any(_take_forms(pool, _number_forms(key, ev[key])) for key in ("date", "start", "duration") if ev.get(key) is not None)


def peer_args(ctx: Ctx, t: Task, evidence: Any = None) -> dict[str, Any]:
    """peer_ids (việc cùng tên lúc đề xuất, chỉ khi có; app từ chối áp nếu tập này đã đổi), evidence lưu kèm đề xuất, và
    pick_unconfirmed khi lựa chọn không có số người dùng gõ đối chiếu (giao diện để trống ô chọn)."""
    ev = evidence.model_dump(exclude_none=True) if isinstance(evidence, BaseModel) else evidence
    ids = [p.id for p in peers(ctx, t)]
    unconfirmed = bool(ids) and not _pick_confirmed(ctx, ev or {})
    return ({"peer_ids": ids} if ids else {}) | ({"evidence": ev} if ev else {}) | ({"pick_unconfirmed": True} if unconfirmed else {})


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


class Evidence(BaseModel):
    """khi same_title_group: trường hiện có của việc nguồn mà người dùng nói tới"""

    model_config = ConfigDict(json_schema_extra=lambda schema: schema.pop("required", None))

    date: IsoDate | None = None
    start: Clock | None = None
    duration: Duration | None = None
    label_id: str | None = None
    due: IsoDate | None = None


def plan_group(ctx: Ctx, t: Task, chosen: set[str] | None) -> bool:
    """Kế hoạch tuần chọn nhiều việc gồm cả nhóm việc cùng tên (cùng trạng thái giờ), hay để trống task_ids (mọi việc chưa
    xếp). Kế hoạch chỉ một việc là một lần chọn như propose_schedule."""
    return chosen is None or (len(chosen) > 1 and all(p.id in chosen for p in distinct_peers(ctx, t, "plan")))
