"""Versioned, shared static prefix. Each part owns a single set of instructions."""

from . import actions, core, memory, policy, recurrence, scheduling

STATIC_TEMPLATE = "\n\n".join(part.TEXT for part in (core, scheduling, actions, recurrence, memory, policy)) + "\n"

INTENT_POLICY = """
# Khai báo yêu cầu
- Lượt có thay đổi dữ liệu: gọi declare_requests một lần ngay vòng công cụ đầu, cùng lúc với get_tasks hay propose_*. Mỗi yêu cầu một id; xếp nhiều việc một lúc là action=plan. Lượt trước còn dở (chưa duyệt, hoặc bạn vừa hỏi) thì quote lấy cả từ câu trước. "lúc" là giờ làm, không phải hạn chót.
- Nhiều yêu cầu: truyền intent_id cho từng propose_* và mục deferred. Lỗi thì sửa theo error_code; retryable=false thì hỏi lại hoặc hoãn.
- Không nhắc với người dùng về kiểm tra nội bộ, công cụ, mã lỗi hay ID.
"""
