# Báo cáo tham khảo sản phẩm cho Nhịp

Ngày thực hiện: 23/11/2026. Người thực hiện: Claude, thao tác trong Chrome của chủ dự án (tài khoản do chủ dự án tự đăng nhập).

Mục đích: học cách các sản phẩm đi trước tổ chức giao diện và thao tác, để áp dụng cho Nhịp một cách có chọn lọc. Đây là tài liệu về **cách làm**, không phải để sao chép giao diện, biểu tượng, hình ảnh hay chữ của họ.

---

## 1. Phạm vi và giới hạn (đọc trước)

| Sản phẩm | Đã xem / đã thử | Không làm được |
|---|---|---|
| Notion Calendar | Ngày, Tuần, Tháng; chọn sự kiện; tạo sự kiện thử bằng bấm đúp ô trống | Kéo thả để dời hoặc đổi độ dài (công cụ kéo không được ứng dụng nhận) |
| Google Calendar | Khung ngày, tháng, menu "+" | Lịch trống nên không thấy khối việc; chưa mở biểu mẫu tạo sự kiện |
| Todoist | Thêm việc có ngày giờ bằng ngôn ngữ tự nhiên, dòng việc, danh sách thiết lập, hộp quảng cáo gói Pro | Tài khoản mới, chưa có dự án hay dữ liệu |
| Linear | Danh sách việc, trang chi tiết, trang Dự án trống, tạo việc, chọn mức ưu tiên | Chưa thử đổi trạng thái, phím tắt khác, Dự án có tiến độ |
| Sunsama | Trang lập kế hoạch ngày | Chưa chạy "Plan my day" (sẽ gọi AI), chưa thấy bảng kéo thả |
| Pomofocus | Màn hình đếm giờ, hộp cài đặt | Phiên đếm đang chạy: trang đứng khi thử, nên không xem được |

Chưa xem: giao diện điện thoại, Things 3 / Apple Journal / Day One / Forest (chỉ có bản Mac hoặc iPhone), các trang có nhiều dữ liệu thật, bản trả phí.

Khoảng 90 giây quan sát mỗi màn hình, không phải đánh giá toàn diện từng sản phẩm. Các nhận xét về "vì sao họ làm vậy" là suy đoán của người xem, không phải thông tin từ nhà phát triển.

### Mục thử đã tạo trong tài khoản của chủ dự án (chưa xóa)

1. **Notion Calendar** (nối Gmail `ficony1011`, có thể thấy cả trong Google Calendar): sự kiện `[TEST] Nhip thu lich`, 21/12/2026 15:00 đến 15:30, nhắc trước 30 phút.
2. **Todoist, Inbox:** việc `[TEST] Submit report`, hạn 21/12 09:00. Có bấm vào ô tròn để thử hoàn thành, chưa xác nhận đã xong hay chưa.
3. **Linear:** việc `ANH-5 [TEST] Nhip thu tao viec`, mức ưu tiên Medium.

### Tác dụng phụ ngoài ý muốn

- Todoist: một hộp quảng cáo gói Pro bật ra do phím gõ chưa vào ô nhập. Chỉ đóng lại, không dùng thử, không thanh toán. Mục "Xem video chào mừng" trong danh sách thiết lập bị đánh dấu xong.
- Pomofocus: có bấm một lần vào ô "Short Break" trong cài đặt, không đổi giá trị.
- Tab Pomofocus có thể đang bị kẹt và cần đóng tay.

---

## 2. Mẫu thiết kế học được

### A. Thêm việc nhanh bằng ngôn ngữ tự nhiên (Todoist)
- Gõ "Dec 21 9am" ngay trong tên việc. Phần ngày giờ được **tô nổi tại chỗ** và hiện thêm một chip "21 Dec 09:00 ×" bên dưới, bấm × là bỏ.
- Khi lưu, ngày giờ được tách khỏi tên. Dòng việc chỉ còn ô tròn, tên, và một dòng nhỏ chứa ngày và biểu tượng nhắc.
- Dòng "+ Add task" luôn nằm ngay dưới danh sách.
- **Áp dụng cho Nhịp:** Hộp việc đã có gợi ý "nộp báo cáo thứ 6 lúc 9h #công-việc". Việc cần làm là tô nổi phần được nhận ra, có chip bỏ được, và xử lý tiếng Việt (thứ 6, mai, tuần sau, 9h, 9g30).

### B. Tạo sự kiện trực tiếp trên lịch (Notion Calendar)
- Bấm đúp ô trống: ngay lập tức có khối nháp 30 phút. Bảng bên phải hiện biểu mẫu (tên, giờ, ngày, lặp, người tham gia, địa điểm, mô tả, màu, nhắc). Khối trên lịch **cập nhật ngay khi gõ**.
- Giá trị mặc định đầy đủ (30 phút, nhắc trước 30 phút, màu của lịch) nên người dùng chỉ cần gõ tên rồi Enter.
- Sự kiện ngắn hiển thị thành một thanh một dòng "tên + giờ".
- **Áp dụng cho Nhịp (Lịch):** bấm đúp để tạo nhanh, chi tiết nằm ở bảng bên phải.

### C. Chi tiết nằm ở bảng bên, không nằm trong khối (Notion Calendar, Linear)
- Chọn một sự kiện: khối **đậm màu, chữ trắng** và bảng bên phải mở ra với đầy đủ thông tin.
- Linear: trang một việc có nội dung bên trái, cột thuộc tính (trạng thái, mức ưu tiên, người nhận, nhãn, dự án) bên phải.
- **Áp dụng cho Nhịp:** khối trên Lịch chỉ có màu, tên, giờ. Mục tiêu và Thói quen đã có bố cục hai cột, giữ nguyên.

### D. Chỗ chọn nhanh có phím tắt hiển thị (Linear)
- Mức ưu tiên là một ô chọn có ô tìm, mỗi dòng có biểu tượng và **phím số ở bên phải** (0, 1, 2, 3, 4). Phím chữ để mở ô chọn (P).
- Nút "Save as draft" chỉ xuất hiện sau khi có nội dung. Công tắc "Create more" cho tạo liên tiếp.
- **Áp dụng cho Nhịp:** chọn nhãn, giờ mỗi tuần, hạn chót bằng các lựa chọn có sẵn kèm phím tắt. Form tạo mục tiêu đã có nhóm nút chọn nhanh, có thể thêm phím tắt.

### E. Thông báo nhỏ có hành động (Linear)
- Sau khi tạo: thẻ nhỏ góc dưới phải "Issue created · ANH-5 · View issue".
- **Áp dụng cho Nhịp:** Nhịp đã có thông báo với "Hoàn tác". Thêm liên kết "Xem" khi tạo mục tiêu hay việc.

### F. Trang trống chỉ một nút (Linear)
- Trang Dự án trống: một biểu tượng, một câu mô tả, **một nút** kèm gợi ý phím tắt (N rồi P).
- **Áp dụng cho Nhịp:** mọi trang trống đều theo mẫu này: một câu mời gọi, một nút.

### G. Danh sách thiết lập ban đầu có tiến độ (Todoist, Notion Calendar)
- Todoist: thanh "Set up Todoist 2/4" trong thanh bên và một bảng gạch từng bước. Notion Calendar: danh sách "Chào mừng" ở cột phải.
- **Áp dụng cho Nhịp:** danh sách "Bắt đầu với Nhịp": tạo mục tiêu đầu tiên, thêm một thói quen, xếp một việc lên Lịch, viết nhật ký đầu tiên.

### H. Giao diện rất yên (Notion Calendar, Linear)
- Nhãn giờ xám nhạt, đường kẻ mảnh, một màu nhấn. Ngày đã qua ở chế độ Tháng mờ đi, hôm nay là chấm đỏ.
- Linear: các dòng có cột thẳng hàng (vòng trạng thái, mã, tên, ngày).
- **Áp dụng cho Nhịp:** ít thẻ nổi, ít chữ nhỏ, một cột thông tin thẳng hàng. Nhịp đã có nền cảnh riêng (bầu trời, đồi) làm điểm nhấn, các trang con nên **yên hơn** để cảnh nền nổi bật.

### I. Màn hình tập trung một việc (Pomofocus, Sunsama)
- Pomofocus: con số rất lớn, một nút, danh sách việc bên dưới. Hộp cài đặt gom theo nhóm (Timer, Task), công tắc rõ ràng.
- Sunsama: một câu hỏi lớn, một ô viết rộng, một nút. Cột phải là các thẻ nhỏ, mỗi thẻ một dòng trạng thái và một nút.
- **Áp dụng cho Nhịp:** Tập trung (đồng hồ lớn, bỏ bớt cột phụ) và Nhật ký (một câu hỏi mỗi lần).

### J. Quảng cáo gói trả phí (Todoist)
- Hộp "Try Pro for free" hiện khi chạm tới tính năng trả phí: nhóm theo chu kỳ thanh toán (yearly $5/tháng, ghi tiết kiệm $24), "7 ngày miễn phí, hủy bất kỳ lúc nào", cột phải liệt kê lợi ích.
- Đây chỉ là thông tin quan sát một lần, không phải nghiên cứu giá. Chưa có kết luận gì về giá phù hợp cho Nhịp.

---

## 3. Áp dụng theo từng trang của Nhịp

| Trang | Nên làm | Nên tránh | Ưu tiên |
|---|---|---|---|
| **Hôm nay** | Giữ cảnh vườn làm điểm nhận diện. Danh sách "Bắt đầu với Nhịp" cho người mới | Thêm nhiều thẻ lên cảnh | Trung bình |
| **Hộp việc** | Tô nổi ngày giờ tiếng Việt khi gõ, chip bỏ được. Dòng "+ thêm" ngay trong danh sách. Dòng việc chỉ còn ô tròn, tên, một dòng meta | Nhồi nhãn, thời lượng, hạn vào cùng một dòng | **Cao** |
| **Lịch** | Bấm đúp ô trống để tạo nhanh. Khối chỉ có màu, tên, giờ (sự kiện ngắn một dòng). Chọn khối thì đậm màu và chi tiết ở bảng phải. Ngày đã qua mờ đi ở Tháng | Chip, huy hiệu, nút trong khối | **Cao** |
| **Mục tiêu** | Hàng thẳng hàng kiểu Linear: vòng tiến độ, tên, %, hạn. Hai cột: nội dung, thuộc tính. Một nút ở trang trống | Thanh bước ngang lặp lại danh sách chặng | **Cao** |
| **Thói quen** | Giữ bản đồ nhiệt và nhóm theo buổi. Chip và chọn nhanh có phím tắt | Màu một tông cho mọi nhãn | Thấp |
| **Tập trung** | Đồng hồ lớn, một nút. Cài đặt gom nhóm, công tắc rõ. Âm thanh và ghi nhanh thu gọn | Cột phụ chiếm chỗ làm trang loãng | **Cao** |
| **Thống kê** | Một câu số lớn, một biểu đồ, một thanh chia màu, một dải giờ (bản tạp chí đã duyệt) | Quá nhiều thẻ KPI nổi | Trung bình |
| **Nhật ký** | Một câu hỏi mỗi lần, một ô viết, một nút. Phụ trợ thành thẻ nhỏ ở cột bên | Chữ nghiêng mờ, nhiều ô cùng lúc | Trung bình |

### Mẫu dùng chung toàn app
1. Thêm nhanh bằng tiếng Việt, tô nổi phần được hiểu.
2. Chọn nhanh có phím tắt hiển thị (nhãn, giờ, hạn).
3. Thông báo nhỏ có "Hoàn tác" và "Xem".
4. Trang trống: một câu, một nút.
5. Danh sách thiết lập ban đầu có tiến độ.
6. Chi tiết ở bảng bên, khối trên lưới chỉ có thông tin tối thiểu.

---

## 4. Điểm có thể làm tốt hơn họ (để kinh doanh)

Các điểm dưới đây là giả thuyết cần kiểm chứng với người dùng, chưa có số liệu thị trường.

1. **Một vòng khép kín:** mục tiêu, thói quen, lịch, tập trung, nhật ký nối với nhau trong một nơi. Các ứng dụng đã xem đều chỉ làm tốt một mảnh (lịch, việc, đếm giờ, kế hoạch ngày).
2. **Tiếng Việt từ đầu:** nhận ngày giờ tiếng Việt, câu chữ tiếng Việt tự nhiên.
3. **Nhịp tự xếp lịch:** đề xuất khung giờ dựa trên việc, thói quen và giờ tập trung tốt nhất của chính người dùng (dữ liệu đã có ở trang Thống kê).
4. **Riêng tư:** nhật ký lưu trên máy, ghi rõ không gửi cho AI.
5. **Cảnh nền riêng:** bầu trời và vườn đổi theo giờ, có tính cảm xúc mà các sản phẩm trên không có.

### Rủi ro cần nhớ
- Không sao chép bố cục, biểu tượng, hình ảnh, chữ hay tên tính năng của họ. Dùng ý tưởng chung, thiết kế lại theo bản sắc của Nhịp.
- Chưa nghiên cứu đối thủ trực tiếp ở Việt Nam, giá bán, hay nhu cầu thật. Cần làm riêng nếu xác định kinh doanh.
- Giữ lại các phím tắt và hành vi mà người dùng quen, nhưng đừng sao chép tên lệnh.

---

## 5. Lộ trình áp dụng đề xuất

**Đợt 1 (cao, ít rủi ro):** Mục tiêu (hàng thẳng hàng, bỏ thanh bước), Tập trung (đồng hồ lớn, cột phụ thu gọn), Lịch (khối tối giản).
**Đợt 2:** Hộp việc (tô nổi ngày giờ tiếng Việt), thông báo có "Xem", trang trống một nút.
**Đợt 3:** Nhật ký một câu một lần, Thống kê bản tạp chí, danh sách "Bắt đầu với Nhịp".
**Sau đó:** kiểm tra trên điện thoại, kiểm tra với người dùng thật, nghiên cứu thị trường.

## 6. Việc cần chủ dự án quyết định
1. Dọn ba mục thử (mục 1) hay giữ.
2. Đóng tay tab Pomofocus nếu còn kẹt, cùng ba tab cũ (Linear, Sunsama, Pomofocus) từ lần trước nếu còn mở.
3. Chọn đợt bắt đầu làm.
