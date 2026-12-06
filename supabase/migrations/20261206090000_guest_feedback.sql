-- Góp ý của khách chưa đăng nhập (bản live trước đợt đăng Threads).
-- Từ 20261127132403 bảng feedback chỉ nhận ghi qua submit_beta_feedback (tài khoản đã đăng nhập). Migration này mở
-- đúng một đường ghi cho role anon: hàm submit_guest_feedback (security definer). Không mở lại INSERT trực tiếp trên
-- bảng, không cho anon đọc bất cứ hàng nào; hàm chỉ trả về một mã trạng thái ngắn.
--
-- Chống lạm dụng (mọi giới hạn đều kiểm ở máy chủ, gọi thẳng REST bằng anon key cũng không vượt được):
--   * Nội dung: 3–1500 ký tự sau khi cắt khoảng trắng (thấp hơn 2000 của tài khoản), tối đa 2 liên kết,
--     liên hệ ≤ 160, trang phải bắt đầu bằng '/' và ≤ 120, loại thiết bị chỉ 'desktop' | 'mobile'.
--   * Theo IP (băm): 1 lượt/phút, 3 lượt/ngày. Theo mã thiết bị (băm): 1 lượt/phút, 3 lượt/ngày.
--     IP lấy từ header cf-connecting-ip, nếu thiếu thì phần tử đầu của x-forwarded-for; mã thiết bị do client gửi nên
--     chỉ là lớp phụ. Hai lớp này là "nỗ lực tốt nhất".
--   * Trần cứng cho toàn bộ khách: 10 lượt mỗi 10 phút và 100 lượt mỗi ngày (giờ Việt Nam). Kẻ phá có xoay IP và
--     thiết bị cũng chỉ ghi được tối đa 100 hàng × 1500 ký tự mỗi ngày. Góp ý của tài khoản đăng nhập vẫn còn chỗ vì
--     submit_beta_feedback chặn ở 300 hàng/ngày tính chung.
-- Riêng tư: không lưu IP hay mã thiết bị thô. Sổ feedback_guest_log chỉ giữ HMAC-SHA256 (salt 'feedback_guest_salt'
--   trong Vault, migration tự sinh nếu chưa có) và tự dọn hàng cũ hơn 2 ngày ở mỗi lần gọi.
-- Khóa: dùng chung advisory lock 38910263 với submit_beta_feedback để các bộ đếm ngày nhất quán.
-- Áp SAU 20261201090000_trial_identity_claims.sql (không phụ thuộc trực tiếp; giữ thứ tự tên tệp). Không cần đổi backend.
-- Client mới gọi hàm này; deploy client SAU khi áp migration (trước đó khách nhận thông báo "chưa gửi được").
begin;

create extension if not exists pgcrypto with schema extensions;

-- 1. Đánh dấu hàng do khách gửi để lọc khi đọc góp ý (user_id null còn có thể là tài khoản đã xóa).
alter table public.feedback add column if not exists guest boolean not null default false;

-- 2. Sổ đếm chống spam của khách. Chỉ hàm bên dưới, chủ DB và service_role (đọc/xóa) chạm tới.
create table if not exists public.feedback_guest_log (
  id bigint generated always as identity primary key,
  feedback_id bigint references public.feedback (id) on delete set null,
  ip_hash text check (ip_hash is null or ip_hash ~ '^[0-9a-f]{64}$'),
  device_hash text check (device_hash is null or device_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);

create index if not exists feedback_guest_log_created_idx on public.feedback_guest_log (created_at);
create index if not exists feedback_guest_log_ip_idx on public.feedback_guest_log (ip_hash, created_at) where ip_hash is not null;
create index if not exists feedback_guest_log_device_idx on public.feedback_guest_log (device_hash, created_at) where device_hash is not null;

alter table public.feedback_guest_log enable row level security;
revoke all on table public.feedback_guest_log from public, anon, authenticated;
grant select, delete on table public.feedback_guest_log to service_role;

-- 3. Salt HMAC trong Vault (idempotent, không ghi đè salt cũ).
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'feedback_guest_salt') then
    perform vault.create_secret(
      encode(extensions.gen_random_bytes(32), 'hex'),
      'feedback_guest_salt',
      'Salt băm IP và mã thiết bị cho góp ý của khách Nhịp'
    );
  end if;
end;
$$;

-- 4. Đường ghi duy nhất của khách. Trả về: 'ok' | 'invalid' | 'slow_down' | 'busy' | 'signed_in'.
create or replace function public.submit_guest_feedback(
  p_kind text, p_mood smallint, p_message text, p_contact text, p_page text, p_viewport text, p_device text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_msg text := btrim(coalesce(p_message, ''));
  v_contact text := nullif(btrim(coalesce(p_contact, '')), '');
  v_page text := nullif(btrim(coalesce(p_page, '')), '');
  v_device text := nullif(btrim(coalesce(p_device, '')), '');
  v_headers jsonb;
  v_ip text;
  v_salt text;
  v_ip_hash text;
  v_device_hash text;
  v_now timestamptz;
  v_start timestamptz;
  v_id bigint;
begin
  -- Tài khoản (kể cả phiên ẩn danh của Supabase Auth) đi đường submit_beta_feedback với giới hạn theo user.
  if auth.uid() is not null then
    return 'signed_in';
  end if;

  if p_kind is null or p_kind not in ('bug', 'idea', 'feeling')
      or (p_mood is not null and (p_mood < 0 or p_mood > 4))
      or char_length(v_msg) not between 3 and 1500
      or regexp_count(v_msg, '(https?://|www\.)', 1, 'i') > 2
      or (v_contact is not null and char_length(v_contact) > 160)
      or (v_page is not null and (char_length(v_page) > 120 or left(v_page, 1) <> '/'))
      or (p_viewport is not null and p_viewport not in ('desktop', 'mobile'))
      or (v_device is not null and char_length(v_device) > 128) then
    return 'invalid';
  end if;

  begin
    v_headers := nullif(current_setting('request.headers', true), '')::jsonb;
  exception when others then
    v_headers := null;
  end;
  v_ip := left(nullif(btrim(coalesce(
    v_headers ->> 'cf-connecting-ip',
    split_part(coalesce(v_headers ->> 'x-forwarded-for', ''), ',', 1)
  )), ''), 64);

  select decrypted_secret into v_salt from vault.decrypted_secrets where name = 'feedback_guest_salt' limit 1;
  if coalesce(v_salt, '') = '' then
    -- Thiếu secret: vẫn băm (có tiền tố miền) để không bao giờ lưu giá trị thô.
    v_ip_hash := case when v_ip is not null then encode(extensions.digest('nhip.guest_feedback.v1:ip:' || v_ip, 'sha256'), 'hex') end;
    v_device_hash := case when v_device is not null then encode(extensions.digest('nhip.guest_feedback.v1:device:' || v_device, 'sha256'), 'hex') end;
  else
    v_ip_hash := case when v_ip is not null then encode(extensions.hmac('nhip.guest_feedback.v1:ip:' || v_ip, v_salt, 'sha256'), 'hex') end;
    v_device_hash := case when v_device is not null then encode(extensions.hmac('nhip.guest_feedback.v1:device:' || v_device, v_salt, 'sha256'), 'hex') end;
  end if;

  perform pg_advisory_xact_lock(38910263);
  v_now := clock_timestamp();
  v_start := date_trunc('day', v_now at time zone 'Asia/Ho_Chi_Minh') at time zone 'Asia/Ho_Chi_Minh';

  delete from public.feedback_guest_log where created_at < v_now - interval '2 days';

  if (v_ip_hash is not null and (
        exists (select 1 from public.feedback_guest_log where ip_hash = v_ip_hash and created_at > v_now - interval '1 minute')
        or (select count(*) from public.feedback_guest_log where ip_hash = v_ip_hash and created_at >= v_start) >= 3))
     or (v_device_hash is not null and (
        exists (select 1 from public.feedback_guest_log where device_hash = v_device_hash and created_at > v_now - interval '1 minute')
        or (select count(*) from public.feedback_guest_log where device_hash = v_device_hash and created_at >= v_start) >= 3)) then
    return 'slow_down';
  end if;

  if (select count(*) from public.feedback_guest_log where created_at > v_now - interval '10 minutes') >= 10
      or (select count(*) from public.feedback_guest_log where created_at >= v_start) >= 100
      or (select count(*) from public.feedback where created_at >= v_start) >= 300 then
    return 'busy';
  end if;

  insert into public.feedback (user_id, kind, mood, message, contact, page, viewport, guest, created_at)
  values (null, p_kind, p_mood, v_msg, v_contact, v_page, p_viewport, true, v_now)
  returning id into v_id;
  insert into public.feedback_guest_log (feedback_id, ip_hash, device_hash, created_at)
  values (v_id, v_ip_hash, v_device_hash, v_now);
  return 'ok';
end;
$$;

-- Supabase cấp sẵn EXECUTE cho anon/authenticated trên hàm mới trong public: rút hết rồi chỉ cấp cho anon.
revoke all on function public.submit_guest_feedback(text, smallint, text, text, text, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.submit_guest_feedback(text, smallint, text, text, text, text, text) to anon;

commit;
