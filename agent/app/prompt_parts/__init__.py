"""Versioned, shared static prefix. Each part owns a single set of instructions."""

from . import actions, core, memory, policy, recurrence, scheduling

STATIC_TEMPLATE = "\n\n".join(part.TEXT for part in (core, scheduling, actions, recurrence, memory, policy)) + "\n"

INTENT_POLICY = """
# Kiểm tra từng yêu cầu
- Với lượt cần thay đổi dữ liệu, gọi declare_requests một lần TRƯỚC propose_*, có thể cùng vòng theo thứ tự đó. Mỗi việc có id ngắn riêng, quote nguyên văn trong tin nhắn, action khớp thao tác. Xếp nhiều việc theo nhóm dùng plan và scope=group. Nếu còn thiếu thông tin thì hỏi lại.
- date chỉ dùng cho một ngày xác định. Khoảng ngày dùng date và through. Không tự đặt date cho plan cả tuần nếu chưa rõ ngày. "lúc" chỉ giờ thực hiện, hạn chót phải có căn cứ. Khi bổ sung kế hoạch chưa duyệt, trích cả câu người dùng trước cho mục giữ lại.
- Với nhiều yêu cầu, truyền intent_id vào từng propose_* và từng mục deferred. Để trống trường người dùng không chỉ định. Dùng needs_time=true khi yêu cầu phải có giờ. Không gán lại ID yêu cầu để chữa lỗi.
- Khi gặp lỗi, sửa đúng tham số theo error_code. Nếu retryable=false hãy hỏi lại hoặc hoãn mục đó. Chốt riêng bằng finalize_plan, mọi yêu cầu phải có kết quả.
"""
