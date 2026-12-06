# A6 — Chuẩn bị Supabase trước đợt đăng Threads

Project `nhip` (`veupiwccwwfwyyemwyio`). Báo cáo viết ngày 06/12/2026. Mọi số liệu dưới đây lấy bằng thao tác **chỉ đọc** (`list_migrations`, `list_tables`, `get_advisors`, `execute_sql` chỉ có `SELECT`). Chưa áp migration nào và chưa ghi gì lên remote. Mọi bước bên dưới do chủ dự án tự làm.

## 1. Hiện trạng (đọc lúc 10:05, 06/12)

| Hạng mục | Giá trị |
|---|---|
| Migration đã áp (6) | `20261127040830 nhip_auth_sync_quota`, `20261127182401 beta_ai_budget`, `20261130045329 beta_ai_step_reserve`, `20261130045347 account_security`, `20261130045423 push_reminders`, `20261130045524 ai_credit_keys` |
| Migration chưa áp | `20261201090000_trial_identity_claims.sql` (chưa có bảng `trial_identity_claims`, chưa có hàm `trial_identity_*`) và `20261206090000_guest_feedback.sql` (mới, gói A1), `20261206120000_beta_ai_server_fault_refund.sql` (mới: hoàn lượt khi lỗi phía máy chủ, chỉ đổi một điều kiện trong `settle_beta_ai_turn`; áp sau cùng, trước hay sau deploy backend đều được) |
| `beta_ai_switch` | `enabled = true`, `daily_cap_micros = 2 000 000` (2 USD), `total_cap_micros = 20 000 000` (20 USD), `new_trial_accounts_per_day = 60`, `paid_daily_cap_micros = 10 000 000` (10 USD) |
| Đã chi cả đợt | 1,10 USD trên 45 lượt (28/11–05/12), không có lượt trả phí. Hôm nay: 0 USD |
| Chi phí mỗi lượt | Trung bình ~0,024 USD. Phần lớn lượt dưới 0,02 USD, nhưng lượt nặng nhất tốn 0,32 USD (03/12: 3 lượt hết 0,66 USD) |
| Người dùng | 3 tài khoản, 0 tài khoản ẩn danh (`is_anonymous`), bảng `feedback` đang trống |
| Vault | Chỉ có `send_reminders_url`, `cron_secret`. **Chưa có** `trial_identity_salt` và `feedback_guest_salt`: hai migration sẽ tự sinh |
| Postgres / tiện ích | 17.12; `pgcrypto`, `supabase_vault`, `pg_cron`, `pg_net` đã cài; 2 job cron |
| Quyền góp ý | `anon` **không** gọi được `submit_beta_feedback` và không INSERT được `feedback` → khách chưa đăng nhập hiện không gửi được góp ý (lỗi A1) |

**Advisors bảo mật (hiện tại):**
- `rls_enabled_no_policy` (INFO) cho 8 bảng nội bộ. Đây là chủ ý: các bảng này chỉ được ghi qua hàm.
- `authenticated_security_definer_function_executable` (WARN) cho `my_credit_keys`, `redeem_credit_key`, `replace_push_reminders`, `submit_beta_feedback`. Đây cũng là chủ ý: các hàm tự kiểm `auth.uid()` và tự giới hạn tần suất.
- `auth_leaked_password_protection` (WARN). Không ảnh hưởng vì app chỉ đăng nhập bằng Google. Có thể bật cho chắc.
- Sau khi áp `guest_feedback`, sẽ có thêm cảnh báo **anon có thể gọi hàm SECURITY DEFINER `submit_guest_feedback`**. Cảnh báo này đúng như thiết kế (xem mục 3).

## 2. Migration cần áp, theo thứ tự

1. **`supabase/migrations/20261201090000_trial_identity_claims.sql`**: chống xóa tài khoản rồi đăng nhập lại để nhận lại 5 lượt thử, 3 lượt tặng góp ý và suất tài khoản mới trong ngày. Không cần đổi backend. Chi tiết ở `docs/DEPLOY.md`, mục *Chống nhận lại lượt thử khi xóa tài khoản*.
2. **`supabase/migrations/20261206090000_guest_feedback.sql`** (gói A1): mở **một** đường ghi cho khách là RPC `submit_guest_feedback`.
   - Thêm cột `feedback.guest` và bảng sổ đếm `feedback_guest_log`. Bảng chỉ lưu băm HMAC của IP và mã thiết bị, rồi tự dọn sau 2 ngày.
   - Tự sinh secret `feedback_guest_salt` trong Vault.
   - Không phụ thuộc trực tiếp vào migration 1, nhưng vẫn nên áp sau migration 1 cho đúng thứ tự tên tệp.

Chỉ **sau khi** áp xong migration 2 mới deploy bản client của nhánh này. Nếu deploy client trước, khách sẽ thấy lỗi "Chưa gửi được lúc này". Lỗi này không gây hại nhưng làm mất góp ý.

## 3. Thiết kế an toàn của góp ý khách (A1)

- Không mở lại INSERT trực tiếp trên `feedback` và không cho `anon` hay `authenticated` đọc hàng nào. Hàm chỉ trả về một mã ngắn: `ok`, `invalid`, `slow_down`, `busy` hoặc `signed_in`.
- Chỉ `anon` có quyền EXECUTE. Tài khoản đăng nhập, kể cả phiên ẩn danh của Supabase Auth, vẫn đi qua `submit_beta_feedback` với giới hạn theo user. Nếu JWT có `sub`, hàm trả `signed_in`.
- Kiểm dữ liệu ở máy chủ:
  - nội dung 3–1500 ký tự, tối đa 2 liên kết;
  - liên hệ không quá 160 ký tự;
  - trang bắt đầu bằng `/` và không quá 120 ký tự;
  - thiết bị là `desktop` hoặc `mobile`.
- Chặn spam:
  - theo IP băm: 1 lượt/phút và 3 lượt/ngày;
  - theo mã thiết bị băm: 1 lượt/phút và 3 lượt/ngày;
  - **trần cứng cho toàn bộ khách**: 10 lượt mỗi 10 phút và 100 lượt mỗi ngày.
- Trần chung 300 góp ý/ngày của `submit_beta_feedback` tính cả hàng của khách. Vì khách bị chặn ở 100, tài khoản đăng nhập luôn còn ít nhất 200 chỗ.
- Hai hàm dùng chung một advisory lock nên các bộ đếm không bị đua.
- Vì sao không dùng "lượt thử ẩn danh sẵn có": app không có đăng nhập ẩn danh (0 user `is_anonymous`). Lượt thử AI hiện cần tài khoản Google, và migration 1 còn chặn phiên ẩn danh khỏi `submit_beta_feedback`. Bật Anonymous Sign-in chỉ để góp ý sẽ mở thêm một đường tạo user hàng loạt, rủi ro cao hơn một RPC chỉ ghi có trần cứng.
- Giới hạn chưa chặn được:
  - Lớp IP dựa vào header `cf-connecting-ip`, nếu không có thì dùng phần tử đầu của `x-forwarded-for`. **Chưa kiểm được trên remote** header nào thật sự tới Postgres. Nếu chỉ có `x-forwarded-for` và client tự đặt được giá trị đầu, kẻ phá có thể vượt lớp IP.
  - Dù vậy, trần cứng vẫn giới hạn thiệt hại tối đa ở 100 hàng × 1500 ký tự mỗi ngày. Khách có thể bị chặn góp ý trong ngày đó, còn tài khoản đăng nhập thì không bị ảnh hưởng.
  - Muốn đổi các con số này phải viết migration mới (`create or replace function`).

## 4. Kiểm trước khi áp

1. **Sao lưu.** Vào Dashboard → Database → Backups và xác nhận có bản sao lưu gần nhất. Nếu gói hiện tại không có sao lưu tự động, hãy dump schema và dữ liệu trước: `supabase db dump --linked -f backup-truoc-threads.sql` và thêm `--data-only` cho phần dữ liệu.
2. **Đối chiếu lịch sử migration.** Chạy `select version, name from supabase_migrations.schema_migrations order by version;` (chỉ đọc). Phải thấy đúng 6 dòng như bảng ở mục 1.
3. **Không dùng `supabase db push` khi chưa sửa lịch sử.** Phiên bản trên remote (`20261130045329`, …) khác tên tệp trong repo (`20261129100000_…`, …). CLI sẽ coi 4 tệp đã áp là chưa áp và chạy lại chúng. Nếu muốn dùng CLI, trước hết phải `supabase migration repair --status applied <version_theo_tên_tệp>` cho từng tệp đã áp, rồi chạy `supabase db push --dry-run` để xác nhận chỉ còn 2 tệp mới.
4. **Nếu có thể, chạy thử trên DB kiểm thử trước** (Supabase branch hoặc `supabase start` ở máy):
   - áp đủ 8 migration;
   - chạy `supabase/tests/trial_identity_claims.sql`, `guest_feedback.sql`, `beta_ai_budget.sql`, `ai_credit_keys.sql`, `workspace_rls.sql`, `push_reminders.sql`.
   - Tệp `guest_feedback.sql` mới viết và **chưa chạy được** vì máy không có Postgres hay Docker. Đây là bước cần làm nhất.
5. Áp vào giờ vắng người dùng. Migration 1 backfill dấu danh tính và khóa `profiles` trong thời gian ngắn. Với 3 tài khoản, việc này gần như tức thì.

## 5. Các bước áp (chủ dự án tự làm)

**Cách A: Dashboard → SQL Editor.** Đơn giản nhất. Mỗi tệp đã có `begin; … commit;` riêng.
1. Mở `supabase/migrations/20261201090000_trial_identity_claims.sql`, dán toàn bộ vào SQL Editor và chạy. Lỗi ở bất cứ đâu thì cả tệp tự hủy.
2. Kiểm tra:
   ```sql
   select count(*) from vault.decrypted_secrets where name = 'trial_identity_salt';           -- 1
   select to_regclass('public.trial_identity_claims'), to_regclass('public.beta_ai_trial_slots_daily'); -- không null
   ```
3. Dán và chạy `supabase/migrations/20261206090000_guest_feedback.sql`.
4. Kiểm tra:
   ```sql
   select count(*) from vault.decrypted_secrets where name = 'feedback_guest_salt';           -- 1
   select has_function_privilege('anon', 'public.submit_guest_feedback(text,smallint,text,text,text,text,text)', 'execute'),          -- true
          has_function_privilege('authenticated', 'public.submit_guest_feedback(text,smallint,text,text,text,text,text)', 'execute'), -- false
          has_table_privilege('anon', 'public.feedback', 'select'),                                                                  -- false
          has_table_privilege('anon', 'public.feedback_guest_log', 'select');                                                        -- false
   ```
5. Ghi lịch sử để CLI không chạy lại về sau, theo một trong hai cách:
   - `supabase migration repair --status applied 20261201090000 20261206090000 20261206120000`;
   - hoặc ở bước 1 và 3, dùng `apply_migration` của Supabase MCP với tên `trial_identity_claims` và `guest_feedback`. Cách này tự ghi lịch sử, giống 6 migration trước.
6. Chạy `supabase/tests/guest_feedback.sql` và `trial_identity_claims.sql`. Các tệp tự `rollback`, nhưng trong lúc chạy chúng khóa `beta_ai_switch` và sổ góp ý, nên hãy chạy vào giờ vắng.
7. Kiểm lại advisors (Dashboard → Advisors). Cảnh báo mới duy nhất được chấp nhận là `submit_guest_feedback` gọi được bằng `anon`.
8. Deploy client (Vercel) từ nhánh đã gộp. Thử trên điện thoại ở cửa sổ ẩn danh, chưa đăng nhập: gửi một góp ý, rồi xem hàng mới có `guest = true` trong Table Editor → `feedback`.

**Hoàn tác nếu cần:** để tắt riêng góp ý khách mà không xóa dữ liệu, chạy `revoke execute on function public.submit_guest_feedback(text,smallint,text,text,text,text,text) from anon;`. Client sẽ báo "Chưa gửi được".

## 6. Rủi ro nếu bỏ qua

- **Không áp `trial_identity_claims`:** khi đăng Threads, người dùng có thể xóa tài khoản rồi đăng nhập lại để nhận thêm 5 lượt thử và 3 lượt tặng mỗi vòng. Mỗi lần xóa còn giải phóng một suất trong `new_trial_accounts_per_day`. Ngân sách 2 USD/ngày có thể bị một vài người dùng hết, và người dùng thật sẽ gặp `daily_budget` sớm.
- **Không áp `guest_feedback`:** khách chưa đăng nhập vẫn không gửi được góp ý. Phần lớn người đến từ Threads mở app trong trình duyệt nhúng, nơi Google OAuth thường bị chặn (app đã có `isInAppBrowser`), nên gần như không ai trong số họ gửi được góp ý hay báo lỗi. Đợt đăng sẽ mất phần lớn phản hồi.
- **Áp `guest_feedback` nhưng không deploy client mới:** không có hại. Client cũ vẫn yêu cầu đăng nhập.
- **Deploy client mới trước khi áp:** khách thấy lỗi "Chưa gửi được" và góp ý không được lưu.
- **Không sao lưu trước:** nếu migration 1 lỗi giữa chừng thì giao dịch tự hủy. Rủi ro thật nằm ở việc chạy nhầm `db push` khi lịch sử lệch (mục 4.3), vì lệnh đó chạy lại các migration cũ.

## 7. Đề xuất hạn mức cho đợt đăng Threads (chủ dự án quyết)

Cơ sở ước tính: lượt trung bình khoảng 0,024 USD, có lượt nặng tới 0,32 USD. Mỗi bước model được giữ chỗ khoảng 0,145 USD theo dự trù (xem DEPLOY.md), nên trần ngày 2 USD chỉ cho khoảng 13 bước chạy đồng thời. Ngân sách tổng còn khoảng 18,9 USD. Nếu 60 tài khoản mới đều dùng hết 5 lượt, chi phí khoảng 7 USD/ngày, vượt xa trần 2 USD. Khi đó trần ngày sẽ chạm vào buổi chiều và Trợ lý báo hết ngân sách cho mọi người.

| Phương án | `daily_cap_micros` | `total_cap_micros` | `new_trial_accounts_per_day` | `paid_daily_cap_micros` | Ghi chú |
|---|---|---|---|---|---|
| Thận trọng | 3 000 000 (3 USD) | 20 000 000 (giữ) | 30 | 10 000 000 (giữ) | Trần tổng đủ khoảng 6 ngày; ít người mới được thử AI |
| **Cân bằng (đề xuất)** | 4 000 000 (4 USD) | 30 000 000 (30 USD) | 40 | 10 000 000 (giữ) | Đủ cho khoảng 40 người mới/ngày dùng khoảng 3–4 lượt; trần tổng đủ khoảng 7 ngày cao điểm |
| Mở rộng | 6 000 000 (6 USD) | 40 000 000 (40 USD) | 80 | 10 000 000 (giữ) | Chỉ khi theo dõi chi phí được nhiều lần mỗi ngày |

Cách đổi (chủ dự án chạy, ví dụ phương án Cân bằng):
```sql
update public.beta_ai_switch
set daily_cap_micros = 4000000, total_cap_micros = 30000000, new_trial_accounts_per_day = 40
where singleton;
```
Khi đổi `daily_cap_micros`, nhớ đổi luôn biến `BETA_DAILY_CAP_MICROS` của backend (Space) cho khớp, theo DEPLOY.md.

Theo dõi trong ngày đăng (chỉ đọc):
```sql
select day, turns, open_turns, spent_usd, paid_turns from public.beta_ai_daily_cost order by day desc limit 3;
select count(*) filter (where guest) as khach, count(*) as tong from public.feedback
where created_at >= date_trunc('day', now() at time zone 'Asia/Ho_Chi_Minh') at time zone 'Asia/Ho_Chi_Minh';
```
Nếu chi phí tăng bất thường, tắt nhanh bằng `update public.beta_ai_switch set enabled = false where singleton;`. Lệnh này tắt AI cho mọi người, còn app vẫn chạy.

Trần góp ý khách (10 lượt/10 phút, 100 lượt/ngày) là đề xuất cho quy mô hiện tại. Nếu bài đăng có nhiều người xem và thường xuyên chạm `busy`, có thể nâng bằng một migration nhỏ thay hàm.

## 8. Chưa kiểm được

- Chưa chạy `supabase/tests/guest_feedback.sql` vì không có Postgres hay Docker cục bộ, và theo yêu cầu không được ghi lên remote. Cú pháp đã được rà tay, nhưng vẫn phải chạy trên DB kiểm thử (mục 4.4).
- Chưa biết header IP nào thực sự tới PostgREST trên project này (mục 3).
- Chưa đo chi phí dưới tải thật. Các đề xuất ở mục 7 dựa trên 45 lượt, nên cần đo lại sau 1–2 ngày đầu.
