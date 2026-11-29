# Rà soát nhánh `ux/mobile` (29/11/2026)

Phạm vi: commit `f3d93dc` cùng toàn bộ phần chưa commit (khoảng 70 file sửa và hơn 60 file mới). Phần chưa commit gồm tách mobile ra `src/mobile/`, Supabase auth và cloud sync, ngân sách beta, Google Calendar, lặp việc, Xếp lại và Góp ý.

Có 3 nhóm rà soát chạy song song: (A) bảo mật, Supabase và backend; (B) logic tính năng frontend; (C) giao diện mobile, chấm theo tiêu chí của impeccable. Những lỗi đánh dấu ✔ đã được kiểm lại trực tiếp trong code.

## Kiểm tra tự động

| Mục | Kết quả |
|---|---|
| `tsc -b` | sạch |
| `vitest` | 305/305 đạt (37 file) |
| `npm run build` | đạt, nhưng gói JS nặng 1,07 MB (gzip 319 KB), cần tách chunk |
| `pytest` (trong `.venv`) | 166/166 đạt |
| `ruff check` | sạch |
| `ruff format --check` | 2 file chưa định dạng: `app/tools.py`, `tests/test_series.py` |

## Phải sửa trước khi gộp hoặc mở beta

1. ✔ **Hủy lượt làm cạn ngân sách beta của tất cả mọi người.**
   - Vị trí: `agent/app/main.py:315,335`, `budget.py:20`, migration `beta_ai_budget.sql:123`.
   - Khi lượt bị hủy, hết giờ hoặc lỗi, server ghi `used_micros = NULL`. SQL khi đó tính trọn mức dự trù (khoảng 0,8 USD), trong khi lượt dùng thử lại được hoàn.
   - Chỉ cần 1–2 lần ngắt kết nối là chạm trần 1 USD/ngày. Khoảng 6–7 lần là hết trần tổng 5 USD.
2. ✔ **Mức dự trù gần bằng trần ngày.** Hai người hỏi cùng lúc thì người thứ hai nhận lỗi 429. Nếu giá đầu vào cao hơn một chút, mọi lượt đều trả 503.
   - Cách sửa: dự trù theo từng bước gọi model, ghi chi phí thực theo số bước đã chạy, và kiểm `reserve` không vượt trần ngay trong `validate_deployment`.
3. **Xung đột đồng bộ chỉ cho bỏ bản trên máy.**
   - Vị trí: `cloudSync.ts:104`, `SyncActions.tsx:26`.
   - Chọn "Giữ bản trên máy" thì mỗi lần sửa sau đó lại rơi vào xung đột, và thay đổi không bao giờ lên cloud.
   - Cần thêm nút "Dùng bản trên máy". Về lâu dài nên gộp dữ liệu theo id.
4. ✔ **Tiêu đề dài hơn 300 ký tự làm mất toàn bộ dữ liệu khi tải lại trang.**
   - Vị trí: `types.ts:9`.
   - Schema của chuỗi lặp giới hạn `max(300)`, còn schema của việc thì không. Khi parse lỗi, toàn bộ AppData bị thay bằng dữ liệu rỗng.
5. **`moveSeriesFrom` tạo buổi trùng lặp mãi.**
   - Vị trí: `repeat.ts:70-86`.
   - Kịch bản: dời buổi T5 sang T3 trong khi chuỗi đã có T3. Hoặc dời lùi trong chuỗi hằng ngày.
6. ✔ **Hai tab cùng tài khoản đè dữ liệu của nhau.**
   - Vị trí: `store.ts:346`.
   - Listener `storage` bỏ qua tài khoản đã đăng nhập, và so khóa với `STORAGE_KEY` thay vì `workspaceKey(...)`.
7. **Google Calendar chỉ dùng được khoảng 1 giờ, và khi lỗi thì chặn luôn tính năng "Xếp lại".**
   - Vị trí: `googleCalendar.ts:255`, `ReplanDialog.tsx:16-20`.
   - Nguyên nhân: code dùng `provider_token`, mà Supabase không cấp lại token này.
   - Cách sửa: khi Google lỗi, vẫn cho xếp lại kèm cảnh báo.
8. **Mobile:**
   - Phím Back của Android không đóng bảng đáy (`BottomSheet.tsx`).
   - Xoay ngang điện thoại lớn (rộng hơn 900px) bị chuyển sang giao diện desktop, đồng thời mất state (`useMedia.ts:4`).
   - Hoa trong vườn quá nhỏ để chạm (`MobileToday.tsx:310`).
   - Bàn phím ảo che ô nhập trong bảng đáy.

## Nên sửa sớm

- **Backend:**
  - Kiểm IP thật sau proxy của nền tảng deploy, vì giới hạn theo IP có thể đang thành giới hạn chung.
  - Client chỉ cần bỏ header `X-Nhip-Device` là vượt được chặn theo thiết bị.
  - Trần góp ý 100/ngày đang dùng chung cho mọi người.
  - `vercel.json` thiếu CSP và X-Frame-Options.
  - Cân nhắc đặt `flowType: 'pkce'`.
- **Kết nối Google bằng `signInWithOAuth` có thể đổi sang tài khoản khác.** Nên dùng `linkIdentity`.
- **Chuỗi lặp:**
  - "Dừng lặp" chỉ dừng một mảnh của chuỗi đã tách.
  - Undo làm mất các buổi vừa sinh.
  - Xem lịch tháng sinh và lưu hàng trăm task.
  - Tạo lặp với các thứ đã chọn không chứa ngày của việc thì buổi đầu bị lệch.
- **Đề xuất Trợ lý báo "dữ liệu đã đổi" oan** khi `refreshRepeats` sinh thêm buổi.
- **Mobile:**
  - `MobileFocus` tự kết thúc phiên, chép lại logic của `useFocusWatcher` nên sẽ lệch dần.
  - Effect bầu trời ghi CSS var sau mỗi lần render.
  - Thanh tab thiếu `aria-current`, các nút phân đoạn thiếu `aria-pressed`.
  - Còn CSS mobile chết trong `khung.css`, `lich.css`, `stats.css`, `today.css` và `assistant.css`.
- **Lệch DESIGN.md:**
  - `src/mobile` có khoảng 540 `style={{}}` inline và khoảng 470 màu viết cứng.
  - Chữ phụ dùng độ mờ 0.5, trong khi quy định là từ 0.72 trở lên.
  - Nhiều vùng chạm nhỏ hơn 44px.
  - `user-select:none` chặn chép nội dung.
  - Thiếu `overscroll-behavior`.
- **Kiến trúc:**
  - `MobileSettingsSheet`, toast và `fmtShort` đang chép lại từ desktop.
  - Nút "Tải sao lưu" xuất hiện hai lần trong cùng một sheet.
  - Nên lazy-load riêng cây mobile và cây desktop.
- **Tài liệu:**
  - HANDOFF cần ghi rõ rằng cloud sync đẩy toàn bộ dữ liệu, kể cả Nhật ký, lên Supabase và không mã hóa đầu-cuối.
  - `supabase/.temp/` chưa được gitignore.
  - Cần quyết định có commit `.agents/` hay không.

## Đã kiểm, thấy ổn

- RLS và quyền grant đúng. Hàm `SECURITY DEFINER` đã đặt `search_path=''`.
- Không có khóa service-role trong biến `VITE_`.
- JWT được xác thực qua `/auth/v1/user`. CORS chỉ cho danh sách origin cấu hình sẵn.
- Telemetry không ghi nội dung người dùng. Thread được dọn khi hủy hoặc khi hết hạn.
- Không có lỗi lệch ngày theo UTC+7. Hoàn tác vẫn gói cả lô trong một bước. Migration dữ liệu cũ an toàn. Bẫy focus của dialog đúng.
