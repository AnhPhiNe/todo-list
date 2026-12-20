"""Chốt lượt (finalize_plan) và rút lại đề xuất chưa duyệt (withdraw_pending)."""

from __future__ import annotations

from typing import Annotated, Any, Literal

from pydantic import BaseModel, BeforeValidator, Field

from .base import MAX_OPS, Ctx, norm, tool_error

# Lý do hoãn là mã; câu tiếng Việt do mã viết để lỗi nội bộ (tên công cụ, mã lỗi, kiểm tra) không bao giờ tới người dùng.
DEFERRED_REASONS = {
    "needs_time": "cần bạn chọn giờ",
    "needs_date": "cần bạn chọn ngày",
    "needs_target": "cần bạn xác nhận đúng việc",
    "needs_details": "cần thêm thông tin",
    "no_slot": "chưa còn giờ trống phù hợp",
    "deadline": "vướng hạn chót",
    "memory_full": "đã đủ số điều ghi nhớ tối đa",
    "user_choice": "chờ bạn chọn phương án",
}
DeferredReason = Literal["needs_time", "needs_date", "needs_target", "needs_details", "no_slot", "deadline", "memory_full", "user_choice"]


def _reason_code(value: Any) -> Any:
    """Mô hình viết lý do tự do thì quy về needs_details, không tốn thêm một lượt gọi để sửa."""
    if isinstance(value, str):
        code = value.strip().lower()
        return code if code in DEFERRED_REASONS else "needs_details"
    return value


class DeferredItem(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    reason: Annotated[DeferredReason, BeforeValidator(_reason_code)]
    question: str | None = Field(None, max_length=160, description="Câu hỏi ngắn cho người dùng")
    draft_id: str | None = Field(None, description="op_id nếu có nháp")


class FinalPlanArgs(BaseModel):
    """Chốt lượt: ready_ids là op_id duyệt được ngay; mọi mục khác vào deferred."""

    ready_ids: list[str] = Field(max_length=MAX_OPS)
    save_without_time_ids: list[str] = Field(
        default_factory=list, max_length=MAX_OPS, description="Chỉ khi người dùng muốn lưu việc chưa có giờ"
    )
    deferred: list[DeferredItem] = Field(default_factory=list, max_length=MAX_OPS)
    follow_up: str = Field("", max_length=800, description="Câu hỏi về phần còn lại, không tóm tắt thẻ")


def deferred_line(title: str, reason: str, question: str | None = None) -> str:
    text = DEFERRED_REASONS.get(reason, DEFERRED_REASONS["needs_details"])
    line = f"• {title}: {text[0].upper()}{text[1:]}."
    return f"{line} {question.strip()}" if question and question.strip() else line


def _plan_error(message: str, **details: Any) -> dict[str, Any]:
    return tool_error("INVALID_ARGUMENT", message, **details)


def finalize_plan(ctx: Ctx, a: FinalPlanArgs) -> dict[str, Any]:
    ready = set(a.ready_ids)
    untimed = {op.id for op in ctx.ops if op.type == "add_task" and op.args.get("start") is None}
    save = set(a.save_without_time_ids)
    if save - untimed:
        return _plan_error("save_without_time_ids chỉ nhận id đề xuất thêm việc chưa có giờ.")
    if (ready & untimed) - save:
        return _plan_error("Việc chưa có giờ: bỏ id và hỏi trong follow_up; chỉ đưa vào save_without_time_ids nếu người dùng muốn lưu.")
    ready |= save
    if ready - {op.id for op in ctx.ops}:
        return _plan_error("Có op_id không tồn tại trong lượt này.")
    drafts = {op.id: op for op in ctx.ops}
    deferred_ids = [item.draft_id for item in a.deferred if item.draft_id]
    if len(deferred_ids) != len(set(deferred_ids)) or set(deferred_ids) & ready or set(deferred_ids) - drafts.keys():
        return _plan_error("Mỗi op_id chỉ được thuộc một nhóm: sẵn sàng hoặc chưa chốt.")
    by_title = {op.id: norm(op.args.get("title") or op.args.get("source_title") or op.preview) for op in ctx.ops}
    for item in a.deferred:
        if not item.draft_id and norm(item.title) in by_title.values():
            return _plan_error("Tên mục chưa chốt trùng với bản nháp. Dùng đúng draft_id; một việc không thể vừa sẵn sàng vừa hoãn.")
    missing = [op for op in ctx.ops if op.id not in ready and op.id not in deferred_ids]
    if missing:
        return _plan_error(
            "Chưa đối soát hết bản nháp. Giữ mọi việc có giờ phù hợp; mục cần hoãn đưa vào deferred với draft_id và lý do.",
            unaccounted=[{"op_id": op.id, "preview": op.preview} for op in missing],
        )
    if not ready and not a.deferred and not a.follow_up.strip():
        return _plan_error("Khi chưa có mục nào để duyệt, nói rõ điều cần hỏi hoặc lý do.")
    ctx.ops[:] = [op for op in ctx.ops if op.id in ready]
    pending = []
    for item in a.deferred:
        op = drafts.get(item.draft_id or "")
        title = (op.args.get("title") or op.preview) if op else item.title
        pending.append(deferred_line(title, item.reason, item.question))
    parts = ["Chưa chốt:", *pending] if pending else []
    if a.follow_up.strip():
        parts.append(a.follow_up.strip())
    ctx.follow_up = "\n".join(parts)
    return {"ok": True}


class WithdrawArgs(BaseModel):
    """Rút lại đề xuất chưa duyệt, nêu đúng mã: draft_ids của lượt này (để sửa rồi đề xuất lại), pending_ids của thẻ cũ
    (mã trong "[Kết quả: … chưa duyệt …: mã: nội dung | …]") khi người dùng bỏ mục đó. Mục người dùng vẫn muốn thì giữ."""

    draft_ids: list[str] = Field(default_factory=list, max_length=MAX_OPS, description="op_id của lượt này")
    pending_ids: list[str] = Field(default_factory=list, max_length=MAX_OPS, description="mã mục trên thẻ cũ chưa duyệt")
    reason: str = Field("", max_length=120, description="lý do ngắn, ví dụ 'người dùng bỏ lịch bơi'")


def withdraw_pending(ctx: Ctx, a: WithdrawArgs) -> dict[str, Any]:
    """Chỉ rút đúng các mã được nêu, kèm lý do; mục nào không nêu vẫn chờ người dùng duyệt (không đóng thẻ cũ hàng loạt)."""
    reason = a.reason.strip()
    if not a.draft_ids and not a.pending_ids:
        return tool_error(
            "INVALID_ARGUMENT",
            "Nêu đúng mã cần rút: draft_ids của lượt này hoặc pending_ids của thẻ cũ.",
            available=sorted(ctx.pending_cards),
        )
    if not reason:
        return tool_error("INVALID_ARGUMENT", "Cần nêu lý do rút bản nháp; việc khả thi vẫn giữ để duyệt.")
    ids = set(a.draft_ids)
    if ids - {op.id for op in ctx.ops}:
        return tool_error("NOT_FOUND", "Không tìm thấy đầy đủ các mã bản nháp trong lượt này.")
    if unknown := set(a.pending_ids) - ctx.pending_cards.keys():
        return tool_error("NOT_FOUND", "Không có mã thẻ cũ: " + ", ".join(sorted(unknown)) + ".", available=sorted(ctx.pending_cards))
    ctx.withdrawn_drafts.extend(f"• {op.preview}: {reason}" for op in ctx.ops if op.id in ids)
    ctx.ops[:] = [op for op in ctx.ops if op.id not in ids]
    for key in dict.fromkeys(a.pending_ids):
        if key not in ctx.withdrawn_ids:
            ctx.withdrawn_ids.append(key)
            ctx.withdrawn_drafts.append(f"• {ctx.pending_cards[key]}: {reason}")
    ctx.withdraw_pending = ctx.withdraw_pending or bool(a.pending_ids)
    return {"ok": True, "remaining_ids": [op.id for op in ctx.ops]}
