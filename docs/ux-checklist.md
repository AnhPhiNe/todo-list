# Tiêu chí UX cho mọi trang của Nhịp

Một trang chỉ được coi là xong khi đạt các mục dưới đây, ngoài việc giống bản thiết kế.

## Thao tác chung

- Làm được việc chính bằng bàn phím: `N` thêm mới, `Ctrl K` hỏi Nhịp, `Esc` đóng, mũi tên để chọn.
- Xóa hoặc dời đều có **Hoàn tác** trên thông báo, không dùng hộp xác nhận.
- Lưu ngay khi thao tác, không có nút "Lưu". Lỗi mới báo.
- Có trạng thái trống, đang tải và lỗi, mỗi cái một câu và một nút.
- Vùng bấm tối thiểu 44px. Viền focus nhìn rõ khi dùng bàn phím. Chữ tối thiểu 12px, tương phản đạt chuẩn.
- Mở cửa sổ và chuyển trang dưới khoảng 100ms. Tôn trọng cài đặt giảm chuyển động của máy.

## Tạo mới: bấm đúp, không bấm một lần

Giống Google Calendar, **bấm một lần không bao giờ tạo gì**, để không tạo nhầm việc khi chỉ định chọn.

- Lịch (Ngày, 7 ngày): **bấm đúp** vào chỗ trống để tạo việc, **kéo** trên chỗ trống để tạo việc đúng khoảng giờ kéo. Bấm một lần chỉ làm nổi dấu "+" ở khung giờ.
- Việc mới tạo ở Lịch hiện ô nhập tên ngay tại chỗ (Enter lưu, Esc hủy và không để lại gì).
- Bấm một lần vào khối việc có sẵn: chọn và mở chi tiết. Kéo: dời. Kéo mép dưới: đổi thời lượng.
- Tháng: bấm một lần chọn ngày, **bấm đúp** mở ngày đó ở chế độ Ngày.
- Thói quen: bấm vào ô để tick bù đã có nút rõ, không dùng bấm đúp.

## Bổ sung theo từng trang

| Trang | Việc thêm |
| --- | --- |
| Hộp việc | Tô sáng ngày giờ và nhãn Nhịp hiểu được khi gõ ("thứ 6 lúc 9h #công-việc") |
| Lịch | Bấm đúp tạo việc, kéo mép đổi thời lượng, kéo thả giữa các ngày |
| Hôm nay | Lần đầu dùng: danh sách 3 bước (thêm việc, xếp vào lịch, thử một phiên tập trung) |
| Tập trung | Nhớ phiên đang chạy khi tải lại trang; xong phiên hỏi gọn "Làm tiếp hay nghỉ" |
| Thói quen, Nhật ký | Nhắc nhẹ đúng giờ người dùng hay làm, không thông báo liên tục |

## Cách kiểm tra

Sau mỗi đợt trang, tự dùng khoảng 15 phút (hoặc nhờ 2–3 người) rồi ghi chỗ vấp. Đo số bước và số lần bấm để xong: thêm việc, xếp lịch, tick thói quen, bắt đầu tập trung.

## Cải tiến UX đã làm trong app (cập nhật theo từng đợt)

- **Hoàn tác nhiều bước ở mọi nơi:** `Ctrl+Z` (hoặc `z` ở Hộp việc) hoàn tác thay đổi gần nhất, kể cả khi thông báo đã tắt. Giữ 30 bước gần nhất.
- **Hộp việc, gõ nhanh:** gõ một câu tự nhiên ("nộp báo cáo thứ 6 lúc 9h 30p #công-việc !cao"), Nhịp tách ngày, giờ, thời lượng, nhãn, mức gấp và hiện ngay các thẻ "Nhịp hiểu là". Nhãn chưa có sẽ được tạo cùng việc.
- **Tên người không bị hiểu nhầm là ngày:** "Mua quà sinh nhật Mai" giữ nguyên tên; chỉ "mai" viết thường mới là ngày mai.
- **Hộp việc, xếp giờ không rời bàn phím:** `j/k` chọn việc, `t` đưa vào hôm nay, `s` để sau, `x` bỏ, `l` mở giờ gợi ý rồi bấm `1`–`4` để chọn giờ. Giờ đầu tiên luôn là khoảng trống vừa khít nhất.
- **Chỉ hiện chỗ trống vừa với việc đang chọn** trên dòng thời gian hôm nay; kéo việc từ danh sách thả vào chỗ trống cũng được.
- **Gợi ý gom việc ngắn** (từ 2 việc ≤ 15 phút) xếp một lần vào khoảng trống gần nhất.
- **Việc để lâu (7 ngày trở lên)** gom riêng và có nút "Để sau cả N" thay vì xóa.
- **Nhịp tự xếp có kiểm tra va chạm:** việc gấp, hạn hôm nay hoặc rất ngắn vào khoảng trống sớm nhất hôm nay; việc thường sang sáng mai, cách nhau 10 phút; việc để quá lâu vào "Để sau". Không bao giờ xếp hai việc trùng giờ, và hoàn tác được trong một bước.
- **Việc gấp luôn gợi ý giờ sớm nhất**, việc thường gợi ý khoảng trống vừa khít nhất (tránh gợi ý xếp việc gấp vào 21:00).
- **Từng việc:** vuốt thẻ hoặc dùng phím mũi tên (→ Hôm nay, ← Để sau, ↑ Lên lịch vào giờ gợi ý, ↓ Bỏ). Mỗi thẻ có một câu gợi ý tính từ khoảng trống thật; xong hết có tóm tắt đã xếp đi đâu.
- **Bảng:** kéo thả giữa Hộp việc, Hôm nay, Tuần này, Để sau và chèn đúng vị trí; cột Hôm nay hiện tải công việc so với thời gian còn lại trong ngày.
- **Quản lý nhãn:** đổi tên, đổi màu bằng một lần bấm, xóa nhãn (việc chuyển về Cá nhân, hoàn tác khôi phục đủ). Nhãn gốc không xóa được.
- **Lịch, tạo việc không bao giờ nhầm:** bấm một lần chỉ chọn, không tạo gì (đã thử bằng chuột thật). Bấm đúp bất kỳ chỗ trống nào (kể cả ô "Trống") hoặc kéo một khoảng để mở ô nhập tên ngay tại chỗ; `Enter` lưu, `Esc` hủy và không để lại khối thừa. Phím `N` tạo việc ở giờ trống kế tiếp.
- **Lịch, kéo thả một bước hoàn tác:** dời, đổi thời lượng, kéo việc từ khay vào lịch đều là một lần `Ctrl+Z`. Khi trùng giờ, thông báo nói rõ trùng với việc nào, và trong chi tiết có nút "Dời sang giờ trống".
- **Lịch, các khối trùng giờ xếp cạnh nhau** thay vì chồng lên nhau; `Delete` xóa việc đang chọn (có Hoàn tác).
- **Lịch tháng dùng dữ liệu thật:** hoa nở theo tỉ lệ việc đã đánh dấu xong, ngày chưa có việc là đất trống, không còn số ngẫu nhiên.
- **Gõ tiếng Việt an toàn:** Enter không lưu sớm khi đang chốt chữ bằng bộ gõ (ô gõ nhanh, ô tạo việc ở Lịch, tạo nhãn, Ctrl K).
- **Đồng hồ sống:** đường giờ, "Tiếp theo · còn N phút", khoảng trống và số đếm tự cập nhật mỗi 30 giây và khi mở lại tab.
- **Không bao giờ xếp trùng giờ khi gợi ý:** menu giờ, gom việc ngắn, Từng việc và Nhịp tự xếp đều chỉ đặt vào chỗ còn trống thật; việc quá hạn được xếp vào hôm nay trước.
- **Không việc nào biến mất:** việc đưa vào Hôm nay nhưng chưa có giờ hiện trong khay Lịch ("Hôm nay · chưa có giờ"). Việc đã qua giờ mà chưa xong hiện viền nét đứt (khác việc đã xong) và có nút "Dời sang hôm nay".
- **Thao tác nguy hiểm có lối thoát:** "Đặt lại mẫu" phải bấm hai lần và hoàn tác được; dữ liệu lưu bị hỏng được giữ bản sao dự phòng và báo cho người dùng; Backspace không còn xóa việc.
- **Bàn phím cho mọi khối:** khối việc trên Lịch Tab tới được và Enter mở chi tiết; bấm `?` xem toàn bộ phím tắt.
- **Hôm nay, trạng thái trống:** ngày chưa có việc hiện "Hôm nay chưa có việc nào · Gieo hạt đầu tiên" kèm nút "Thêm việc" (mở Hộp việc với con trỏ trong ô gõ nhanh); cầu vồng chỉ xuất hiện khi thật sự xong hết việc.
- **Hôm nay, chạm là xong:** bấm đám mây, bông hoa hoặc nút ✓ để xong việc; bấm bụi cây để tưới thói quen. Cả hai ghi thẳng vào kho chung nên Lịch, Hộp việc và thanh bên thấy ngay.
- **Hôm nay, xong hết việc là một khoảnh khắc:** tiêu đề đổi thành "Trọn vẹn rồi, bạn.", cánh hoa rơi từ bầu trời khi xong việc cuối, thẻ ghi "Hôm nay bạn đã làm trọn N việc" và nút đổi thành "Khép lại ngày" (mở Nhật ký). Tôn trọng cài đặt giảm chuyển động.
- **Mặt trời và mặt trăng không bị chữ che:** đường đi cao hơn ở hai đầu cung nên không chạm vùng tiêu đề lúc bình minh và hoàng hôn.
- **Hôm nay, một hình ảnh cho một ý:** mỗi việc là một bông hoa (nụ khi chưa xong, nở khi xong); mây không còn đại diện cho việc nữa mà chỉ là trang trí. Câu chữ đổi theo ("Còn 3 việc hôm nay. Xong một việc là một bông hoa nở trên đồi.").
- **Hôm nay, cảnh sống động nhưng không rối:** mây xa trôi chậm phía trước mặt trời và trăng, khinh khí cầu, cối xay gió, khói nhà, thuyền buồm, bướm quanh hoa. Thuyền, bướm, khinh khí cầu chỉ có ban ngày; mây ban đêm tối và mờ; mọi chuyển động tắt khi bật giảm chuyển động.
- **Mục tiêu, việc không mất dấu:** việc của mục tiêu đưa vào Hộp việc được gắn lại với việc thật; xong ở đâu (Hôm nay, Lịch, Mục tiêu) thì xong ở đó. Mỗi việc hiện nhãn khi nào ("Hộp việc", "Hôm nay 19:00", "T3 19:00"). Việc Nhịp đề xuất chưa nhận không tính vào tiến độ.
- **Mục tiêu, form SMART có gợi ý ngay:** nhắc đích nên có con số, tính số giờ đến hạn, cảnh báo hạn quá gần, giới hạn 1 đến 60 giờ mỗi tuần; phím `N` mở form, Enter lưu, Esc đóng, con trỏ trả về chỗ cũ khi đóng.
- **Mục tiêu, thêm chặng ngay tại chỗ** (không dùng hộp thoại của trình duyệt); xóa mục tiêu và mọi thao tác đều Hoàn tác được.
- **Thống kê, số thật chứ không bịa:** tập trung, việc xong và thói quen đều tính từ dữ liệu của bạn; 7 ngày là cột (đạt mục tiêu chuyển vàng, hôm nay vẽ sọc nét đứt kèm "còn X"), 30 ngày và 3 tháng là đường mượt (3 tháng gộp theo tuần, trung bình mỗi ngày).
- **Thống kê, không báo động giả:** nhãn so sánh (▲/▼) chỉ hiện khi chênh từ 5 phút trở lên; "Giờ vàng" và lời khuyên chỉ hiện khi có đủ dữ liệu; hôm nay chưa tập thì đường không lao xuống 0.
- **Thống kê, đọc theo cách nào cũng được:** nút "Xem dạng bảng" cho người không quen đọc biểu đồ; trạng thái trống có nút "Bắt đầu một phiên"; khoảng xem lưu trong địa chỉ (`?r=`) nên tải lại vẫn giữ.
- **Mục tiêu, form không giật con trỏ:** con trỏ chỉ vào ô Tên một lần khi mở; Esc không đóng khi đang gõ dấu tiếng Việt hoặc khi hộp thoại khác (Ctrl K) đang phủ lên; phím `N` không mở form khi đang có hộp thoại; `?new=1` được xóa sau khi mở.
- **Mục tiêu, nhập số giờ thoải mái:** ô "Khác" cho xóa hết rồi gõ lại, tự bôi đen khi vào; hạn chót giới hạn trong 10 năm để gõ nhầm năm không làm hỏng dữ liệu.
- **Mục tiêu, không nhân đôi, không lạc việc:** "Nhịp chia nhỏ giúp" chỉ đề xuất một lần; bỏ dấu xong việc có ngày thì về lại lịch; việc thật bị xóa thì việc của mục tiêu đưa lại được vào Hộp việc; nhãn "Quá hạn · 17/11" cho việc đã qua ngày; sửa hạn kéo mọi chặng về hạn mới, chặng "Về đích" đổi tên theo đích.
- **Tập trung, phiên không mất:** đồng hồ tính theo mốc kết thúc nên tải lại, đổi trang, tab nền đều đúng giờ; hết giờ hỏi gọn "Nghỉ hay làm tiếp" với nút chính được focus sẵn; Hoàn tác phiên vừa ghi bằng Ctrl+Z.
- **Tập trung, ít cần nghĩ:** nhớ mức thời lượng lần trước, chọn việc bằng mũi tên và Enter, ghi nhanh việc nảy ra giữa phiên vào Hộp việc, chế độ yên tĩnh ẩn mọi thứ thừa.
- **Nhật ký, không mất chữ:** nháp tự lưu trên máy qua tải lại, đổi trang và qua nửa đêm; chưa chọn cảm xúc mà lưu thì rung nhẹ ô cảm xúc chứ không xóa chữ; mỗi bước ghi đều Hoàn tác được; luôn thấy "Riêng tư trên máy".
- **Nhật ký, từ ý tưởng đến việc:** "Đặt vào 08:00 sáng mai" tạo việc ở giờ trống đầu tiên, không trùng giờ, không đặt hai lần.
- **Thói quen, tha thứ ngày nghỉ:** chuỗi ngày không đứt khi còn ngày nghỉ hợp lệ trong tuần; hôm nay chưa tick không làm đứt chuỗi; thói quen mới không bị báo hết ngày nghỉ; gợi ý "hay lỡ vào Thứ N" chỉ khi lỡ vượt số ngày nghỉ cho phép.
- **Thói quen, tick bù và hoàn tác:** bảng 12 tuần bấm được để tick bù, không tick ngày tương lai; mọi thao tác Hoàn tác được; "Đặt khối nhắc" lên Lịch không trùng giờ và không đặt hai lần.
- **Tập trung, hết giờ ở đâu cũng biết:** bộ theo dõi nằm ở khung chung nên đang ở trang khác hay tab nền, hết giờ vẫn ghi phiên, đổ chuông, báo; tiêu đề tab hiện đồng hồ đếm lùi ở mọi trang. Ctrl K "Bắt đầu phiên tập trung 25 phút" thật sự bắt đầu phiên.
- **Tập trung, ít gây phiền:** âm thanh nền tắt khi xong phiên; Esc đóng Ctrl K không làm thoát chế độ yên tĩnh.
- **Thói quen, an toàn khi bấm:** Ctrl+Z hoàn tác đúng lần tick vừa làm kể cả tick ở Hôm nay; phím N không mở form đè lên form đang sửa; xóa xong không còn con trỏ ở nút Xóa; câu "bắt đầu chuỗi mới" khi chuỗi đã đứt.
- **Thống kê, công bằng với thói quen mới:** tỉ lệ thói quen chỉ tính từ ngày làm đầu tiên, khớp trang Thói quen; trạng thái trống nói rõ "không có trong 7 ngày qua" thay vì "chưa từng có".
- **Nhật ký, không mất chữ khi hoàn tác:** giữ nháp cả với ngày đã qua; một nháp hỏng không làm mất các nháp khác.
- **Thói quen, khối nhắc gắn với thói quen:** đổi tên hoặc nhãn thì khối nhắc chưa làm trên Lịch đổi theo; xóa thói quen thì dọn luôn các khối chưa làm (một lần Hoàn tác trả đủ); đặt khối không còn trùng sau khi đổi tên.
- **Thống kê, việc xong tính đúng ngày làm xong:** mỗi việc ghi ngày xong tự động, nên việc xong từ Hộp việc hay từ Mục tiêu cũng được đếm.
- **Hai tab cùng mở:** tab kia tự nạp lại khi dữ liệu đổi, nháp Nhật ký đồng bộ, không còn ghi đè mất phiên hay việc vừa lưu.
- **Nhật ký, đêm khuya:** trước 4 giờ sáng vẫn là ngày hôm qua nên đang gõ qua nửa đêm không bị đổi trang; ngày đã lỡ bấm vào ô trống để viết bù; Esc thoát trang ngày cũ khi chưa có gì dở dang.
- **Thói quen, màn hình vừa:** từ 1280px trở xuống cột chi tiết gọn lại, từ 1100px xếp chồng, thanh lọc xuống dòng không đè chữ.
- **Cài đặt, đủ dùng thật:** chọn mục tiêu tập trung mỗi ngày; tải bản sao lưu về máy và nhập lại từ tệp (kiểm tra đúng định dạng, Hoàn tác được); "Xóa dữ liệu mẫu" để bắt đầu từ trang trắng.
- **Trợ lý Nhịp (giao diện & an toàn duyệt):** khung Trợ lý trượt ở mọi trang, hiển thị từng bước xử lý qua SSE, giữ nguyên câu hỏi đang dở khi chuyển sang toàn trang; checkbox nhóm ngày chỉ chọn sẵn các thao tác an toàn (để trống ô chọn với `move`, `after_due`, `breaks_rule`), nhãn cảnh báo sau hạn/trái điều đã nhớ tự cập nhật khi dữ liệu hoặc trí nhớ thay đổi.
- **Bảo vệ phím tắt, Hộp việc & Lịch:** `Esc` ưu tiên đóng hộp thoại con (`GoalForm`, popover) trước, bỏ qua sự kiện khi đang gõ bộ gõ tiếng Việt (`isComposing`); kéo tạo trên Lịch kẹp hết `24:00` không vượt schema; Hộp việc chặn nhấn đúp khi rời trang và báo gọn khi cả 3 ngày đã kín giờ.
- **Lịch trống có gợi ý:** "Bấm đúp vào một ô giờ để tạo việc đầu tiên"; thói quen trong tuần chỉ có một điểm dừng Tab, mũi tên trái phải đi giữa các ngày.
- **Màn hình chào lần đầu:** hiện một lần, giải thích Nhịp trong ba dòng, cho chọn "trang trắng" (mặc định) hoặc "dữ liệu mẫu", đặt mục tiêu tập trung 1, 2, 3 giờ, Enter là bắt đầu; ghi nhớ đã chào nên không hỏi lại. Bản dev `?reset=1` bỏ qua màn chào, thêm `&welcome=1` để xem.
