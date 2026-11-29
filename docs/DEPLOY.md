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
> Để tăng lượt AI cho một người dùng cụ thể, mở **Table Editor → `profiles`** và tăng cột `ai_credits` (hoặc đổi `plan` thành `pro`). Để đọc góp ý người dùng Threads, mở **Table Editor → `feedback`**.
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
   - **Variables**:
     - `OPENAI_MODEL` = `gpt-6.1-terra` *(hoặc model bạn muốn)*
     - `OPENAI_REASONING_EFFORT` = `medium` *(hoặc `low` để nhanh và rẻ hơn)*
     - `SUPABASE_URL` = `https://veupiwccwwfwyyemwyio.supabase.co`
     - `ALLOWED_ORIGINS` = `https://<domain-vercel-cua-ban>.vercel.app`
     - `DEPLOYMENT` = `beta`
     - `FORWARDED_ALLOW_IPS` = chỉ các địa chỉ proxy mà nhà cung cấp xác nhận. Không dùng `*`.
     - `RATE_LIMIT` = `10/minute`
     - `IP_DAILY_AI_LIMIT` = `40`
     - `MAX_ACCOUNTS_PER_DEVICE` = `2`
     - `INPUT_USD_PER_MILLION` và `OUTPUT_USD_PER_MILLION` = giá Standard USD cho mỗi triệu token của model đang dùng. Ví dụ giá GPT‑6.1 Terra là `1` và `5` theo [trang model OpenAI](https://developers.openai.com/api/docs/models/gpt-6.1-terra). Kiểm lại giá khi đổi model hoặc trước khi mở beta.
     - `CACHED_USD_PER_MILLION` = giá token đầu vào trúng bộ nhớ đệm (ví dụ `0.05` hoặc `0.1`, kiểm trên trang giá). Để trống thì sổ tính token đệm theo giá đầy đủ, ghi cao hơn chi thực khoảng 2 lần.
     - `BETA_DAILY_CAP_MICROS` = trần ngày đang đặt ở `beta_ai_switch.daily_cap_micros` (mặc định `2000000`). Backend từ chối khởi động nếu dự trù 1 bước model lớn hơn 25% số này.
5. Kiểm tra endpoint sống: `https://<user>-<space>.hf.space/health` phải trả `{"ok": true, "auth": true, ...}`.
6. Dùng một tiến trình backend cho phiên duyệt LangGraph. Ngân sách và lượt dùng nằm trong Postgres nên giữ qua restart. Phiên duyệt đang mở trong bộ nhớ hết hiệu lực nếu tiến trình khởi động lại.
7. Chạy kiểm thử DB preview với AI giả trước. Khi thử model thật, dùng project OpenAI riêng cho pilot và cùng sổ ngân sách dùng cho vòng thử.

### Sổ ngân sách beta (từ migration `20261129100000_beta_ai_step_reserve.sql`)

**Áp migration `20261129100000_beta_ai_step_reserve.sql` và `20261129100100_account_security.sql` trước khi deploy backend mới.** Backend mới gọi `extend_beta_ai_turn`, `prepare_account_deletion` và gửi số token khi đối soát. Backend cũ vẫn chạy được sau migration.

- **Dự trù theo bước.** Khi nhận lượt, sổ chỉ giữ chỗ cho 1 bước model: đầu vào tối đa `MAX_MODEL_INPUT_BYTES` + 4096 token theo giá đầy đủ, cộng `MAX_MODEL_OUTPUT_TOKENS` token ra. Với giá 1/5 USD, mỗi bước khoảng 0,08 USD. Từ bước thứ 2, backend xin thêm 1 bước (`extend_beta_ai_turn`) ngay trước khi gọi model. Bị từ chối thì Trợ lý dừng gọn, báo "Trợ lý đã chạm giới hạn chi phí hôm nay" và vẫn giữ các đề xuất đã soạn.
- **Đối soát.** Lượt xong thì ghi chi phí đo từ token, token đệm tính theo `CACHED_USD_PER_MILLION`. Nếu không đo đủ mọi bước, hoặc lượt bị hủy, lỗi hay hết giờ, sổ ghi theo số bước đã gọi model nhân dự trù một bước. Chưa gọi model lần nào thì ghi 0. **Chỉ hoàn lượt dùng thử khi chưa gọi model.**
- **Trần trong Table Editor → `beta_ai_switch`.** Sửa trực tiếp, không cần migration:
  - `daily_cap_micros`: trần theo ngày Việt Nam, mặc định `2000000` = 2 USD. Đổi số này thì đổi cả `BETA_DAILY_CAP_MICROS` của Space.
  - `total_cap_micros`: trần cả đợt beta, mặc định `20000000` = 20 USD.
  - `new_trial_accounts_per_day`: số tài khoản mới được nhận lượt dùng thử mỗi ngày, mặc định `30`. Người đến sau vẫn dùng app bình thường; Trợ lý báo `trial_full`.
  - `enabled`: công tắc AI. Tắt thì lượt mới bị từ chối và lượt đang chạy dừng ở bước kế tiếp.
- **Xem chi phí:** view `beta_ai_daily_cost` (chỉ service role/quản trị đọc được) có số lượt, lượt đang mở, lượt hoàn, `spent_micros`/`spent_usd`, số bước model và token vào/đệm/ra theo ngày. Sau 2–3 ngày đầu, đo lại và chỉnh trần.
- **Lượt dùng thử:** tài khoản mới có 10 lượt (`profiles.ai_credits`). Góp ý đầu tiên dài từ 20 ký tự được cộng 5 lượt một lần (`profiles.feedback_bonus_granted`). Không có header `X-Nhip-Device` thì không cấp lượt thử (`device_required`). Duyệt đề xuất không tốn lượt.
- **Xóa tài khoản:** `POST /agent/account/delete` kèm Bearer JWT. Backend gỡ liên hệ trong `feedback`, ẩn danh `beta_ai_turns` (giữ chi phí để trần không bị nới), rồi xóa auth user bằng Admin API. `user_states` và `profiles` bị xóa theo.
- Mỗi tài khoản giới hạn 3 góp ý mỗi ngày, toàn hệ thống tối đa 300 góp ý mỗi ngày.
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
   - Đăng nhập bằng tài khoản thử mới. Kiểm đồng bộ giữa máy tính và điện thoại, 10 lượt AI ban đầu và từ chối khi hết lượt. Dùng lại cùng mã yêu cầu trong ca thử timeout để kiểm lượt chỉ được ghi nhận một lần.

## 4. Thử đọc giờ bận Google Calendar trên preview

1. Bật Google Calendar API trong project Google Cloud dùng cho OAuth preview. Dùng URL preview ổn định và thêm đường dẫn `/lich` của URL đó vào danh sách redirect được phép trong Supabase.
2. Chỉ đặt `VITE_GOOGLE_CALENDAR_PREVIEW=true` ở môi trường Preview của Vercel và build lại. Trong Nhịp, đăng nhập Google, mở Cài đặt và chọn **Kết nối Google Calendar**. Bước này xin quyền `calendar.freebusy` riêng để đọc giờ bận của lịch chính.
3. Kiểm một khung qua nửa đêm, khung trùng nhau và khung bận đúng lúc đề xuất xếp việc. Xác nhận cả Xếp nhanh và Trợ lý tránh các khung đó, kể cả khi dữ liệu mới được đọc sau lúc tạo đề xuất.
4. Kiểm hết quyền, đổi tài khoản và **Ngắt kết nối trong Nhịp**. Ngắt kết nối xóa các khung bận trong Nhịp và dừng đọc tiếp. Nếu muốn thu hồi luôn quyền Google, quản lý quyền của ứng dụng trong tài khoản Google.

Khi dùng Trợ lý, dữ liệu Calendar của tích hợp này chỉ gồm ngày và khoảng giờ bận. Tên sự kiện và token Google không được đưa vào yêu cầu Trợ lý. Kiểm quy trình xác minh OAuth trước khi bật tính năng cho người dùng ngoài nhóm test.
