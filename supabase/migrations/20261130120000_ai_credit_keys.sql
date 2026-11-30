-- Bán gói lượt Trợ lý bằng mã (key) NHIP-XXXX-XXXX-XXXX và tách trần chi phí của lượt trả phí khỏi lượt thử.
-- Áp SAU 20261129100000_beta_ai_step_reserve.sql, 20261129100100_account_security.sql và 20261130090000_push_reminders.sql,
-- và TRƯỚC khi deploy backend đọc cột ai_paid_credits.
--
-- Quy ước lượt:
--   ai_credits      lượt thử (kể cả lượt tặng góp ý)
--   ai_paid_credits lượt mua bằng mã, không hết hạn
--   ai_used         mọi lượt đã dùng
--   còn lại = ai_credits + ai_paid_credits - ai_used (không âm). Lượt thử dùng trước, hết lượt thử mới trừ vào lượt mua.
-- Lượt trả phí (beta_ai_turns.paid) không tính vào trần ngày/tổng của lượt thử, chỉ chịu paid_daily_cap_micros.
begin;

create extension if not exists pgcrypto with schema extensions;

-- 1. Cột lượt mua. Client chỉ có quyền select trên profiles nên không tự sửa được.
alter table public.profiles
  add column ai_paid_credits integer not null default 0 check (ai_paid_credits >= 0);

-- 2. Trần riêng cho lượt trả phí, chống sự cố (vòng lặp, giá model đổi). Sửa trong Table Editor.
alter table public.beta_ai_switch
  add column paid_daily_cap_micros bigint not null default 10000000 check (paid_daily_cap_micros >= 0);

-- 3. Nhóm của lượt trong sổ. trial_charged vẫn nghĩa là "lượt này đã cộng vào ai_used" (cả lượt thử lẫn lượt trả phí).
alter table public.beta_ai_turns add column paid boolean not null default false;

-- 4. JSON lượt dùng chung cho reserve/settle/redeem.
create function public.beta_ai_quota(p public.profiles)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'plan', p.plan,
    'credits', p.ai_credits,
    'paid_credits', p.ai_paid_credits,
    'used', p.ai_used,
    'trial_exempt', p.ai_trial_exempt,
    'remaining', case
      when p.ai_trial_exempt or p.plan = 'pro' then 999
      else greatest(0, p.ai_credits + p.ai_paid_credits - p.ai_used)
    end
  );
$$;
revoke all on function public.beta_ai_quota(public.profiles) from public, anon, authenticated, service_role;

-- 5. Chi tiêu theo nhóm. total/daily chỉ gồm lượt không trả phí (lượt thử, chủ dự án, pro); paid_daily là lượt trả phí.
drop function public.beta_ai_spend(date);
create function public.beta_ai_spend(
  p_day date,
  out total_micros bigint,
  out daily_micros bigint,
  out paid_daily_micros bigint
)
language sql
stable
set search_path = ''
as $$
  select coalesce(sum(coalesce(used_micros, reserved_micros)) filter (where not paid), 0)::bigint,
         coalesce(sum(coalesce(used_micros, reserved_micros)) filter (
           where not paid and (
             day = p_day or (coalesce(settled_at, expires_at) at time zone 'Asia/Ho_Chi_Minh')::date = p_day
           )
         ), 0)::bigint,
         coalesce(sum(coalesce(used_micros, reserved_micros)) filter (
           where paid and (
             day = p_day or (coalesce(settled_at, expires_at) at time zone 'Asia/Ho_Chi_Minh')::date = p_day
           )
         ), 0)::bigint
  from public.beta_ai_turns;
$$;
revoke all on function public.beta_ai_spend(date) from public, anon, authenticated, service_role;

-- 6. Nhận lượt.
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
    update public.profiles
    set ai_used = ai_used + 1,
        trial_claimed_on = case when v_trial then coalesce(trial_claimed_on, v_day) else trial_claimed_on end,
        updated_at = v_now
    where user_id = p_user_id returning * into v_profile;
  end if;

  return jsonb_build_object('ok', true, 'quota', public.beta_ai_quota(v_profile));
end;
$$;

-- 7. Gia hạn một bước: kiểm trần đúng nhóm của lượt.
create or replace function public.extend_beta_ai_turn(
  p_user_id uuid,
  p_request_id uuid,
  p_lease_id uuid,
  p_extra_micros bigint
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
  v_turn public.beta_ai_turns%rowtype;
  v_spend record;
  v_reserved bigint;
begin
  if p_user_id is null or p_request_id is null or p_lease_id is null
     or p_extra_micros is null or p_extra_micros < 0 then
    return jsonb_build_object('ok', false, 'reason', 'unavailable');
  end if;

  select * into v_switch from public.beta_ai_switch where singleton for update;
  if not found or v_switch.enabled is distinct from true then
    return jsonb_build_object('ok', false, 'reason', 'ai_paused');
  end if;
  v_now := clock_timestamp();
  v_day := (v_now at time zone 'Asia/Ho_Chi_Minh')::date;

  select * into v_turn from public.beta_ai_turns
  where user_id = p_user_id and request_id = p_request_id and lease_id = p_lease_id for update;
  if not found or v_turn.settled_at is not null or v_turn.expires_at <= v_now then
    return jsonb_build_object('ok', false, 'reason', 'turn_closed');
  end if;

  select * into v_spend from public.beta_ai_spend(v_day);
  if v_turn.paid then
    if v_spend.paid_daily_micros + p_extra_micros > v_switch.paid_daily_cap_micros then
      return jsonb_build_object('ok', false, 'reason', 'paid_daily_budget');
    end if;
  elsif v_spend.total_micros + p_extra_micros > v_switch.total_cap_micros then
    return jsonb_build_object('ok', false, 'reason', 'beta_budget');
  elsif v_spend.daily_micros + p_extra_micros > v_switch.daily_cap_micros then
    return jsonb_build_object('ok', false, 'reason', 'daily_budget');
  end if;

  update public.beta_ai_turns set reserved_micros = reserved_micros + p_extra_micros
  where user_id = p_user_id and request_id = p_request_id
  returning reserved_micros into v_reserved;
  return jsonb_build_object('ok', true, 'reserved_micros', v_reserved);
end;
$$;

-- 8. Đối soát. Hoàn lượt (chưa gọi model) trừ lại ai_used: vì lượt thử luôn dùng trước nên lượt hoàn tự về đúng nhóm.
create or replace function public.settle_beta_ai_turn(
  p_user_id uuid,
  p_request_id uuid,
  p_lease_id uuid,
  p_used_micros bigint,
  p_refund boolean,
  p_model_calls integer default null,
  p_input_tokens bigint default null,
  p_cached_tokens bigint default null,
  p_output_tokens bigint default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_turn public.beta_ai_turns%rowtype;
  v_profile public.profiles%rowtype;
  v_refund boolean;
begin
  if p_refund is null or p_used_micros < 0 or p_model_calls < 0
     or p_input_tokens < 0 or p_cached_tokens < 0 or p_output_tokens < 0 then
    return null;
  end if;
  perform 1 from public.beta_ai_switch where singleton for update;
  select * into v_turn from public.beta_ai_turns
  where user_id = p_user_id and request_id = p_request_id and lease_id = p_lease_id for update;
  if not found then return null; end if;

  if v_turn.settled_at is null then
    -- Chỉ hoàn lượt khi chưa gọi model lần nào.
    v_refund := p_refund and v_turn.trial_charged and coalesce(p_model_calls, 0) = 0;
    update public.beta_ai_turns
    set used_micros = p_used_micros,
        settled_at = clock_timestamp(),
        refunded = v_refund,
        model_calls = p_model_calls,
        input_tokens = p_input_tokens,
        cached_tokens = p_cached_tokens,
        output_tokens = p_output_tokens
    where user_id = p_user_id and request_id = p_request_id;
    if v_refund then
      update public.profiles set ai_used = greatest(0, ai_used - 1), updated_at = clock_timestamp()
      where user_id = p_user_id;
    end if;
  end if;
  select * into v_profile from public.profiles where user_id = p_user_id;
  if not found then return null; end if;
  return public.beta_ai_quota(v_profile);
end;
$$;

revoke all on function public.reserve_beta_ai_turn(uuid, uuid, uuid, text, text, bigint, integer, integer) from public, anon, authenticated;
revoke all on function public.extend_beta_ai_turn(uuid, uuid, uuid, bigint) from public, anon, authenticated;
revoke all on function public.settle_beta_ai_turn(uuid, uuid, uuid, bigint, boolean, integer, bigint, bigint, bigint) from public, anon, authenticated;
grant execute on function public.reserve_beta_ai_turn(uuid, uuid, uuid, text, text, bigint, integer, integer) to service_role;
grant execute on function public.extend_beta_ai_turn(uuid, uuid, uuid, bigint) to service_role;
grant execute on function public.settle_beta_ai_turn(uuid, uuid, uuid, bigint, boolean, integer, bigint, bigint, bigint) to service_role;

-- 9. Bảng chi phí theo ngày: thêm số lượt và chi phí của nhóm trả phí (cột mới ở cuối, cột cũ giữ nguyên).
create or replace view public.beta_ai_daily_cost
with (security_invoker = true)
as
select
  day,
  count(*)::integer as turns,
  (count(*) filter (where settled_at is null))::integer as open_turns,
  (count(*) filter (where refunded))::integer as refunded_turns,
  coalesce(sum(coalesce(used_micros, reserved_micros)), 0)::bigint as spent_micros,
  round(coalesce(sum(coalesce(used_micros, reserved_micros)), 0) / 1000000.0, 4) as spent_usd,
  coalesce(sum(model_calls), 0)::bigint as model_calls,
  coalesce(sum(input_tokens), 0)::bigint as input_tokens,
  coalesce(sum(cached_tokens), 0)::bigint as cached_tokens,
  coalesce(sum(output_tokens), 0)::bigint as output_tokens,
  (count(*) filter (where paid))::integer as paid_turns,
  coalesce(sum(coalesce(used_micros, reserved_micros)) filter (where paid), 0)::bigint as paid_spent_micros
from public.beta_ai_turns
group by day;

revoke all on table public.beta_ai_daily_cost from public, anon, authenticated;
grant select on table public.beta_ai_daily_cost to service_role;

-- 10. Mã gói lượt. Chỉ lưu băm SHA-256 (hex) của mã đã chuẩn hóa; mã gốc chỉ hiện một lần lúc tạo.
-- Xóa tài khoản giữ lại hàng mã (đã dùng) nhưng bỏ liên kết người nạp.
create table public.ai_credit_keys (
  id bigint generated always as identity primary key,
  code_hash text not null unique check (code_hash ~ '^[0-9a-f]{64}$'),
  credits integer not null check (credits between 1 and 1000),
  label text not null check (char_length(label) between 1 and 60),
  code_tail text not null check (code_tail ~ '^[2-9A-HJ-NP-Z]{4}$'),
  created_at timestamptz not null default now(),
  expires_at timestamptz,
  redeemed_by uuid references auth.users (id) on delete set null,
  redeemed_at timestamptz,
  check (redeemed_by is null or redeemed_at is not null)
);

create index ai_credit_keys_redeemed_by_idx on public.ai_credit_keys (redeemed_by, redeemed_at desc)
  where redeemed_by is not null;

alter table public.ai_credit_keys enable row level security;
revoke all on table public.ai_credit_keys from public, anon, authenticated, service_role;
grant select on table public.ai_credit_keys to service_role;

-- Lần nhập sai để giới hạn dò mã. Không ai ngoài hàm đọc ghi.
create table public.ai_credit_key_failures (
  user_id uuid not null references auth.users (id) on delete cascade,
  failed_at timestamptz not null default now()
);

create index ai_credit_key_failures_user_idx on public.ai_credit_key_failures (user_id, failed_at);

alter table public.ai_credit_key_failures enable row level security;
revoke all on table public.ai_credit_key_failures from public, anon, authenticated, service_role;

-- 11. Nhập mã. Chuẩn hóa: bỏ khoảng trắng, viết hoa; gõ liền không gạch nối cũng được.
-- Sai, đã dùng hay hết hạn đều trả 'invalid' để không lộ mã có tồn tại hay không.
-- Tối đa 5 lần sai trong 1 giờ cho mỗi tài khoản; quá thì từ chối cả mã đúng cho tới khi lần sai cũ nhất quá 1 giờ.
create function public.redeem_credit_key(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_now timestamptz := clock_timestamp();
  v_code text;
  v_credits integer;
  v_label text;
  v_ok boolean := false;
  v_profile public.profiles%rowtype;
  v_quota jsonb;
begin
  if v_user is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    return jsonb_build_object('ok', false, 'reason', 'not_signed_in');
  end if;

  -- Các lần nhập song song của cùng tài khoản được đếm lần lượt.
  perform pg_advisory_xact_lock(hashtextextended('nhip.credit_keys:' || v_user::text, 0));
  delete from public.ai_credit_key_failures where user_id = v_user and failed_at <= v_now - interval '1 hour';
  if (select count(*) from public.ai_credit_key_failures where user_id = v_user) >= 5 then
    return jsonb_build_object('ok', false, 'reason', 'rate_limited');
  end if;

  v_code := upper(regexp_replace(coalesce(left(p_code, 200), ''), '\s', '', 'g'));
  if v_code ~ '^NHIP[2-9A-HJ-NP-Z]{12}$' then
    v_code := 'NHIP-' || substr(v_code, 5, 4) || '-' || substr(v_code, 9, 4) || '-' || substr(v_code, 13, 4);
  end if;
  if v_code ~ '^NHIP-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$' then
    -- Cập nhật có điều kiện: hai phiên nhập cùng một mã thì phiên sau chờ khóa hàng rồi thấy mã đã dùng.
    update public.ai_credit_keys
    set redeemed_by = v_user, redeemed_at = v_now
    where code_hash = encode(extensions.digest(v_code, 'sha256'), 'hex')
      and redeemed_at is null
      and (expires_at is null or expires_at > v_now)
    returning credits, label into v_credits, v_label;
    v_ok := found;
  end if;

  if not v_ok then
    insert into public.ai_credit_key_failures (user_id, failed_at) values (v_user, v_now);
    return jsonb_build_object('ok', false, 'reason', 'invalid');
  end if;

  insert into public.profiles (user_id) values (v_user) on conflict (user_id) do nothing;
  update public.profiles
  set ai_paid_credits = ai_paid_credits + v_credits, updated_at = v_now
  where user_id = v_user
  returning * into v_profile;
  v_quota := public.beta_ai_quota(v_profile);
  return jsonb_build_object(
    'ok', true,
    'credits_added', v_credits,
    'label', v_label,
    'paid_credits', v_profile.ai_paid_credits,
    'remaining', (v_quota ->> 'remaining')::integer
  );
end;
$$;

revoke all on function public.redeem_credit_key(text) from public, anon, authenticated;
grant execute on function public.redeem_credit_key(text) to authenticated;

-- 12. Các mã chính người đang đăng nhập đã nạp, mới nhất trước.
create function public.my_credit_keys()
returns table (label text, credits integer, code_tail text, redeemed_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select k.label, k.credits, k.code_tail, k.redeemed_at
  from public.ai_credit_keys k
  where auth.uid() is not null
    and not coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false)
    and k.redeemed_by = auth.uid()
  order by k.redeemed_at desc, k.id desc
  limit 200;
$$;

revoke all on function public.my_credit_keys() from public, anon, authenticated;
grant execute on function public.my_credit_keys() to authenticated;

-- 13. Chủ dự án tạo mã trong SQL Editor: select * from public.admin_create_credit_keys(5, 60, 'Gói Nhẹ');
-- Mỗi mã 12 ký tự ngẫu nhiên từ bảng 32 chữ (60 bit). Mã gốc chỉ trả về một lần, bảng chỉ giữ băm.
create function public.admin_create_credit_keys(
  p_count integer,
  p_credits integer,
  p_label text,
  p_expires_at timestamptz default null
)
returns setof text
language plpgsql
security definer
set search_path = ''
as $$
declare
  c_alphabet constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  v_label text := btrim(coalesce(p_label, ''));
  v_bytes bytea;
  v_body text;
  v_code text;
  v_made integer := 0;
  v_rows integer;
begin
  if p_count is null or p_count not between 1 and 100 then
    raise exception 'p_count phải từ 1 đến 100' using errcode = '22023';
  end if;
  if p_credits is null or p_credits not between 1 and 1000 then
    raise exception 'p_credits phải từ 1 đến 1000' using errcode = '22023';
  end if;
  if char_length(v_label) not between 1 and 60 then
    raise exception 'p_label cần từ 1 đến 60 ký tự' using errcode = '22023';
  end if;
  if p_expires_at is not null and p_expires_at <= now() then
    raise exception 'p_expires_at phải ở tương lai' using errcode = '22023';
  end if;

  while v_made < p_count loop
    -- 256 chia hết cho 32 nên mỗi byte cho đúng 5 bit đều nhau.
    v_bytes := extensions.gen_random_bytes(12);
    v_body := '';
    for i in 0..11 loop
      v_body := v_body || substr(c_alphabet, (get_byte(v_bytes, i) % 32) + 1, 1);
    end loop;
    v_code := 'NHIP-' || substr(v_body, 1, 4) || '-' || substr(v_body, 5, 4) || '-' || substr(v_body, 9, 4);
    insert into public.ai_credit_keys (code_hash, credits, label, code_tail, expires_at)
    values (encode(extensions.digest(v_code, 'sha256'), 'hex'), p_credits, v_label, right(v_code, 4), p_expires_at)
    on conflict (code_hash) do nothing;
    get diagnostics v_rows = row_count;
    if v_rows = 1 then
      v_made := v_made + 1;
      return next v_code;
    end if;
  end loop;
  return;
end;
$$;

-- Chỉ chạy trong SQL Editor (quyền postgres). Không cho service_role: khóa đó nằm trên backend, lộ thì không in được mã.
revoke all on function public.admin_create_credit_keys(integer, integer, text, timestamptz) from public, anon, authenticated, service_role;

commit;
