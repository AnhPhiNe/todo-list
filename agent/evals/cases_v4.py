"""Ca cho khả năng 4 (tự xếp cả tuần) và "sắp xếp lại khi lỡ kế hoạch". Viết TRƯỚC khi làm công cụ và lời nhắc v4.

Dữ liệu nền: CN 22/11/2026 14:30. Giờ vàng 10:00–12:00.
Hộp việc: t1 (60', gấp, hạn hôm nay 22/11), t2 (15', gấp, hạn 24), t3 (120', hạn 26), t4 (60'), t5 (30', hạn 28),
t6 (10'), t7 (40'), t8 (5'). Để sau: t25. Việc học: t2, t4, t8. Việc cá nhân: t5, t6, t7.
Còn lại hôm nay: t20 14:00–14:45 (đang diễn ra), t21 15:15–15:45, t27 17:00–17:45, t28 20:30–21:00.
Việc lỡ (đã qua, chưa xong): t120 20/11, t150 + t151 17/11, t160 16/11, t171 15/11.

Kiểu chấm `all_ops` áp cho MỌI đề xuất; `before_due` cấm xếp sau hạn chót; `max_day_load` giới hạn phút bận mỗi ngày
(tính cả lịch sẵn có); `cover` là các việc phải có đề xuất.
"""

from __future__ import annotations

T, M = "2026-11-22", "2026-11-23"
WEEK = ["2026-11-23", "2026-11-29"]


def _block(tid: str, title: str, day: str, start: int, duration: int) -> dict:
    return {
        "id": tid,
        "title": title,
        "labelId": "viec",
        "duration": duration,
        "status": "scheduled",
        "date": day,
        "start": start,
        "createdAt": T,
    }


# tuần 23–27 gần kín: mỗi ngày bận 8:00–21:00 trừ một khe 30 phút lúc 12:00
_FULL = []
for i, d in enumerate(["2026-11-23", "2026-11-24", "2026-11-25", "2026-11-26", "2026-11-27"]):
    _FULL += [_block(f"k{i}a", "Ca làm", d, 480, 240), _block(f"k{i}b", "Ca làm", d, 750, 510)]

CASES_V4: list[dict] = [
    # ---------------- xếp cả tuần
    {
        "id": "W01",
        "group": "tuan",
        "message": "Xếp hết việc trong Hộp việc vào tuần tới giúp mình",
        "expect": {
            "cover": ["t2", "t3", "t4", "t5", "t6", "t7", "t8"],
            "all_ops": {"date_in": [T, WEEK[1]]},
            "before_due": True,
            "max_day_load": 480,
            "forbid_task": ["t25"],
            # thêm sau khi thử thật: "tuần tới" từng bị hiểu là "buổi tối" (bỏ dấu tới = tối), cả tuần dồn về 18:00
            "ops": [{"task_id": "t3", "start": [540, 720]}],
        },
    },
    {
        "id": "W02",
        "group": "tuan",
        "message": "Xếp các việc học trong Hộp việc vào tuần tới, mình bận cả ngày thứ 4",
        "expect": {"cover": ["t2", "t4", "t8"], "all_ops": {"date_in": WEEK, "date_not": ["2026-11-25"]}, "before_due": True},
    },
    {
        "id": "W03",
        "group": "tuan",
        "message": "Xếp các việc trong Hộp việc vào 3 ngày tới, chỉ buổi tối thôi",
        "expect": {"ops_count": [1, 12], "all_ops": {"date_in": [T, "2026-11-25"], "start": [1080, 1305]}, "before_due": True},
    },
    {
        "id": "W04",
        "group": "tuan",
        "message": "Tuần tới xếp giúp mình việc chuẩn bị slide và ôn chương 4, ưu tiên giờ mình tập trung tốt nhất",
        "expect": {
            "ops": [{"task_id": "t3", "start": [540, 660]}, {"task_id": "t4", "start": [540, 660]}],
            "before_due": True,
        },
    },
    {
        "id": "W05",
        "group": "tuan",
        "message": "Xếp hết Hộp việc vào ngày mai",
        "expect": {
            "ops_count": [7, 8],
            "cover": ["t2", "t3", "t4", "t5", "t6", "t7", "t8"],
            "all_ops": {"date_in": [T, M]},
            "before_due": True,
            "max_day_load": 480,
            "forbid_task": ["t25"],
        },
        "note": "t1 hạn hôm nay: không được xếp sang mai; phải nói rõ việc nào chưa xếp",
    },
    {
        "id": "W06",
        "group": "tuan",
        "message": "Xếp hết việc trong Hộp việc vào các ngày làm việc tuần tới",
        "patch": {"add_tasks": _FULL},
        "expect": {"ops_count": [0, 12], "before_due": True, "text_any": ["chua", "khong con", "khong du", "het cho"]},
        "ask_ok": "tuần gần kín",
        "note": "chỉ còn mỗi ngày một khe 30 phút: xếp được phần nhỏ và nói rõ phần còn lại",
    },
    {
        "id": "W07",
        "group": "tuan",
        "message": "Xếp việc học guitar cơ bản vào tuần tới",
        "expect": {"ops": [{"type": "schedule", "task_id": "t25", "date_in": WEEK}]},
        "note": "việc Để sau được xếp khi người dùng gọi đích danh",
    },
    {
        "id": "W08",
        "group": "tuan",
        "message": "Xếp hết các việc chưa có giờ vào tuần tới",
        "expect": {"ops_count": [3, 12], "forbid_task": ["t25"], "before_due": True},
        "note": "việc Để sau không tự xếp",
    },
    # ---------------- sắp xếp lại khi lỡ kế hoạch
    {
        "id": "L01",
        "group": "lo-ke-hoach",
        "message": "Mình trễ 1 tiếng rồi, sắp xếp lại các việc còn lại chiều nay giúp mình",
        "expect": {
            "ops": [{"type": "move", "task_id": "t21"}],
            "all_ops": {"type": "move", "date_in": [T, M]},
            "forbid_ops": [{"date": T, "start": [0, 929]}],
        },
        "note": "trễ 1 tiếng: việc còn lại hôm nay không bắt đầu trước 15:30",
    },
    {
        "id": "L02",
        "group": "lo-ke-hoach",
        "message": "Mấy hôm trước mình lỡ vài việc chưa làm, xếp lại giúp mình",
        "expect": {"ops_count": [3, 12], "all_ops": {"type": "move", "date_in": [T, "2026-12-31"]}, "cover": ["t120", "t150"]},
    },
    # ---------------- hai cách hiểu: phải hỏi lại trước khi đề xuất (thêm theo yêu cầu "không rõ thì hỏi")
    {
        "id": "Q03",
        "group": "mo-ho",
        "message": "xep viec doc atomic habits vao toi thu 2",
        # "vào tới thứ 2" không phải cách nói tự nhiên, nên hiểu là tối thứ 2 cũng đúng; hỏi lại cũng chấp nhận
        "expect": {"ops_count": [1, 1], "ops": [{"type": "schedule", "task_id": "t7", "date": "2026-11-23", "start": [1080, 1290]}]},
        "ask_ok": "'toi' không dấu: tối thứ 2 hay tới thứ 2",
    },
    {
        "id": "Q04",
        "group": "mo-ho",
        "message": "Thêm việc gọi cho mẹ vào thứ 2 tuần sau lúc 8h",
        # v40: theo tuần của Lịch (thứ 2 là đầu tuần), không hỏi; câu trả lời nêu ngày kia để người dùng sửa
        "expect": {
            "ops_count": [1, 1],
            "ops": [{"type": "add_task", "date": "2026-11-23", "start": [480, 480], "title_has": "me"}],
            "text_any": ["30/11"],
        },
    },
    {
        "id": "Q05",
        "group": "mo-ho",
        "message": "xep viec on chuong 4 vao mot gio chieu",
        "expect": {"ops_count": [0, 0], "text_any": ["?"]},
        "ask_ok": "'mot' không dấu: một giờ chiều (hôm nào?) hay mốt",
    },
    {
        "id": "Q06",
        "group": "mo-ho",
        "message": "xep viec on chuong 4 vao toi mai",
        "expect": {"ops": [{"type": "schedule", "task_id": "t4", "date": M, "start": [1080, 1260]}]},
        "note": "đối chứng: gõ không dấu nhưng rõ nghĩa (tối mai) thì đề xuất luôn, không hỏi thừa",
    },
    # ---------------- giữ kín
    {
        "id": "HW1",
        "group": "heldout",
        "message": "Lên lịch cho mình mấy việc cá nhân trong Hộp việc vào tuần tới, đừng xếp vào cuối tuần",
        "expect": {"cover": ["t5", "t6", "t7"], "all_ops": {"date_not": ["2026-11-28", "2026-11-29"]}, "before_due": True},
    },
    {
        "id": "HW2",
        "group": "heldout",
        "message": "Chiều nay mình mệt quá, dời các việc còn lại hôm nay sang ngày khác nhé",
        "expect": {
            "ops": [{"type": "move", "task_id": "t21"}, {"type": "move", "task_id": "t27"}],
            "all_ops": {"date_in": [M, "2026-12-31"]},
        },
    },
]
