# Nhìn lại · Rà soát và đề xuất

Ngày 14/12/2026.

- **Code đã đọc:**
  - Desktop: `src/pages/StatsPage.tsx` (863 dòng), `StatsHabits.tsx`, `components/StatsCharts.tsx`.
  - Mobile: `src/mobile/MobileStats.tsx` (776 dòng).
  - Tính toán: `lib/stats.ts`, `lib/insights.ts`, `lib/habitTrends.ts`.
  - Thẻ "Tuần qua" ở Hôm nay: `pages/today/WeekCard.tsx`, `useWeekCard.ts`.
  - Xếp lại việc: `components/ReplanDialog.tsx`.
- **Kế hoạch:** mục 07 trong `docs/ke-hoach-hoan-thien-nhip.md`.
  - Nhìn lại thay cho Thống kê, có xem theo ngày, tuần, tháng.
  - Chỉ giữ biểu đồ có ích. Đưa việc chưa xong sang Lịch và chọn ưu tiên tuần tới.
  - Giữ nguyên số liệu và đường dẫn hiện có.
- **Cách làm:** chỉ đọc code, chưa chạy app.

## Hiện có

| Phần | Hiện trạng |
|---|---|
| Đường dẫn | Chỉ có `/thong-ke`, với `?r=7\|30\|90` và `?tab=tap-trung\|ke-hoach\|thoi-quen`. Trên mobile, trang nằm trong mục "Thêm". |
| Khoảng thời gian | 7 ngày, 30 ngày, 3 tháng, đều là cửa sổ trượt tính lùi từ hôm nay chứ không theo tuần T2–CN. "3 tháng" thực ra là 84 ngày. |
| Tab Tập trung | Vòng "N ngày đạt mục tiêu", trung bình mỗi ngày, so với kỳ trước. Biểu đồ cột hoặc đường có vạch mục tiêu, kèm "Đạt / Chưa đạt". Phân bổ theo nhãn. Giờ vàng. |
| Tab Kế hoạch | Vòng "tập trung / xếp lịch". Các ô số: việc xong, "việc chưa làm kịp" (tô màu cảnh báo), việc hay dời. Biểu đồ kế hoạch so với thực tế. Danh sách "Cần xếp lại" với nút "Xếp lại" cho từng việc. |
| Tab Thói quen | Vòng "Duy trì thói quen N%", nhịp theo thứ trong tuần, từng thói quen kèm ngọn lửa. |
| Tổng kết tuần | Không có. Thẻ "Tuần qua" ở Hôm nay chỉ hiện vào thứ 2 và thứ 3, chỉ để xem, ẩn đi là mất. Không có bước dời việc dở sang tuần sau, chọn ưu tiên hay tự nhìn lại. |
| Liên kết | Không đọc Mục tiêu và Nhật ký. Không có đường qua lại với Nhật ký, dù cả hai đều thuộc nhóm "Nhìn lại". |

## Vấn đề chính

1. **Giọng chấm điểm.** Các chữ "việc chưa làm kịp", "lỡ N lần", "hay lỡ Thứ 6", "Chưa đạt" trên từng cột, cùng ô số tô màu cảnh báo, khiến một tuần bình thường trông như thất bại.
2. **Số "thực tế" bị thiếu.** Biểu đồ kế hoạch so với thực tế chỉ đếm giờ bấm hẹn giờ tập trung, trong khi phần lớn việc làm xong không bấm hẹn giờ. Kết quả là luôn trông như làm ít hơn kế hoạch.
3. **Thiếu phần chốt lại.** Xem xong số liệu thì không làm được gì tiếp. Việc dở phải mở và xếp từng cái một. Không có chỗ chọn ưu tiên cho tuần tới.
4. **Kỳ thời gian khó hiểu.** "7 ngày" không trùng với "tuần này", nên khác với thẻ Tuần qua ở Hôm nay.
5. **Quá nhiều biểu đồ, ít câu trả lời.** Ba tab với khoảng 10 khối số liệu. Người dùng cần biết "tuần này mình làm được gì, tuần tới làm gì", nhưng không có chỗ nào trả lời câu đó.
6. **Desktop và mobile là hai trang viết riêng.** Biểu đồ, giờ vàng và chữ hiển thị đều khác nhau. Có ít nhất 3 cách tính "tỷ lệ thói quen". Còn khá nhiều code chết.
7. **Giao diện cũ.** Còn vòng tròn, viên, ngọn lửa; chưa theo cảnh như các trang đã làm.

## Đề xuất

| # | Đề xuất | Ghi chú |
|---|---|---|
| 1 | **Đổi tên thành "Nhìn lại"**, đường dẫn `/nhin-lai`. `/thong-ke` cùng các tham số cũ tự chuyển sang. Thanh trên cùng gồm Ngày · Tuần · Tháng (chữ, mục đang chọn gạch chân) và mũi tên ‹ › để lùi hoặc tiến từng kỳ. Tuần tính T2–CN, tháng theo lịch. | Giữ đường dẫn cũ. |
| 2 | **Mở đầu bằng một đoạn tóm tắt viết bằng lời** thay cho các vòng tròn: "Tuần này bạn xong 18 việc, tập trung 9 giờ 40 phút, nhiều nhất cho Đồ án. Đọc sách giữ nhịp đủ 5/5." Bên dưới là 3 con số phẳng: Việc xong · Giờ tập trung · Thói quen giữ nhịp, mỗi số có so sánh nhẹ với kỳ trước. | Không dùng chữ "đạt", "chưa đạt". |
| 3 | **Một khối "Đã làm được"**: danh sách gọn các việc xong, gom theo mục tiêu hoặc nhãn ("Đồ án · 7 việc · 5 giờ"), có thể mở ra xem chi tiết. Nhờ đó người dùng thấy công sức của mình, không chỉ thấy con số. | Dùng `doneAt` sẵn có. |
| 4 | **Giữ 2 biểu đồ có ích**: (a) thời gian theo ngày trong kỳ, cột đơn giản, vạch chỉ tiêu mảnh và không ghi "Chưa đạt" trên từng cột; (b) phân bổ theo nhãn hoặc mục tiêu, dạng thanh ngang. Giờ vàng thu lại thành một câu: "Bạn tập trung tốt nhất khoảng 8–10 giờ sáng". Câu này chỉ hiện khi đủ dữ liệu. | Bỏ biểu đồ kế hoạch so với thực tế. |
| 5 | **Mục tiêu và thói quen**: mỗi mục tiêu đang theo đuổi chiếm một hàng ("Đồ án · Chặng 3/4 · 4 giờ 20 phút tuần này"); thói quen chiếm một hàng tóm tắt ("4/5 thói quen đủ buổi"), bấm vào để mở trang tương ứng. Không còn ngọn lửa và phần trăm. | |
| 6 | **Khối "Còn dở"**, đổi tên từ "việc bị lỡ". Có nút **"Xếp hết sang tuần tới"** cho cả nhóm, và từng việc có Xếp lịch · Để sau · Bỏ. Lời dẫn: "5 việc chưa xong, không sao, chọn chỗ cho chúng nhé." | Dùng lại logic dời việc sẵn có. |
| 7 | **"Tuần tới"** (chỉ hiện ở chế độ Tuần): chọn tối đa 3 ưu tiên từ Hộp việc hoặc từ bước tiếp theo của các mục tiêu. Các ưu tiên này sẽ được ghim ở Hôm nay của tuần sau. Có thêm một ô "Một điều muốn nhớ" (không bắt buộc) lưu sang Nhật ký. | Thêm dữ liệu "ưu tiên tuần" (không bắt buộc). |
| 8 | **Chế độ Ngày** là bản rút gọn của Tuần: việc xong, giờ tập trung, thói quen hôm đó, kèm đường dẫn "Viết nhật ký hôm nay". **Chế độ Tháng** gom theo tuần, có thêm dòng mốc của các mục tiêu. | |
| 9 | **Thẻ "Tuần qua" ở Hôm nay** dẫn thẳng vào Nhìn lại tuần, nút "Tổng kết tuần". Thẻ hiện từ tối Chủ nhật đến hết thứ 2. | Ghi lại để làm khi tích hợp. |
| 10 | **Một cách tính chung** cho tỷ lệ thói quen và các số liệu, dùng chung cho desktop và mobile. Dọn code chết khi tích hợp. | Ghi lại để làm khi tích hợp. |
| 11 | Theo cảnh Hôm nay (`canh-chung.css`): nút phẳng, nút phụ chỉ có chữ, hàng phẳng trên tấm kính, biểu đồ dùng màu nhấn của cảnh. Không dùng vòng tròn, viên, ngọn lửa. | |

## Trạng thái cần vẽ trong mockup

- Tuần bình thường: tuần này đến hết Chủ nhật 13/12.
- Tuần ít dữ liệu, ví dụ người mới.
- Tuần có nhiều việc còn dở, đang dùng "Xếp hết sang tuần tới".
- Đang chọn ưu tiên tuần tới.
- Chế độ Ngày.
- Chế độ Tháng.
- Tuần trước, dùng mũi tên ‹ để lùi kỳ.
- Chưa có dữ liệu gì.

Mỗi trạng thái vẽ ở desktop 1440 và mobile 390, kèm 5 cảnh.
