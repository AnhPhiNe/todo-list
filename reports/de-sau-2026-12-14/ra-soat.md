# Để sau và Đã xong · Rà soát và đề xuất

Ngày 14/12/2026.

**Code đã đọc:**
- `src/mobile/MobileLater.tsx`: một component dùng cho cả desktop và mobile.
- `mobile/task-archive.css`.
- Phần chuyển việc sang Để sau ở `InboxPage.tsx`, `MobileInbox.tsx`, `lib/board.ts`, `lib/autoplan.ts`.

**Kế hoạch:** mục 09 trong `docs/ke-hoach-hoan-thien-nhip.md`: tìm lại, mở lại, đưa về Hộp việc hoặc lên lịch.

**Cách làm:** chỉ đọc code, chưa chạy app. Hướng chung: gọn, ít chữ, trực quan.

## Hiện có

| Phần | Hiện trạng |
|---|---|
| Đường dẫn | Một trang `/de-sau` với hai tab là Để sau và Đã xong (`?tab=done`). |
| Lối vào | Desktop không có mục ở thanh bên. Chỉ vào được qua hai liên kết nhỏ ở hàng lọc Hộp việc hoặc qua tìm kiếm. Mobile để trong Menu. |
| Dữ liệu | "Để sau" là một trạng thái của việc, không có ngày giờ. "Đã xong" gồm trạng thái xong kèm ngày xong. Không có gì tự dọn. Trang chỉ hiện 30 ngày gần nhất, tối đa 200 việc. |
| Để sau | Danh sách phẳng, không sắp xếp, không tìm kiếm. Mỗi việc có 4 nút: Sửa · Về Hộp việc · Làm hôm nay · Xóa. |
| Đã xong | Gom theo ngày xong. Mỗi việc có 3 nút: Sửa · Mở lại · Xóa. Việc cũ hơn 30 ngày không xem được. |

## Vấn đề chính

1. **Khó tìm trên desktop.** Trang không nằm ở thanh bên, cũng không có trong danh sách trang của Ctrl+K.
2. **Một trang mang hai ý không liên quan**, tên dài "Để sau & Đã xong", trong khi cả hai thực chất là "các việc không còn nằm trong Hộp việc".
3. **Mỗi hàng quá nhiều nút** (3–4 nút chữ), không có tìm kiếm, không sắp xếp, không có thao tác theo nhóm.
4. **"Mở lại" khó đoán.** Việc có thể quay về ngày cũ hoặc về Hộp việc, nhưng toast không nói đã về đâu.
5. **Đã xong bị giới hạn 30 ngày mà không báo rõ.** Chữ trong màn trống gây hiểu nhầm là chỉ lưu 30 ngày.
6. **Code đặt sai chỗ.** Trang desktop nằm trong `mobile/MobileLater.tsx` và dùng class mobile. Nhiều style viết thẳng trong code. Cách chuyển sang Để sau chỗ thì xóa ngày, chỗ thì không; câu toast cũng mỗi nơi một kiểu.

## Đề xuất

| # | Đề xuất | Ghi chú |
|---|---|---|
| 1 | **Gộp vào Hộp việc.** Ngay dưới tiêu đề Hộp việc có ba lựa chọn chữ: **Đang chờ · Để sau · Đã xong**, lựa chọn đang xem có gạch chân. Mỗi lựa chọn kèm số đếm nhỏ. Không còn trang riêng. | `/de-sau` và `?tab=done` tự chuyển sang `hop-viec?xem=de-sau` hoặc `xem=da-xong`. |
| 2 | **Dùng chung hàng việc với Hộp việc**, tức cùng hàng phẳng và vòng tick. Ở Để sau, vòng tick vẫn đánh dấu xong được; ở Đã xong, vòng đã tick sẵn và bấm vào là **mở lại**. | Bớt một kiểu giao diện cần học. |
| 3 | **Mỗi hàng chỉ có một nút biểu tượng** ở cuối hàng. Để sau dùng mũi tên "↩ Về Hộp việc"; Đã xong dùng "↺ Mở lại". Các thao tác khác (Làm hôm nay, Xếp lịch, Sửa, Xóa) nằm trong bảng sửa việc khi bấm vào tên. | |
| 4 | **Để sau gom theo độ lâu**, đầu nhóm ghi gọn: "Tuần này", "Tháng này", "Lâu hơn" (kèm số đếm). Mỗi nhóm có nút chữ "Về Hộp việc hết". | |
| 5 | **Đã xong gom theo ngày** (Hôm nay, Hôm qua, T5 10/12…). Cuối danh sách có "Xem cũ hơn" để tải thêm 30 ngày, không còn giới hạn ngầm. | Chỉ là cách hiển thị, dữ liệu giữ nguyên. |
| 6 | **Ô tìm nhanh dùng chung** cho cả ba lựa chọn (biểu tượng kính lúp, mở rộng khi bấm). | |
| 7 | **Toast nói rõ đích đến**: "Đã mở lại · vào Hộp việc", "Đã mở lại · T4 16/12 09:00". Mọi toast đều có Hoàn tác. | |
| 8 | **Một quy tắc chung khi chuyển sang Để sau**: luôn xóa ngày và giờ. Một câu toast duy nhất: "Đã để sau “…”". | Ghi lại để làm khi tích hợp. |
| 9 | **Màn trống một dòng**: "Chưa có việc để sau." hoặc "Chưa xong việc nào hôm nay." Không giải thích thêm. | |
| 10 | Khi tích hợp: chuyển trang khỏi thư mục `mobile/`, bỏ style viết thẳng trong code, dùng `canh-chung.css` (nút phẳng, hàng phẳng trên tấm kính). | Ghi lại để làm khi tích hợp. |

## Trạng thái cần vẽ trong mockup

Vẽ trên trang Hộp việc mới (`hop-viec-moi.html?xem=…`):
- Để sau, có các nhóm theo độ lâu.
- Để sau, trống.
- Đã xong, gom theo ngày.
- Đã xong, sau khi bấm "Xem cũ hơn".
- Đang tìm kiếm.
- Vừa mở lại một việc (toast nói rõ đích đến).

Mỗi trạng thái vẽ ở desktop 1440 và mobile 390, kèm 5 cảnh.
