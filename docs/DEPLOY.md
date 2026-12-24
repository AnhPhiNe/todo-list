# Hướng dẫn triển khai Nhịp (Vercel + Supabase + Hugging Face Spaces)

Kiến trúc sản phẩm sử dụng 3 nền tảng miễn phí/chi phí thấp:
- **Frontend & PWA (`src/`)**: **Vercel**
- **Auth (Google OAuth) + Database + Realtime + Feedback**: **Supabase** (`nhip` — `https://veupiwccwwfwyyemwyio.supabase.co`)
- **AI Agent FastAPI + LangGraph SSE (`agent/`)**: **Hugging Face Spaces (Docker)**

---

## 1. Cấu hình Google OAuth trên Supabase

1. Tạo OAuth Client trong [Google Cloud Console → Credentials](https://console.cloud.google.com/apis/credentials):
   - Application type: **Web application**
   - Authorized redirect URI:
     ```
     https://veupiwccwwfwyyemwyio.supabase.co/auth/v1/callback
     ```
2. Vào **Supabase Dashboard → Authentication → Providers → Google**:
   - Bật **Enable Sign in with Google** và dán `Client ID` + `Client Secret`.
3. Vào **Supabase Dashboard → Authentication → URL Configuration**:
   - **Site URL**: `https://<domain-vercel-cua-ban>.vercel.app`
   - **Redirect URLs**: thêm:
     - `https://<domain-vercel-cua-ban>.vercel.app/**`
     - `http://localhost:5173/**`
     - `http://127.0.0.1:5173/**`

> Kiểm trạng thái migration trên DB preview trước khi cấu hình backend. Migration `20261127132403_beta_ai_budget.sql` thêm sổ lượt, công tắc AI và giới hạn góp ý. Sau khi áp migration này, dùng backend mới vì hai hàm trừ và hoàn lượt cũ đã bị rút quyền thực thi. Công tắc AI mặc định tắt.

**Trạng thái preview của project `nhip`.** Lịch sử Supabase ghi bản nền `nhip_auth_sync_quota` ở phiên bản `20261127040830` và bản `beta_ai_budget` ở `20261127182401`. Chúng tương ứng với hai tệp migration hiện có trong repo. Đối chiếu các phiên bản đã áp trước khi dùng lệnh đồng bộ migration để tránh chạy lại cùng thay đổi.

Các ca SQL về quyền workspace và hạn mức đã chạy trên project `nhip`. Dữ liệu thử được hoàn tác và AI vẫn tắt. Google OAuth đang tắt tại lần kiểm tra, cần cấu hình trước khi kiểm luồng đăng nhập thật.
>
> Để tặng thêm lượt thử cho một người dùng cụ thể, mở **Table Editor → `profiles`** và tăng cột `ai_credits` (hoặc đổi `plan` thành `pro`). Cách nên dùng là gửi mã, xem mục **Tặng lượt bằng mã** bên dưới. Để đọc góp ý người dùng Threads, mở **Table Editor → `feedback`**.
>
> Sau khi áp migration beta, chủ dự án có thể miễn lượt thử cho tài khoản của mình. Lấy đúng `User UID` trong **Authentication → Users**, tìm hàng tương ứng trong `profiles` rồi đặt `ai_trial_exempt` thành `true`. Các lượt đó vẫn tính chi phí vào ngân sách chung và chịu giới hạn tần suất. Quyền này chỉ tác động đến lượt thử AI. RLS vẫn giới hạn dữ liệu theo tài khoản.

---

## 2. Triển khai Backend Trợ lý (`agent/`) lên Hugging Face Spaces (Docker)

1. Tạo một Space mới trên Hugging Face:
   - SDK: **Docker** (Blank)
   - Visibility: **Public** *(trình duyệt trên Vercel cần gọi được API; mọi khóa bí mật được giữ kín trong Space Secrets)*
2. Tạo file `README.md` ở root của HF Space với frontmatter:
   ```yaml
   ---
   title: Nhip Agent
   emoji: 🌱
   colorFrom: indigo
   colorTo: green
   sdk: docker
   app_port: 7860
   ---
   ```
3. Push nội dung bên trong thư mục `agent/` (`Dockerfile`, `pyproject.toml`, `app/`) lên Space repo (tuyệt đối **không** push `agent/.env`!).
4. Vào **Space Settings → Variables and secrets**:
   - **Secrets** (bảo mật tuyệt đối):
     - `OPENAI_API_KEY` = khóa OpenAI / nhà cung cấp model của bạn
     - `SUPABASE_SERVICE_ROLE_KEY` = Service Role key trong Supabase Project Settings → API
     - `IP_HASH_SALT` = chuỗi ngẫu nhiên bất kỳ dài >= 24 ký tự
     - `LANGSMITH_API_KEY` = khóa LangSmith, **chỉ khi bật vết** (xem mục "Vết LangSmith" bên dưới)
   - **Variables**:
     - `OPENAI_MODEL` = `gpt-6-luna`
     - `OPENAI_BASE_URL` = cổng API tương thích OpenAI nếu dùng bên thứ ba *(để trống = gọi thẳng OpenAI)*. Cổng phải hỗ trợ Responses API, `reasoning_effort` và gọi công cụ; giá ở `INPUT/OUTPUT/CACHED_USD_PER_MILLION` đặt theo giá của bên đó.
     - `OPENAI_REASONING_EFFORT` = `high` *(mức đã chốt; `medium` nhanh hơn chút nhưng hỏi thừa nhiều hơn)*
     - `MAX_STEPS` = `10` và `MAX_MODEL_OUTPUT_TOKENS` = `8000` *(hoặc xóa hai biến này để dùng mặc định; số nhỏ hơn làm yêu cầu dài bị ngắt)*
     - `MAX_MODEL_INPUT_BYTES` = `200000` *(tính theo byte, không phải token; 90000 làm yêu cầu nhiều việc báo "Dữ liệu của lượt này quá lớn". Suy luận mã hóa gửi lại giữa các bước chỉ tính tối đa bằng `MAX_MODEL_OUTPUT_TOKENS` cho mỗi lần trả lời)*
     - `SUPABASE_URL` = `https://veupiwccwwfwyyemwyio.supabase.co`
     - `ALLOWED_ORIGINS` = `https://<domain-vercel-cua-ban>.vercel.app`
     - `DEPLOYMENT` = `beta`
     - `FORWARDED_ALLOW_IPS` = chỉ các địa chỉ proxy mà nhà cung cấp xác nhận. Không dùng `*`.
     - `RATE_LIMIT` = `10/minute`
     - `IP_DAILY_AI_LIMIT` = `300` *(hoặc xóa biến để dùng mặc định; phải áp `20261224150000_ai_network_limit_stale_refund.sql` trước, nếu không mọi lượt bị từ chối)*
     - `MAX_ACCOUNTS_PER_DEVICE` = `2`
     - `INPUT_USD_PER_MILLION` và `OUTPUT_USD_PER_MILLION` = giá Standard USD cho mỗi triệu token của model đang dùng. Giá GPT‑6 Luna là `0.10` và `0.50` (tra 21/12/2026 qua các trang trích bảng giá OpenAI). Kiểm lại trên trang giá OpenAI khi đổi model hoặc trước khi mở beta.
     - `CACHED_USD_PER_MILLION` = giá token đầu vào trúng bộ nhớ đệm (gpt-6-luna: `0.01`, kiểm trên trang giá). Để trống thì sổ tính token đệm theo giá đầy đủ, ghi cao hơn chi thực khoảng 2 lần.
     - `BETA_DAILY_CAP_MICROS` = trần ngày đang đặt ở `beta_ai_switch.daily_cap_micros` (mặc định `2000000`). Backend từ chối khởi động nếu dự trù 1 bước model lớn hơn 25% số này.
     - `LANGSMITH_TRACING` = `true` và `LANGSMITH_PROJECT` = `nhip-beta` *(chỉ khi bật vết, đi cùng secret `LANGSMITH_API_KEY`)*
5. Kiểm tra endpoint sống: `https://<user>-<space>.hf.space/health` phải trả đúng `{"ok": true, "auth": true}` (bản beta không lộ model, khóa hay phiên bản lời nhắc). `/docs`, `/redoc` và `/openapi.json` bị tắt ở beta, truy cập phải trả 404.
6. Dùng một tiến trình backend cho phiên duyệt LangGraph. Ngân sách và lượt dùng nằm trong Postgres nên giữ qua restart. Phiên duyệt đang mở trong bộ nhớ hết hiệu lực nếu tiến trình khởi động lại.
7. Chạy kiểm thử DB preview với AI giả trước. Khi thử model thật, dùng project OpenAI riêng cho pilot và cùng sổ ngân sách dùng cho vòng thử.

### Vết LangSmith (`agent/app/tracing.py`)

Tắt mặc định. Bật bằng ba biến môi trường thật của Space ở bước 4, không ghi vào `agent/.env` (`LANGSMITH_TRACING=true`, `LANGSMITH_PROJECT=nhip-beta`, secret `LANGSMITH_API_KEY`); thiếu khóa thì mã không ghi gì. Mỗi lượt (`nhip-turn`) có thẻ `nhip`, `beta`, `prompt-<phiên bản>` và siêu dữ liệu `prompt_version`, `model`, `reasoning_effort`, `deployment`, `thread_id` ngẫu nhiên của lượt. **Không gắn user_id, email hay token.** Bước duyệt không gọi mô hình nên không có vết riêng; kết quả duyệt được gắn thành phản hồi trên vết của lượt: `nhan_de_xuat` (tỉ lệ đề xuất người dùng nhận) và `ap_duoc` (tỉ lệ app áp được). Lọc `nhan_de_xuat < 1` trên LangSmith để xem các lượt người dùng bỏ thẻ, nguồn cho tập ca giữ riêng mới. Phản hồi gắn với `extend_trace_retention=False` nên không kéo dài hạn giữ vết.

- **Gì nằm trong vết:** lời nhắc, ảnh chụp dữ liệu gửi cho mô hình (việc, lịch, thói quen, mục tiêu, điều đã nhớ), chữ người dùng gõ, lời gọi công cụ và câu trả lời. Trợ lý không nhận ảnh. Nhật ký không bao giờ tới Trợ lý nên không có trong vết.
- **Giữ 14 ngày: CHƯA kiểm.** Thời hạn giữ do LangSmith quyết định (theo loại trace và gói của bạn), không do mã; API không cho đọc nên phải mở một vết trên giao diện LangSmith xem hạn hết hạn. **Kiểm tay một lần** sau khi bật và khớp với chữ "14 ngày" trong `AssistantDataNotice.tsx`, `LegalPages.tsx`, `AccountPrivacy.tsx`, `docs/agent-design.md`.
- **Xóa tài khoản không xóa vết.** Vết không có định danh nên không tìm theo tài khoản được; chúng tự hết hạn. Câu này đã có ở màn hình dữ liệu AI và hộp xóa tài khoản.
- **Kiểm sau khi bật:** gửi một lượt có đề xuất rồi duyệt thẻ, mở vết `nhip-turn` trên LangSmith: phải có siêu dữ liệu `model`, `reasoning_effort` và hai phản hồi `nhan_de_xuat`, `ap_duoc`; không có vết `nhip-resume`. Xem hạn hết hạn của vết vẫn là 14 ngày. Bộ chấm (`evals.run`) chỉ ghi vết khi chạy máy bạn có đặt các biến trên; chạy chấm thì không đặt `LANGSMITH_TRACING`.
- **Tắt khẩn cấp:** đặt `LANGSMITH_TRACING=false` trên Space (khởi động lại tự áp).

### Sổ ngân sách beta (từ migration `20261129100000_beta_ai_step_reserve.sql`)

**Áp lần lượt `20261129100000_beta_ai_step_reserve.sql`, `20261129100100_account_security.sql`, `20261130090000_push_reminders.sql` và `20261130120000_ai_credit_keys.sql` trước khi deploy backend mới.** Backend mới gọi `extend_beta_ai_turn`, `prepare_account_deletion`, gửi số token khi đối soát và đọc cột `profiles.ai_paid_credits` (thiếu cột này thì `/agent/quota` trả 503). Backend cũ vẫn chạy được sau migration. Sau đó áp `20261201090000_trial_identity_claims.sql` (migration tự tạo salt trong Vault nếu chưa có, xem mục **Chống nhận lại lượt thử khi xóa tài khoản**); migration này không cần đổi backend.

- **Dự trù theo bước.** Khi nhận lượt, sổ chỉ giữ chỗ cho 1 bước model: đầu vào tối đa `MAX_MODEL_INPUT_BYTES` + 4096 token theo giá cao nhất (giá ghi đệm `CACHE_WRITE_USD_PER_MILLION`, để trống thì 1,25 × giá đầu vào), cộng `MAX_MODEL_OUTPUT_TOKENS` token ra. Với giới hạn mặc định 128.000 byte đầu vào, 8.000 token đầu ra và giá 1/5 USD mỗi triệu token, mỗi bước dự trù 0,20512 USD; với `MAX_MODEL_INPUT_BYTES=64000` là 0,12512 USD. Lượt có ảnh gửi kèm (thời khóa biểu, lịch ca…) gửi ảnh cùng mọi bước của lượt đó (đúng vị trí trong tiền tố, từ bước 2 ảnh thường tính giá đệm), nên mỗi bước của lượt, cả giữ chỗ lẫn gia hạn, thêm `MAX_IMAGE_INPUT_TOKENS` (mặc định 6144) token theo giá cao nhất, tức thêm 0,00768 USD mỗi bước; lượt sau không gửi lại ảnh. Máy chủ không khởi động nếu bước đắt nhất (một bước của lượt có ảnh) vượt 25% `BETA_DAILY_CAP_MICROS`. Biến môi trường MAX_MODEL_INPUT_BYTES đang đặt ở máy chủ sẽ ghi đè mặc định này. Mỗi bước vừa bắt đầu thì backend xin sẵn cho bước kế tiếp (`extend_beta_ai_turn_once`), chỉ xin phần còn thiếu: bước đã đo xong tính theo chi phí thật, nên một lượt giữ khoảng 2 bước chứ không cộng dồn mức xấu nhất. Bị từ chối thì Trợ lý dừng gọn, báo "Trợ lý đã chạm giới hạn chi phí hôm nay" bỏ các đề xuất đang soạn dở và hoàn lượt.
- **Đối soát.** Lượt xong thì ghi chi phí đo từ token, token trúng đệm tính theo `CACHED_USD_PER_MILLION`, token ghi đệm (`cache_write_tokens`, gpt-5.6 trở lên kể cả gpt-6.1-terra) tính theo giá ghi đệm. Token được đo theo từng bước model. Lượt bị hủy, lỗi hay hết giờ thì sổ ghi token đo được của các bước đã xong, cộng dự trù một bước cho mỗi bước đã gửi mà chưa đo được (bước đang dở). Bước bị chặn trên máy vì quá cỡ và lượt chưa gọi model thì ghi 0. **Hoàn lượt:** lỗi phía máy chủ (quá cỡ, hết giờ, lỗi model) và lượt dừng dở mà chưa có đề xuất hay câu trả lời nào thì hoàn; người dùng tự ngắt thì chỉ hoàn khi chưa gọi model. Lượt đã hoàn vẫn cộng chi phí thật vào trần ngày/tổng. Hoàn lượt khi đã gọi model cần migration `20261206120000_beta_ai_server_fault_refund.sql`; chưa áp thì DB vẫn chỉ hoàn khi chưa gọi model, chi phí vẫn ghi đúng.
- **Trần trong Table Editor → `beta_ai_switch`.** Sửa trực tiếp, không cần migration:
  - `daily_cap_micros`: trần theo ngày Việt Nam, mặc định `2000000` = 2 USD. Đổi số này thì đổi cả `BETA_DAILY_CAP_MICROS` của Space.
  - `total_cap_micros`: từ migration `20261221090000_free_daily_turns.sql` là **trần theo tháng** (giờ Việt Nam) của lượt miễn phí, đặt `30000000` = 30 USD; trước đó là trần cả đợt beta 20 USD.
  - `free_daily_turns`: số lượt Trợ lý miễn phí mỗi ngày cho mỗi tài khoản, mặc định `3` (khớp `FREE_DAILY_TURNS` của backend và của app).
  - `new_trial_accounts_per_day`: số tài khoản mới được dùng Trợ lý mỗi ngày. Từ migration `20261224230000_truoc_public.sql` đặt `1000000`, tức không giới hạn (trước đó 60). Đặt số nhỏ thì người đến sau vẫn dùng app bình thường; Trợ lý báo `trial_full`.
  - Migration này phải áp ngay trước khi đưa web mới lên: nó khóa hàm `study_room_by_pin` cũ, nên web cũ không nhập được mã phòng (link mời vẫn dùng được).
  - `paid_daily_cap_micros`: trần riêng theo ngày cho lượt trả phí, mặc định `10000000` = 10 USD. Lượt trả phí không tính vào `daily_cap_micros` và `total_cap_micros`. Chạm trần này thì Trợ lý báo `paid_daily_budget` và không trừ lượt.
  - `enabled`: công tắc AI (áp cho mọi lượt, kể cả lượt trả phí). Tắt thì lượt mới bị từ chối và lượt đang chạy dừng ở bước kế tiếp.
- **Xem chi phí:** view `beta_ai_daily_cost` (chỉ service role/quản trị đọc được) có số lượt, lượt đang mở, lượt hoàn, `spent_micros`/`spent_usd`, số bước model và token vào/đệm/ra theo ngày. Hai cột `paid_turns`, `paid_spent_micros` là phần của lượt trả phí. Sau 2–3 ngày đầu, đo lại và chỉnh trần.
- **Lượt dùng thử (trước 21/12/2026):** tài khoản mới có 3 lượt (`profiles.ai_credits`, khớp `FREE_AI_CREDITS` của backend và `FREE_BETA_CREDITS` của app, mặc định `3`; trước 06/12/2026 là 5, 06–08/12/2026 là 3, sáng 08/12/2026 là 4, đổi bằng migration `20261208120000_trial_credits_3_again.sql`). Tài khoản đã có giữ nguyên số lượt. Từ migration `20261208090000_trial_credits_4_no_feedback_bonus.sql` góp ý không còn được tặng lượt (cột `profiles.feedback_bonus_granted` giữ lại cho dữ liệu cũ); muốn tặng thêm cho ai thì cộng tay vào `ai_credits`. Không có header `X-Nhip-Device` thì không cấp lượt thử (`device_required`). Duyệt đề xuất không tốn lượt.
- **Xóa tài khoản:** `POST /agent/account/delete` kèm Bearer JWT. Backend gỡ liên hệ trong `feedback`, ẩn danh `beta_ai_turns` (giữ chi phí để trần không bị nới), ghi dấu danh tính đã băm (từ migration `20261201090000_trial_identity_claims.sql`, xem mục **Chống nhận lại lượt thử khi xóa tài khoản**), rồi xóa auth user bằng Admin API. `user_states` và `profiles` bị xóa theo.
- Mỗi tài khoản giới hạn 3 góp ý mỗi ngày, toàn hệ thống tối đa 300 góp ý mỗi ngày.

### Tặng lượt bằng mã (từ migration `20261130120000_ai_credit_keys.sql`)

Từ 21/12/2026 Trợ lý miễn phí, app không còn bán gói. Mã vẫn dùng để tặng thêm lượt cho người nhắn xin và cho người đã mua trước đó. Trong DB các lượt này vẫn mang tên "lượt mua", "lượt trả phí".

Chủ dự án gửi một mã `NHIP-XXXX-XXXX-XXXX`. Người dùng nhập mã trong app (RPC `redeem_credit_key`) để cộng lượt mua vào `profiles.ai_paid_credits`. **Lượt mua không hết hạn.**

- **Cách tính lượt.** `ai_credits` là lượt thử (kể cả lượt tặng), `ai_paid_credits` là lượt mua, `ai_used` đếm mọi lượt đã dùng. Còn lại = `ai_credits + ai_paid_credits - ai_used`. Lần hỏi có ảnh gửi kèm trừ 2 lượt (còn 1 lượt thì chỉ trừ 1), số lượt đã trừ ghi ở `beta_ai_turns.credits_charged` và được trả lại đủ khi hoàn. Lượt thử dùng trước, hết lượt thử mới trừ vào lượt mua. Người dùng không tự sửa được các cột này.
- **Lượt trả phí** là lượt nhận khi lượt thử đã hết và còn lượt mua (cột `beta_ai_turns.paid`). Lượt này không bị chặn bởi trần ngày/tổng của lượt thử, `device_required`, `device_limit`, `trial_full`. Giới hạn tần suất theo tài khoản/IP và công tắc `enabled` vẫn áp. Người đã nạp mã nhưng còn lượt thử mà đường lượt thử bị chặn (ví dụ trần ngày lượt thử đã đầy) cũng được nhận lượt, tính vào nhóm trả phí. Lượt hoàn (chưa gọi model) trả về đúng nhóm đã trừ.
- **Tạo mã** trong **SQL Editor** (chạy bằng quyền chủ DB; app và người dùng không gọi được hàm này):
  ```sql
  select * from public.admin_create_credit_keys(5, 10, 'Tặng thêm');   -- 5 mã, mỗi mã 10 lượt
  -- tham số: số mã (1..100), số lượt mỗi mã (1..1000), tên gói, hạn dùng (tùy chọn, null = không hết hạn)
  select * from public.admin_create_credit_keys(1, 10, 'Tặng thêm', now() + interval '30 days');
  ```
  **Mã gốc chỉ hiện một lần ở kết quả câu lệnh này.** DB chỉ lưu băm SHA-256 và 4 ký tự cuối, không ai (kể cả chủ dự án) đọc lại được mã gốc. Sao mã vào trình quản lý mật khẩu hoặc tệp riêng ngoài repo, ghi kèm đơn hàng và người mua. Tuyệt đối không commit mã vào repo hay dán vào kênh công khai. Mất mã chưa gửi thì vô hiệu mã đó (xem bên dưới) và tạo mã mới.
- **Nhập mã.** Bỏ khoảng trắng, không phân biệt hoa thường, gõ liền không gạch nối cũng được. Mỗi mã dùng đúng một lần. Mã sai, đã dùng hay hết hạn đều trả `invalid`. Mỗi tài khoản tối đa 5 lần nhập sai trong 1 giờ, quá thì `rate_limited` (kể cả mã đúng) cho tới khi lần sai cũ nhất qua 1 giờ. Phiên ẩn danh hoặc chưa đăng nhập nhận `not_signed_in`. Người dùng xem các mã mình đã nạp qua RPC `my_credit_keys`.
- **Tra ai đã nạp:**
  ```sql
  select k.label, k.credits, k.code_tail, k.created_at, k.redeemed_at, u.email
  from public.ai_credit_keys k
  left join auth.users u on u.id = k.redeemed_by
  order by k.created_at desc;
  -- tra một mã cụ thể
  select * from public.ai_credit_keys
  where code_hash = encode(extensions.digest('NHIP-XXXX-XXXX-XXXX', 'sha256'), 'hex');
  ```
  Hàng có `redeemed_at` mà `redeemed_by` trống là mã đã dùng bởi tài khoản sau đó bị xóa.
- **Vô hiệu một mã chưa dùng** (lộ mã, khách hủy đơn): `update public.ai_credit_keys set expires_at = now() where code_tail = 'XXXX' and redeemed_at is null;` (kiểm lại số hàng bị ảnh hưởng là 1). Mã đã nạp thì chỉnh trực tiếp `profiles.ai_paid_credits` của người đó.
- **Đổi trần chi phí lượt trả phí:** `update public.beta_ai_switch set paid_daily_cap_micros = 20000000;` (20 USD/ngày), hoặc sửa trong Table Editor. Trần này chỉ để chặn sự cố; đặt cao hơn chi phí dự kiến của người mua trong một ngày.
- **Hoàn tiền cho người đã mua trước 21/12/2026** (`REFUND_NOTE` trong `src/lib/plans.ts`):
  - Chưa dùng lượt mua nào và trong 7 ngày kể từ lúc nạp mã: hoàn đủ giá gói.
  - Đã dùng một phần, trong 30 ngày kể từ lúc nạp: hoàn `lượt mua còn lại × giá mỗi lượt` (giá gói ÷ số lượt: Nhẹ 725đ, Pro 590đ), làm tròn lên nghìn đồng. Nạp nhiều mã thì coi lượt dùng trừ vào mã nạp trước.
  - Quá 30 ngày: không hoàn, trừ khi Nhịp ngừng Trợ lý (khi đó hoàn lượt mua còn lại theo cách tính trên, báo trước ít nhất 14 ngày).
  - Lượt hỏng do lỗi máy chủ đã được hệ thống tự trả lại, không tính vào yêu cầu hoàn tiền.
  - Thao tác: xem số lượt còn lại và lịch sử nạp của người đó (`ai_credit_keys` theo `redeemed_by`), chuyển khoản lại, rồi giảm `profiles.ai_paid_credits` đúng số lượt đã hoàn (cột không nhận số âm; `remaining` tự về 0 nếu giảm quá). Hẹn tiền về trong 3 ngày làm việc.

### Chống nhận lại lượt thử khi xóa tài khoản (migration `20261201090000_trial_identity_claims.sql`)

Xóa tài khoản rồi đăng nhập lại cùng tài khoản Google tạo `auth.users` mới. Trước migration này, tài khoản mới nhận lại 5 lượt thử, 3 lượt tặng góp ý và giải phóng một suất trong `new_trial_accounts_per_day`. Migration giữ dấu danh tính trong bảng `trial_identity_claims` (không có khóa ngoại tới `auth.users` nên còn lại sau khi xóa tài khoản) và đếm suất tài khoản mới theo ngày trên bảng bất biến `beta_ai_trial_slots_daily` (xóa tài khoản không làm giảm số đếm ngày). Không cần đổi backend.

- **Lưu gì.** Chỉ lưu băm của sub Google (`auth.identities.provider_id`) và email viết thường. Mỗi tài khoản có 1–3 băm. Bảng không có email, tên hay sub thô. Mỗi hàng giữ ngày nhận suất thử đầu tiên, số lượt thử còn lại lúc xóa và cờ đã nhận lượt tặng. `user_id` bị xóa trắng khi tài khoản bị xóa. Hàm `trial_identity_hash(kind, value)` băm bằng HMAC-SHA256 với secret `trial_identity_salt` trong Vault (migration tự sinh salt 256-bit nếu chưa có trước khi backfill; nhánh dự phòng SHA-256 có tiền tố miền chỉ chạy nếu môi trường thiếu secret). RLS bật trên cả `trial_identity_claims` và `beta_ai_trial_slots_daily`; không role nào (`anon`, `authenticated`, `service_role`) đọc được hai bảng này hay gọi các hàm `trial_identity_*`.
- **Ghi khi nào.** Dấu được ghi ở lượt thử đầu tiên (`reserve_beta_ai_turn`), lần nhận thưởng góp ý (`submit_beta_feedback`) và trong `prepare_account_deletion`. Trigger trên `profiles` chốt số lượt còn lại lúc hồ sơ bị xóa, nên xóa trực tiếp từ Dashboard cũng được tính. Migration ghi sẵn dấu cho tài khoản hiện có đã nhận suất thử, đã nhận lượt tặng hoặc đã dùng lượt và backfill bộ đếm `beta_ai_trial_slots_daily`. Tài khoản bị xóa **trước** migration không còn dấu nên có thể nhận lại lượt thử một lần.
- **Người quay lại nhận gì.**
  - Đúng số lượt thử còn lại lúc xóa, thường là 0. Người chưa dùng lượt nào nhận lại đủ 5 lượt (hoặc 8 lượt nếu đã nhận thưởng góp ý mà chưa dùng lượt nào).
  - Không nhận lượt tặng góp ý lần nữa nếu đã nhận.
  - Giữ ngày nhận suất cũ nên không chiếm thêm suất trong `new_trial_accounts_per_day`; ngược lại, xóa tài khoản đã nhận suất hôm nay cũng không giải phóng suất cho tài khoản mới.
  - Lượt mua (`ai_paid_credits`) không bị đụng tới. Mã đã nạp ở tài khoản cũ vẫn ở lại với tài khoản đã xóa như trước. Người quay lại vẫn nạp mã mới bình thường.
  - Hết lượt thì Trợ lý báo `no_credits`. Cờ `ai_trial_exempt` của chủ dự án không được chuyển sang tài khoản mới; đặt lại bằng tay.
- **Nhận diện.** Trigger tạo hồ sơ nhận ra người quay lại ngay lúc đăng nhập, bằng email và `provider_id`/sub Google trong metadata do Auth đặt (bỏ qua nếu `sub` trùng Supabase UUID). Nếu chưa nhận ra được (ví dụ Google đổi email kèm metadata thiếu, hoặc liên kết Google vào tài khoản email), cả `reserve_beta_ai_turn` và `submit_beta_feedback` đều kiểm lại bằng `auth.identities` trước khi trừ lượt hay cộng thưởng góp ý.

**Áp (theo đúng thứ tự):**

1. Áp `supabase/migrations/20261201090000_trial_identity_claims.sql`, sau `20261130120000_ai_credit_keys.sql`. Nếu Vault chưa có secret `trial_identity_salt`, migration tự sinh salt ngẫu nhiên 256-bit ngay trong DB (`extensions.gen_random_bytes(32)`) và lưu vào Vault **trước** bước backfill (idempotent: chạy lại không tạo trùng hay ghi đè salt cũ). Kiểm lại sau khi áp:
   ```sql
   select count(*) from vault.decrypted_secrets where name = 'trial_identity_salt';  -- phải là 1
   ```
   **Không đổi hay xóa secret này về sau.** Đổi salt làm mọi băm cũ không khớp, nên mọi tài khoản đã xóa có thể nhận lại lượt thử. *(Nếu muốn chủ động tạo salt trước khi áp migration, vẫn có thể chạy `select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'trial_identity_salt', 'Salt băm danh tính dùng thử Nhịp');`.)*
2. Chạy `supabase/tests/trial_identity_claims.sql` (tệp tự hoàn tác), rồi chạy lại `beta_ai_budget.sql`, `ai_credit_keys.sql`, `workspace_rls.sql`, `push_reminders.sql` để kiểm các hàm đã thay (`handle_new_user`, `submit_beta_feedback`, `prepare_account_deletion`, `reserve_beta_ai_turn`).

**Việc của chủ dự án:**

- **Cho người quay lại thêm lượt thử** (lấy `User UID` trong **Authentication → Users**). Cộng vào `ai_credits` thay vì đặt số tuyệt đối, vì còn lại = `ai_credits + ai_paid_credits - ai_used`:
  ```sql
  update public.profiles set ai_credits = ai_credits + 5, updated_at = now() where user_id = '<uid>';
  -- tùy chọn: cho nhận lại lượt tặng góp ý
  update public.profiles set feedback_bonus_granted = false, updated_at = now() where user_id = '<uid>';
  ```
  Người đó không chiếm thêm suất mới trong ngày.
- **Kiểm một email đã có dấu chưa:**
  ```sql
  select * from public.trial_identity_claims where identity_hash = public.trial_identity_hash('email', 'ten@gmail.com');
  ```
- **Xóa hẳn dấu của một người đã xóa tài khoản** (ví dụ theo yêu cầu xóa dữ liệu). Các hàng chốt trong cùng lần xóa gần nhất có chung `updated_at`:
  ```sql
  delete from public.trial_identity_claims
  where user_id is null
    and updated_at = (select updated_at from public.trial_identity_claims
                      where identity_hash = public.trial_identity_hash('email', 'ten@gmail.com'));
  ```
  *Lưu ý khi người dùng từng đổi email Google:* các băm của email cũ giữ `updated_at` của lần xóa trước nên lệnh trên không xóa hết. Nếu người dùng từng đổi email, xóa thêm theo từng email cũ (và theo Google `sub` nếu có):
  ```sql
  delete from public.trial_identity_claims
  where user_id is null
    and identity_hash in (
      public.trial_identity_hash('email', 'email-cu@gmail.com'),
      public.trial_identity_hash('google', '<google-sub>')
    );
  ```
- **Hạn giữ (tùy chọn, sau beta):** `delete from public.trial_identity_claims where user_id is null and updated_at < now() - interval '180 days';`. Nêu việc giữ băm danh tính để chống lạm dụng lượt dùng thử trong chính sách quyền riêng tư.

### Lượt miễn phí mỗi ngày (migration `20261221090000_free_daily_turns.sql`)

Áp **sau** `20261212090000_agent_extension_receipts.sql` và **trước** khi deploy backend mới (backend mới gọi `get_beta_ai_quota`; DB cũ thì backend tự đọc bảng `profiles` như trước). Sau khi áp, chạy `supabase/tests/free_daily_turns.sql` (tệp tự hoàn tác).

- Mỗi tài khoản có `free_daily_turns` lượt mỗi ngày (mặc định 3), làm mới lúc 0 giờ giờ Việt Nam, không cộng dồn. Đếm ở `profiles.ai_daily_day` / `ai_daily_used`.
- Lượt ngày dùng trước. Hết lượt ngày thì dùng kho cũ nếu còn: lượt thử cũ còn lại rồi lượt nhận bằng mã (`ai_paid_credits`, không hết hạn). Tài khoản mới không còn lượt thử trọn đời (`ai_credits` mặc định `0`).
- Chống lạm dụng giữ nguyên: cần mã thiết bị, mỗi thiết bị tối đa 2 tài khoản, giới hạn IP mỗi ngày, 3 lượt/phút, suất tài khoản mới mỗi ngày. Xóa tài khoản rồi tạo lại trong ngày không có thêm lượt (số lượt ngày đã dùng được chốt vào `trial_identity_claims.daily_day` / `daily_used`).
- **Tặng thêm lượt cho người nhắn xin qua Threads:** tạo mã bằng `admin_create_credit_keys` như mục **Tặng lượt bằng mã** rồi gửi mã; người dùng nhập ở trang **Lượt Trợ lý** (`/goi`).
- Lỗi phía máy chủ thì hoàn đúng loại lượt đã trừ (lượt ngày hay kho cũ), vẫn tối đa 2 lần hoàn mỗi ngày cho lượt đã gọi model.

8. Sau khi xác nhận ca OAuth, trừ và hoàn lượt, đồng thời và khôi phục, quản trị viên bật AI ở hàng `public.beta_ai_switch`. Tắt lại hàng này để từ chối lượt AI mới. Kiểm thêm giới hạn chi tiêu cấp project OpenAI làm lớp dự phòng.

---

## 3. Triển khai Frontend lên Vercel

1. Kết nối repo trên [Vercel](https://vercel.com), Framework Preset: **Vite**, Build Command: `npm run build`, Output Directory: `dist` (`vercel.json` ở root đã cấu hình sẵn SPA rewrite).
2. Thêm 3 biến môi trường trong **Vercel → Project Settings → Environment Variables**:
   - `VITE_SUPABASE_URL` = `https://veupiwccwwfwyyemwyio.supabase.co`
   - `VITE_SUPABASE_PUBLISHABLE_KEY` = `sb_publishable_u1eq65KUErVPtrU9tQYS_Q_Rl8qbJXA`
   - `VITE_AGENT_URL` = `https://<user>-<space>.hf.space`
3. Deploy và kiểm tra:
   - Mở thử bằng khách (không cần đăng nhập) → dùng mượt `Hôm nay`, `Hộp việc`, `Lịch`, `Nhật ký`.
   - Đăng nhập Google rồi gửi **Góp ý** ở đáy Sidebar hoặc Hub Mobile. Kiểm bảng `feedback`, và xác nhận gửi lại ngay bị giới hạn.
   - Đăng nhập bằng tài khoản thử mới. Kiểm đồng bộ giữa máy tính và điện thoại, 3 lượt miễn phí trong ngày và từ chối khi hết lượt. Nạp thử một mã tặng lượt và kiểm số lượt còn lại tăng đúng. Dùng lại cùng mã yêu cầu trong ca thử timeout để kiểm lượt chỉ được ghi nhận một lần.

### Vercel Web Analytics (theo dõi lượt truy cập)

Mã đã gắn `@vercel/analytics` (chỉ chạy ở bản production, xem `src/main.tsx`). **Việc bạn cần làm một lần:** Vercel → project → tab **Analytics** → **Enable**; sau lần deploy kế tiếp số liệu mới bắt đầu hiện.

- Chỉ đếm lượt xem trang, không cookie. `src/lib/analytics.ts` bỏ phần sau `?` và `#` của địa chỉ trước khi gửi (địa chỉ như `/tap-trung?task=<tên việc>` mang chữ người dùng), có test.
- Service worker không cache `/_vercel/*`. Chặn quảng cáo có thể chặn script này nên số liệu thường thấp hơn thực tế một chút.
- Câu nói về Analytics nằm ở `AccountPrivacy.tsx`; gỡ Analytics thì gỡ cả câu đó.

## 4. Thông báo đẩy

Nhịp gửi nhắc việc và thói quen bằng Web Push, kể cả khi người dùng đã đóng app. Tính năng chỉ dành cho tài khoản đã đăng nhập; dữ liệu khách chỉ nằm trên máy nên không có nhắc từ server.

Luồng chạy: trình duyệt lưu đăng ký đẩy vào `push_subscriptions`. Mọi thiết bị đã đăng nhập và đã đồng bộ xong (kể cả máy không nhận đẩy) gửi lịch nhắc 8 ngày tới qua RPC `replace_push_reminders`, nên việc sửa trên laptop vẫn đến điện thoại. Mỗi phút, `pg_cron` chạy `public.invoke_send_reminders()`. Hàm này chỉ gọi Edge Function `send-reminders` khi có nhắc đến hạn. Function nhận nhắc qua `claim_due_push_reminders` rồi gửi tới mọi thiết bị của người đó. Nhắc trễ quá 10 phút bị bỏ qua, không gửi muộn. Job `nhip-cleanup-push-reminders` chạy lúc 03:17 giờ Việt Nam, xóa nhắc đã gửi và nhắc quá hạn hơn 1 ngày.

1. **Tạo khóa.** Chạy `node scripts/gen-vapid.mjs` trên máy của bạn. Script in ra `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` và một `CRON_SECRET` ngẫu nhiên. Lưu vào trình quản lý mật khẩu. Không commit, không dán vào chat hay issue. Đổi cặp VAPID làm mọi đăng ký cũ hết hiệu lực, người dùng phải bật lại thông báo.
2. **Áp migration** `supabase/migrations/20261130090000_push_reminders.sql`. Migration bật `pg_cron` (cài vào `pg_catalog` theo yêu cầu của tiện ích) và `pg_net` (schema `extensions`), tạo bảng, RPC và 2 job cron. Trước khi có secret trong Vault, job mỗi phút không làm gì. Sau đó chạy `supabase/tests/push_reminders.sql` trên DB preview; tệp này tự hoàn tác.
3. **Đặt secrets cho function** (thay `<...>` bằng giá trị từ bước 1):
   ```bash
   supabase secrets set --project-ref veupiwccwwfwyyemwyio \
     CRON_SECRET=<CRON_SECRET> \
     VAPID_PUBLIC_KEY=<VAPID_PUBLIC_KEY> \
     VAPID_PRIVATE_KEY=<VAPID_PRIVATE_KEY> \
     VAPID_SUBJECT=mailto:<email-lien-he-cua-ban>
   ```
   `SUPABASE_URL` và `SUPABASE_SERVICE_ROLE_KEY` có sẵn trong Edge Functions, không cần đặt. `VAPID_SUBJECT` là `mailto:` hoặc URL `https://` để dịch vụ đẩy liên hệ khi có sự cố.
4. **Deploy function:**
   ```bash
   supabase functions deploy send-reminders --no-verify-jwt --project-ref veupiwccwwfwyyemwyio
   ```
   `--no-verify-jwt` cần thiết vì `pg_net` gọi bằng header `x-cron-secret`, không có JWT. Gọi thiếu hoặc sai secret thì function trả 401.
5. **Tạo 2 secret trong Supabase Vault.** Mở **SQL Editor** và chạy (secret phải trùng `CRON_SECRET` ở bước 3):
   ```sql
   select vault.create_secret(
     'https://veupiwccwwfwyyemwyio.supabase.co/functions/v1/send-reminders',
     'send_reminders_url',
     'URL Edge Function gửi nhắc Nhịp'
   );
   select vault.create_secret('<CRON_SECRET>', 'cron_secret', 'Secret pg_cron gọi send-reminders');
   ```
   Khi đổi secret, cập nhật cả hai nơi:
   ```sql
   select vault.update_secret((select id from vault.secrets where name = 'cron_secret'), '<CRON_SECRET_MOI>');
   ```
   rồi `supabase secrets set CRON_SECRET=<CRON_SECRET_MOI>`. Không lưu giá trị thật trong repo hay trong migration.
6. **Vercel (làm sau cùng):** chỉ làm bước này khi bước 3–5 đã xong và gọi thử function trả `200`. Khi thiết bị đã đăng ký đẩy, nhắc trong app tự im để không báo đôi; nếu server chưa gửi được thì người dùng không nhận nhắc nào. Thêm `VITE_VAPID_PUBLIC_KEY` = `VAPID_PUBLIC_KEY` (khóa công khai, an toàn khi nằm trong bundle) cho Production và Preview, rồi build lại.
7. **Kiểm tra:**
   - Đăng nhập, bật thông báo trong app, tạo một việc có giờ nhắc 2–3 phút tới rồi đóng app. Thông báo đến trễ tối đa khoảng 1 phút so với giờ hẹn.
   - `select jobname, schedule, active from cron.job where jobname like 'nhip-%';` phải có 2 job.
   - `select status, return_message, start_time from cron.job_run_details order by start_time desc limit 5;` xem job chạy có lỗi không.
   - `select status_code, content, created from net._http_response order by created desc limit 5;` xem phản hồi của function, dạng `{"claimed":1,"sent":1,"failed":0,"removed":0}`. `pg_net` chỉ giữ phản hồi 6 giờ.
   - Log function chỉ ghi số lượng, không ghi tiêu đề, nội dung nhắc hay endpoint.

**Giới hạn và lưu ý**
- **iPhone/iPad** chỉ nhận Web Push khi đã **Thêm vào Màn hình chính** và mở Nhịp từ biểu tượng đó (iOS/iPadOS 16.4 trở lên). Quyền thông báo phải được xin từ một thao tác chạm của người dùng. Safari trên macOS 13 trở lên nhận được mà không cần cài.
- **Độ trễ:** cron chạy mỗi phút nên thông báo có thể đến muộn tới khoảng 1 phút, cộng thời gian khởi động function và dịch vụ đẩy. TTL 10 phút: thiết bị tắt mạng lâu hơn thì bỏ lỡ nhắc đó.
- **Gửi tối đa một lần:** nhắc được đánh dấu `sent_at` trước khi gửi. Function lỗi giữa chừng thì nhắc đó mất, không gửi lại. Cùng một `key` đã gửi sẽ không gửi lại, nên client cần đưa thời điểm vào `key` khi muốn nhắc lặp.
- **Hạn mức:** mỗi tài khoản tối đa 10 thiết bị (thiết bị lâu không gửi được nhất bị thay), 200 nhắc trong 8 ngày tới và 120 lần cập nhật lịch mỗi giờ (quá thì RPC báo lỗi `rate_limited`, lịch cũ giữ nguyên).
- **Gói Free của Supabase** (kiểm trên trang Pricing ngày 30/11/2026) có 500.000 lượt gọi Edge Function mỗi tháng. Nếu gọi function mọi phút sẽ tốn khoảng 43.200 lượt/tháng (60 × 24 × 30), khoảng 9% hạn mức. `invoke_send_reminders()` chỉ gọi function khi có nhắc đến hạn, nên lượt thật chỉ bằng số phút có nhắc và luôn ≤ 43.200. Mỗi lượt xử lý tối đa 200 nhắc. Khuyến nghị: giữ lịch mỗi phút, theo dõi **Usage → Edge Function Invocations** sau tuần đầu, kiểm lại hạn mức trước khi mở rộng beta. Gửi request không có secret tới URL function vẫn bị tính lượt, dù function trả 401.
- **Gói Free tạm dừng project sau 1 tuần không có hoạt động.** Project bị dừng thì cron không chạy và người dùng không nhận nhắc. Nếu nhóm thử dùng thưa, mở app hoặc dashboard định kỳ, hoặc nâng gói.
- `cron.job_run_details` thêm khoảng 1.440 dòng mỗi ngày. Thỉnh thoảng dọn bằng `delete from cron.job_run_details where end_time < now() - interval '7 days';`.
- Function chỉ gửi tới dịch vụ đẩy của Chrome/Edge/Firefox/Safari (FCM, Mozilla, WNS, Apple). Endpoint khác bị bỏ qua và tính vào `failed`. Dịch vụ đẩy báo 404/410 thì đăng ký bị xóa.
- **Xóa tài khoản:** `push_subscriptions`, `push_reminders` và `push_reminder_rate` xóa theo `auth.users` (on delete cascade), không cần thêm bước vào `prepare_account_deletion`.
- **Tắt tạm thời:** `select cron.unschedule('nhip-send-reminders');`. Bật lại bằng lệnh `cron.schedule` trong migration.
