# Đánh giá UI/UX Nhịp trước PWA

⚠️ DEGRADED: single-context (lượt đánh giá độc lập không khởi chạy được vì đã hết ba vị trí subagent).

## Kết luận

Hôm nay tạo được bản sắc riêng nhờ bầu trời, khu vườn và việc đang diễn ra. Tập trung cũng có điểm nhìn rõ nhờ vòng đếm ngược. Hộp việc, Lịch và Thống kê giữ được màu sắc của Nhịp nhưng cần làm rõ hành động kế tiếp. Chưa có dữ liệu người dùng để kết luận hiệu ứng hiện tại giúp giữ chân họ.

## Phạm vi khảo sát

Ảnh chụp bản beta công khai trước đợt bổ sung lịch lặp và xếp lại. Chrome ở 1366 × 864 và 390 × 844, dùng dữ liệu mẫu, phiên khách, giao diện buổi tối. Mỗi ảnh tổng hợp gồm chín trang. Kiểm tra thêm Hôm nay, Hộp việc, Lịch và Trợ lý ở chiều rộng 320 và 768 px. Đây là đánh giá giao diện web trong trình duyệt. Các thao tác trên thiết bị thật và độ mượt khi máy yếu vẫn cần được đo.

[Chín trang desktop](UX-beta-desktop.jpg) · [Chín trang mobile](UX-beta-mobile.jpg)

| Trang | Điều quan sát được | Ưu tiên cải thiện |
| --- | --- | --- |
| Hôm nay | Khu vườn cho biết tiến độ mà vẫn dành chỗ cho việc hiện tại. Trên điện thoại 390 px, một số hoa đại diện cho việc chỉ rộng 19 px. Ở 320 px có hoa rộng 16 px. | Cao. Mở rộng vùng chạm độc lập với kích thước hình hoa. Kiểm tra hai hoa liền kề có thể chọn chính xác. |
| Lịch | Desktop nhìn được tải việc trong cả tuần. Mobile mở đúng giờ hiện tại, nhưng khi có lịch phát sinh ngoài màn hình, người dùng phải tự tìm ô bị ảnh hưởng. | Cao. Đưa xung đột và hành động xếp lại lên cùng màn hình, cho xem giờ cũ, giờ mới và ngày trước khi duyệt. |
| Trợ lý | Với khách, cả hai nền tảng đều dẫn đến Google Login. Desktop dành phần lớn vùng nội dung cho nền trống quanh hộp đăng nhập. Mobile đặt thông tin về khả năng của Trợ lý khá xa tiêu đề. | Vừa. Dùng một ví dụ về đề xuất dời lịch để thể hiện giá trị trước bước đăng nhập. |
| Hộp việc | Desktop có khay “Hôm nay” bên phải. Mobile giữ danh sách dễ quét và nút thêm ở vị trí quen thuộc. Dãy bộ lọc nhãn trên mobile bị cắt ở cạnh phải. | Vừa. Làm rõ dãy nhãn có thể cuộn, giữ tên hoặc số lượng của bộ lọc đang chọn trong tầm nhìn. |
| Tập trung, Thống kê | Đồng hồ có điểm nhấn rõ ở cả hai kích thước. Biểu đồ Thống kê dễ nhìn thấy xu hướng nhưng ở desktop các nhãn nhỏ hơn nhiều so với khoảng trống giữa các cột. | Vừa. Ưu tiên khả năng đọc số liệu và khoảng ngày được chọn. |
| Mục tiêu, Thói quen, Nhật ký | Màu tiến độ và lựa chọn tâm trạng có ý nghĩa. Bản desktop đặt danh sách và chi tiết cạnh nhau; mobile dùng một cột, giảm tải khi đọc. | Thấp. Giữ cách tổ chức riêng theo màn hình; ưu tiên tính nhất quán của chọn, lưu và hoàn tác. |

## Chuyển động và khả năng thao tác

- Mobile dùng hiệu ứng mở bảng từ dưới, chuyển tab và nở hoa. Desktop dùng popover, chuyển lưới lịch và các lớp cảnh vườn. Hai bản đã thống nhất chủ đề, còn thời lượng và cách phản hồi được khai báo riêng ở nhiều tệp CSS.
- Với chế độ giảm chuyển động, sau 450 ms trên bốn trang được kiểm ở cả bốn kích thước, Chrome không ghi nhận CSS/Web Animations đang chạy có thời lượng trên 50 ms. Phép đo này không bao quát mọi vòng vẽ JavaScript, hiệu ứng vừa kích hoạt hoặc trải nghiệm của người dùng nhạy cảm với chuyển động.
- Cũng trên bốn trang đó, không phát hiện cuộn ngang toàn trang ở bốn chiều rộng. Kết quả này vẫn cho phép một thanh lọc hoặc dòng thời gian cuộn ngang trong vùng riêng.
- Bộ dò Impeccable ghi nhận 456 cảnh báo màu, 141 cỡ chữ, 138 bán kính bo và 19 đường cong nảy. Đây là vị trí cần rà. Một màu cảnh trời hoặc biểu tượng thương hiệu có thể hoàn toàn hợp lý dù nằm ngoài bảng màu khai báo.

## Tiêu chí cho lần thử trên điện thoại

1. Một người mới chọn đúng việc trong vườn bằng một tay ở lần chạm đầu.
2. Khi có việc trùng lịch, họ chỉ được đúng hai khoảng giờ bị trùng và biết lần dời này tác động đến buổi nào.
3. Sau khi duyệt, họ thấy kết quả và tìm được Hoàn tác trên cùng thiết bị.
4. Kiểm tra lại ba hành động trên với cỡ chữ lớn và tùy chọn giảm chuyển động của hệ điều hành.

Ưu tiên các phép thử trên trước khi đầu tư vào luồng cài đặt PWA. Kho mã đã có manifest và service worker; chúng cần một đợt kiểm riêng về cập nhật phiên bản, dùng ngoại tuyến và dữ liệu theo tài khoản.
