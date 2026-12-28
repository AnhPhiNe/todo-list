# Rà bảo mật trước khi phát hành (28/12/2026)

Phần được rà: 98 commit từ `origin/main` (066fee8b) tới `main` (e298cc9b), và cơ sở dữ liệu đang chạy thật. Chỉ rà, không sửa mã. Không tấn công thử trang thật, Space thật hay Supabase thật, không gọi AI, không đọc dữ liệu người dùng.

## Kết luận

**Phát hành được. Không có lỗi nào bắt buộc phải sửa trước.**

| Mức | Số mục |
|---|---|
| Phải sửa trước khi phát hành | 0 |
| Nên sửa | 3 |
| Để sau | 3 |

Nên sửa mục 1 trước khi đưa APK mới lên, vì công tắc "Ẩn tên việc khi máy khóa" là tính năng mới của đợt này mà có trường hợp chưa làm đúng lời hứa. Mục 2 và 3 không do đợt này gây ra.

Trong phạm vi đã kiểm, không thấy cách nào để người này đọc hay sửa lịch của người khác, và không thấy khóa bí mật thật nào trong lịch sử git.

## Nên sửa

### 1. Bật "Ẩn tên việc khi máy khóa" mà tên việc vẫn có thể hiện trên màn hình khóa

- **Ở đâu:** `android/app/src/main/java/vn/io/nhip/app/ThongBao.java:151` và `:209`.
- **Chuyện gì xảy ra:** nếu nhắc tới lúc máy đã khóa thì Nhịp ẩn đúng. Nếu nhắc tới lúc **đang dùng máy** rồi sau đó máy mới khóa, thông báo cũ vẫn nằm lại. Android chỉ che nó khi chính điện thoại đang đặt "ẩn nội dung nhạy cảm". Điện thoại đặt "hiện toàn bộ nội dung" thì người cầm máy đọc được tên việc và việc kế tiếp, dù công tắc trong Nhịp đang bật.
- **Trường hợp nhỏ cùng lỗi:** màn hình vừa tắt mà máy chưa kịp khóa. Lúc đó Nhịp coi như máy đang mở, nên màn nhắc kín có thể hiện tên việc.
- **Tái hiện:**
  1. Trong Cài đặt của điện thoại, cho màn hình khóa hiện toàn bộ nội dung thông báo.
  2. Trong Nhịp, bật "Ẩn tên việc khi máy khóa".
  3. Chờ một việc nhắc trong lúc đang mở máy, không chạm vào thông báo, rồi khóa máy và bật sáng màn hình.
- **Cách sửa đề xuất:** khi công tắc bật, đổi `VISIBILITY_PRIVATE` thành `VISIBILITY_SECRET` ở dòng 209. Đổi lại, thông báo đó sẽ biến mất khỏi màn hình khóa thay vì hiện câu chung chung. Với trường hợp màn vừa tắt, coi "màn hình đang tắt" như "máy đang khóa" (`PowerManager.isInteractive()`). Cần thử lại trên máy Samsung.
- **Bằng chứng:** suy từ mã, đối chiếu với mã nguồn Android 14 (`NotificationLockscreenUserManagerImpl.needsRedaction`). **Chưa chạy trên điện thoại.**

### 2. Bản sao lưu ngày 24/12 vẫn nằm trong cơ sở dữ liệu thật

- **Ở đâu:** schema `backup_20261224` trên Supabase, 15 bảng, có `profiles`, `user_states` (dữ liệu đồng bộ của người dùng) và `feedback`.
- **Chuyện gì xảy ra:** người đã có dữ liệu lúc sao lưu mà nay xóa tài khoản thì bản sao vẫn còn. Trong khi đó app viết "Khi bạn xóa tài khoản, Nhịp chỉ giữ mã băm một chiều" (`src/components/AccountPrivacy.tsx:19`). Hàm xóa tài khoản không đụng tới schema này.
- **Người lạ có đọc được không:** Advisor cho thấy cả 15 bảng đều bật khóa theo dòng và không có luật nào cho đọc, nên tài khoản thường không đọc được. Đây là chuyện giữ lời hứa riêng tư, không phải lỗ hổng đang mở.
- **Cách sửa đề xuất:** khi chắc bản đang chạy ổn, chủ dự án xóa schema này. Xóa rồi không lấy lại được, nên cần quyết định riêng. Về sau, đặt hạn xóa cho mỗi bản sao lưu.
- **Bằng chứng:** Advisor xác nhận các bảng đang tồn tại. Tôi không mở bảng, nên không biết có bao nhiêu dòng. Phần hàm xóa là suy từ mã.

### 3. Thư viện phụ `orjson` của Trợ lý có 4 lỗ hổng đã công bố, chưa có bản vá

- **Ở đâu:** `agent/pyproject.toml` không ghim thư viện phụ. `orjson` đi theo `langsmith` và `langgraph-sdk`. Bản mới nhất, 3.13.0, vẫn dính: [PYSEC-2026-4403](https://osv.dev/PYSEC-2026-4403), [4404](https://osv.dev/PYSEC-2026-4404), [4405](https://osv.dev/PYSEC-2026-4405), [4406](https://osv.dev/PYSEC-2026-4406).
- **Chuyện gì có thể xảy ra:** hai lỗi (4404, 4406) làm hỏng bộ nhớ khi ghi một số dữ liệu soạn khéo. Nặng nhất là Trợ lý sập hoặc bị chạy mã lạ. Nhịp dùng `orjson` khi gửi nhật ký lượt hỏi sang LangSmith, trong đó có chữ người dùng gõ. Hai lỗi còn lại (4403, 4405) nằm ở phần đọc dữ liệu, mà Nhịp không dùng `orjson` để đọc yêu cầu của người dùng.
- **Mức thật với Nhịp:** thấp hơn điểm công bố. Dữ liệu gửi lên bị kiểm theo khuôn cố định, không thấy đường nào gửi thẳng kiểu danh sách gây lỗi. Không loại trừ được hoàn toàn, vì dữ liệu do AI soạn cũng được ghi vào nhật ký.
- **Đã chạy:** ghi thử 6.000 độ dài chữ khác nhau qua đúng hàm của LangSmith, không lần nào hỏng. Phép thử nhỏ này không chứng minh là an toàn.
- **Cách sửa đề xuất:**
  - Cách chắc nhất: tắt `LANGSMITH_TRACING` trên Space cho tới khi `orjson` có bản vá. Đổi lại, tạm mất nhật ký để tìm lỗi.
  - Theo dõi rồi ghim bản đã vá khi có. Hạ xuống bản cũ không giải quyết hết: `langgraph-sdk` cần từ 3.11.5, vẫn dính lỗi 4406.
  - Ghim toàn bộ thư viện phụ để biết chính xác Space đang chạy gì.
- **Chưa biết:** Space thật đang cài bản `orjson` nào và có đang bật LangSmith không. Số 3.13.0 lấy từ môi trường trên máy này.

## Để sau

4. **Vẫn bịa được giờ học của 3 ngày gần nhất trên bảng xếp hạng** (đã biết từ 24/12). Đã chạy: gửi 6 phiên bịa, mỗi phiên 10 giờ, máy chủ nhận cả 6. Phiên cũ hơn 3 ngày bị từ chối, và quản trị cấm được người gian lận.
5. **App khác trên cùng điện thoại mở được link riêng của Nhịp** (`Viec.java:22`, suy từ mã). Chú thích trong mã nói app khác không mở được, nhưng `MainActivity` mở cho bên ngoài nên vẫn gọi đích danh được. Nhiều nhất là mở một trang hoặc tự bắt đầu một phiên tập trung. Không đọc, xóa hay đăng nhập gì được. Trang web thì không gọi được link này.
6. **Supabase chưa bật kiểm mật khẩu đã lộ** (Advisor). App chỉ đăng nhập bằng Google nên hiện không ảnh hưởng. Chủ dự án nên xem Authentication, mục Providers, và tắt đăng nhập bằng Email nếu đang bật, vì Nhịp không dùng.

## Đã kiểm và thấy ổn

**Đã chạy trên máy, dữ liệu giả**
- **Cơ sở dữ liệu:** dựng Postgres giả (PGlite) với đủ 31 migration, cả 18 tệp thử SQL đều qua.
- **Dò mã phòng 6 số:** thử 200 mã, 190 lần bị chặn. Sau đó nhập đúng mã cũng không được báo. Hàm cũ từng có lỗi đã bị khóa.
- **Phòng công khai:** dữ liệu trả về không có tên thật, ảnh, email hay mã tài khoản. Người ngoài phòng không nghe được tin của phòng, không ai gửi tin giả vào được. Người bị mời ra không vào lại được, người thường không mời chủ phòng ra được.
- **Đọc thẳng bảng:** một tài khoản lạ chỉ đọc được đúng hồ sơ của mình.
- **Quyền quản trị xếp hạng:** tài khoản thường gọi thì bị từ chối.
- **Trợ lý:** 1.092 test qua, gồm đăng nhập, lượt, trần tiền và duyệt thẻ. Ca nặng nhất tôi dựng cho tính năng né giờ thẻ cũ mất 0,13 giây.
- **Web:** 175 test qua, gồm link mở app, duyệt đề xuất và phòng học.
- **Tham số thử:** bản dựng phát hành không còn chữ `phongthu`, `xephang`, và không kèm tệp nguồn (`.map`).

**Đọc từ bản thật**
- 31 migration trên bản thật khớp đủ tên với 31 tệp trong repo.
- Khách chưa đăng nhập chỉ gọi được một hàm nâng quyền là gửi góp ý, đúng như thiết kế.

**Suy từ mã**
- **Trợ lý v42:** mọi thay đổi lịch vẫn phải qua thẻ duyệt. Chữ cài trong tên việc không thể tự sửa lịch. Danh tính lấy từ phiên đăng nhập, duyệt thẻ kiểm đúng chủ, các đường gọi chat, duyệt và xóa tài khoản đều cần đăng nhập ở bản thật.
- **Màn nhắc kín màn hình:** nút mở app phải mở khóa trước. Khi máy đã khóa và bật ẩn, màn này chỉ hiện "Bạn có một việc lúc này". App khác không gọi thẳng màn này được.
- **Android khác:** mọi `PendingIntent` đều khóa nội dung và gọi đích danh. Sao lưu tự động đã tắt. Đổi tài khoản thì việc bấm ngoài app không lẫn sang tài khoản khác.
- **Web:** không thấy chỗ nào đưa chữ người dùng vào trang dưới dạng mã. `?reset=1`, `?d=`, `?t=` chỉ có tác dụng ở bản chạy thử. Đăng nhập Google vẫn dùng PKCE. `vercel.json` cho CSP chỉ đúng địa chỉ của Nhịp.
- **Các mục đã sửa ngày 24/12** còn nguyên trên `main`.

## Báo động giả đã loại

- **Gitleaks 8.30.1** (748 commit, 5 cảnh báo): đều là tên ô nhớ của trình duyệt trong các tệp mẫu giao diện cũ, không phải khóa. Quét thư mục hiện tại: 0.
- **Semgrep 1.190.0** (5 chỗ khác nhau): hai tệp trong `scripts/` gọi máy của chính mình, biểu tượng vịt là hình cố định, dòng ghi nhật ký ở `CapNhat.java:130` không phải thông tin nhạy cảm, và `NhacKin.java:255` chỉ ẩn nút khi chuyển cảnh.
- **OSV-Scanner 2.8.1:** `package-lock.json` (302 gói) và 8 thư viện Android trực tiếp: 0. Python: chỉ có `orjson` ở mục 3.
- **Advisor, 43 bảng "bật RLS mà không có luật":** cố ý, các bảng này chỉ máy chủ được đọc.
- **Advisor, 45 hàm người đăng nhập gọi được:** là các hàm app cần. Các hàm phòng học và xếp hạng mà tôi thử đều kiểm người gọi.
- **`/security-review`:** không có lỗ hổng mức cao hay trung bình trong phần thay đổi. Tôi tự đọc, không giao phiên phụ.

## Chưa kiểm được

- Chạy app trên điện thoại thật, gồm mục 1.
- Cấu hình bản thật: Supabase Auth, biến môi trường của Space, thư viện Space đang cài.
- Nội dung hàm trên bản thật: chỉ so tên migration, không so từng dòng.
- Thư viện Android kéo theo gián tiếp: dự án không có tệp khóa phiên bản, nên chỉ quét được 8 thư viện khai trực tiếp.
- Model thật có bị chữ cài trong tên việc dẫn dắt trả lời sai không, vì không gọi AI.
- Bộ test web đầy đủ: chỉ chạy 19 tệp liên quan bảo mật.
- Tôi đọc kỹ phần Android, máy chủ Trợ lý, bốn migration mới nhất và các điểm vào của web. Phần vẽ cảnh 3D, hình ảnh và CSS chỉ quét bằng công cụ và tìm các lệnh nguy hiểm.
