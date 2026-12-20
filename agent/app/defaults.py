"""Mặc định khi Trợ lý TỰ chọn giờ, gom một chỗ.

Đây là thói quen xếp lịch hợp lý cho đa số, không phải giới hạn của lịch: giờ người dùng nói rõ thì thắng (đề xuất mang cờ để
thẻ nhắc), và luật người dùng đã nhớ ("không xếp sau 21h") thì ghi đè. Giới hạn thật của lịch (lưới 0:00–24:00, bước 5 phút)
nằm ở app/scheduling.py.
"""

# Khung ngày Trợ lý tự tìm giờ trống: 8:00–22:00
DEFAULT_EARLIEST = 480
DAY_END = 1320

# Buổi trong ngày (mô hình chọn khi người dùng nói buổi mà không nói giờ): khoảng phút [từ, đến)
PERIODS = {
    "sang": (480, 720),  # buổi sáng tính từ 8:00, 6:00 quá sớm với đa số
    "trua": (690, 810),
    "chieu": (780, 1080),
    "toi": (1080, 1320),
    "dem": (1260, 1440),  # đêm 21:00–24:00: người dùng nói "đêm" là chủ động chọn giờ muộn, tới cuối lưới Lịch
}

# Tải một ngày (tính cả giờ bận Google): kế hoạch tuần không xếp quá trần mềm; Trợ lý tự chọn giờ không vượt trần cứng
SOFT_DAY_CAP = 360
HARD_DAY_CAP = 600

# Việc dài hơn chừng này thì đề xuất mang cờ long_duration để giao diện nhắc
LONG_DURATION = 480

# Kế hoạch nhiều việc: chừa tối thiểu 15 phút nghỉ giữa hai việc khi còn chỗ, và rải theo ba buổi chính thay vì dồn sát từ
# đầu buổi sáng
PLAN_GAP = 15
DAY_BANDS: tuple[tuple[int, int], ...] = ((DEFAULT_EARLIEST, 720), (810, 1050), (1110, DAY_END))
