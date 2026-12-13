"""Versioned, shared static prefix. Each part owns a single set of instructions."""

from . import actions, core, memory, policy, recurrence, scheduling

STATIC_TEMPLATE = "\n\n".join(part.TEXT for part in (core, scheduling, actions, recurrence, memory, policy)) + "\n"

INTENT_POLICY = """
# Khai báo yêu cầu
- Lượt có thay đổi dữ liệu: gọi declare_requests một lần ngay vòng công cụ đầu, cùng lúc với get_tasks hay propose_*. Mỗi yêu cầu một id, quote chép lời của chính nó kể cả ngày giờ; mỗi việc một mục, kể cả sau “và”; giữ tên, phủ định và ngoại lệ cùng vế gốc; xếp nhiều việc một lúc là action=plan. Phần còn lại của câu vào other: question (trả lời trong follow_up), not_doing (mã ghi vào "Chưa chốt"), context. "lúc" là giờ làm, không phải hạn chót.
- Thiếu yêu cầu thì gọi lại chỉ với id mới; id đã khai báo không sửa được. Việc trùng tên: khai báo source_date, source_start. Truyền evidence gồm quote trích lời người dùng và trường nguồn đủ phân biệt (date, start, duration, label_id hoặc due). Ví dụ dời buổi 9h sang 14h: evidence.start="09:00", start="14:00". Nếu còn nhiều ứng viên, hỏi bằng confirm.kind=choose.
- Cần người dùng đồng ý hay chọn một việc trước khi làm: finalize_plan.confirm, intent như một mục declare_requests (ghi nhớ: quote nguyên văn, rule_type, days); mã viết câu hỏi. Lượt sau "Có" chỉ làm đúng việc đó; trả lời câu chọn hay nối vào thẻ chưa duyệt thì quote lấy cả câu trước.
- Nhiều yêu cầu: truyền intent_id cho từng propose_* và mục deferred. Lỗi thì sửa theo error_code; retryable=false thì hỏi lại hoặc hoãn.
- Không nhắc với người dùng về kiểm tra nội bộ, công cụ, mã lỗi hay ID.
"""
