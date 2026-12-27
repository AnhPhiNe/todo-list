"""Ngày nghỉ lễ, Tết của Việt Nam: nguồn DUY NHẤT để Trợ lý biết ngày lễ; mô hình không tự suy.

Chỉ ghi ngày đã có văn bản. Tết và Quốc khánh 2027: thông báo 11483/TB-BNV ngày 9/10/2026 của Bộ Nội vụ (lịch của cơ quan nhà nước; công ty
có thể khác, nên Trợ lý kể ngày ra và người dùng duyệt). 24/11: Nghị quyết 28/2026/QH16. 27/7: luật 52/2026/QH16, hiệu lực 1/3/2027.
Mỗi năm, khi có thông báo mới (thường tháng 10), thêm dòng cho năm sau. Tết chưa có thông báo thì KHÔNG ghi đoán: Trợ lý sẽ hỏi.
"""

from __future__ import annotations

from datetime import date, timedelta

# (tên, ngày đầu, ngày cuối)
HOLIDAYS: list[tuple[str, str, str]] = [
    ("Tết Dương lịch", "2027-01-01", "2027-01-01"),
    ("Tết Nguyên đán", "2027-02-04", "2027-02-10"),
    ("Giỗ Tổ", "2027-04-16", "2027-04-16"),
    ("30/4 và 1/5", "2027-04-30", "2027-05-01"),
    ("nghỉ bù 1/5", "2027-05-03", "2027-05-03"),
    ("Thương binh Liệt sĩ", "2027-07-27", "2027-07-27"),
    ("Quốc khánh", "2027-09-02", "2027-09-03"),
    ("Ngày Văn hóa Việt Nam", "2027-11-24", "2027-11-24"),
    ("Tết Dương lịch", "2028-01-01", "2028-01-01"),
]
HORIZON_DAYS = 366


def holiday_line(today: date) -> str:
    """Các dịp nghỉ còn tới trong khoảng một năm, viết đúng dạng skip_dates nhận."""
    lo, hi = today.isoformat(), (today + timedelta(days=HORIZON_DAYS)).isoformat()
    rows = [f"{name} {a if a == b else f'{a}/{b}'}" for name, a, b in HOLIDAYS if b >= lo and a <= hi]
    return "; ".join(rows) or "chưa có lịch chính thức"
