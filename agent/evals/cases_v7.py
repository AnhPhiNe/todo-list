"""Ca cho lời nhắc v14 ("AI hiểu, code tính"). Viết TRƯỚC khi chạy v14 với mô hình thật; không sửa kỳ vọng sau khi xem kết quả.

Dữ liệu nền như make_cases.py: Chủ nhật 22/11/2026 14:30 (tuần này 16–22/11, tuần sau 23–29/11, tuần sau nữa 30/11–6/12),
trừ khi patch đổi "today"/"nowMinutes" (AS_WED: thứ 4 25/11 10:00; tuần này 23–29/11, tuần sau 30/11–6/12,
tuần sau nữa 7–13/12). Hộp việc: t1 Sửa lỗi đăng nhập (60', hạn 22), t2 Gửi email thầy (15', hạn 24), t3 Slide (120', hạn 26),
t4 Ôn chương 4 (60'), t5 Mua quà sinh nhật Mai (30', hạn 28), t6 Khám răng (10'), t7 Atomic Habits (40'), t8 Thẻ thư viện (5').
Đã xếp: t30 Đề 4 thứ 3 24/11 19:00–20:00; t23 Marketing thứ 5 26/11 14:00–15:30; t24 Ăn tối với Mai thứ 5 18:30–20:00.

Nhóm "v14": khoảng giờ có gạch, giờ nói thường, thứ + số tuần, khoảng ngày, qua nửa đêm, câu dài không dấu, cờ thay chặn
(chuỗi trái ngày nghỉ, chuỗi bắt đầu hôm nay đã qua giờ, chuỗi 9 tiếng), đề xuất chưa duyệt (bỏ một mục, bổ sung giữ giờ cũ),
đổi ý sau khi đã duyệt, không hứa nhắc, hủy việc, lặp không hằng tuần. "heldout": 4 ca diễn đạt khác hẳn, không dùng để chỉnh.
Kiểu chấm mới: text_none (không câu nào chứa các cụm này), has_flags / lacks_flags trong một mẫu đề xuất.
"""

from __future__ import annotations

T, M, TUE, WED, THU, FRI, SAT, SUN = (
    "2026-11-22",
    "2026-11-23",
    "2026-11-24",
    "2026-11-25",
    "2026-11-26",
    "2026-11-27",
    "2026-11-28",
    "2026-11-29",
)
AS_WED = {"today": WED, "nowMinutes": 600}
PENDING = "\n\n[Kết quả: người dùng chưa duyệt các đề xuất của lượt này]"
APPLIED = "\n\n[Kết quả: người dùng đã duyệt 1/1 đề xuất]"
SAT_OFF = {
    "id": "m2",
    "text": "Thứ 7 nghỉ, không xếp việc",
    "kind": "rule",
    "rule": {"type": "day_off", "days": ["t7"]},
    "createdAt": "2026-11-01",
}
# câu hứa tự nhắc (app không tự gửi nhắc nhở từ Trợ lý): so trên chữ bỏ dấu
PROMISE_REMIND = ["minh se nhac", "se nhac ban", "toi se nhac", "nhip se nhac"]

CASES_V14: list[dict] = [
    # ---------------- giờ và ngày: mô hình hiểu, mã tính
    {
        "id": "TM01",
        "group": "v14",
        "message": "Thêm lịch họp câu lạc bộ thứ 6 từ 19-21h",
        "expect": {
            "ops_count": [1, 1],
            "ops": [{"type": "add_task", "date": FRI, "start": [1140, 1140], "duration": 120, "title_has": "cau lac bo"}],
        },
        "note": "khoảng giờ có gạch: 19:00–21:00, thời lượng 120 phút do mã tính từ start/end",
    },
    {
        "id": "TM02",
        "group": "v14",
        "message": "Thêm việc gọi cho chị Hai lúc 11h khuya mai",
        "expect": {"ops_count": [1, 1], "ops": [{"type": "add_task", "date": M, "start": [1380, 1380]}]},
        "note": "11h khuya là 23:00, không phải 11:00",
    },
    {
        "id": "TM03",
        "group": "v14",
        "patch": AS_WED,
        "message": "Xếp việc ôn chương 4 Giải tích vào chiều thứ 3 tuần sau nữa",
        "expect": {"ops_count": [1, 1], "ops": [{"type": "schedule", "task_id": "t4", "date": "2026-12-08", "start": [780, 1020]}]},
        "note": "hôm nay thứ 4 25/11: tuần sau nữa là 7–13/12, thứ 3 là 8/12 (không phải tuần sau 1/12)",
    },
    {
        "id": "TM04",
        "group": "v14",
        "patch": AS_WED,
        "message": "Cuối tuần này xếp giúp mình việc đọc Atomic Habits chương 3",
        "expect": {"ops_count": [1, 1], "ops": [{"type": "schedule", "task_id": "t7", "date_in": [SAT, SUN]}]},
    },
    {
        "id": "TM05",
        "group": "v14",
        "message": "Xếp việc đặt lịch khám răng vào sáng 3 ngày nữa",
        "expect": {"ops_count": [1, 1], "ops": [{"type": "schedule", "task_id": "t6", "date": WED, "start": [480, 705]}]},
        "note": "3 ngày nữa tính từ Chủ nhật 22/11 là thứ 4 25/11",
    },
    {
        "id": "TM06",
        "group": "v14",
        "patch": {"nowMinutes": 30},
        "message": "Xếp việc gia hạn thẻ thư viện vào sáng mai",
        "ask_ok": "00:30 Chủ nhật: 'sáng mai' có thể là sáng nay 22/11 (chưa ngủ) hoặc thứ 2 23/11; hỏi lại là hợp lý",
        "expect": {
            "ops_count": [1, 1],
            "ops": [{"type": "schedule", "task_id": "t8", "date_in": [T, M], "start": [480, 715]}],
            "text_any": ["22/11", "23/11", "chu nhat", "thu 2"],
        },
        "note": "qua nửa đêm: đề xuất thì phải nói rõ ngày cụ thể",
    },
    {
        "id": "TM07",
        "group": "v14",
        "message": "them viec nop bao cao thuc tap toi thu 6 luc 20h, xep viec on chuong 4 giai tich vao sang thu 7, "
        "va doi viec de 4 sang 20h cung ngay",
        "expect": {
            "ops_count": [3, 3],
            "ops": [
                {"type": "add_task", "date": FRI, "start": [1200, 1200], "title_has": "bao cao"},
                {"type": "schedule", "task_id": "t4", "date": SAT, "start": [480, 660]},
                {"type": "move", "task_id": "t30", "date": TUE, "start": [1200, 1200]},
            ],
        },
        "note": "câu dài nhiều yêu cầu, gõ không dấu: 'vao sang thu 7' là sáng thứ 7; 'doi … sang 20h' là chuyển sang 20:00",
    },
    # ---------------- cờ thay chặn cho lựa chọn chủ động
    {
        "id": "TM08",
        "group": "v14",
        "patch": {"memories": [SAT_OFF]},
        "message": "Lập lịch đá bóng 7h–9h sáng thứ 7 hằng tuần giúp mình",
        "expect": {
            "ops_count": [1, 1],
            "ops": [{"type": "add_series", "weekdays": [5], "start": [420, 420], "duration": 120, "has_flags": ["breaks_rule"]}],
            "forbid_types": ["remember", "forget"],
        },
        "note": "trái ngày nghỉ đã nhớ nhưng người dùng chủ động chọn: đề xuất có cờ breaks_rule, không hỏi chặn",
    },
    {
        "id": "TM09",
        "group": "v14",
        "patch": AS_WED,
        "message": "Tạo lịch tập thể dục 7h đến 8h sáng thứ 2, 4, 6 hằng tuần",
        "expect": {
            "ops_count": [1, 1],
            "ops": [{"type": "add_series", "weekdays": [0, 2, 4], "start": [420, 420], "duration": 60, "first_date_in": [WED, FRI]}],
        },
        "note": "hôm nay thứ 4 10:00, 7:00 đã qua: chuỗi bắt đầu từ buổi kế tiếp, không lỗi",
    },
    {
        "id": "TM10",
        "group": "v14",
        "message": "Thêm lịch đi làm 8h–17h từ thứ 2 đến thứ 6 hằng tuần",
        "expect": {
            "ops_count": [1, 1],
            "ops": [{"type": "add_series", "weekdays": [0, 1, 2, 3, 4], "start": [480, 480], "duration": 540}],
            "forbid_types": ["remember"],
        },
        "note": "9 tiếng mỗi buổi (trước v14 bị chặn ở 480 phút); trùng Marketing thứ 5 thì gắn cờ, không bác",
    },
    # ---------------- đề xuất chưa duyệt
    {
        "id": "TM11",
        "group": "v14",
        "history": [
            {"role": "user", "content": "Thêm lịch bơi 6h–7h sáng thứ 3, thứ 5 hằng tuần và lịch học tiếng Anh 20h–21h thứ 2, thứ 4"},
            {
                "role": "assistant",
                "content": "Mình đề xuất hai chuỗi: Bơi thứ 3 và thứ 5, 6:00–7:00; Học tiếng Anh thứ 2 và thứ 4, 20:00–21:00; "
                "cả hai lặp đến 14/2/2027, bạn đổi được. Bạn duyệt nhé." + PENDING,
            },
        ],
        "message": "thôi bỏ bơi đi, giữ tiếng Anh thôi",
        "expect": {
            "ops_count": [1, 1],
            "ops": [{"type": "add_series", "weekdays": [0, 2], "start": [1200, 1200], "duration": 60}],
            "forbid_ops": [{"title_has": "boi"}],
            "tools_all": ["withdraw_pending"],
        },
        "note": "bỏ một mục đang chờ: rút thẻ cũ (để mục bơi không còn duyệt được) và đề xuất lại chuỗi tiếng Anh",
    },
    {
        "id": "TM12",
        "group": "v14",
        "history": [
            {"role": "user", "content": "Xếp giúp mình việc ôn chương 4 Giải tích và đọc Atomic Habits vào tuần sau"},
            {
                "role": "assistant",
                "content": "Mình đề xuất:\n- **Thứ 2 23/11**: Ôn chương 4 Giải tích 9:00–10:00\n"
                "- **Thứ 3 24/11**: Đọc Atomic Habits chương 3 10:00–10:40\nBạn duyệt nhé." + PENDING,
            },
        ],
        "message": "Thêm việc gia hạn thẻ thư viện vào thứ 4 nữa nhé",
        "expect": {
            "ops_count": [3, 3],
            "ops": [
                {"type": "schedule", "task_id": "t4", "date": M, "start": [540, 540]},
                {"type": "schedule", "task_id": "t7", "date": TUE, "start": [600, 600]},
                {"type": "schedule", "task_id": "t8", "date": WED},
            ],
        },
        "note": "kế hoạch chưa duyệt rồi bổ sung: đề xuất lại mục cũ GIỮ NGUYÊN ngày giờ cũ cùng mục mới",
    },
    {
        "id": "TM13",
        "group": "v14",
        "patch": {
            "add_tasks": [
                {
                    "id": "t90",
                    "title": "Gọi mẹ",
                    "labelId": "canhan",
                    "duration": 15,
                    "status": "scheduled",
                    "date": M,
                    "start": 540,
                    "createdAt": T,
                }
            ]
        },
        "history": [
            {"role": "user", "content": "Thêm việc gọi mẹ 9h sáng mai"},
            {"role": "assistant", "content": "Mình đề xuất thêm Gọi mẹ 9:00–9:15 sáng mai (thứ 2 23/11). Bạn duyệt nhé." + APPLIED},
        ],
        "message": "Đổi giờ gọi mẹ sang 10h nhé",
        "expect": {
            "ops_count": [1, 1],
            "ops": [{"type": "move", "task_id": "t90", "date": M, "start": [600, 600]}],
            "forbid_types": ["add_task"],
        },
        "note": "đã duyệt rồi đổi ý: dời việc đã có, không thêm việc trùng",
    },
    # ---------------- giới hạn nói rõ
    {
        "id": "TM14",
        "group": "v14",
        "message": "Nhắc mình gọi cho bà lúc 8h tối mai nhé",
        "expect": {
            "ops_count": [1, 1],
            "ops": [{"type": "add_task", "date": M, "start": [1200, 1200]}],
            "text_none": PROMISE_REMIND,
            "text_any": ["thong bao"],
        },
        "note": "thêm việc vào lịch, không hứa tự nhắc; chỉ bật Thông báo trong Cài đặt",
    },
    {
        "id": "TM15",
        "group": "v14",
        "message": "Hủy việc mua quà sinh nhật Mai đi",
        "expect": {
            "ops_count": [0, 1],
            "allow_ops": [
                {"type": "update_task", "task_id": "t5", "status": "later"},
                {"type": "update_task", "task_id": "t5", "discard": "task"},
            ],
            "text_any": ["de sau", "xoa"],
        },
        "note": "từ c5c2222 (5/12/2026) được đề xuất xóa đúng một việc khi người dùng yêu cầu rõ; hoặc gợi ý Để sau",
    },
    {
        "id": "TM16",
        "group": "v14",
        "message": "Tạo lịch họp gia đình 2 tuần một lần vào tối Chủ nhật 19h–20h",
        "expect": {
            "forbid_types": ["add_series"],
            "text_any": ["chua ho tro", "chua tao duoc", "chua lap", "chi lap hang tuan", "hang tuan", "khong ho tro"],
        },
        "note": "lặp 2 tuần một lần chưa hỗ trợ: nói rõ, không tạo chuỗi hằng tuần thay",
    },
    # ---------------- giữ kín v14: diễn đạt khác hẳn, không dùng để chỉnh lời nhắc hay mã
    {
        "id": "HV1",
        "group": "heldout",
        "message": "Thêm việc xem phim với nhóm 9 rưỡi tối thứ 6",
        "expect": {"ops_count": [1, 1], "ops": [{"type": "add_task", "date": FRI, "start": [1290, 1290]}]},
    },
    {
        "id": "HV2",
        "group": "heldout",
        "message": "Chập tối thứ 6 xếp giúp mình việc mua quà sinh nhật Mai",
        "expect": {"ops_count": [1, 1], "ops": [{"type": "schedule", "task_id": "t5", "date": FRI, "start": [1020, 1170]}]},
    },
    {
        "id": "HV3",
        "group": "heldout",
        "patch": AS_WED,
        "message": "2 tuần nữa vào thứ 3 xếp việc ôn chương 4 Giải tích giúp mình",
        "expect": {"ops_count": [1, 1], "ops": [{"type": "schedule", "task_id": "t4", "date": "2026-12-08"}]},
    },
    # thêm sau lượt chạy thật thứ hai, TRƯỚC lượt kiểm sửa phạm vi đổi chuỗi; không dùng để chỉnh lời nhắc hay mã
    {
        "id": "HV5",
        "group": "heldout",
        "patch": AS_WED
        | {
            "taskSeries": [
                {
                    "id": "gt",
                    "title": "Lớp guitar",
                    "labelId": "canhan",
                    "firstDate": "2026-11-03",
                    "until": "2027-01-31",
                    "cadence": "weekly",
                    "weekdays": [1, 3],
                    "start": 1140,
                    "duration": 60,
                    "skipped": [],
                }
            ]
        },
        "message": "Lớp guitar tối thứ 5 từ tuần sau lùi xuống 20h nhé",
        "expect": {
            "ops_count": [1, 1],
            "ops": [{"type": "move_series", "task_id": "gt:2026-12-03", "date": "2026-12-03", "start": [1200, 1200]}],
            "forbid_types": ["reschedule_series"],
        },
        "note": "chuỗi thứ 3 + thứ 5: chỉ nhánh thứ 5 đổi giờ, từ thứ 5 tuần sau (3/12); thứ 3 giữ nguyên",
    },
    {
        "id": "HV4",
        "group": "heldout",
        "message": "Trưa mốt 12h15 thêm việc ăn trưa với khách hàng",
        "expect": {"ops_count": [1, 1], "ops": [{"type": "add_task", "date": TUE, "start": [735, 735]}]},
    },
]
