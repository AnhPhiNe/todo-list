"""Rút lại đề xuất chưa duyệt (withdraw_pending): bản nháp của lượt này, hoặc mục trên thẻ cũ người dùng bỏ."""

from __future__ import annotations

from typing import Any

from pydantic import BaseModel, Field

from .base import MAX_OPS, Ctx, tool_error


class WithdrawArgs(BaseModel):
    """Rút lại đề xuất chưa duyệt, nêu đúng mã: draft_ids của lượt này (bản nháp không còn muốn), pending_ids của thẻ cũ
    (mã trong "[Kết quả: … chưa duyệt …: mã: nội dung | …]") khi người dùng bỏ mục đó. Mục người dùng vẫn muốn thì giữ."""

    draft_ids: list[str] = Field(default_factory=list, max_length=MAX_OPS, description="op_id của lượt này")
    pending_ids: list[str] = Field(default_factory=list, max_length=MAX_OPS, description="mã mục trên thẻ cũ chưa duyệt")


def withdraw_pending(ctx: Ctx, a: WithdrawArgs) -> dict[str, Any]:
    """Chỉ rút đúng các mã được nêu; mục nào không nêu vẫn chờ người dùng duyệt (không đóng thẻ cũ hàng loạt)."""
    if not a.draft_ids and not a.pending_ids:
        return tool_error(
            "INVALID_ARGUMENT",
            "Nêu đúng mã cần rút: draft_ids của lượt này hoặc pending_ids của thẻ cũ.",
            available=sorted(ctx.pending_cards),
        )
    # mã thẻ cũ ("12.op1") gửi nhầm ô draft_ids: hai kiểu mã không lẫn nhau được, nên nhận luôn thay vì tốn thêm một vòng
    old = [x for x in a.draft_ids if x in ctx.pending_cards]
    a = a.model_copy(update={"draft_ids": [x for x in a.draft_ids if x not in old], "pending_ids": [*a.pending_ids, *old]})
    ids = set(a.draft_ids)
    if ids - {op.id for op in ctx.ops}:
        return tool_error("NOT_FOUND", "Không tìm thấy đầy đủ các mã bản nháp trong lượt này.", draft_ids=[op.id for op in ctx.ops])
    if unknown := set(a.pending_ids) - ctx.pending_cards.keys():
        return tool_error("NOT_FOUND", "Không có mã thẻ cũ: " + ", ".join(sorted(unknown)) + ".", available=sorted(ctx.pending_cards))
    ctx.ops[:] = [op for op in ctx.ops if op.id not in ids]
    for key in dict.fromkeys(a.pending_ids):
        if key not in ctx.withdrawn_ids:
            ctx.withdrawn_ids.append(key)
    ctx.withdraw_pending = ctx.withdraw_pending or bool(a.pending_ids)
    return {"ok": True, "remaining_ids": [op.id for op in ctx.ops]}
