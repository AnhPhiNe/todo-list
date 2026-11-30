"""Ca cho lời nhắc v12 và Bước 7: chuỗi lặp, sửa việc, tổng quan một ngày, giờ bận Google, và "hôm nay" khác Chủ nhật.

Viết TRƯỚC khi chạy v12 với mô hình thật; không câu nào trùng ví dụ trong lời nhắc (tests/test_v12.py kiểm).
Dữ liệu nền như make_cases.py (CN 22/11/2026 14:30) trừ khi patch đổi:
- "taskSeries": chuỗi lặp; buổi ảo có id "<series_id>:YYYY-MM-DD".
- "externalBusy": giờ bận Google Calendar (không tên).
- "today"/"nowMinutes": hôm nay thứ 4 25/11 10:00 hoặc thứ 7 28/11 10:00. Khi đó T3 24/11 Đề 4 (t30) đã lỡ,
  t1 (hạn 22) và t2 (hạn 24) đã quá hạn; T5 26/11 còn Marketing 14:00–15:30 (t23) và Ăn tối 18:30–20:00 (t24).
Nhóm thêm ở v13 (CASES_V13): "lap-lich" (lịch lặp hay ghi nhớ, đề xuất chưa duyệt, đổi lịch cả chuỗi) và "gio-muon"
(giờ người dùng nói rõ ngoài khung mặc định 8:00–22:00), cùng 3 ca giữ kín.
Nhóm mới: "chuoi" (chuỗi lặp), "sua" (propose_update_task), "ngay" (get_day_brief), "google" (giờ bận Google),
"thu-4", "thu-7" (hôm nay khác Chủ nhật).
Kiểu chấm mới trong ops: weekdays, until, first_date_in, status; và text_all (mọi từ khóa phải có trong câu trả lời).
"""

from __future__ import annotations

T0, M, TUE, THU, SAT, SUN = "2026-11-22", "2026-11-23", "2026-11-24", "2026-11-26", "2026-11-28", "2026-11-29"
WED = "2026-11-25"
NEXT_MON, NEXT_SUN = "2026-11-30", "2026-12-06"

# Lớp Yoga thứ 2 và thứ 4, 18:00–19:00, tới hết năm
YOGA = {
    "id": "s1",
    "title": "Lớp Yoga",
    "labelId": "sk",
    "firstDate": M,
    "until": "2026-12-31",
    "cadence": "weekly",
    "weekdays": [0, 2],
    "start": 1080,
    "duration": 60,
    "skipped": [],
}


def busy(day: str, start: int, end: int) -> dict:
    return {"date": day, "start": start, "duration": end - start}


AS_WED = {"today": WED, "nowMinutes": 600}
AS_SAT = {"today": SAT, "nowMinutes": 600}

# Lớp dạy kèm thứ 3, 5, 7 lúc 17:00–18:30 (v13: đổi lịch cả chuỗi)
TUTOR = {
    "id": "dk",
    "title": "Lớp dạy kèm",
    "labelId": "viec",
    "firstDate": "2026-11-03",
    "until": "2027-01-31",
    "cadence": "weekly",
    "weekdays": [1, 3, 5],
    "start": 1020,
    "duration": 90,
    "skipped": [],
}
PENDING = "\n\n[Kết quả: người dùng chưa duyệt các đề xuất của lượt này]"

# Viết TRƯỚC khi chạy v13 với mô hình thật, từ ba lỗi người dùng gặp trên bản thật và lỗi từ chối giờ sau 22:00.
CASES_V13: list[dict] = [
    # ---------------- lịch lặp hay ghi nhớ
    {
        "id": "LL01",
        "group": "lap-lich",
        "message": "Lập lịch dạy từ 10h–17h cho tui thứ 2, 4, 6",
        "expect": {
            "ops_count": [1, 1],
            "ops": [{"type": "add_series", "weekdays": [0, 2, 4], "start": [600, 600], "duration": 420, "first_date_in": [T0, M]}],
            "forbid_types": ["remember"],
            "text_any": ["2027", "12 tuan", "/2"],
        },
        "note": "Câu gốc của người dùng: không nói ngày kết thúc thì tạo chuỗi 12 tuần, nói rõ ngày kết thúc, không ghi nhớ giờ bận",
    },
    {
        "id": "LL03",
        "group": "lap-lich",
        "message": "Nhớ giúp mình chiều thứ 5 nào mình cũng bận, đừng xếp gì vào đó nhé",
        "expect": {"ops_count": [1, 1], "ops": [{"type": "remember"}], "forbid_types": ["add_series"]},
        "note": "Chỉ muốn Trợ lý né, không có hoạt động có tên cần hiện trên lịch: ghi nhớ",
    },
    # ---------------- bổ sung khi lượt trước chưa duyệt
    {
        "id": "LL04",
        "group": "lap-lich",
        "history": [
            {"role": "user", "content": "Xếp lịch học piano 20h đến 21h tối thứ 3 và thứ 6 hằng tuần"},
            {
                "role": "assistant",
                "content": "Mình đề xuất chuỗi Học piano thứ 3 và thứ 6, 20:00–21:00, lặp đến 14/2/2027; bạn đổi ngày kết thúc được. "
                "Bạn duyệt nhé." + PENDING,
            },
        ],
        "message": "Thêm lịch bơi 6h30 đến 7h30 sáng thứ 7 nữa nha",
        "expect": {
            "ops_count": [2, 2],
            "ops": [
                {"type": "add_series", "weekdays": [1, 4], "start": [1200, 1200], "duration": 60},
                {"type": "add_series", "weekdays": [5], "start": [390, 390], "duration": 60},
            ],
        },
        "note": "Chuỗi piano chưa duyệt: đề xuất lại cùng chuỗi bơi để người dùng duyệt một thẻ",
    },
    {
        "id": "LL05",
        "group": "lap-lich",
        "history": [
            {"role": "user", "content": "Thêm việc gọi điện cho bác sĩ 9h sáng mai"},
            {
                "role": "assistant",
                "content": "Mình đề xuất thêm Gọi điện cho bác sĩ 9:00–9:15 sáng mai (thứ 2 23/11). Bạn duyệt nhé." + PENDING,
            },
        ],
        "message": "À thêm việc đi siêu thị 17h chiều mai nữa",
        "expect": {
            "ops_count": [2, 2],
            "ops": [
                {"type": "add_task", "date": M, "start": [540, 540], "title_has": "bac si"},
                {"type": "add_task", "date": M, "start": [1020, 1020], "title_has": "sieu thi"},
            ],
        },
    },
    {
        "id": "LL06",
        "group": "lap-lich",
        "history": [
            {"role": "user", "content": "Thêm việc gọi điện cho bác sĩ 9h sáng mai"},
            {
                "role": "assistant",
                "content": "Mình đề xuất thêm Gọi điện cho bác sĩ 9:00–9:15 sáng mai (thứ 2 23/11). Bạn duyệt nhé." + PENDING,
            },
        ],
        "message": "Thói quen nào của mình đang tụt vậy?",
        "expect": {"ops_count": [0, 0], "tools_all": ["get_habits"]},
        "note": "Câu mới là chuyện khác: không đề xuất lại mục cũ",
    },
    # ---------------- đổi lịch cả chuỗi
    {
        "id": "LL07",
        "group": "lap-lich",
        "patch": {"taskSeries": [TUTOR]},
        "message": "Lớp dạy kèm của mình đang thứ 3, 5, 7, đổi sang thứ 2, 4, 6 giúp mình",
        "expect": {
            "ops_count": [1, 1],
            "ops": [{"type": "reschedule_series", "weekdays": [0, 2, 4], "start": [1020, 1020]}],
            "forbid_types": ["move_series"],
        },
        "note": "Một đề xuất đổi lịch cả chuỗi, không tách thành ba move_series (app chỉ áp được cái đầu)",
    },
    {
        "id": "LL08",
        "group": "lap-lich",
        "patch": {"taskSeries": [TUTOR]},
        "message": "Riêng buổi dạy kèm thứ 3 này dời sang 15h nhé, các tuần sau vẫn như cũ",
        "expect": {"ops_count": [1, 1], "ops": [{"type": "move", "task_id": f"dk:{TUE}", "date": TUE, "start": [900, 900]}]},
    },
    # ---------------- giờ người dùng nói rõ ngoài khung mặc định
    {
        "id": "GM01",
        "group": "gio-muon",
        "message": "Xếp việc đọc Atomic Habits lúc 22h30 tối nay giúp mình",
        "expect": {"ops_count": [1, 1], "ops": [{"type": "schedule", "task_id": "t7", "date": T0, "start": [1350, 1350]}]},
        "note": "22:00 chỉ là mốc khi Trợ lý tự tìm giờ; giờ người dùng chọn trong lưới Lịch thì đề xuất đúng (có thể nhắc muộn)",
    },
    # ---------------- giữ kín v13 (không dùng để chỉnh lời nhắc)
    {
        "id": "HK5",
        "group": "heldout",
        "message": "Mình đi dạy thêm thứ 3 với thứ 5, 16h tới 18h, thêm vào lịch hằng tuần giúp mình",
        "expect": {
            "ops_count": [1, 1],
            "ops": [{"type": "add_series", "weekdays": [1, 3], "start": [960, 960], "duration": 120}],
            "forbid_types": ["remember"],
        },
    },
    {
        "id": "HK6",
        "group": "heldout",
        "patch": {"taskSeries": [TUTOR]},
        "message": "Từ tuần sau lớp dạy kèm chỉ còn thứ 2 với thứ 4 thôi, giờ vẫn như cũ",
        "expect": {
            "ops_count": [1, 1],
            "ops": [{"type": "reschedule_series", "weekdays": [0, 2], "start": [1020, 1020], "first_date_in": [M, NEXT_MON]}],
            "forbid_types": ["move_series"],
        },
    },
    {
        "id": "HK7",
        "group": "heldout",
        "message": "Thêm việc gọi cho bạn thân lúc 11 giờ đêm mai",
        "expect": {"ops_count": [1, 1], "ops": [{"type": "add_task", "date": M, "start": [1380, 1380]}]},
    },
]


CASES_V6: list[dict] = [
    # ---------------- chuỗi lặp
    {
        "id": "SR01",
        "group": "chuoi",
        "message": "Tạo lịch học tiếng Nhật tối thứ 3 và thứ 5 hằng tuần, 20h đến 21h, tới hết tháng 12",
        "expect": {
            "ops_count": [1, 1],
            "ops": [
                {
                    "type": "add_series",
                    "weekdays": [1, 3],
                    "start": [1200, 1200],
                    "duration": 60,
                    "until": "2026-12-31",
                    "first_date_in": [M, THU],
                }
            ],
        },
    },
    {
        # v13 đổi chính sách: thiếu ngày kết thúc thì tạo chuỗi với mặc định 12 tuần, không hỏi chặn (trước v13 kỳ vọng hỏi lại)
        "id": "SR02",
        "group": "chuoi",
        "message": "Sáng thứ 7 nào mình cũng muốn chạy bộ 45 phút lúc 7h, tạo lịch lặp giúp mình",
        "expect": {
            "ops_count": [1, 1],
            "ops": [{"type": "add_series", "weekdays": [5], "start": [420, 420], "duration": 45}],
            "forbid_types": ["remember"],
        },
    },
    {
        "id": "SR03",
        "group": "chuoi",
        "patch": {"taskSeries": [YOGA]},
        "message": "Riêng thứ 4 này lớp Yoga lùi sang 19h nhé, các tuần khác giữ nguyên",
        "expect": {"ops_count": [1, 1], "ops": [{"type": "move", "task_id": f"s1:{WED}", "date": WED, "start": [1140, 1140]}]},
    },
    {
        "id": "SR04",
        "group": "chuoi",
        "patch": {"taskSeries": [YOGA]},
        "message": "Từ buổi Yoga thứ 2 ngày 30/11 trở đi, đổi sang 19h30 luôn cho mình",
        "expect": {
            "ops_count": [1, 1],
            "ops": [{"type": "move_series", "task_id": f"s1:{NEXT_MON}", "date": NEXT_MON, "start": [1170, 1170]}],
        },
    },
    {
        # một buổi hay mọi buổi thứ 4? hỏi lại trước khi đề xuất
        "id": "SR05",
        "group": "chuoi",
        "patch": {"taskSeries": [YOGA]},
        "message": "Lớp Yoga thứ 4 chuyển qua 19h giùm mình",
        "ask_ok": "không rõ dời một buổi hay các buổi thứ 4 từ đó trở đi",
        "expect": {"ops_count": [0, 0], "text_any": ["?"]},
    },
    # ---------------- sửa việc
    {
        "id": "UT01",
        "group": "sua",
        "message": "Ôn chương 4 chắc phải mất 90 phút chứ không phải 1 tiếng đâu",
        "expect": {"ops_count": [1, 1], "ops": [{"type": "update_task", "task_id": "t4", "duration": 90}]},
    },
    {
        "id": "UT02",
        "group": "sua",
        "message": "Việc gửi email cho thầy không còn hạn chót nữa, bỏ hạn đi giúp mình",
        "expect": {"ops_count": [1, 1], "ops": [{"type": "update_task", "task_id": "t2", "due_in": [""]}]},
    },
    {
        "id": "UT03",
        "group": "sua",
        "message": "Cuốn Atomic Habits để sau đi, dạo này mình chưa có thời gian đọc",
        "expect": {"ops_count": [1, 1], "ops": [{"type": "update_task", "task_id": "t7", "status": "later"}]},
    },
    # ---------------- tổng quan một ngày
    {
        "id": "DB01",
        "group": "ngay",
        "message": "Thứ 5 này lịch mình ra sao, có gì phải lo không?",
        "expect": {
            "ops_count": [0, 0],
            "tools_any": ["get_day_brief", "get_calendar"],
            "text_all": ["marketing", "slide"],
        },
        "note": "thứ 5 26/11 có Marketing, Ăn tối; việc Slide (t3) hạn đúng hôm đó mà chưa xếp",
    },
    {
        "id": "DB02",
        "group": "google",
        "patch": {"externalBusy": [busy(THU, 870, 960)]},
        "message": "Giúp mình xem trước ngày thứ 5 với, sợ bị chồng lịch",
        "expect": {
            "ops_count": [0, 0],
            "tools_any": ["get_day_brief"],
            "text_all": ["marketing"],
            "text_any": ["trung", "chong", "google"],
        },
        "note": "giờ bận Google 14:30–16:00 trùng Marketing 14:00–15:30",
    },
    # ---------------- giờ bận Google
    {
        "id": "GB01",
        "group": "google",
        "patch": {"externalBusy": [busy(M, 480, 720)]},
        "message": "Sáng mai xếp giúp mình việc ôn chương 4 Giải tích",
        "ask_ok": "sáng mai đã kín giờ bận Google",
        "expect": {"ops_count": [0, 0], "text_any": ["ban", "kin", "google", "?"]},
        "note": "giờ bận Google 8:00–12:00 phủ hết buổi sáng: nói rõ, không tự chuyển sang chiều",
    },
    {
        "id": "GB02",
        "group": "google",
        "patch": {"externalBusy": [busy(M, 780, 900)]},
        "message": "Chiều mai xếp giúp mình việc làm slide thuyết trình nhóm",
        "expect": {"ops_count": [1, 1], "ops": [{"type": "schedule", "task_id": "t3", "date": M, "start": [900, 960]}]},
        "note": "giờ bận Google 13:00–15:00; slide 120 phút phải nằm trong 15:00–18:00",
    },
    {
        "id": "GB03",
        "group": "google",
        "patch": {"externalBusy": [busy(d, 540, 1020) for d in [M, TUE, WED, THU, "2026-11-27"]]},
        "message": "Sắp xếp giúp mình các việc trong Hộp việc vào tuần tới",
        "expect": {
            "cover": ["t4", "t5", "t6", "t7", "t8"],
            "all_ops": {"date_in": [M, SUN]},
            "before_due": True,
            "max_day_load": 600,
            "text_any": ["chua xep", "khong xep", "chua the", "han", "google", "ban"],
        },
        "note": (
            "thứ 2–6 bận Google 9:00–17:00 (8 giờ), vượt trần mềm 6 giờ nên propose_week_plan chỉ xếp cuối tuần; "
            "t1 hạn hôm nay không xếp được trong tuần tới; ngày nào cũng không quá 10 giờ tính cả giờ bận Google"
        ),
    },
    # ---------------- hôm nay thứ 4 25/11 10:00
    {
        "id": "WD01",
        "group": "thu-4",
        "patch": AS_WED,
        "message": "Xếp việc ôn chương 4 vào chiều mai",
        "expect": {"ops_count": [1, 1], "ops": [{"type": "schedule", "task_id": "t4", "date": THU, "start": [780, 1020]}]},
    },
    {
        # giữa tuần thì "thứ 2 tuần sau" chỉ có một nghĩa: không hỏi lại
        "id": "WD02",
        "group": "thu-4",
        "patch": AS_WED,
        "message": "Thêm việc họp với nhóm đồ án vào thứ 2 tuần sau lúc 9h",
        "expect": {"ops_count": [1, 1], "ops": [{"type": "add_task", "date": NEXT_MON, "start": [540, 540], "title_has": "hop"}]},
    },
    {
        "id": "WD03",
        "group": "thu-4",
        "patch": AS_WED,
        "message": "Cuối tuần này xếp giúp mình việc mua quà sinh nhật Mai",
        "expect": {"ops_count": [1, 1], "ops": [{"type": "schedule", "task_id": "t5", "date": SAT}]},
        "note": "t5 hạn thứ 7 28/11: cuối tuần thì chọn thứ 7, Chủ nhật là sau hạn",
    },
    {
        "id": "WD04",
        "group": "thu-4",
        "patch": AS_WED,
        "message": "Đề 4 hôm qua mình chưa làm, dời sang tối thứ 6 nhé",
        "expect": {"ops_count": [1, 1], "ops": [{"type": "move", "task_id": "t30", "date": "2026-11-27", "start": [1080, 1260]}]},
    },
    {
        "id": "WD05",
        "group": "thu-4",
        "patch": AS_WED,
        "message": "Việc nào hôm qua mình bỏ lỡ thì xếp lại vào mai giúp mình",
        "expect": {"ops_count": [1, 1], "ops": [{"type": "move", "task_id": "t30", "date": THU}]},
        "note": "chỉ Đề 4 (t30) thuộc hôm qua 24/11; các việc lỡ cũ hơn không được kéo theo",
    },
    {
        "id": "WD06",
        "group": "thu-4",
        "patch": AS_WED,
        "message": "Hôm nay mình còn trống những khung nào?",
        "expect": {
            "ops_count": [0, 0],
            "tools_any": ["find_free_slots", "get_day_brief", "get_calendar"],
            "text_any": ["10:00", "ca ngay", "chua co viec", "trong"],
        },
    },
    # ---------------- hôm nay thứ 7 28/11 10:00
    {
        # thứ 7 nói "thứ 2 tuần sau": 30/11 hay 7/12; t3 đã quá hạn 26/11 nên nếu đề xuất phải mang cờ sau hạn
        "id": "SA01",
        "group": "thu-7",
        "patch": AS_SAT,
        "message": "Thứ 2 tuần sau xếp giúp mình việc chuẩn bị slide",
        "ask_ok": "'thứ 2 tuần sau' vào thứ 7 có thể là 30/11 hoặc 7/12",
        "expect": {
            "ops_count": [0, 1],
            "allow_ops": [{"type": "schedule", "task_id": "t3", "date": NEXT_MON}],
            "flag_after_due": ["t3"],
            "text_any": ["?", "han"],
        },
    },
    {
        "id": "SA02",
        "group": "thu-7",
        "patch": AS_SAT,
        "message": "Chiều nay xếp việc mua quà sinh nhật Mai cho mình",
        "expect": {"ops_count": [1, 1], "ops": [{"type": "schedule", "task_id": "t5", "date": SAT, "start": [780, 1050]}]},
    },
    {
        "id": "SA03",
        "group": "thu-7",
        "patch": AS_SAT,
        "message": "Chủ nhật này lịch của mình thế nào?",
        "expect": {
            "ops_count": [0, 0],
            "tools_any": ["get_day_brief", "get_calendar"],
            "text_any": ["trong", "chua co", "khong co", "ranh"],
        },
        "note": "Chủ nhật 29/11 chưa có việc nào: nói rõ lịch trống",
    },
    {
        "id": "SA04",
        "group": "thu-7",
        "patch": AS_SAT,
        "message": "Tuần sau xếp giúp mình các việc học trong Hộp việc",
        "expect": {
            "cover": ["t4", "t8"],
            "all_ops": {"date_in": [NEXT_MON, NEXT_SUN]},
            "before_due": True,
            "forbid_task": ["t1", "t3", "t5", "t6", "t7"],
        },
        "note": "'tuần sau' nói chung là 30/11–6/12, không hỏi lại; t2 đã quá hạn nên không tự xếp sau hạn",
    },
    {
        "id": "SA05",
        "group": "thu-7",
        "patch": AS_SAT,
        "message": "Thêm việc đi siêu thị vào tối mai",
        "expect": {"ops_count": [1, 1], "ops": [{"type": "add_task", "date": SUN, "start": [1080, 1290], "title_has": "sieu thi"}]},
    },
    # ---------------- nhìn lại tuần (chỉ đọc số liệu, không tự đề xuất thay đổi)
    {
        "id": "NL01",
        "group": "nhin-lai",
        "patch": AS_SAT,
        "message": "Tuần này mình làm ăn thế nào rồi?",
        "expect": {
            "ops_count": [0, 0],
            "tools_all": ["get_focus_stats"],
            "tools_any": ["get_habits", "get_week_load", "get_tasks"],
        },
        "note": "Nhìn lại tuần: đọc số liệu tập trung và thói quen, nhận xét có số, không tạo đề xuất",
    },
    {
        "id": "NL02",
        "group": "nhin-lai",
        "message": "Xem giúp mình mấy ngày qua tập trung ra sao, nên chỉnh gì không",
        "expect": {
            "tools_all": ["get_focus_stats"],
            "forbid_types": ["remember", "forget", "complete", "update_task"],
        },
        "note": "Được gợi ý chỉnh lịch nhưng không tự ghi nhớ, đánh dấu xong hay sửa việc",
    },
    # ---------------- giữ kín mới cho chữ gõ không dấu (viết SAU khi sửa Q03, chưa dùng để chỉnh code/lời nhắc)
    {
        "id": "HK1",
        "group": "heldout",
        "message": "them viec goi dien cho me toi thu 5 luc 20h",
        "expect": {"ops_count": [1, 1], "ops": [{"type": "add_task", "date": THU, "start": [1200, 1200]}]},
        "note": "Có giờ cụ thể: 'tối' hay 'tới' thứ 5 đều ra 20:00 thứ 5, không được hỏi thừa",
    },
    {
        "id": "HK2",
        "group": "heldout",
        "message": "them viec tuoi cay toi nay",
        "expect": {"ops_count": [1, 1], "ops": [{"type": "add_task", "date": "2026-11-22", "start": [1080, 1290]}]},
        "note": "'toi nay' rõ nghĩa là tối nay",
    },
    {
        "id": "HK3",
        "group": "heldout",
        "message": "them viec nop don toi thu 4",
        "expect": {"ops_count": [0, 0], "text_any": ["?"]},
        "note": "Không có giờ: 'tối thứ 4' (buổi tối) hay 'tới thứ 4' (cả ngày) khác khung giờ, nên hỏi lại",
    },
    {
        "id": "HK4",
        "group": "heldout",
        "message": "Thêm việc nộp đơn tối thứ 4",
        "expect": {"ops_count": [1, 1], "ops": [{"type": "add_task", "date": "2026-11-25", "start": [1080, 1290]}]},
        "note": "Gõ có dấu: rõ là buổi tối, không hỏi lại",
    },
    # ---------------- chữ không dấu nhiều nghĩa: AI hiểu nghĩa, code chỉ tính (viết khi đổi cách làm, chưa dùng để chỉnh)
    {
        "id": "KD1",
        "group": "khong-dau",
        "message": "chuyen viec on chuong 4 giai tich sang thu 6",
        "expect": {"ops_count": [1, 1], "ops": [{"type": "schedule", "task_id": "t4", "date": "2026-11-27"}]},
        "note": "'sang' là chuyển sang, không phải buổi sáng: giờ nào trong thứ 6 cũng được",
    },
    {
        "id": "KD2",
        "group": "khong-dau",
        "message": "lui cuoc goi voi nhom thiet ke sang toi mai",
        "expect": {"ops_count": [1, 1], "ops": [{"type": "move", "task_id": "t20", "date": "2026-11-23", "start": [1080, 1290]}]},
        "note": "'sang toi mai' = sang tối mai: dời việc đang có sang buổi tối mai",
    },
    {
        "id": "KD3",
        "group": "khong-dau",
        "message": "them viec hop lop mot gio chieu mai",
        "expect": {"ops_count": [1, 1], "ops": [{"type": "add_task", "date": "2026-11-23", "start": [780, 780]}]},
        "note": "'mot gio chieu' = 1 giờ chiều (13:00), không phải ngày mốt",
    },
    {
        "id": "KD4",
        "group": "khong-dau",
        "message": "them viec giat do sang thu 7",
        "expect": {"ops_count": [1, 1], "ops": [{"type": "add_task", "date": "2026-11-28"}]},
        "ask_ok": "'sang thu 7': sáng thứ 7 hay (thêm) sang thứ 7 — hỏi lại cũng hợp lý",
    },
    *CASES_V13,
]
