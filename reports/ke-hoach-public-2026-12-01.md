# Kế hoạch cuối trước public beta, 01/12/2026

Kế hoạch được tổng hợp từ bốn nguồn:
- Đánh giá UX bằng cách dùng thử (`reports/ux-audit-2026-12-01/`).
- Lượt rà bảo mật và hạ tầng sáng nay.
- Ba lượt nghiên cứu app khác do subagent làm.
- Bàn giao `docs/HANDOFF.md`.

**Độ tin cậy của phần nghiên cứu:** chủ yếu dựa trên đoạn trích kết quả tìm kiếm và blog của đối thủ hoặc trang tổng hợp. Không có trích dẫn trực tiếp từ App Store hay Reddit. Giá cả và số liệu cần kiểm lại trên trang chính thức trước khi đưa vào quảng bá.

## 1. Định vị: Nhịp thắng ở đâu

| Các app khác làm chưa tốt | Nhịp làm khác | Đã có? |
|---|---|---|
| Nhắc việc và lặp việc bị thu phí (Todoist, Any.do) hoặc chạy không ổn định (MS To Do) | Nhắc đẩy miễn phí, đã chạy thật trên Android | Có (sáng nay) |
| Bản miễn phí giới hạn số dự án/danh sách (Todoist 5, TickTick 9); lịch bị thu phí | Không giới hạn việc, lịch miễn phí; chỉ Trợ lý tính lượt | Có |
| AI tự xếp lại lịch, phá lịch cố định, khó kiểm soát (Motion, Reclaim) | **Trợ lý đề xuất, người dùng duyệt**, Ctrl+Z hoàn tác cả lô | Có |
| Thuê bao đắt, khó hủy, tăng giá (Todoist +40% từ 12/2025, Motion $29+/tháng) | Gói lượt trả một lần, không hết hạn, giá VND | Có |
| Không thấy bằng chứng hiểu câu tiếng Việt kiểu "mai 3h chiều", "thứ 6 tuần sau" | Thêm nhanh bằng tiếng Việt | **Có nhưng còn sai** (mục 3, gói P3) |
| Mặc định sai cho người Việt (tuần bắt đầu Chủ nhật, nhắc quá sát) | Thứ 2 đầu tuần, giờ Việt Nam | Có |
| Mỗi app một mảnh: việc, lịch, thói quen, tập trung | Một nơi, có khu vườn làm động lực | Có |

**Câu định vị đề xuất:** "Nhịp: lịch và việc bằng tiếng Việt, AI hỏi trước khi làm, nhắc việc miễn phí, không thuê bao."

**Rủi ro từ các app khác:**
- Người dùng mỏi tay nếu Trợ lý đề xuất quá nhiều mục phải duyệt.
- Bảng đếm lượt làm ngại dùng thử. Đã có: không tính lượt khi lỗi trước lúc gọi model; duyệt đề xuất không tốn lượt.
- Đề xuất cũ khi lịch đã đổi. Đã có: chặn áp đề xuất trên dữ liệu đã đổi.
- Khách mua gói giận khi hoàn tiền không rõ ràng. **`REFUND_NOTE` đang trống.**

## 2. Tiêu chí "đủ để public"

Chỉ public khi đạt hết các mục sau:

1. Sửa được mọi trường của việc (tên, ngày, giờ, thời lượng, hạn chót, nhãn, độ gấp) từ mọi nơi trên desktop và mobile.
2. Lịch mobile:
   - dời việc bằng giữ rồi kéo, đổi thời lượng được;
   - vuốt đổi ngày, lùi và tới tháng;
   - việc trùng giờ không chồng lên nhau.
3. Không việc nào "biến mất": việc Để sau và việc đã xong có chỗ xem lại; tìm kiếm không phân biệt dấu.
4. Thêm nhanh hiểu đúng bộ câu thử ở gói P3, có test.
5. Bảo mật và vận hành đạt mục 4.
6. Thử trên **iPhone (đã thêm vào Màn hình chính) và Android thật**:
   - đăng nhập, đồng bộ hai máy;
   - nhận thông báo đẩy;
   - nhập mã nạp lượt;
   - một lượt Trợ lý thật.
7. Kiểm tra tự động: `tsc`, `vitest`, `pytest`, `ruff`, build, và code review mức high trước mỗi lần gộp.

## 3. Các gói triển khai

Mỗi gói làm trên một nhánh hoặc worktree riêng. Các gói trong cùng đợt **không sửa chung file**. Model và effort chọn theo rủi ro: Opus·high cho tiền và bảo mật, Sonnet·high cho dữ liệu, Sonnet·medium hoặc low cho giao diện. Phiên chính rà diff, chạy kiểm tra, gộp và thử lại.

### Đợt 0: dọn trước (phiên chính, vài phút)

| Việc | Ai làm |
|---|---|
| Gộp `fix/nhac-thoi-quen-doi-gio`, `fix/moi-nhap-du-lieu-khach`; commit `.gitignore` và hai báo cáo | Phiên chính |
| README: sửa câu "Dữ liệu chỉ lưu trên trình duyệt" (đúng: đăng nhập thì đồng bộ lên Supabase, kể cả Nhật ký) và kết quả eval v14 | Phiên chính |
| HANDOFF: cập nhật trạng thái | Phiên chính |

### Đợt A: chạy song song (6 gói)

| Gói | Nội dung | File chính | Model·effort |
|---|---|---|---|
| **P1 Trình sửa việc** | Thành phần sửa việc dùng chung (bảng nổi desktop, bảng trượt mobile), có Hoàn tác. Gắn vào: hộp chi tiết Lịch desktop, Hộp việc desktop, bảng thao tác Hộp việc mobile. Dùng trường có sẵn, không đổi dữ liệu | `components/TaskEditor.tsx` (mới), `pages/lich/Popover.tsx`, `pages/LichPage.tsx` (chỉ phần mở hộp), `pages/InboxPage.tsx`, `mobile/MobileInbox.tsx` | Sonnet·high |
| **P3 Thêm nhanh tiếng Việt** | Sửa "thứ 6 tuần sau", "từ 17h30 đến 19h30" (ra thời lượng), "ngày 15/12", bỏ cụm đã hiểu khỏi tên; nhận "mỗi ngày/mỗi thứ 2" thành lịch lặp; thêm khoảng 40 ca test. Chưa đổi giao diện | `lib/quickadd.ts`, `lib/quickadd.test.ts` | Sonnet·high |
| **P4 Để sau, Đã xong, tìm kiếm mobile** | Trang mới "Để sau & Đã xong" (xem lại, đưa về Hộp việc, mở lại việc đã xong); tìm không phân biệt dấu ở mobile, ra cả việc đã xong | `mobile/MobileLater.tsx` (mới), `mobile/MobileShell.tsx`, `lib/routeChunks.ts`, `mobile/MobileRoutes.tsx` | Sonnet·medium |
| **P5 Chống lạm dụng lượt thử** | Lưu dấu đã băm (Google `sub`) khi xóa tài khoản, không cấp lại lượt thử hay lượt tặng góp ý cho cùng người; có test SQL | `supabase/migrations/` (mới), `supabase/tests/`, `agent/app/supabase_auth.py` nếu cần | **Opus·high** |
| **P6 Tương thích dữ liệu** | Schema giữ trường lạ thay vì xóa (`z.looseObject` hoặc tương đương) để máy dùng bản cũ không xóa trường mới khi đồng bộ; có test. **Bắt buộc trước mọi trường mới** (nhắc riêng, ghi chú, việc con) | `store/types.ts`, `lib/cloudSync.test.ts` | Sonnet·high |
| **P0 Máy chủ Trợ lý** | Tắt `/docs`, `/openapi.json`; `/health` chỉ trả trạng thái gọn (giữ `ok`, `auth`) | `agent/app/main.py`, test | Sonnet·low |

### Đợt B: sau khi P1 đã gộp (2 gói, song song)

| Gói | Nội dung | File chính | Model·effort |
|---|---|---|---|
| **P2 Lịch mobile** | Gắn trình sửa việc; giữ rồi kéo để dời (bước 15 phút, có Hoàn tác); kéo mép đổi thời lượng; vuốt đổi ngày; lùi/tới tháng và tuần; chia làn ở 3 ngày; khối việc focus được; tạo lịch chọn giờ và thời lượng tự do | `mobile/MobileCalendar.tsx` (có thể tách file con), `mobile/mobile.css` | Sonnet·high |
| **P7 Lịch desktop** | Tay nắm đổi thời lượng lớn hơn, luôn thấy khi chọn; menu chuột phải (sửa, nhân bản, xong, bỏ giờ, xóa); ô tháng hiện 2–3 tên việc, kéo việc giữa các ngày | `pages/LichPage.tsx`, `pages/lich/EventBlock.tsx`, `pages/lich/MonthView.tsx`, `pages/lich.css` | Sonnet·medium |

### Đợt C: kiểm và chốt (phiên chính)

1. Code review mức high cho từng nhánh, sửa hết rồi gộp `--no-ff`.
2. Chạy `impeccable critique` và `adapt` cho Lịch, Hộp việc mobile. Không dùng chế độ `live`.
3. Thử trên thiết bị thật theo tiêu chí 6.
4. Chủ dự án push, Vercel triển khai, deploy Space nếu P0 hoặc P5 đổi backend.

### Sau public (theo góp ý thật)

| Việc | Ghi chú |
|---|---|
| Nhắc riêng từng việc (bật, tắt, báo trước bao lâu), thêm "Đúng giờ" và "1 giờ" | Cần P6 đã chạy trên máy người dùng trước. Sonnet·high |
| Ghi chú và việc con | Cần P6. Sonnet·high |
| Xem trước kết quả thêm nhanh dạng thẻ khi gõ (như Fantastical) | Sau P3 |
| Thanh toán VietQR/MoMo ngay trong trang Gói | Hiện bán mã qua Threads; cân nhắc khi có người mua |
| Đồng bộ Google Calendar hai chiều, nhập bằng giọng nói, âm lịch | Chỉ khi nhiều người hỏi |
| Giảm mỏi tay khi duyệt Trợ lý | Xem số liệu telemetry tỉ lệ duyệt trước |

## 4. Bảo mật và vận hành trước public

| Việc | Ai | Trạng thái |
|---|---|---|
| RLS 12/12 bảng, thử đọc/sửa chéo | Đã kiểm | Đạt |
| Quét khóa: git, web, Space | Đã kiểm | Không lộ |
| Giới hạn theo IP qua proxy HF | Đã kiểm bằng log thật | Đạt |
| Thông báo đẩy | Đã thử trên Android | Đạt; iPhone chưa thử |
| Tắt `/docs`, rút gọn `/health` | P0 | Chưa |
| Chống lạm dụng lượt thử | P5 | Chưa |
| Bỏ `localhost` khỏi Redirect URLs Supabase | Chủ dự án | Chưa kiểm |
| Giới hạn chi tiêu dự án OpenAI | Chủ dự án | Chưa kiểm |
| Cất khóa VAPID rồi xóa `vapid.local.txt` | Chủ dự án | Chưa |
| Viết `REFUND_NOTE` (chính sách hoàn tiền gói lượt) | Chủ dự án | Trống |
| Bật xác thực hai lớp: GitHub, Vercel, Supabase, HF, Google, OpenAI | Chủ dự án | Chưa kiểm |
| Content-Security-Policy | Sau public, thử kỹ | Chưa |

## 5. Cần chủ dự án quyết định

1. **Giờ gõ trong thêm nhanh** ("họp 15h mai") là giờ hẹn (lên lịch) hay giờ hạn chót? Đề xuất: **giờ hẹn**, vì đa số câu nói thường mang nghĩa này; hạn chót dùng từ "hạn" hoặc "trước". Quyết định này ảnh hưởng P3.
2. **Lịch tháng:** giữ khu vườn làm mặc định và thêm tên việc nhỏ (đề xuất), hay có nút chuyển giữa "Vườn" và "Danh sách"?
3. **Chính sách hoàn tiền** cho `REFUND_NOTE`.
4. Thời điểm public: sau đợt C, hoặc mời 10–20 người thử kín trước.

## 6. Ước lượng

- Đợt A: 6 gói song song.
- Đợt B: 2 gói.
- Đợt C: rà, gộp và thử thiết bị.

Mỗi gói thường xong trong một lượt subagent, cộng một vòng sửa sau review. Phần tốn thời gian nhất là P2 (cử chỉ chạm cần thử trên máy thật) và lượt thử trên thiết bị.

## Nguồn chính (chất lượng: trung bình–thấp, kiểm lại trước khi trích)

- Todoist: [gói và giá](https://www.todoist.com/help/articles/todoist-plans-pricing), [tăng giá 2025](https://www.todoist.com/help/articles/todoist-pro-pricing-update-in-2025-bxBvHZuJZ), [ngày giờ bằng lời](https://todoist.com/help/articles/205325931)
- Google Calendar: [kéo thả mobile (2017)](https://9to5google.com/2017/07/19/google-calendar-android-quick-time-edit-gesture/), [các mặc định khó chịu (2026)](https://www.androidauthority.com/fixed-four-biggest-google-calendar-annoyances-how-3708184/)
- Apple Calendar: [lỗi tìm kiếm iOS 26](https://www.macrumors.com/2025/09/24/ios-26-breaks-calendar-search-for-some-users/)
- MS To Do: [nhắc lặp không chạy](https://techcommunity.microsoft.com/t5/microsoft-to-do/to-do-task-reminders-not-always-working/td-p/2082879)
- Any.do: [đánh giá Capterra](https://www.capterra.com/p/173614/Any-do/reviews/)
- Motion: [review (blog đối thủ Morgen)](https://www.morgen.so/blog-posts/motion-review), [Trustpilot](https://au.trustpilot.com/review/www.usemotion.com)
- TickTick: [kéo việc vào lịch (2018)](https://blog.ticktick.com/2018/08/10/arrangetasks4ios/)
- Thanh toán Việt Nam: [Tuổi Trẻ, Gen Z không tiền mặt](https://tuoitre.vn/gen-z-dan-dat-thanh-toan-khong-tien-mat-20260605075811876.htm)
