-- Chống "xóa tài khoản rồi đăng nhập lại" để nhận lại lượt dùng thử, lượt tặng góp ý và suất tài khoản mới trong ngày.
-- Đăng nhập lại cùng tài khoản Google sau khi xóa tạo auth.users mới (id mới), nên mọi thứ gắn theo user_id đều mất.
-- Migration này giữ dấu danh tính đã băm (không khóa ngoại tới auth.users), sống qua lần xóa tài khoản.
--
-- Băm gì: sub Google (auth.identities.provider_id, provider = 'google') và email viết thường. Mỗi tài khoản có 1–3 băm.
--   HMAC-SHA256 với secret 'trial_identity_salt' trong Vault. Thiếu secret thì dùng SHA-256 không salt có tiền tố miền:
--   vẫn chặn được farm nhưng ai có bản dump DB và danh sách email có thể dò ra email nào từng dùng thử. TẠO SECRET TRƯỚC
--   khi áp migration và KHÔNG đổi về sau (đổi salt làm mọi băm cũ không khớp nữa). Xem docs/DEPLOY.md.
-- Ghi khi nào: lần nhận lượt thử đầu tiên (reserve_beta_ai_turn) và trước khi xóa tài khoản (prepare_account_deletion).
--   Lượt thử còn lại, ngày nhận suất và cờ lượt tặng được chốt lúc hồ sơ bị xóa (trigger trên profiles), user_id bỏ trống.
-- Người quay lại nhận: đúng số lượt thử còn lại lúc xóa (thường là 0), giữ cờ lượt tặng góp ý và ngày nhận suất cũ
--   (không chiếm suất mới trong new_trial_accounts_per_day). Lượt mua (ai_paid_credits) không bao giờ bị đụng tới;
--   mã đã nạp vẫn ở lại với tài khoản đã xóa như trước.
-- Áp SAU 20261130120000_ai_credit_keys.sql. Không cần đổi backend.
begin;

create extension if not exists pgcrypto with schema extensions;

-- 1. Sổ danh tính đã băm. Chỉ các hàm bên dưới và chủ DB đọc ghi.
create table if not exists public.trial_identity_claims (
  identity_hash text primary key check (identity_hash ~ '^[0-9a-f]{64}$'),
  -- Tài khoản đang sống giữ danh tính này; bỏ trống khi tài khoản bị xóa. Không khóa ngoại để hàng sống qua lần xóa.
  user_id uuid,
  -- Ngày (giờ Việt Nam) danh tính nhận suất dùng thử đầu tiên; null nếu chưa từng nhận.
  trial_claimed_on date,
  -- Lượt thử còn lại lúc tài khoản bị xóa (ai_credits - ai_used, không âm). Null khi tài khoản còn sống.
  trial_remaining integer check (trial_remaining >= 0),
  feedback_bonus_granted boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists trial_identity_claims_user_id_idx
  on public.trial_identity_claims (user_id) where user_id is not null;

alter table public.trial_identity_claims enable row level security;
revoke all on table public.trial_identity_claims from public, anon, authenticated, service_role;

-- 2. Băm một định danh. p_kind: 'google' (sub) hoặc 'email'. Chuẩn hóa: bỏ khoảng trắng hai đầu, viết thường.
-- Chủ DB tra cứu trong SQL Editor: select public.trial_identity_hash('email', 'ten@gmail.com');
create or replace function public.trial_identity_hash(p_kind text, p_value text)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_value text := lower(btrim(coalesce(p_value, '')));
  v_salt text;
begin
  if p_kind is null or p_kind not in ('google', 'email') or v_value = '' then
    return null;
  end if;
  select decrypted_secret into v_salt from vault.decrypted_secrets where name = 'trial_identity_salt' limit 1;
  if coalesce(v_salt, '') = '' then
    return encode(extensions.digest('nhip.trial_identity.v1:' || p_kind || ':' || v_value, 'sha256'), 'hex');
  end if;
  return encode(extensions.hmac('nhip.trial_identity.v1:' || p_kind || ':' || v_value, v_salt, 'sha256'), 'hex');
end;
$$;

-- 3. Mọi băm của một tài khoản, đã sắp xếp, không trùng.
-- Nguồn tin cậy: email đã xác nhận, identity Google (sub và email do Google trả). Người dùng không tự sửa được các nguồn này.
-- p_at_signup: lúc trigger tạo hồ sơ chạy, Supabase Auth chưa chèn auth.identities và có thể chưa đặt email_confirmed_at.
-- Khi đó dùng thêm email và sub trong metadata, nhưng chỉ khi raw_app_meta_data.provider = 'google' (Auth đặt, người dùng
-- không sửa được) nên đều do Google trả về.
create or replace function public.trial_identity_hashes(p_user_id uuid, p_at_signup boolean)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct s.h order by s.h), '{}'::text[])
  from (
    select public.trial_identity_hash('email', u.email) as h
    from auth.users u
    where u.id = p_user_id
      and (u.email_confirmed_at is not null
           or (p_at_signup and u.raw_app_meta_data ->> 'provider' = 'google'))
    union all
    select public.trial_identity_hash('google', i.provider_id)
    from auth.identities i
    where i.user_id = p_user_id and i.provider = 'google'
    union all
    select public.trial_identity_hash('email', i.identity_data ->> 'email')
    from auth.identities i
    where i.user_id = p_user_id and i.provider = 'google'
    union all
    select public.trial_identity_hash('google', u.raw_user_meta_data ->> 'sub')
    from auth.users u
    where p_at_signup and u.id = p_user_id and u.raw_app_meta_data ->> 'provider' = 'google'
  ) s
  where s.h is not null;
$$;

-- 4. Ghi (hoặc nhận lại) các băm cho tài khoản đang sống. Giữ ngày nhận suất sớm nhất.
-- Người gọi phải chạy trial_identity_apply trước để hàng của tài khoản đã xóa được áp vào hồ sơ trước khi bị ghi đè.
create or replace function public.trial_identity_register(p_user_id uuid, p_claimed_on date, p_hashes text[] default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hashes text[] := coalesce(p_hashes, public.trial_identity_hashes(p_user_id, false));
  v_rows integer;
begin
  if p_user_id is null or cardinality(v_hashes) = 0 then
    return 0;
  end if;
  insert into public.trial_identity_claims as c (identity_hash, user_id, trial_claimed_on)
  select h, p_user_id, p_claimed_on from unnest(v_hashes) as h order by h
  on conflict (identity_hash) do update
  set user_id = excluded.user_id,
      trial_claimed_on = least(c.trial_claimed_on, excluded.trial_claimed_on),
      trial_remaining = null,
      updated_at = now();
  get diagnostics v_rows = row_count;
  return v_rows;
end;
$$;

-- 5. Tài khoản có danh tính đã gặp ở tài khoản khác (đã xóa, hoặc chưa chốt được) thì áp trạng thái cũ vào hồ sơ:
-- ai_credits = lượt thử còn lại lúc xóa (lúc đăng ký đặt đúng số đó; về sau chỉ giảm, không tăng), giữ cờ lượt tặng và
-- ngày nhận suất. Hàng chưa chốt (user_id khác, trigger xóa chưa chạy) coi như còn 0 lượt và đã nhận lượt tặng.
-- Không đụng ai_paid_credits, ai_used. Trả true nếu là người quay lại.
create or replace function public.trial_identity_apply(p_user_id uuid, p_at_signup boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hashes text[];
  v_found integer;
  v_remaining integer;
  v_claimed date;
  v_bonus boolean;
begin
  if p_user_id is null then
    return false;
  end if;
  v_hashes := public.trial_identity_hashes(p_user_id, coalesce(p_at_signup, false));
  if cardinality(v_hashes) = 0 then
    return false;
  end if;

  -- Khóa theo thứ tự băm để hai giao dịch chạm cùng danh tính không khóa chéo nhau.
  perform 1 from public.trial_identity_claims
  where identity_hash = any(v_hashes)
  order by identity_hash
  for update;

  select count(*),
         min(case when c.user_id is null then coalesce(c.trial_remaining, 0) else 0 end),
         min(c.trial_claimed_on),
         bool_or(c.user_id is not null or c.feedback_bonus_granted)
    into v_found, v_remaining, v_claimed, v_bonus
  from public.trial_identity_claims c
  where c.identity_hash = any(v_hashes)
    and c.user_id is distinct from p_user_id;
  if v_found = 0 then
    return false;
  end if;

  update public.profiles
  set ai_credits = case when p_at_signup and ai_used = 0 then v_remaining else least(ai_credits, v_remaining) end,
      feedback_bonus_granted = feedback_bonus_granted or v_bonus,
      trial_claimed_on = least(trial_claimed_on, v_claimed),
      updated_at = now()
  where user_id = p_user_id;

  -- Gom mọi băm (cũ và mới, ví dụ email đổi) về tài khoản này để lần xóa sau chốt đủ.
  perform public.trial_identity_register(p_user_id, v_claimed, v_hashes);
  return true;
end;
$$;

-- 6. Chốt trạng thái khi hồ sơ bị xóa (xóa auth user kéo theo profiles). Lỗi ở đây không được chặn việc xóa tài khoản;
-- nếu lỡ không chốt, hàng giữ user_id cũ và bị coi là còn 0 lượt, đã nhận lượt tặng.
create or replace function public.trial_identity_profile_deleted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    update public.trial_identity_claims
    set user_id = null,
        trial_remaining = greatest(0, old.ai_credits - old.ai_used),
        trial_claimed_on = least(trial_claimed_on, old.trial_claimed_on),
        feedback_bonus_granted = feedback_bonus_granted or old.feedback_bonus_granted,
        updated_at = now()
    where user_id = old.user_id;
  exception when others then
    raise warning 'trial_identity_profile_deleted failed: %', sqlstate;
  end;
  return old;
end;
$$;

drop trigger if exists trial_identity_profile_deleted on public.profiles;
create trigger trial_identity_profile_deleted
  after delete on public.profiles
  for each row execute function public.trial_identity_profile_deleted();

-- 7. Tạo hồ sơ khi đăng nhập lần đầu: như cũ, thêm bước nhận diện người quay lại để app hiện đúng số lượt ngay.
-- Lỗi ở bước nhận diện không được chặn đăng ký; reserve_beta_ai_turn kiểm lại trước lượt thử đầu tiên.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_avatar text;
  v_rows integer;
begin
  v_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    split_part(coalesce(new.email, ''), '@', 1)
  );
  v_avatar := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'avatar_url'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'picture'), '')
  );

  insert into public.profiles (user_id, display_name, avatar_url)
  values (new.id, nullif(v_name, ''), v_avatar)
  on conflict (user_id) do nothing;
  get diagnostics v_rows = row_count;

  if v_rows = 1 then
    begin
      perform public.trial_identity_apply(new.id, true);
    exception when others then
      raise warning 'trial_identity_apply at signup failed: %', sqlstate;
    end;
  end if;

  return new;
end;
$$;

-- 8. Trước khi backend xóa auth user: như cũ, thêm ghi dấu danh tính. Lỗi ở bước ghi dấu không chặn việc xóa tài khoản.
create or replace function public.prepare_account_deletion(p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user_id is null then
    return false;
  end if;
  perform 1 from public.beta_ai_switch where singleton for update;

  begin
    perform public.trial_identity_apply(p_user_id, false);
    perform public.trial_identity_register(
      p_user_id,
      (select trial_claimed_on from public.profiles where user_id = p_user_id)
    );
  exception when others then
    raise warning 'trial identity at account deletion failed: %', sqlstate;
  end;

  update public.feedback set contact = null where user_id = p_user_id;
  update public.beta_ai_turns
  set user_id = '00000000-0000-0000-0000-000000000000',
      request_id = gen_random_uuid(),
      lease_id = gen_random_uuid(),
      ip_hash = ''
  where user_id = p_user_id;
  return true;
end;
$$;

-- 9. Nhận lượt: như bản 20261130120000, thêm hai bước (đánh dấu "-- [P5]").
-- Chưa nhận suất thử thì kiểm danh tính trước khi xét lượt; nhận suất thử lần đầu thì ghi dấu danh tính.
-- Lỗi ở hai bước này làm hàm báo lỗi (đóng an toàn về tiền), không âm thầm cấp lượt thử.
create or replace function public.reserve_beta_ai_turn(
  p_user_id uuid,
  p_request_id uuid,
  p_lease_id uuid,
  p_device_hash text,
  p_ip_hash text,
  p_reserved_micros bigint,
  p_max_accounts_per_device integer,
  p_ip_daily_limit integer
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz;
  v_day date;
  v_switch public.beta_ai_switch%rowtype;
  v_profile public.profiles%rowtype;
  v_turn public.beta_ai_turns%rowtype;
  v_spend record;
  v_metered boolean;
  v_paid boolean;
  v_trial boolean;
  v_first_claim boolean;
  v_reason text;
  v_quota jsonb;
begin
  if p_user_id is null or p_request_id is null or p_lease_id is null
     or p_reserved_micros is null or p_reserved_micros < 0
     or p_max_accounts_per_device is null or p_max_accounts_per_device not between 1 and 2
     or p_ip_daily_limit is null or p_ip_daily_limit not between 1 and 40
     or p_device_hash is null or p_device_hash !~ '^(|[0-9a-f]{64})$'
     or p_ip_hash is null or p_ip_hash !~ '^(|[0-9a-f]{64})$' then
    return jsonb_build_object('ok', false, 'reason', 'unavailable');
  end if;

  -- Cùng một khóa cho nhận lượt, gia hạn, đối soát và công tắc. Kiểm và ghi diễn ra trong một giao dịch.
  select * into v_switch from public.beta_ai_switch where singleton for update;
  if not found or v_switch.enabled is distinct from true then
    return jsonb_build_object('ok', false, 'reason', 'ai_paused');
  end if;
  v_now := clock_timestamp();
  v_day := (v_now at time zone 'Asia/Ho_Chi_Minh')::date;

  insert into public.profiles (user_id) values (p_user_id) on conflict (user_id) do nothing;
  select * into strict v_profile from public.profiles where user_id = p_user_id for update;
  -- [P5] Danh tính đã nhận lượt thử ở tài khoản đã xóa: áp lượt thử còn lại cũ trước khi xét lượt.
  if v_profile.trial_claimed_on is null and not v_profile.ai_trial_exempt and v_profile.plan <> 'pro' then
    if public.trial_identity_apply(p_user_id, false) then
      select * into strict v_profile from public.profiles where user_id = p_user_id;
    end if;
  end if;
  -- Tài khoản bị trừ lượt: không miễn lượt thử, không phải pro.
  v_metered := not v_profile.ai_trial_exempt and v_profile.plan <> 'pro';
  -- Lượt thử dùng trước. Hết lượt thử mà còn lượt mua thì lượt này là lượt trả phí.
  v_paid := v_metered and v_profile.ai_used >= v_profile.ai_credits
    and v_profile.ai_used < v_profile.ai_credits + v_profile.ai_paid_credits;
  v_trial := v_metered and not v_paid;
  v_quota := public.beta_ai_quota(v_profile);

  select * into v_turn from public.beta_ai_turns where user_id = p_user_id and request_id = p_request_id;
  if found then
    if v_turn.settled_at is null and v_turn.expires_at > v_now then
      -- Cùng lease nghĩa là chính backend gửi lại sau lỗi mạng; dự trù có thể đã được gia hạn nên không so khoản dự trù.
      if v_turn.lease_id = p_lease_id then
        return jsonb_build_object('ok', true, 'quota', v_quota);
      end if;
      return jsonb_build_object('ok', false, 'reason', 'turn_in_progress', 'quota', v_quota);
    end if;
    return jsonb_build_object('ok', false, 'reason', 'turn_already_seen', 'quota', v_quota);
  end if;

  -- Chặn chung cho mọi nhóm.
  if exists (
    select 1 from public.beta_ai_turns where user_id = p_user_id and settled_at is null and expires_at > v_now
  ) then
    v_reason := 'turn_in_progress';
  elsif v_metered and v_profile.ai_used >= v_profile.ai_credits + v_profile.ai_paid_credits then
    v_reason := 'no_credits';
  elsif (select count(*) from public.beta_ai_turns where user_id = p_user_id and admitted_at > v_now - interval '1 minute') >= 3 then
    v_reason := 'account_rate';
  elsif p_ip_hash <> '' and (
    select count(*) from public.beta_ai_turns where ip_hash = p_ip_hash and day = v_day
  ) >= p_ip_daily_limit then
    v_reason := 'ip_limit';
  end if;
  if v_reason is not null then
    return jsonb_build_object('ok', false, 'reason', v_reason, 'quota', v_quota);
  end if;

  -- Chống lạm dụng lượt thử. Đây vẫn chỉ là giới hạn mềm.
  if v_trial then
    if p_device_hash = '' then
      v_reason := 'device_required';
    elsif not exists (
      select 1 from public.ai_device_claims where device_hash = p_device_hash and user_id = p_user_id
    ) and (select count(*) from public.ai_device_claims where device_hash = p_device_hash) >= p_max_accounts_per_device then
      v_reason := 'device_limit';
    elsif v_profile.trial_claimed_on is null and (
      select count(*) from public.profiles where trial_claimed_on = v_day
    ) >= v_switch.new_trial_accounts_per_day then
      v_reason := 'trial_full';
    end if;
  end if;

  select * into v_spend from public.beta_ai_spend(v_day);
  if v_reason is null and not v_paid then
    if v_spend.total_micros + p_reserved_micros > v_switch.total_cap_micros or v_spend.total_micros >= v_switch.total_cap_micros then
      v_reason := 'beta_budget';
    elsif v_spend.daily_micros + p_reserved_micros > v_switch.daily_cap_micros or v_spend.daily_micros >= v_switch.daily_cap_micros then
      v_reason := 'daily_budget';
    end if;
  end if;

  if v_reason is not null then
    -- Người đã mua lượt (còn nguyên lượt mua vì lượt thử chưa hết) không bị chặn của lượt thử: lượt này tính vào nhóm trả phí.
    if v_trial and v_profile.ai_paid_credits > 0 then
      v_trial := false;
      v_paid := true;
      v_reason := null;
    else
      return jsonb_build_object('ok', false, 'reason', v_reason, 'quota', v_quota);
    end if;
  end if;

  if v_paid and (
    v_spend.paid_daily_micros + p_reserved_micros > v_switch.paid_daily_cap_micros
    or v_spend.paid_daily_micros >= v_switch.paid_daily_cap_micros
  ) then
    return jsonb_build_object('ok', false, 'reason', 'paid_daily_budget', 'quota', v_quota);
  end if;

  insert into public.beta_ai_turns
    (user_id, request_id, lease_id, ip_hash, day, admitted_at, expires_at, reserved_micros, trial_charged, paid)
  values
    (p_user_id, p_request_id, p_lease_id, p_ip_hash, v_day, v_now, v_now + interval '3 minutes', p_reserved_micros,
     not v_profile.ai_trial_exempt, v_paid);
  if not v_profile.ai_trial_exempt then
    if v_trial then
      insert into public.ai_device_claims (device_hash, user_id) values (p_device_hash, p_user_id) on conflict do nothing;
    end if;
    v_first_claim := v_trial and v_profile.trial_claimed_on is null;
    update public.profiles
    set ai_used = ai_used + 1,
        trial_claimed_on = case when v_trial then coalesce(trial_claimed_on, v_day) else trial_claimed_on end,
        updated_at = v_now
    where user_id = p_user_id returning * into v_profile;
    -- [P5] Nhận suất thử lần đầu: ghi dấu danh tính để xóa tài khoản theo đường nào cũng không nhận lại được.
    if v_first_claim then
      perform public.trial_identity_register(p_user_id, v_day);
    end if;
  end if;

  return jsonb_build_object('ok', true, 'quota', public.beta_ai_quota(v_profile));
end;
$$;

-- 10. Quyền. Hàm mới chỉ chạy bên trong các hàm SECURITY DEFINER (quyền chủ DB) hoặc trong SQL Editor.
revoke all on function public.trial_identity_hash(text, text) from public, anon, authenticated, service_role;
revoke all on function public.trial_identity_hashes(uuid, boolean) from public, anon, authenticated, service_role;
revoke all on function public.trial_identity_register(uuid, date, text[]) from public, anon, authenticated, service_role;
revoke all on function public.trial_identity_apply(uuid, boolean) from public, anon, authenticated, service_role;
revoke all on function public.trial_identity_profile_deleted() from public, anon, authenticated, service_role;
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.prepare_account_deletion(uuid) from public, anon, authenticated;
revoke all on function public.reserve_beta_ai_turn(uuid, uuid, uuid, text, text, bigint, integer, integer) from public, anon, authenticated;
grant execute on function public.prepare_account_deletion(uuid) to service_role;
grant execute on function public.reserve_beta_ai_turn(uuid, uuid, uuid, text, text, bigint, integer, integer) to service_role;

-- 11. Ghi dấu cho tài khoản hiện có đã đụng tới lượt thử, lượt tặng hoặc đã dùng lượt (chạy lại không tạo trùng).
-- Tài khoản bị xóa TRƯỚC migration này không còn dấu nên có thể nhận lại lượt thử một lần.
do $$
declare
  r record;
begin
  if not exists (
    select 1 from vault.decrypted_secrets where name = 'trial_identity_salt' and coalesce(decrypted_secret, '') <> ''
  ) then
    raise warning 'Chưa có secret trial_identity_salt trong Vault: băm danh tính dùng SHA-256 không salt. Xem docs/DEPLOY.md.';
  end if;
  for r in
    select user_id, trial_claimed_on
    from public.profiles
    where trial_claimed_on is not null or feedback_bonus_granted or ai_used > 0
  loop
    -- Lần áp đầu chưa có hàng của tài khoản đã xóa nên apply không đổi gì; chạy lại về sau thì không ghi đè hàng đã chốt.
    perform public.trial_identity_apply(r.user_id, false);
    perform public.trial_identity_register(
      r.user_id, (select p.trial_claimed_on from public.profiles p where p.user_id = r.user_id)
    );
  end loop;
end;
$$;

commit;
