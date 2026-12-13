# Hộp việc · Rà soát và đề xuất (bước 1–2)

Ngày 13/12/2026. Đọc code `src/pages/InboxPage.tsx`, `InboxBoard.tsx`, `InboxCards.tsx`, `hop-viec.css`, `src/mobile/MobileInbox.tsx`, `MobileLater.tsx`, `src/lib/quickadd.ts`. Chưa thử với người dùng thật.

## Hiện có

| Chức năng | Desktop | Mobile |
|---|---|---|
| Chế độ xem | Danh sách, Từng việc, Bảng (4 cột: Hộp việc, Hôm nay, Tuần này, Để sau) | Danh sách, Từng việc. Không có Bảng |
| Thêm nhanh tiếng Việt | Ô nhập, phím N, chip "Nhịp hiểu là" xem trước ngày, giờ, hạn, thời lượng, lặp, nhắc, nhãn, Gấp | Nút + mở bảng trượt, cùng bộ phân tích |
| Lọc | Theo nhãn, có số đếm | Theo nhãn, cuộn ngang, chip Tất cả không có số |
| Nhóm | Có ngày chưa có giờ · Chưa có ngày · Nằm lâu chưa đụng (≥7 ngày) | Hai nhóm đầu. Việc nằm lâu chỉ có chữ "nằm N ngày" |
| Xếp giờ | Lịch Hôm nay bên phải, kéo thả, khoảng trống vừa việc, gợi ý xếp vào | 2 khung trống hôm nay trong bảng trượt |
| Thao tác một việc | Làm hôm nay, Sửa, Xếp giờ, Để sau, Xóa, có phím tắt | Bảng trượt: xếp giờ, hôm nay, đổi nhãn, sửa, để sau, xóa |
| Hàng loạt | Chỉ "Chuyển cả N sang Để sau" ở nhóm Nằm lâu | Không có |
| Nhịp xếp giúp | Có, kèm Xếp nhanh khi không dùng Trợ lý | Có |
| Hoàn tác | Toast và phím Z | Nút Hoàn tác chỉ ở chế độ Từng việc |

## Đối chiếu danh sách mong muốn

| Hạng mục | Trạng thái | Ghi chú |
|---|---|---|
| Ba chế độ xem | Một phần | Mobile thiếu Bảng |
| Thêm nhanh tiếng Việt | Đã có | Giữ bộ phân tích, chỉ làm lại giao diện |
| Dán nhiều việc | Chưa có | Ô nhập chỉ một dòng |
| Chọn và xử lý hàng loạt | Một phần | Store đã có `patchTasks`, thiếu giao diện chọn nhiều |
| Lọc theo thời gian rảnh | Một phần | Có `freeSlots`, `bestSlot`, `fits`; chưa có bộ lọc "việc vừa X phút" |
| Ghim | Chưa có | Cần thêm trường dữ liệu |
| Nhân bản | Chưa có ở Hộp việc | Lịch đã có `duplicateTask` |
| Làm ngay / Tập trung | Một phần | Chỉ đưa vào Hôm nay, chưa vào thẳng phiên tập trung |
| Dọn việc tồn đọng | Một phần | Desktop có nhóm Nằm lâu, mobile không |
| Cảnh báo quá tải | Một phần | Chỉ ở cột Hôm nay của chế độ Bảng |
| Gắn với chặng Mục tiêu | Chưa có | Dữ liệu đã có `GoalTask.taskId`, Hộp việc chưa hiện |

## Ma sát đã thấy

1. Nút thao tác trên dòng desktop chỉ hiện khi rê chuột, nên màn cảm ứng lớn không thấy. Nút cao 32 px, chip lọc 31 px, dưới mức 44 px.
2. Tên thao tác khác nhau giữa hai nền tảng: "Làm hôm nay" và "Hôm nay, chưa đặt giờ"; "Xóa" và "Xóa việc"; "Hộp việc đang trống" và "Hộp việc trống trơn".
3. Mobile chế độ Danh sách không có nút Hoàn tác, chỉ có thông báo tự ẩn sau 5 giây.
4. Phím tắt chỉ chạy ở chế độ Danh sách.
5. Thêm việc khi đang ở Từng việc làm thanh tiến độ lệch, vì tổng số chỉ tính lại khi đổi chế độ.

## Đề xuất cho đợt mockup

Chấm 1–3 (3 là cao). Rườm rà: 3 là ít làm rối nhất.

| Đề xuất | Giá trị | Tần suất | Độ phức tạp (3 = dễ) | Chi phí chạy | Nối trang khác | Thương mại | Rườm rà | Kết luận |
|---|---|---|---|---|---|---|---|---|
| Làm ngay: bắt đầu tập trung từ một việc | 3 | 3 | 3 | 0 | Tập trung, Hôm nay | 2 | 3 | **Làm** |
| Dán nhiều việc, xem trước từng dòng | 3 | 2 | 2 | 0 | — | 2 | 3 | **Làm** |
| Chọn nhiều: xếp hôm nay, đổi nhãn, để sau, xóa | 3 | 2 | 2 | 0 | — | 2 | 2 | **Làm**, chỉ hiện khi bấm Chọn |
| Lọc "Tôi có 30 phút" | 3 | 2 | 3 | 0 | Lịch, Hôm nay | 3 | 3 | **Làm**, một chip duy nhất |
| Dọn việc tồn đọng có hướng dẫn, cả mobile | 2 | 1 | 2 | 0 | Để sau | 2 | 3 | **Làm**, từ nhóm Nằm lâu |
| Gắn việc vào chặng Mục tiêu, hiện huy hiệu | 3 | 2 | 2 | 0 | Mục tiêu, Nhìn lại | 3 | 2 | **Làm**, chỉ hiện khi có mục tiêu |
| Cảnh báo quá tải khi xếp vào hôm nay | 2 | 2 | 3 | 0 | Lịch, Hôm nay | 2 | 3 | **Làm**, một dòng nhắc |
| Ghim | 1 | 1 | 2 | 0 | — | 1 | 2 | Để sau beta |
| Nhân bản | 1 | 1 | 3 | 0 | — | 1 | 3 | Đưa vào menu từng việc, không mockup riêng |
| Bảng trên mobile | 1 | 1 | 1 | 0 | — | 1 | 1 | **Không làm**. Desktop giữ, kiểm chứng nhu cầu trong beta |

Không đề xuất nào cần máy chủ hay Trợ lý. Mọi thứ chạy trên thiết bị, dùng lại bộ phân tích câu và các hàm xếp giờ sẵn có.

## Bước 3 · Hướng UX

- Mở Hộp việc là để ghi nhanh rồi xử lý dần. Ô thêm việc luôn ở đầu. Mỗi việc có một hành động chính rõ ràng là **Làm ngay**. Các hành động khác nằm trong menu.
- Ẩn khi chưa cần: thanh chọn nhiều, quản lý nhãn, chế độ Bảng (desktop, nằm trong nút đổi chế độ).
- Desktop: danh sách bên trái, lịch hôm nay bên phải để kéo thả. Mobile: một cột, bảng trượt kính mờ khi chạm một việc, nút Hoàn tác luôn hiện sau mỗi thao tác.
- Nền yên tĩnh lấy màu từ cảnh Bên hồ chiều, chỉ một dải tranh mờ ở đầu trang. Chữ và nút đạt 44 px và tương phản 4,5:1.
- Thống nhất tên thao tác hai nền tảng trong `lib/labels.ts`.

Mockup sẽ dùng [dữ liệu mẫu chung](../mockup-chung/README.md), thử các tình huống trống, 50 việc, tên dài, quá hạn.

## Đối chiếu đề xuất của Astra · phạm vi mockup đề nghị

Astra và bản rà soát này trùng gần hết nhóm P0. Phạm vi gộp lại:

| Hạng mục | Quyết định |
|---|---|
| Thêm nhiều việc, xem trước từng dòng, hoàn tác cả lần nhập | Mockup |
| "Mình đang có 5 · 15 · 30 phút · 1 giờ", ưu tiên việc gấp và gần hạn | Mockup |
| Dọn Hộp việc: nâng cấp Từng việc, gộp luôn gợi ý "3 việc chưa đụng hơn một tuần" làm lối vào | Mockup |
| Chọn nhiều: gắn nhãn, Gấp, dời ngày, Để sau, Hoàn thành, Xóa | Mockup. App chỉ có cờ Gấp, không thêm thang ưu tiên |
| Tập trung ngay từ một việc, hết phiên hỏi Xong / Thêm thời gian / Làm tiếp sau | Mockup. Phối hợp với phiên đang sửa Tập trung |
| Cảnh báo quá tải = "Nhịp vừa đủ" | Mockup, gộp làm một |
| Nhân bản | Trong menu từng việc |
| Ghim | Mockup nhẹ, thay cho sắp xếp thủ công |
| Tổng thời gian việc đang chờ, nhớ chế độ xem trên mobile | Mockup, chi phí rất thấp |
| Nhịp năng lượng | Mockup dạng tùy chọn, gộp vào bộ lọc "Mình đang có": thời gian + Nhẹ nhàng |
| Khép lại một ngày | Chuyển sang Hôm nay / Nhìn lại / Nhật ký, không thuộc Hộp việc |
| Bộ lọc đã lưu, sắp xếp thủ công | Không làm đợt này |
| Ghi chú và liên kết, hoàn tác nhiều bước, tìm không dấu, thêm việc từ mọi trang | Đã có (`note`, `links`, `subtasks`; 30 bước hoàn tác; Ctrl K dùng `foldVi`; nút Tạo mới) — chỉ làm lại giao diện |
