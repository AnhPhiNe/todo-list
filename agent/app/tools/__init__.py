"""Công cụ của Agent: hàm thuần trên ảnh chụp dữ liệu.

- Công cụ đọc trả dữ liệu gọn.
- Công cụ ghi (propose_*) KHÔNG ghi gì: chúng kiểm tra rồi thêm một đề xuất (`Op`) vào danh sách chờ duyệt.
Sai thì trả `{"error": ..., "error_code": ...}` để mô hình tự sửa.

Các module: base (Ctx, mã lỗi, giới hạn), common (lịch, khối giờ, cờ), selection (chọn đúng việc), read (tìm việc, xem lịch),
when (tính ngày giờ), review (nhìn lại, giờ vàng), tasks (đề xuất cho từng việc), series (chuỗi lặp), week (kế hoạch nhiều ngày),
remember (ghi nhớ), withdraw (rút đề xuất chưa duyệt), registry (danh sách công cụ, run_tool, mô tả gửi mô hình).
Ở đây chỉ gom các tên mà phần còn lại của Agent dùng.
"""

from ..defaults import DEFAULT_EARLIEST, HARD_DAY_CAP, LONG_DURATION
from ..recurrence import default_series_until
from .base import MAX_DURATION, MAX_FALLBACK, MAX_OPS, SERIES_DEFAULT_WEEKS, Ctx, gone_memory_ids, is_int, valid_date
from .common import (
    FLAG_KEYS,
    SERIES_OPS,
    check_slot,
    day_load,
    duplicate_draft,
    edited_task,
    label_args,
    past_deadline,
    place_changes,
    placed_minutes,
    replanned_keys,
    session_key,
    slot_flags,
    slot_review,
)
from .read import match_score
from .registry import BY_NAME, openai_tool_schemas, run_tool
from .remember import forget_error, remember_error
from .review import golden_label
from .selection import peers, pick_peer_ids, twin_flags
from .tasks import is_timed, place_changes_error, real_changes, update_flags, update_task_error

__all__ = [
    "BY_NAME",
    "Ctx",
    "DEFAULT_EARLIEST",
    "FLAG_KEYS",
    "HARD_DAY_CAP",
    "LONG_DURATION",
    "MAX_DURATION",
    "MAX_FALLBACK",
    "MAX_OPS",
    "SERIES_DEFAULT_WEEKS",
    "SERIES_OPS",
    "check_slot",
    "day_load",
    "default_series_until",
    "duplicate_draft",
    "edited_task",
    "forget_error",
    "golden_label",
    "gone_memory_ids",
    "is_int",
    "is_timed",
    "label_args",
    "match_score",
    "openai_tool_schemas",
    "past_deadline",
    "peers",
    "pick_peer_ids",
    "place_changes",
    "place_changes_error",
    "placed_minutes",
    "real_changes",
    "twin_flags",
    "remember_error",
    "replanned_keys",
    "run_tool",
    "session_key",
    "slot_flags",
    "slot_review",
    "update_flags",
    "update_task_error",
    "valid_date",
]
