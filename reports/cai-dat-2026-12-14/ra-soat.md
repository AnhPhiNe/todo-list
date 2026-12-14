# Không gian, Cài đặt và Tài khoản · Rà soát và đề xuất

Ngày 14/12/2026.

**Code đã đọc:**
- `components/SettingsModal.tsx`, `AccountMenu.tsx`, `AccountPrivacy.tsx`, `NotifySettings.tsx`, `SyncActions.tsx`, `GoogleCalendarSettings.tsx`, `MemorySection.tsx`.
- `mobile/MobileShell.tsx`, `store/focus.ts`, `lib/backup.ts`.

**Kế hoạch:** mục 10 trong `docs/ke-hoach-hoan-thien-nhip.md`. Chỉ đọc code.

**Ngoài phạm vi:**
- Giá, gói, lượt và luồng Trợ lý. Trang Gói làm ở mục 12.
- Phần Trợ lý nhớ chỉ đổi cách hiển thị.

## Hiện có

| Phần | Hiện trạng |
|---|---|
| Lối vào | Desktop: thẻ tài khoản ở cuối thanh bên mở ra menu (Gói và lượt · Cài đặt · Góp ý · Báo lỗi · Đăng xuất). Mobile: Menu › Cài đặt. Ctrl+K không có Cài đặt. Mobile không có nút tài khoản. |
| Dạng hiển thị | Desktop là hộp thoại giữa màn, mobile là bảng trượt. Cả hai có 6 nhóm xếp gập, mỗi lần mở một nhóm. |
| Nhóm | Tài khoản & đồng bộ · Cá nhân (tên gọi, giờ tập trung mỗi ngày) · Thông báo · Nhịp nhớ gì về bạn · Dữ liệu & Quyền riêng tư · Hỗ trợ. |
| "Không gian" | Không có. Cảnh trời đổi tự động theo giờ, người dùng không chỉnh được. Chữ "Không gian yên tĩnh" chỉ là chế độ ẩn thanh phụ ở Tập trung. Gợi ý "Đồng hồ và âm thanh nền" hứa có âm thanh nền nhưng app không có. |
| Tập trung | Chuông báo, tự nghỉ, độ dài phiên chỉ chỉnh được trong trang Tập trung. Lưu trên máy, không đồng bộ. |
| Tài khoản | Chỉ đăng nhập bằng Google. Không hiện ảnh đại diện, email hay mã tài khoản. Xóa tài khoản phải gõ XÓA để xác nhận (tốt). |

## Vấn đề chính

1. **Khó tìm.** Cài đặt nằm trong menu ảnh đại diện, Ctrl+K không tìm ra. Trên mobile, muốn đăng nhập phải vào tận Cài đặt.
2. **Một thứ nằm nhiều nơi.** Góp ý và Báo lỗi có ở 3 chỗ. Đăng xuất có ở 2 chỗ. "Gói và lượt" là trang riêng nhưng trên mobile lại hiện cả trong Cài đặt.
3. **Hai cái tên.** "Tên gọi" trong Cài đặt có thể khác tên Google hiện ở thanh bên.
4. **Nhiều chữ.** Đoạn quyền riêng tư dài 8 câu, cảnh báo xóa tài khoản dài, lời đồng ý Google Calendar dài. Mỗi công tắc đều kèm câu giải thích.
5. **Thiếu chỗ chỉnh "Không gian"**, dù cảnh là điểm nhấn của app. Người hay mỏi mắt hoặc máy yếu không tắt được hoa rơi và hiệu ứng.
6. **Thiết lập Tập trung tách khỏi Cài đặt** và không đồng bộ giữa các thiết bị.
7. **Tên gọi không thống nhất:** Thông báo, Nhắc, Cho phép nhắc; Bản sao, Sao lưu.
8. **Code:** `SettingsModal.tsx` 368 dòng và `NotifySettings.tsx` 463 dòng, nhiều style viết thẳng trong code. Esc đóng cả hộp thoại khi đang mở bước xác nhận xóa.

## Đề xuất

| # | Đề xuất | Ghi chú |
|---|---|---|
| 1 | **Cài đặt thành một trang.** Desktop chia 2 cột: cột trái là danh sách mục có biểu tượng, cột phải là nội dung. Mobile là danh sách mục, bấm vào thì mở trang con. | Bỏ kiểu xếp gập. |
| 2 | **7 mục:** 👤 Tài khoản · 🌅 Không gian · 🔔 Nhắc nhở · ⏱ Tập trung · 💾 Dữ liệu · ✨ Trợ lý nhớ · 💬 Hỗ trợ. | |
| 3 | **Tài khoản:** ảnh, tên, email, dấu đồng bộ ("● Đã đồng bộ 17:40"). Dòng "Còn N lượt" kèm mũi tên sang trang Gói. Một ô **Tên gọi**, chữ mẫu là tên Google. Đăng xuất là nút chữ ở cuối mục. | Không đổi gói hay lượt. |
| 4 | **Không gian (mới):** 6 ô cảnh có ảnh nhỏ: Tự động theo giờ · Bình minh · Ban ngày · Mưa · Hoàng hôn · Đêm. Thêm "Hiệu ứng: Đầy đủ · Nhẹ · Tắt" cho hoa rơi và ánh sáng. | Mockup đã có sẵn tham số chọn cảnh. Chuông Tập trung để ở mục Tập trung. Không hứa âm thanh nền. |
| 5 | **Nhắc nhở:** mỗi dòng là tên kèm công tắc phẳng, bỏ câu giải thích. "Nhắc trước" và "Bản tin sáng" chọn bằng chữ (5 · 10 · 15 · 30p; 06:30 · 07:00 · 07:30). Nút chữ "Gửi thử". | Công tắc vuông góc nhẹ, không bo tròn kiểu viên thuốc. |
| 6 | **Tập trung:** đưa các thiết lập vào đây (chỉ tiêu mỗi ngày, độ dài phiên và nghỉ, tự nghỉ, chuông báo) và đồng bộ theo tài khoản. | Trang Tập trung vẫn giữ nút chỉnh nhanh. |
| 7 | **Dữ liệu:** 3 hàng có biểu tượng: ⬇ Tải bản sao lưu · ⬆ Nhập từ tệp (xem trước số lượng rồi xác nhận) · ↺ Làm mới (Trang trắng / Dữ liệu mẫu, có Hoàn tác). Google Calendar thành một hàng "Kết nối" có dấu trạng thái. | Lời đồng ý về dữ liệu ẩn sau "Chi tiết". |
| 8 | **Quyền riêng tư một dòng:** "Dữ liệu của bạn chỉ dùng để chạy Nhịp", kèm 2 liên kết Chính sách · Điều khoản. **Xóa tài khoản** đặt riêng ở cuối mục Tài khoản, giữ bước gõ XÓA nhưng cảnh báo ngắn lại. | Nội dung pháp lý vẫn giữ trong trang chính sách. |
| 9 | **Trợ lý nhớ:** danh sách phẳng, mỗi điều có nút ✕, cuối danh sách có "Quên hết" (bấm 2 lần). | Chỉ đổi giao diện. |
| 10 | **Gọn lối vào:** Ctrl+K thêm "Cài đặt", "Tài khoản", "Gói". Mobile có ảnh đại diện trên thanh trên, bấm vào thì mở Tài khoản. Góp ý và Báo lỗi chỉ còn ở mục Hỗ trợ và menu ảnh đại diện. | |
| 11 | **Tên gọi thống nhất:** dùng "Nhắc nhở" và "Sao lưu". Esc chỉ đóng bước xác nhận đang mở, không đóng cả trang. | Ghi lại để làm khi tích hợp. |

## Trạng thái cần vẽ trong mockup

Trang mới: `cai-dat-moi.html?muc=…`. Vẽ ở desktop 1440 và mobile 390. Ít nhất trạng thái mục Không gian vẽ đủ 5 cảnh.

- Tài khoản: đã đăng nhập (mặc định), chưa đăng nhập, đang đồng bộ lỗi.
- Không gian: đang chọn Tự động, đã chọn Mưa (nền đổi theo ngay).
- Nhắc nhở: đang tắt, đang bật.
- Tập trung.
- Dữ liệu: bình thường, đang xem trước tệp nhập.
- Trợ lý nhớ: có danh sách, trống.
- Xác nhận xóa tài khoản.
- Mobile: danh sách mục, rồi một trang con.
