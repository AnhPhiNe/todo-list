# Nhịp · Kế hoạch hoàn thiện bản dùng thử

Mục tiêu là giúp người dùng ghi việc trước khi quên, biết nên làm gì tiếp theo và chủ động đổi kế hoạch khi ngày bị xáo trộn. Mọi luồng cốt lõi phải dùng được khi không bật Trợ lý.

## Quyết định sản phẩm · 13/12/2026

- Giữ Nhịp là ứng dụng quản lý việc và thời gian cá nhân. [Hôm nay](../reports/ben-ho-chieu/ngay/mobile.html) đã chốt hướng Bên hồ chiều, desktop A với đường kẻ mảnh, mobile C với kính mờ liền nền. Nụ hoa và hoa nở dùng chung cho mọi tên thói quen. [Các trạng thái trong ngày](../reports/ben-ho-chieu/ngay/index.html) là mẫu tham khảo tình huống. Giờ và cảnh đang mô phỏng.
- Thêm đúng một mục chính mới là **Dự án**. Dự án gom việc theo đầu việc cần bàn giao. Mục tiêu theo dõi kết quả hoặc cột mốc. Một việc có thể xuất hiện trong dự án, lịch và Hôm nay qua cùng một mã việc. Không sao chép bản ghi hay buộc người dùng tạo dự án.
- **Nhìn lại** thay cho mục Thống kê. Bảo toàn số liệu và đường dẫn hiện có khi triển khai. Cho người dùng chuyển từ xem kết quả sang xử lý việc còn dở và chọn ưu tiên tiếp theo. Nhật ký vẫn là không gian viết riêng tư.
- **Cùng tập trung** để sau beta, thử trong Tập trung nếu có nhu cầu. Không thêm mục cộng đồng, Flashcards hay kho học liệu. Ưu tiên xử lý tại thiết bị và khả năng hoạt động không cần AI.

## Trình tự triển khai

Điều chỉnh ngày 13/12: mockup đủ cả 3 giai đoạn rồi mới tích hợp, vì ý tưởng chức năng đã có sẵn. Hai lỗi dữ liệu sửa ngay, không chờ. Bộ quy chuẩn thiết kế chốt sớm sau Hôm nay và Hộp việc để các trang sau dùng lại.

0. **Sửa ngay, song song với mockup:** lỗi bộ nhớ khách từ chối ghi nhưng vẫn báo thành công, và lỗi hai giao diện chọn khác việc hiện tại ở phút chuyển tiếp. Hai lỗi không phụ thuộc giao diện mới.
1. **Chốt mô hình dữ liệu Dự án và Mục tiêu trước khi mockup Hộp việc.** Dự án là nhóm việc có đầu ra cụ thể. Mục tiêu là kết quả đo được, nuôi bởi dự án và thói quen. Các chặng hiện có trong Mục tiêu chuyển thành dự án gắn mục tiêu. Ghi cách chuyển dữ liệu cũ.
2. **Tạo bộ dữ liệu mẫu chung** gồm các tình huống của bước kiểm tra trạng thái: trống, ít, 50 việc, tên dài, quá hạn, trùng giờ, xong hết.
3. **Mockup cả 3 giai đoạn** theo thứ tự bảng dưới. Sau Hôm nay và Hộp việc, chốt bộ quy chuẩn tối thiểu: màu, chữ, nút, thẻ, ô nhập, bảng trượt, điều hướng desktop và mobile. Các trang sau dùng lại, không tự tạo thành phần mới. Mỗi trang mockup đối chiếu với code hiện tại ngay lúc làm để không lệch chức năng.
4. **Ghép prototype thống nhất và chốt**, rồi **tích hợp vào app thật** theo đợt kiểm thử riêng, giữ tương thích dữ liệu cũ và khả năng quay lại bản trước. Giai đoạn 1 tích hợp trước.
5. **Beta và thử bán gói** ngay sau đợt tích hợp đầu, không chờ hết các đợt.

Điều hướng: desktop gom Không gian, Cài đặt và Tài khoản vào menu ảnh đại diện. Mobile dùng thanh dưới Hôm nay, Hộp việc, nút Thêm, Lịch, Trợ lý; các trang khác vào qua Menu.

Hộp việc đợt đầu: thêm nhanh tiếng Việt, dán nhiều việc, chọn hàng loạt, lọc theo thời gian rảnh, làm ngay hoặc tập trung, dọn việc tồn đọng. Ghim và nhân bản nằm trong menu từng việc. Chế độ Bảng chỉ làm khi kiểm chứng có nhu cầu. Phần đọc câu tiếng Việt thống nhất với Agent: ngày, giờ, nhãn xử lý trên máy, câu phức tạp mới gửi Trợ lý.

### Thứ tự mockup và câu hỏi cần trả lời

| Trang | Trọng tâm cần thử |
|---|---|
| 01 Hôm nay | Đã chốt hướng. Kiểm tra lại khi nối dữ liệu, không mở vòng chọn phong cách mới. |
| 02 Hộp việc | Danh sách, Từng việc, Bảng. Dán nhiều dòng có xem trước, chọn nhiều, lọc theo thời gian rảnh, dọn từng việc, bắt đầu tập trung. Thử ghim, nhân bản và cảnh báo quá tải nếu không làm rối thao tác chính. |
| 03 Lịch | Từ việc chưa xếp giờ đến khung giờ trống, xử lý lịch chồng, lặp, dời và hoàn tác. |
| 04 Tập trung | Bắt đầu từ một việc, giữ phiên khi rời trang, kết thúc và chọn bước tiếp. |
| 05 Dự án | Gom việc, chia giai đoạn, theo dõi tiến độ và thời gian tập trung. Thử dự án độc lập và dự án gắn mục tiêu. |
| 06 Mục tiêu | Kết quả, cột mốc, bước tiếp theo. Không đếm trùng tiến độ giữa dự án và việc riêng. |
| 07 Thói quen | Tạo tùy ý, lịch lặp, đánh dấu, sửa nhầm và xem lại lịch sử. |
| 08 Nhìn lại | Ngày, tuần, tháng. Giữ biểu đồ hữu ích, đưa việc chưa xong sang lịch và chọn ưu tiên tuần tới. |
| 09 Nhật ký | Viết, sửa, tìm lại và giữ riêng tư. Không tự chép nội dung nhật ký vào tổng kết. |
| 10 Để sau và Đã xong | Tìm lại, mở lại, đưa về Hộp việc hoặc lên lịch. |
| 11 Không gian, Cài đặt và Tài khoản | Chuyển động, âm thanh, thông báo, sao lưu, đồng bộ và quyền riêng tư. |
| 12 Chào lần đầu | Từ trang trắng hoặc mẫu đến việc đầu tiên, không ép đăng nhập. |
| 13 Gói dịch vụ | Mô phỏng cách giải thích quyền lợi và lượt hiện hành. Không sửa giá, gói hay luồng Agent. |

### Cách duyệt từng trang

Đối chiếu chức năng thật trước. Chọn 2–3 tình huống thường gặp, chỉ ra bước thừa và thử cải tiến trong bản bấm được. So thời gian, số thao tác và khả năng tự sửa sai với bản hiện tại. Thử dữ liệu trống, dày, tên dài, lỗi và hoàn tác. Ghi lại quyết định giữ, bỏ hoặc để sau cùng những phụ thuộc kỹ thuật. Tính năng ít dùng chỉ hiện khi phù hợp.

### Các điều kiện kiểm tra xuyên suốt

## Phạm vi phối hợp

- Claude Opus phụ trách Agent. Đợt này giữ nguyên cả giao diện Trợ lý, tích hợp gọi Agent, hợp đồng dữ liệu, cấu hình, lượt và gói. Nếu phát hiện phụ thuộc, ghi lại điểm cần phối hợp rồi tiếp tục phần độc lập.
- Kiểm tra thay đổi đang có trước khi sửa từng khu vực. Giữ nguyên các chỉnh sửa chưa hoàn tất của phiên khác, đặc biệt ở Tập trung.
- Dùng [quy ước UX hiện có](ux-checklist.md) và [ghi chú cảnh Hôm nay](today-engine.md). Các nhận xét từ ảnh cũ là giả thuyết cần kiểm tra lại.

#### Đo hiện trạng và duyệt luồng

Đã sửa ngày 13/12: bộ nhớ từ chối ghi giờ hiện cảnh báo bền vững có Thử lại và Tải bản sao; mọi màn dùng chung quy tắc bắt đầu ≤ hiện tại < kết thúc (`isLiveAt`, `isPastAt` trong `src/lib/nextUp.ts`). [Báo cáo rà soát](../reports/today-review/bao-cao.md) ghi nhận hai vấn đề này. Bộ nhớ khách bị từ chối ghi nhưng ứng dụng vẫn báo thành công. Việc vừa kết thúc được phân loại khác nhau giữa hai giao diện. Kiểm tra lại trên phiên bản mới nhất và thêm kiểm thử hồi quy.

1. Dùng dữ liệu mẫu riêng, đặt cùng giờ trên hai thiết bị. Chụp các trạng thái chưa có việc, có 3 việc, có 30 việc, quá hạn, lịch chồng và phiên đang chạy. Kiểm tra riêng thời điểm một việc vừa kết thúc và việc khác bắt đầu.
2. Đo thời gian, số thao tác, lỗi và khả năng tự sửa cho 4 bài thử bên dưới. Ghi mốc hiện tại trước khi đặt mục tiêu cải thiện.
3. Thử luồng Hộp việc → Dự án → Lịch → Hôm nay → Tập trung → Nhìn lại. Thử lại không có dự án. Đảm bảo thao tác đơn giản vẫn nhanh khi không dùng tính năng nâng cao.

#### Ghi nhanh, tìm lại và sửa

- Dùng luồng thêm việc tiếng Việt sẵn có. Hiển thị phần đã hiểu như ngày, giờ, nhãn, cho sửa hoặc bỏ từng phần trước khi lưu. Phân biệt giờ dự định làm và hạn chót. Khi không chắc, giữ nguyên câu người dùng nhập.
- Từ Hôm nay, Hộp việc và Lịch luôn tìm thấy cách thêm việc. Giữ phím tắt trên máy tính và nút dễ chạm trên điện thoại. Tìm lại được cả việc đã xong. Sửa tại chỗ, không mất bộ lọc hay vị trí cuộn.
- Chỉ bổ sung phần còn thiếu sau khi kiểm thử. Tránh thêm đường nhập, kho dữ liệu hay màn quản lý song song.

#### Hôm nay và Lịch khi kế hoạch thay đổi

- Dùng chung quy tắc chọn việc hiện tại và tiếp theo giữa hai giao diện. Ưu tiên phiên đang chạy. Nếu nhiều việc trùng giờ, cho phép chọn. Nếu không có lịch, gợi ý từ Hộp việc và cho phép bỏ qua.
- Hôm nay có việc đang làm, tiếp theo và danh sách cả ngày dễ mở. Với việc quá giờ, cho làm ngay, dời hoặc trả về chưa xếp giờ. Không tự sửa hạn chót. Tận dụng gợi ý khoảng trống hiện có.
- Lịch có đường thay thế cho kéo thả. Báo trùng trước khi áp dụng, cho hoàn tác và phân biệt sửa một lần với cả chuỗi lặp. Thống nhất thứ đầu tuần, cách ghi ngày và thời lượng.

#### Từ một việc tới một phiên tập trung

- Mang đúng việc từ Hôm nay, Hộp việc, Lịch hoặc Mục tiêu vào phiên. Giữ tùy chọn thời lượng hiện hành. Khi hết giờ cho chọn hoàn thành, tiếp tục hoặc để sau. Không tự đánh dấu xong việc chỉ vì hết giờ.
- Giữ cùng thế giới Bên hồ chiều. Dựng bố cục Tập trung riêng để tránh vùng đen thừa trên mobile. Hộp việc và Lịch có nền yên tĩnh, ưu tiên độ đọc. Tải tranh khi cần, không chặn nhập liệu. Âm thanh tự chọn, có tắt chuyển động.
- Kiểm tra đổi tab, khóa màn hình, tải lại và mở hai tab. Không ghi trùng phiên. Khi quay lại phải thấy đúng việc và trạng thái.

#### Đồng bộ phần còn lại và kiểm tra phát hành

- Áp dụng quy ước đã thử cho Mục tiêu, Thói quen, Nhật ký, Thống kê, Để sau và chào lần đầu. Dọn cách gọi trùng, thống nhất trạng thái trống, lỗi và hành động chính. Giữ đường truy cập chức năng cũ.
- Kiểm tra chế độ khách, đăng nhập thử, sao lưu, đồng bộ chậm, ngoại tuyến rồi kết nối lại, lỗi nhắc việc. Không báo đã đồng bộ nếu chưa nhận xác nhận. Không phát hành khi còn lỗi mất hoặc nhân đôi dữ liệu.
- Kiểm tra bàn phím, vùng chạm tối thiểu 44 px, tương phản chữ thường 4,5:1, giảm chuyển động. Kiểm tra 320, 390, 768, 1440 px và ít nhất một điện thoại thật trước phát hành. Chạy kiểm thử, build, kiểm tra chạm và so hiệu năng với mốc ban đầu.

## Bốn bài thử để quyết định

| Tình huống | Kết quả mong đợi |
|---|---|
| Gõ “Mai 9h gửi báo cáo #công-việc”, sửa thành 10h rồi tìm lại | Đúng giờ, đúng nhãn, một bản ghi, không cần Trợ lý |
| 17:45 vừa hết một việc, có việc kế tiếp | Hai thiết bị hiển thị cùng trạng thái và cùng hành động |
| Chỉ còn 30 phút, dời một việc bị lỡ rồi hoàn tác | Nhận biết trùng lịch, khôi phục giờ cũ và giữ nguyên hạn chót |
| Chạy phiên, đổi tab, hết giờ nhưng việc chưa xong | Thời lượng đúng, ghi một phiên, công việc vẫn mở |

Mời thử trước 5 người có lịch hay thay đổi. Mục tiêu nội bộ ban đầu là ít nhất 4/5 tự làm được từng bài không cần chỉ dẫn. So cùng bài với công cụ họ quen dùng, luân phiên thứ tự thử. Đây là kiểm tra khả năng sử dụng, chưa đủ để kết luận có thị trường.

Sau đó thử 2 tuần với 20–30 người. Đếm số người tự quay lại ngày 7 để thêm, dời hoặc hoàn thành việc trên tổng số đã tạo việc thật ngày đầu. Ghi nhận lý do bỏ cuộc, số người muốn dùng thay app cũ và số người trả tiền thật nếu mở thử bán. Không thu nội dung việc hay nhật ký. Chỉ mở rộng khi biết người dùng quay lại vì điều gì.

## Để sau

Chưa xây học nhóm, mạng xã hội, Flashcards, thư viện tài liệu, hệ thống vật phẩm, phòng mới hay gói thuê bao mới. Cân nhắc Cùng tập trung riêng tư khi có nhu cầu lặp lại từ người dùng hiện tại.
