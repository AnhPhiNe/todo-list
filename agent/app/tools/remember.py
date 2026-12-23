"""Công cụ ghi nhớ và quên: luật, sở thích, giờ bận lâu dài của người dùng."""

from __future__ import annotations

from datetime import date, timedelta
from typing import Any, Literal

from pydantic import BaseModel, Field

from .. import memory
from ..schemas import MAX_MEMORIES, IsoDate, Op, Rule
from ..timeparse import WEEKDAY_LONG
from .base import Clock, Ctx, Reason, norm, rejected
from .common import new_op

# ------------------------------------------------------------------ trí nhớ


class ProposeRememberArgs(BaseModel):
    """Đề xuất ghi nhớ một điều LÂU DÀI chính người dùng vừa nói về bản thân hoặc cách muốn xếp lịch. Người dùng sẽ duyệt.
    Có giờ hoặc ngày đo được thì điền rule_type (no_after, no_before, day_off, busy) để app tự áp; còn lại để trống (sở thích)."""

    text: str = Field(min_length=3, max_length=160, description="câu ngắn, ngôi thứ ba, ví dụ 'Không xếp việc sau 21:00'")
    valid_from: IsoDate | None = Field(None, description="áp từ ngày này, YYYY-MM-DD; chỉ khi người dùng nói điều này có thời hạn")
    valid_until: IsoDate | None = Field(None, description="áp đến hết ngày này, YYYY-MM-DD ('tuần này', 'tháng này')")
    label_id: str | None = Field(None, description="chỉ áp cho việc có nhãn này; bỏ trống = mọi việc")
    rule_type: Literal["no_after", "no_before", "day_off", "busy"] | None = Field(
        None, description="no_after: không kết thúc sau end; no_before: không bắt đầu trước start; day_off: nghỉ cả ngày; busy: bận lặp lại"
    )
    days: list[Literal["t2", "t3", "t4", "t5", "t6", "t7", "cn"]] | None = Field(
        None, description="thứ áp dụng, 't2'..'t7' và 'cn' (Chủ nhật); bắt buộc cho day_off, busy; no_before/no_after bỏ trống = mọi ngày"
    )
    start: Clock | None = Field(None, description="cho no_before và busy: giờ 'HH:MM'")
    end: Clock | None = Field(None, description="cho no_after và busy: giờ 'HH:MM' ('24:00' là nửa đêm)")
    replaces: str | None = Field(None, description="id điều đã nhớ mà điều này thay thế")


class ProposeForgetArgs(BaseModel):
    """Đề xuất quên một điều đã nhớ (id trong danh sách điều đã nhớ). Người dùng sẽ duyệt."""

    memory_id: str = Field(description="id trong danh sách Điều đã nhớ")


def _memory(ctx: Ctx, mid: str | None) -> Any:
    return next((m for m in ctx.snap.memories if m.id == mid), None)


SCOPE_UNSUPPORTED = Reason(
    "Bản app người dùng đang mở chưa lưu được ghi nhớ có thời hạn hay theo nhãn (sẽ thành luật lâu dài). "
    "Không ghi nhớ thay bằng luật khác: nhờ người dùng tải lại app rồi nói lại.",
    "TOOL_REJECTED",
    retry=False,
)


def remember_error(ctx: Ctx, args: dict[str, Any], pending: list[Op]) -> str | None:
    """Lý do không ghi nhớ được, hoặc None. Dùng chung cho công cụ và guard."""
    text = norm(args.get("text") or "")
    scoped = [k for k in ("valid_from", "valid_until", "label_id") if args.get(k) is not None]
    if scoped and not ctx.snap.supports_memory_scope:
        return SCOPE_UNSUPPORTED
    start_date, end_date, label = args.get("valid_from"), args.get("valid_until"), args.get("label_id")
    if end_date and end_date < max(ctx.snap.today, start_date or ctx.snap.today):
        return "Khoảng ghi nhớ đã hết hạn hoặc bị đảo ngày."
    if label and not any(lb.id == label for lb in ctx.snap.labels):
        return "Không tìm thấy nhãn áp dụng."
    rule = args.get("rule")
    if rule:
        parsed = Rule.model_validate(rule)
        if err := memory.rule_error(parsed) or memory.rule_text_error(parsed, args.get("text") or ""):
            return f"Luật không hợp lệ: {err}."
    rep = args.get("replaces")
    if rep and not _memory(ctx, rep):
        return Reason(f"Không có điều đã nhớ id {rep}.", "NOT_FOUND")
    gone = {o.args.get("memory_id") for o in pending if o.type == "forget"} | {
        o.args.get("replaces") for o in pending if o.type == "remember"
    }
    if rep and rep in gone:
        return Reason("Điều này đã có đề xuất thay hoặc quên trong lượt này.", "DUPLICATE")
    for m in ctx.snap.memories:
        if m.id == rep:
            same_scope = (m.label_id, m.valid_from, m.valid_until) == (label, start_date, end_date)
            if same_scope and m.text == args.get("text") and m.rule == (Rule.model_validate(rule) if rule else None):
                return Reason(f"Điều mới giống hệt điều đang nhớ (id {m.id}), không có gì để thay.", "DUPLICATE")
            continue
        if m.valid_until and m.valid_until < ctx.snap.today:
            continue
        if (
            m.label_id != label
            or (m.valid_until and start_date and m.valid_until < start_date)
            or (end_date and m.valid_from and end_date < m.valid_from)
        ):
            continue
        if norm(m.text) == text:
            return Reason(f"Đã nhớ điều này rồi (id {m.id}).", "DUPLICATE")
        if (
            rule
            and rule["type"] in ("no_after", "no_before")
            and m.rule
            and m.rule.type == rule["type"]
            and m.id not in gone
            and (not rule.get("days") or not m.rule.days or set(rule["days"]) & set(m.rule.days))
        ):
            return f'Đã nhớ một luật cùng loại (id {m.id}: “{m.text}”). Nếu người dùng muốn đổi, truyền replaces="{m.id}".'
    if any(norm(o.args.get("text") or "") == text for o in pending if o.type == "remember"):
        return Reason("Đã có đề xuất ghi nhớ điều này trong lượt này.", "DUPLICATE")
    count = len(ctx.snap.memories) - len(gone & {m.id for m in ctx.snap.memories})
    count += sum(1 for o in pending if o.type == "remember")
    if count + (0 if rep else 1) > MAX_MEMORIES:
        return (
            f"Đã nhớ tối đa {MAX_MEMORIES} điều. Nói người dùng xóa bớt trong Cài đặt, mục Nhịp nhớ gì về bạn, hoặc nói điều nào cần quên."
        )
    return None


def propose_remember(ctx: Ctx, a: ProposeRememberArgs) -> dict[str, Any]:
    text = " ".join(a.text.split())
    rule = None
    if a.rule_type:
        rule = {"type": a.rule_type, "days": a.days, "start": a.start, "end": a.end}
        rule = {k: v for k, v in rule.items() if v is not None}
    args = {"text": text, "kind": "rule" if rule else "pref", "rule": rule, "replaces": a.replaces}
    for key in ("valid_from", "valid_until", "label_id"):
        if getattr(a, key):
            args[key] = getattr(a, key)
    if err := remember_error(ctx, args, ctx.ops):
        return rejected(err, "TOOL_REJECTED")
    old = _memory(ctx, a.replaces)
    preview = f"Ghi nhớ: “{text}”" + remember_scope(ctx, args)
    # luật tự áp lên mọi lần xếp sau này: thẻ để trống ô chọn (medium), người dùng đọc khoảng giờ bị chặn rồi mới tích
    risky = old or rule
    op = new_op(ctx, "remember", args, preview + (f", thay cho “{old.text}”" if old else ""), "medium" if risky else "low")
    return {"ok": True, "op_id": op.id, "preview": op.preview}


def _date_words(iso: str, today: date) -> str:
    """'hôm nay 22/11', 'ngày mai 23/11', 'ngày 27/11 (Thứ 6)'; thêm năm khi khác năm nay."""
    d = date.fromisoformat(iso)
    dm = f"{d.day}/{d.month}" + (f"/{d.year}" if d.year != today.year else "")
    if d == today:
        return f"hôm nay {dm}"
    if d == today + timedelta(days=1):
        return f"ngày mai {dm}"
    return f"ngày {dm} ({WEEKDAY_LONG[d.weekday()]})"


def remember_scope(ctx: Ctx, args: dict[str, Any]) -> str:
    """Phần thẻ duyệt nói rõ điều sẽ được áp, lấy đúng từ args (không từ lời mô hình tóm): loại luật, các thứ, giờ, nhãn và
    thời hạn. Mã không đối chiếu luật với câu tiếng Việt nữa; người dùng đọc dòng này trước khi duyệt."""
    parts = []
    if args.get("rule"):
        rule = Rule.model_validate(args["rule"])
        # luật "không trước / không sau" ghi thêm khoảng thật sự bị chặn (bận và ngày nghỉ đã ghi khoảng trong describe)
        spell = f" ({memory.blocked_text(rule)})" if rule.type in ("no_after", "no_before") else ""
        parts.append(f"luật: {memory.describe(rule)}{spell}")
        if memory.blocks_most_of_day(rule):
            parts.append("cảnh báo: chặn hơn nửa khung 08:00–22:00")
    if args.get("label_id"):
        parts.append(f"chỉ nhãn {ctx.label_name(args['label_id'])}")
    if args.get("valid_from"):
        parts.append(f"từ {_date_words(args['valid_from'], ctx.today)}")
    parts.append(f"đến hết {_date_words(args['valid_until'], ctx.today)}" if args.get("valid_until") else "lâu dài")
    return " — " + " · ".join(parts)


def forget_error(ctx: Ctx, mid: str, pending: list[Op]) -> str | None:
    if not _memory(ctx, mid):
        return Reason(f"Không có điều đã nhớ id {mid}.", "NOT_FOUND")
    if any(o.args.get("memory_id") == mid or o.args.get("replaces") == mid for o in pending if o.type in ("forget", "remember")):
        return Reason("Điều này đã có đề xuất trong lượt này.", "DUPLICATE")
    return None


def propose_forget(ctx: Ctx, a: ProposeForgetArgs) -> dict[str, Any]:
    if err := forget_error(ctx, a.memory_id, ctx.ops):
        return rejected(err, "TOOL_REJECTED")
    m = _memory(ctx, a.memory_id)
    op = new_op(ctx, "forget", {"memory_id": m.id, "text": m.text}, f"Quên: “{m.text}”", "medium")
    return {"ok": True, "op_id": op.id, "preview": op.preview}
