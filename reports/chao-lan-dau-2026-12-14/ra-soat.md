# Chào lần đầu · Rà soát và đề xuất

Ngày 14/12/2026.

**Code đã đọc:**
- `components/Welcome.tsx`, `StartGuide.tsx`, `InstallPrompt.tsx`, `GuestImportPrompt.tsx`, `agent/AgentNudge.tsx`.
- `lib/onboarding.ts`, `lib/install.ts`, `lib/hint.ts`, `store/store.ts`.
- `mobile/MobileToday.tsx`, `mobile/MobileShell.tsx`.

**Kế hoạch:** mục 11 trong `docs/ke-hoach-hoan-thien-nhip.md`. Chỉ đọc code.

**Ngoài phạm vi:** luồng Trợ lý (đồng ý dữ liệu, đăng nhập để dùng Trợ lý). Phần này chỉ đổi chỗ hiển thị.

## Hiện có

| Phần | Hiện trạng |
|---|---|
| Màn chào | Hộp thoại chặn, không có nút đóng. Gồm 5 thứ trên một màn: chọn cách bắt đầu (trang trắng, mặc định / dữ liệu mẫu), tên gọi, chỉ tiêu tập trung (60 · 120 · 180 phút hoặc tự nhập), một dòng chữ, nút "Bắt đầu". Người đã đăng nhập không thấy màn này. |
| Hướng dẫn 5 bước | Thêm việc · Xếp giờ · Làm xong một việc · Tạo thói quen · Hỏi Trợ lý. App tự đánh dấu theo dữ liệu. Desktop là bảng nổi ở góc phải dưới; mobile là thẻ trên Hôm nay kèm một hàng trong Menu. Chỉ hiện khi bắt đầu từ trang trắng. |
| Thẻ cài app | Chờ đến khi người dùng làm xong một việc hoặc sang ngày thứ hai. "Để sau" ẩn 7 ngày. |
| Gợi ý lần đầu | Chỉ có trên mobile (Xếp giúp, lưới thói quen, thẻ Hộp việc), tự hiện 3 lần đầu. |
| Đăng nhập | Không bao giờ bắt buộc. Sau khi đăng nhập vào tài khoản trống, app hỏi có nhập dữ liệu trên máy không. |

## Vấn đề chính

1. **Màn chào dày đặc và chặn.** Năm điều khiển trên một màn, không có "Bỏ qua", không có lối "Đã có tài khoản". Chưa làm gì đã phải chọn chỉ tiêu tập trung.
2. **"Trang trắng" chưa trắng hẳn.** Màn chào chỉ xóa việc, thói quen, mục tiêu, phiên tập trung và nhật ký. Nhãn và trí nhớ mẫu còn lại. Nút Trang trắng trong Cài đặt thì xóa sạch, nên hai đường không giống nhau.
3. **Bước 5 "Hỏi Trợ lý" khó xong.** Phải đăng nhập mới làm được, nên người dùng không đăng nhập bị kẹt ở 4/5 và hàng hướng dẫn trong Menu không bao giờ tự mất.
4. **Lời nhắc chồng nhau.**
   - Desktop: bảng hướng dẫn nổi và bong bóng Trợ lý cùng nằm ở góc phải dưới.
   - Mobile: thẻ hướng dẫn và thẻ cài app xếp chồng trên Hôm nay.
   - Người mới đăng nhập có thể gặp cùng lúc hộp nhập dữ liệu (chặn màn) và hướng dẫn.
5. **Tên gọi lệch nhau.**
   - "Hướng dẫn bắt đầu" và "Bắt đầu với Nhịp".
   - "Đặt Nhịp lên màn hình chính" và "Cài Nhịp lên máy".
   - Trên desktop, muốn mở lại hướng dẫn phải vào "Phím tắt và trợ giúp".
6. **Chưa gắn với hình ảnh của app.** Câu "hoa sẽ nở trên đồi" có trong màn chào, nhưng không có khoảnh khắc nào cho người dùng thấy điều đó.

## Đề xuất

| # | Đề xuất | Ghi chú |
|---|---|---|
| 1 | **Màn chào tràn cảnh Bên hồ chiều**, không còn là hộp thoại. Gồm 3 bước ngắn, mỗi bước chỉ một câu hỏi, có chấm tiến độ ●○○, "Quay lại" và "Bỏ qua". | Không còn chặn bàn phím. |
| 2 | **Bước 1 "Chào bạn":** ô "Mình gọi bạn là gì?" (có thể để trống). Dưới cùng có dòng nhỏ "Đã có tài khoản? Đăng nhập". | |
| 3 | **Bước 2 "Bắt đầu thế nào?":** hai ô lớn có ảnh xem trước nhỏ là **Trang trắng** và **Xem thử dữ liệu mẫu**. Chọn ô nào thì sang bước tiếp ngay. | Trang trắng xóa sạch, giống nút trong Cài đặt. |
| 4 | **Bước 3 "Gieo việc đầu tiên":** một ô "Hôm nay bạn muốn làm gì?" và nút "Gieo". Một hạt rơi xuống đồi, rồi mở ra trang Hôm nay với việc đó. Có thể bỏ qua. | Chỉ có ở Trang trắng. Chỉ tiêu tập trung mặc định 2g, đổi trong Cài đặt. |
| 5 | **Hướng dẫn còn 4 bước:** ✓ Thêm việc · 🕘 Xếp giờ · ✔ Làm xong · 🌱 Tạo thói quen. Mỗi bước xong thì một bông hoa nở. "Thử hỏi Trợ lý" là dòng phụ, không tính vào tiến độ. | Không còn kẹt ở bước Trợ lý. |
| 6 | **Hướng dẫn nằm trong trang Hôm nay** dưới dạng một dải mảnh "Bắt đầu · 2/4 · Bước tiếp: Xếp giờ ›", cả desktop lẫn mobile. Bỏ bảng nổi ở góc. | Không còn chồng lên bong bóng Trợ lý. |
| 7 | **Mỗi lần chỉ một lời nhắc**, theo thứ tự: màn chào → hướng dẫn → (xong hướng dẫn hoặc sang ngày 2) thẻ cài app. Hộp nhập dữ liệu sau khi đăng nhập xử lý trước, hướng dẫn chờ đến sau đó. | |
| 8 | **Xong 4 bước:** một dòng "Xong rồi, giờ cứ ghi việc và làm thôi." kèm 4 bông hoa. Dải tự ẩn sau một ngày. | |
| 9 | **Tên gọi thống nhất:** "Bắt đầu", "Dữ liệu mẫu", "Cài Nhịp". Trên desktop, mở lại hướng dẫn từ Cài đặt › Hỗ trợ › Hướng dẫn bắt đầu. | Khớp với trang 10. |
| 10 | Màn trống của Hôm nay, Hộp việc và Lịch chỉ một dòng kèm một hành động ("Chưa có việc nào · + Thêm việc"). | Phần lớn đã làm ở các trang trước, giờ kiểm lại cho đồng bộ. |

## Trạng thái cần vẽ trong mockup

Trang mới: `chao-moi.html?buoc=1|2|3`. Phần hướng dẫn vẽ ngay trên trang Hôm nay. Vẽ ở desktop 1440 và mobile 390, vẽ thêm 5 cảnh cho bước 1.

- Màn chào bước 1, 2 và 3.
- Lúc gieo việc (hạt rơi, hoa nở).
- Hôm nay trang trắng, có dải Bắt đầu 0/4.
- Dải ở 2/4.
- Xong 4/4.
- Hộp "Nhập dữ liệu trên máy?" sau khi đăng nhập, dạng không chặn màn.
