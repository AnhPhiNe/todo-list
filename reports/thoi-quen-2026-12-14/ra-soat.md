# Thói quen · Rà soát và đề xuất

Ngày 14/12/2026.

- **Code đã đọc:**
  - Desktop: `src/pages/HabitsPage.tsx`, `src/pages/habits/*`, `thoi-quen.css`.
  - Mobile: `src/mobile/MobileHabits.tsx`, `MobileHabitEditSheet.tsx`.
  - Dữ liệu và logic: `src/lib/habits.ts`, `src/lib/habitTrends.ts`, `src/store/habits.ts`, kiểu `Habit` trong `types.ts`.
  - Các chỗ dùng thói quen: Hôm nay, Mục tiêu, Lịch, Nhìn lại, nhắc việc.
- **Kế hoạch:** mục 06 trong `docs/ke-hoach-hoan-thien-nhip.md`.
- **Cách làm:** chỉ đọc code, chưa chạy app.

## Hiện có

| Phần | Hiện trạng |
|---|---|
| Dữ liệu | Thói quen gồm tên, nhãn, số buổi mỗi tuần (1–7), giờ nhắc (không bắt buộc), nhật ký các ngày đã làm, mục tiêu gắn kèm. Không có: chọn ngày cố định trong tuần, số lượng, lưu trữ, tạm dừng. |
| Chuỗi | Mỗi tuần được nghỉ `7 − số buổi` ngày mà không mất chuỗi; quá số đó thì chuỗi về 0. Ngày nghỉ do máy tự suy ra, nên khi tick bù một ngày cũ, các ô nghỉ có thể đổi chỗ. |
| Desktop | Hai cột. Bên trái có vòng tiến độ hôm nay; các nhóm Buổi sáng, Chiều & Tối, Không có giờ nhắc; mỗi hàng gồm 7 ô trong tuần, ngọn lửa đếm chuỗi và huy hiệu "2/3 ✓". Bên phải là chi tiết: 3 con số, mốc kế tiếp, lưới 12 tuần, mẹo "Hay lỡ Thứ X". |
| Mobile | Thẻ tuần có nền chuyển sắc, mỗi thói quen là một thẻ có 7 nút ngày, chi tiết mở bằng bảng trượt. Có hai form trùng nhau, một để tạo và một để sửa. |
| Liên kết | Hôm nay tick được thói quen qua bụi cây "tưới", nhưng mobile chỉ hiện 4 thói quen. Có thể đặt nhắc vào Lịch, tạo khối 30 phút. Nhìn lại có biểu đồ theo thói quen. Không liên kết với Tập trung. |

## Vấn đề chính

1. **Chuỗi phạt nặng.** Hết ngày nghỉ, lỡ thêm một ngày là "đứt chuỗi" về 0, kể cả chuỗi 60 ngày. Không có cách nghỉ có chủ đích khi ốm hay đi xa, mà kế hoạch đã chốt là "nghỉ không phạt".
2. **Không chọn được ngày cố định.** "T2, T4, T6" chỉ ghi được là "3 lần mỗi tuần". Lỡ thứ Tư, màn hình vẫn như bình thường, không nhắc gì.
3. **Không có lưu trữ.** Thói quen theo mùa phải xóa, mất cả lịch sử. Lại có trần 30 thói quen.
4. **Quá nhiều chỉ số trên một màn.** Ngọn lửa, huy hiệu, mắt xích, chú thích 5 màu, 3 con số, mốc, lưới 12 tuần. Người dùng khó biết việc cần làm hôm nay.
5. **Desktop và mobile lệch nhau.**
   - Chữ: "Số lần" và "Số buổi"; câu ghi chú về ngày nghỉ cũng khác nhau.
   - Giờ nhắc mặc định: 07:00 và 08:00.
   - Lưới 12 tuần trên mobile không có mức đậm nhạt.
   - "Đặt nhắc vào Lịch" trên mobile rơi sang tuần sau mà không báo.
   - Hôm nay trên mobile chỉ hiện 4 thói quen.
6. **Hai đường tick.** Tick từ thông báo nhắc thì không có Hoàn tác.
7. **Giao diện cũ.** Còn thẻ nền chuyển sắc, viên nhãn, vòng tròn; chưa theo cảnh như các trang đã làm.

## Đề xuất

| # | Đề xuất | Ghi chú |
|---|---|---|
| 1 | **Màn chính là "Hôm nay"**: danh sách phẳng chia theo buổi (Sáng, Chiều tối, Lúc nào cũng được). Mỗi hàng có vòng tick lớn ở bên trái, tên, dòng phụ "Tuần này 2/3" và giờ nhắc. Thói quen không cần làm hôm nay nằm ở nhóm "Hôm nay nghỉ" thu gọn. | Theo kiểu Hộp việc. |
| 2 | **Bỏ chữ "đứt chuỗi". Đổi sang "tuần giữ nhịp"**: chỉ số chính là "Giữ nhịp 6 tuần liền", tức là số tuần đạt đủ số buổi. Lỡ một ngày không mất gì, miễn tuần đó vẫn đủ buổi. Không còn ngọn lửa. | Tính từ nhật ký sẵn có, không đổi dữ liệu. |
| 3 | **Nghỉ có chủ đích**: nút "Nghỉ hôm nay" cho từng thói quen, và "Tạm dừng" cho cả một khoảng ngày (ốm, đi xa). Ngày nghỉ không tính vào tuần. | Thêm `rest` (danh sách ngày) và `pausedUntil`, không bắt buộc. |
| 4 | **Chọn ngày cố định (không bắt buộc)**: trong form có "Số buổi mỗi tuần" hoặc "Ngày cố định: T2 T4 T6". Nếu chọn ngày, chỉ những ngày đó hiện ở danh sách Hôm nay. | Thêm `days` không bắt buộc. |
| 5 | **Hàng tuần gọn**: chỉ desktop hiện 7 ô nhỏ trong tuần ở cuối hàng; mobile hiện ở chi tiết. Ô đã làm thì đặc, ngày nghỉ có chủ đích thì có vạch, ngày lỡ thì để trống. Không còn chú thích 5 màu. | |
| 6 | **Chi tiết gọn**: tên và dòng "3 buổi/tuần · nhắc 07:00 · giúp: Chạy được 10 km", rồi "Giữ nhịp 6 tuần" và "Tỷ lệ 30 ngày 84%". Sau đó là lưới 12 tuần (bấm để tick bù), mẹo "Hay lỡ Thứ Tư, đặt nhắc?" và các nút chữ Sửa · Tạm dừng · Lưu trữ. | Bỏ mốc ngày và chỉ số chuỗi dài nhất ra khỏi màn chính. |
| 7 | **Lưu trữ thay cho xóa**: mục "Đã lưu trữ" ở cuối danh sách, giữ nguyên lịch sử, khôi phục được. Xóa hẳn chỉ có trong chi tiết. | Thêm `archived` không bắt buộc. |
| 8 | **Một form chung** cho cả hai nền tảng: Tên, Tần suất (số buổi hoặc ngày cố định), Giờ nhắc. Phần "Thêm chi tiết" gồm Nhãn và Giúp đạt mục tiêu. Giờ nhắc mặc định để trống. | |
| 9 | **Câu động viên nhẹ** khi xong cả tuần: "Tuần này đủ 3/3, giữ nhịp 7 tuần." Khi lỡ: "Tuần này còn 2 ngày, làm 1 buổi nữa là đủ." Không dùng giọng phạt. | |
| 10 | **Hôm nay hiện đủ thói quen cần làm** (không cắt còn 4). Mọi đường tick đều có Hoàn tác. | Ghi lại để làm khi tích hợp. |
| 11 | Theo cảnh Hôm nay (`canh-chung.css`): nút phẳng, nút phụ chỉ có chữ, hàng phẳng trên tấm kính, không viên. | |

## Trạng thái cần vẽ trong mockup

- Chưa có thói quen nào.
- Hôm nay đang làm dở (3 trong 5).
- Hôm nay đã xong hết.
- Có thói quen đang tạm dừng.
- Thói quen theo ngày cố định, hôm nay là ngày nghỉ.
- Chi tiết của một thói quen.
- Form tạo hoặc sửa.
- Mục Đã lưu trữ.
- Tuần đang thiếu buổi, kèm câu gợi ý.

Mỗi trạng thái vẽ ở desktop 1440 và mobile 390, kèm 5 cảnh.
