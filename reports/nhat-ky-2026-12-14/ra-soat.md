# Nhật ký · Rà soát và đề xuất

Ngày 14/12/2026.

- **Code đã đọc:**
  - Desktop: `src/pages/JournalPage.tsx`, `src/pages/journal/*` (Compose, PastColumn, ReadView, parts).
  - Mobile: `src/mobile/MobileJournal.tsx`.
  - Logic và dữ liệu: `lib/journal.ts`, `store/journal.ts`, kiểu `JournalEntry`.
- **Kế hoạch:** Nhật ký vẫn là không gian viết riêng tư, thuộc nhóm "Nhìn lại".
- **Cách làm:** chỉ đọc code, chưa chạy app. Hướng chung đã chốt từ trang Nhìn lại: gọn, ít chữ, trực quan.

## Hiện có

| Phần | Hiện trạng |
|---|---|
| Dữ liệu | Mỗi ngày một trang, gồm: tâm trạng (5 mức, bắt buộc), 3 câu trả lời, phần viết tự do. Nháp lưu trên máy. Không gửi cho Trợ lý. Đồng bộ khi đăng nhập nhưng chưa mã hóa đầu-cuối. |
| Viết | Lời chào, chọn 1 trong 5 gương mặt, 3 câu hỏi hiện từng câu một (có gợi ý chèn nhanh). Câu 3 có nút đặt việc vào ngày mai. Desktop có thêm chế độ viết tự do. |
| Xem lại | Lưới "Tâm trạng 4 tuần" (28 ô), lọc theo tâm trạng, danh sách các trang đã viết kèm trích một câu. Desktop có trang đọc riêng. Mobile mở bảng trượt, chỉ xóa được, không sửa được. |
| Liên kết | Chỉ có nút ở Hôm nay khi xong hết việc. Không có tóm tắt ngày (việc xong, giờ tập trung). Không có nhắc buổi tối. |

## Vấn đề chính

1. **Quá nhiều chữ phụ** quanh một việc đơn giản: lời chào, câu thì thầm sau khi chọn tâm trạng, gợi ý phím, dòng trạng thái nháp, dải "ngày đã khép lại", cùng khoảng 9 kiểu nút (Câu trước, Bỏ nháp, Bỏ chỉnh sửa, Bấm lần nữa để bỏ…).
2. **Một câu một màn** khiến viết 3 dòng phải bấm qua 3 bước. Lần đầu cũng không lưu được nếu chỉ chọn tâm trạng.
3. **Desktop và mobile là hai bản khác nhau.** Câu hỏi khác chữ, gợi ý khác, có 3 bộ nhãn cho cùng 3 câu. Mobile không viết tự do được, không sửa được, không viết bù được. Bấm ô trên lưới cũng làm hai việc khác nhau.
4. **Lời hứa riêng tư chưa khớp.** Nhãn "Đồng bộ riêng tư" trong khi dữ liệu chưa mã hóa đầu-cuối.
5. **Không nối với ngày đã qua.** Viết nhật ký mà không thấy hôm nay mình đã làm gì.
6. **Giao diện cũ.** Còn gương mặt phát sáng, chip, thẻ; chưa theo cảnh.

## Đề xuất

| # | Đề xuất | Ghi chú |
|---|---|---|
| 1 | **Một màn viết duy nhất**: hàng 5 gương mặt (phẳng, chỉ có nét vẽ, mặt đang chọn có màu nhấn) và 3 ô viết ngắn hiện cùng lúc. Nhãn mỗi ô là một chữ: **Vui** · **Vướng** · **Mai**. Câu hỏi đầy đủ nằm trong chữ gợi ý của ô. Một nút **Lưu**. | Không đổi dữ liệu. |
| 2 | **Chỉ cần chọn tâm trạng là lưu được**, cả lần đầu. Các ô viết không bắt buộc. | |
| 3 | **Một dòng "Hôm nay"** phía trên, chỉ gồm biểu tượng và số: ✓ 3 việc · ⏱ 1g20 · 🌱 3/5. Bấm vào thì mở Nhìn lại ngày. | Đọc dữ liệu sẵn có. |
| 4 | **Ô "Mai"** có nút biểu tượng lịch nhỏ ở cuối ô để đặt việc vào ngày mai, kèm toast Hoàn tác. | Dùng lại logic sẵn có. |
| 5 | **"Viết thêm"**: một ô tự do thu gọn dưới 3 ô, cho cả desktop lẫn mobile. | Mobile hiện chưa có. |
| 6 | **Bỏ chữ phụ**: không lời chào, không câu thì thầm, không gợi ý phím, không dải "đã khép lại". Trạng thái lưu chỉ là một dấu ✓ nhỏ cạnh nút Lưu. Bỏ các nút "Bỏ nháp / Bỏ chỉnh sửa / Bấm lần nữa"; nháp tự lưu, có Hoàn tác. | |
| 7 | **Lưới tâm trạng 4 tuần** chỉ có màu, không chữ. Bấm ô có màu để mở trang; bấm ô trống để viết bù. Giống nhau trên desktop và mobile. Bỏ hàng lọc tâm trạng; thay bằng chạm vào gương mặt trong chú thích nhỏ dưới lưới. | |
| 8 | **Danh sách trang cũ** dạng hàng phẳng: ngày, chấm màu tâm trạng, một câu trích. Mở ra là trang đọc, có Sửa · Xóa (Xóa có Hoàn tác). Mobile cũng sửa được. | |
| 9 | **Bố cục desktop hai cột**: trái là viết hôm nay, phải là lưới và danh sách. **Mobile** một cột: viết trước, phần xem lại thu gọn bên dưới với nút "Trang cũ ›". | Theo Nhìn lại. |
| 10 | **Nhãn riêng tư trung thực**: biểu tượng ổ khóa, kèm dòng "Chỉ bạn đọc · Trợ lý không xem". Bỏ chữ "riêng tư" khi chưa mã hóa. | Mã hóa và khóa bằng PIN để sau beta. |
| 11 | Theo cảnh Hôm nay (`canh-chung.css`): nút phẳng, nút phụ chỉ có chữ, hàng phẳng trên tấm kính, không chip, không viên. | |

## Trạng thái cần vẽ trong mockup

- Chưa viết hôm nay.
- Đang viết (đã chọn tâm trạng, một ô có chữ).
- Đã lưu hôm nay.
- Đang đọc một trang cũ.
- Viết bù một ngày trước.
- Chưa có trang nào.
- Mở rộng "Viết thêm".

Mỗi trạng thái vẽ ở desktop 1440 và mobile 390, kèm 5 cảnh.
