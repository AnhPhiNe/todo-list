# Mục tiêu · Rà soát và đề xuất

Ngày 14/12/2026.

- **Code đã đọc:**
  - Desktop: `src/pages/GoalsPage.tsx` (1.779 dòng), `src/pages/goals/*`, `goals.css`.
  - Mobile: `src/mobile/MobileGoals.tsx` (1.137 dòng), `MobileGoalEditSheet.tsx`, `MobileGoalHabits.tsx`.
  - Dữ liệu: `src/store/goals.ts`, `src/lib/goals.ts`, `src/lib/goalForm.ts`, các kiểu trong `src/store/types.ts`.
- **Kế hoạch:** mục 05 trong `docs/ke-hoach-hoan-thien-nhip.md`, gồm kết quả hoặc đầu ra cần hoàn thành, chặng có hạn và tiến độ, bước tiếp theo, thời gian tập trung, gắn việc vào chặng từ Hộp việc. Không làm mục Dự án.
- **Cách làm:** chỉ đọc code, chưa chạy app.

## Hiện có

| Phần | Hiện trạng |
|---|---|
| Dữ liệu | Mục tiêu có tên, lý do, "Đích" (chữ tự do), nhãn, ngày bắt đầu và hạn, số giờ mỗi tuần, cờ đã xong. Chặng có tên, hạn (không bắt buộc) và danh sách việc. Việc trong chặng có thể trỏ tới một việc thật qua `taskId`. |
| Tiến độ | Bằng số việc xong chia tổng số việc. Mục tiêu mới luôn là 0% "Chưa có việc". Nhịp so tiến độ với thời gian đã trôi, nếu không có hạn thì tự giả định 90 ngày. |
| Desktop | Cột chọn mục tiêu (tìm nhanh, vòng tròn tiến độ) và khung chi tiết. Phần chi tiết gồm: Việc tiếp theo (xong, Tập trung); các chặng mở ra được, đổi thứ tự, sửa, xóa; từng việc có thể xếp lên Lịch. Cột phụ có Tiến độ, Hạn chót, Mỗi tuần, Thói quen gắn kèm, Đánh dấu hoàn thành. |
| Mobile | Hàng viên để đổi mục tiêu và vuốt ngang; thẻ lớn có vòng tiến độ; mọi thao tác qua bảng trượt. Form sửa là một component riêng, khác desktop. |
| Liên kết | Việc thường **không gắn được** vào mục tiêu từ Hộp việc. Phiên tập trung không ghi mục tiêu, chỉ mang theo tên việc. Hôm nay không hiện gì về mục tiêu. |

## Vấn đề chính

1. **Nhắc nhập con số trong khi kế hoạch đã chốt không cần.** Ô "Đích cụ thể" luôn gợi ý "thêm một con số (vd 750 điểm)". Với mục tiêu như "Hoàn thành đồ án", lời nhắc này thừa và gây ngợp.
2. **Mục tiêu mới trông như thất bại.** Vừa tạo đã hiện 0% "Chưa có việc", không chỉ người dùng nên làm gì trước.
3. **Thiếu liên kết hai chiều.** Từ Hộp việc không gắn việc vào chặng được. Thời gian tập trung không cộng vào mục tiêu, nên không trả lời được câu "tuần này mình đã bỏ bao nhiêu giờ cho đồ án".
4. **Chữ "mục tiêu" mang hai nghĩa.** Nó vừa là mục tiêu dài hạn, vừa là "mục tiêu 120 phút tập trung mỗi ngày" trong Tập trung và Thống kê.
5. **Desktop và mobile lệch nhau.** Cách đổi mục tiêu khác nhau, form sửa khác nhau, tên nút khác nhau ("Mở lại mục tiêu" và "Mở lại"), link Tập trung khác tham số. Một số nút bị lặp, ví dụ hai chỗ "Đánh dấu hoàn thành".
6. **Giao diện cũ.** Còn hàng viên và vòng tròn kính, chưa đổi theo cảnh như các trang đã làm.
7. **Code chết** trong `store/goals.ts`: `sendGoalTaskToInbox`, `sendMilestoneToInbox`, `suggestSplit`. Phần chấp nhận/bỏ gợi ý việc đã nối vào giao diện, nhưng không còn nơi nào tạo gợi ý.

## Đề xuất

| # | Đề xuất | Ghi chú |
|---|---|---|
| 1 | Đổi "Đích cụ thể" thành **"Xong khi…"**, viết bằng câu kết quả (vd "Nộp bản đồ án hoàn chỉnh cho thầy"). Bỏ lời nhắc phải có con số; ai muốn ghi số thì vẫn ghi được trong câu. | Không đổi dữ liệu (`doneWhen`). |
| 2 | **Tiến độ theo chặng**: hiện "Chặng 2/4 · Viết chương 3 · hạn T6 18/12" và một thanh chia thành từng chặng. Phần trăm theo việc chỉ là con số phụ. | Tính từ dữ liệu sẵn có. |
| 3 | **Mục tiêu mới có hướng dẫn thay cho 0%**: "Bước đầu tiên là gì?" kèm một ô nhập. Nhập xong thành việc đầu tiên của chặng 1. | |
| 4 | **Bước tiếp theo là khối chính** ở đầu chi tiết, với ba nút chữ: Tập trung, Xếp lịch, Làm hôm nay. Đánh dấu xong bằng vòng tròn như ở Hộp việc. Bỏ các nút lặp. | |
| 5 | **Gắn việc vào chặng từ Hộp việc**: trong menu mỗi việc và bảng sửa việc thêm "Gắn vào mục tiêu", chọn mục tiêu rồi chọn chặng. Việc hiện một dòng nhỏ "Đồ án · Chặng 2". | Thêm `goalId` và `milestoneId` không bắt buộc vào việc. Dữ liệu cũ (`GoalTask.taskId`) vẫn đọc được. |
| 6 | **Thời gian tập trung cộng vào mục tiêu**: phiên Tập trung của việc đã gắn sẽ ghi thêm `goalId`. Mục tiêu hiện "4 giờ 20 phút tuần này / dự kiến 6 giờ", dùng số giờ mỗi tuần đã có sẵn. | Làm cùng lúc với đề xuất 1 của Tập trung (gắn mã việc). |
| 7 | **Danh sách mục tiêu dạng hàng phẳng.** Desktop: cột trái gồm các hàng có tên, chặng hiện tại và một thanh mảnh; bên phải là chi tiết. Mobile: trang danh sách, chạm vào mở chi tiết, bỏ hàng viên và vuốt ngang. | Theo kiểu Hộp việc và Lịch. |
| 8 | **Nhịp mềm hơn**: chỉ hiện khi có hạn, viết thành câu "Đang đúng nhịp" hoặc "Chậm khoảng 1 tuần, thử thêm 1 buổi tuần này". Không còn giả định 90 ngày. | |
| 9 | **Một form chung** cho tạo và sửa trên cả hai nền tảng. Bước đầu chỉ có Tên, Xong khi…, Hạn, chặng ban đầu; phần "Thêm chi tiết" gồm giờ mỗi tuần, nhãn, lý do, thói quen gắn kèm. | |
| 10 | **Đổi tên chỉ tiêu phút của Tập trung** thành "Chỉ tiêu tập trung mỗi ngày" để chữ "Mục tiêu" chỉ còn một nghĩa. | Chỉ đổi chữ. |
| 11 | **Mục tiêu đã xong** chuyển sang mục "Đã xong" ở cuối danh sách, có ngày hoàn thành và tổng giờ tập trung. Mở lại bằng một nút chữ. | |
| 12 | Theo cảnh Hôm nay (`canh-chung.css`), nút chỉ có chữ, không viên kính. Khi tích hợp, dọn code chết ở đề xuất 7 của phần vấn đề. | |

## Trạng thái cần vẽ trong mockup

- Chưa có mục tiêu nào.
- Mục tiêu vừa tạo, chưa có bước.
- Đang đi, chặng 2/4 và có bước tiếp theo.
- Chậm nhịp, có một chặng quá hạn.
- Tất cả việc đã xong, đang chờ xác nhận hoàn thành.
- Mục tiêu đã xong.
- Có nhiều mục tiêu (5 trở lên).
- Form tạo mục tiêu.
- Gắn việc từ Hộp việc vào chặng.
- Giờ tập trung trong tuần.

Mỗi trạng thái vẽ ở desktop 1440 và mobile 390, kèm 5 cảnh.
