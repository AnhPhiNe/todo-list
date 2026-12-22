-- Trợ lý miễn phí 3 lượt mỗi ngày cho mỗi tài khoản (chủ dự án duyệt 21/12/2026).
--
-- * Lượt ngày: beta_ai_switch.free_daily_turns (mặc định 3), làm mới lúc 0h giờ Việt Nam, không cộng dồn.
--   profiles.ai_daily_day / ai_daily_used đếm lượt ngày đã dùng; khác ngày hôm nay thì coi như 0.
-- * Lượt ngày dùng trước. Hết lượt ngày thì dùng kho cũ nếu còn: lượt thử cũ còn lại (ai_credits - ai_used) rồi lượt mua
--   bằng mã (ai_paid_credits), y như trước. Tài khoản mới không còn lượt thử trọn đời (ai_credits mặc định 0).
-- * Chống lạm dụng giữ nguyên cho lượt ngày: cần mã thiết bị, mỗi thiết bị tối đa p_max_accounts_per_device tài khoản,
--   giới hạn IP mỗi ngày, 3 lượt/phút mỗi tài khoản, suất tài khoản mới mỗi ngày (new_trial_accounts_per_day).
-- * Xóa tài khoản rồi tạo lại trong ngày không có thêm lượt: lúc xóa, số lượt ngày đã dùng được chốt vào
--   trial_identity_claims (daily_day, daily_used); tài khoản mới cùng danh tính nhận lại đúng số đó.
-- * Trần chi phí: total_cap_micros nay là trần THÁNG (giờ Việt Nam) cho lượt không trả phí, đặt 30 USD. beta_ai_spend
--   trả total_micros là chi tiêu từ đầu tháng của p_day; các hàm đang so total_micros với total_cap_micros giữ nguyên.
-- * Lượt có ảnh bỏ (Trợ lý không nhận ảnh nữa): p_credits vẫn nhận 1..2 để backend cũ chạy được, lượt ngày chỉ trừ 1.
-- * get_beta_ai_quota(user): backend đọc số lượt (kể cả lượt ngày) qua hàm này thay vì tự tính từ profiles.
-- Áp SAU 20261212090000_agent_extension_receipts.sql. Backend mới đọc daily_limit/daily_used nếu có, chạy được với DB cũ.
begin;

-- 1. Cột mới.
alter table public.beta_ai_switch
  add column if not exists free_daily_turns integer not null default 3 check (free_daily_turns between 0 and 20);

alter table public.profiles
  add column if not exists ai_daily_day date,
  add column if not exists ai_daily_used integer not null default 0 check (ai_daily_used >= 0);
alter table public.profiles alter column ai_credits set default 0;

alter table public.beta_ai_turns
  add column if not exists charged_daily boolean not null default false;

alter table public.trial_identity_claims
  add column if not exists daily_day date,
  add column if not exists daily_used integer check (daily_used >= 0);

-- 2. Trần tháng.
update public.beta_ai_switch set total_cap_micros = 30000000 where singleton;
comment on column public.beta_ai_switch.total_cap_micros is
  'Trần chi phí lượt không trả phí trong một tháng (giờ Việt Nam), micro-USD. Từ 20261221090000 là trần tháng, không phải trọn đợt.';

create or replace function public.beta_ai_spend(
  p_day date,
  out total_micros bigint,
  out daily_micros bigint,
  out paid_daily_micros bigint
)
language sql
stable
set search_path = ''
as $$
  select coalesce(sum(coalesce(used_micros, reserved_micros)) filter (
           where not paid
             and day >= date_trunc('month', p_day)::date
             and day < (date_trunc('month', p_day) + interval '1 month')::date
         ), 0)::bigint,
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

-- 3. Số lượt trả về app và backend. remaining = lượt ngày còn lại + kho cũ còn lại.
create or replace function public.beta_ai_quota(p public.profiles)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with s as (
    select coalesce((select free_daily_turns from public.beta_ai_switch where singleton), 3) as lim,
           (now() at time zone 'Asia/Ho_Chi_Minh')::date as today
  ), d as (
    select s.lim, least(s.lim, case when p.ai_daily_day = s.today then p.ai_daily_used else 0 end) as used from s
  )
  select jsonb_build_object(
    'plan', p.plan,
    'credits', p.ai_credits,
    'paid_credits', p.ai_paid_credits,
    'used', p.ai_used,
    'trial_exempt', p.ai_trial_exempt,
    'daily_limit', d.lim,
    'daily_used', d.used,
    'remaining', case
      when p.ai_trial_exempt or p.plan = 'pro' then 999
      else (d.lim - d.used) + greatest(0, p.ai_credits + p.ai_paid_credits - p.ai_used)
    end
  )
  from d;
$$;
revoke all on function public.beta_ai_quota(public.profiles) from public, anon, authenticated, service_role;

create or replace function public.get_beta_ai_quota(p_user_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select public.beta_ai_quota(p) from public.profiles p where p.user_id = p_user_id;
$$;
revoke all on function public.get_beta_ai_quota(uuid) from public, anon, authenticated;
grant execute on function public.get_beta_ai_quota(uuid) to service_role;

-- 4. Nhận lượt.
create or replace function public.reserve_beta_ai_turn(
  p_user_id uuid,
  p_request_id uuid,
  p_lease_id uuid,
  p_device_hash text,
  p_ip_hash text,
  p_reserved_micros bigint,
  p_max_accounts_per_device integer,
  p_ip_daily_limit integer,
  p_credits integer default 1
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_now timestamptz;
  v_day date;
  v_switch public.beta_ai_switch%rowtype;
  v_profile public.profiles%rowtype;
  v_turn public.beta_ai_turns%rowtype;
  v_spend record;
  v_metered boolean;
  v_daily boolean;
  v_paid boolean;
  v_trial boolean;
  v_daily_used integer;
  v_daily_left integer;
  v_pool_left integer;
  v_first_claim boolean;
  v_slots_claimed integer;
  v_reason text;
  v_quota jsonb;
  v_charge integer;
begin
  if p_user_id is null or p_request_id is null or p_lease_id is null
     or p_reserved_micros is null or p_reserved_micros < 0
     or p_max_accounts_per_device is null or p_max_accounts_per_device not between 1 and 2
     or p_ip_daily_limit is null or p_ip_daily_limit not between 1 and 40
     or p_credits is null or p_credits not between 1 and 2
     or p_device_hash is null or p_device_hash !~ '^(|[0-9a-f]{64})$'
     or p_ip_hash is null or p_ip_hash !~ '^(|[0-9a-f]{64})$' then
    return jsonb_build_object('ok', false, 'reason', 'unavailable');
  end if;

  select * into v_switch from public.beta_ai_switch where singleton for update;
  if not found or v_switch.enabled is distinct from true then
    return jsonb_build_object('ok', false, 'reason', 'ai_paused');
  end if;
  v_now := clock_timestamp();
  v_day := (v_now at time zone 'Asia/Ho_Chi_Minh')::date;

  insert into public.profiles (user_id) values (p_user_id) on conflict (user_id) do nothing;
  select * into strict v_profile from public.profiles where user_id = p_user_id for update;
  if v_profile.trial_claimed_on is null and not v_profile.ai_trial_exempt and v_profile.plan <> 'pro' then
    if public.trial_identity_apply(p_user_id, false) then
      select * into strict v_profile from public.profiles where user_id = p_user_id;
    end if;
  end if;
  v_metered := not v_profile.ai_trial_exempt and v_profile.plan <> 'pro';
  v_daily_used := case when v_profile.ai_daily_day = v_day then v_profile.ai_daily_used else 0 end;
  v_daily_left := greatest(0, v_switch.free_daily_turns - v_daily_used);
  v_pool_left := greatest(0, v_profile.ai_credits + v_profile.ai_paid_credits - v_profile.ai_used);
  -- Lượt ngày dùng trước; hết thì kho cũ: lượt thử cũ còn lại rồi lượt mua.
  v_daily := v_metered and v_daily_left > 0;
  v_paid := v_metered and not v_daily and v_profile.ai_used >= v_profile.ai_credits
    and v_profile.ai_used < v_profile.ai_credits + v_profile.ai_paid_credits;
  v_trial := v_metered and not v_paid;
  v_quota := public.beta_ai_quota(v_profile);

  select * into v_turn from public.beta_ai_turns where user_id = p_user_id and request_id = p_request_id;
  if found then
    if v_turn.settled_at is null and v_turn.expires_at > v_now then
      if v_turn.lease_id = p_lease_id then
        return jsonb_build_object('ok', true, 'quota', v_quota);
      end if;
      return jsonb_build_object('ok', false, 'reason', 'turn_in_progress', 'quota', v_quota);
    end if;
    return jsonb_build_object('ok', false, 'reason', 'turn_already_seen', 'quota', v_quota);
  end if;

  if exists (
    select 1 from public.beta_ai_turns where user_id = p_user_id and settled_at is null and expires_at > v_now
  ) then
    v_reason := 'turn_in_progress';
  elsif v_metered and not v_daily and v_pool_left = 0 then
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

  if v_trial then
    if p_device_hash = '' then
      v_reason := 'device_required';
    elsif not exists (
      select 1 from public.ai_device_claims where device_hash = p_device_hash and user_id = p_user_id
    ) and (select count(*) from public.ai_device_claims where device_hash = p_device_hash) >= p_max_accounts_per_device then
      v_reason := 'device_limit';
    elsif v_profile.trial_claimed_on is null then
      insert into public.beta_ai_trial_slots_daily (day, claimed)
      values (v_day, 0)
      on conflict (day) do nothing;
      select claimed into v_slots_claimed
      from public.beta_ai_trial_slots_daily
      where day = v_day
      for update;
      if v_slots_claimed >= v_switch.new_trial_accounts_per_day then
        v_reason := 'trial_full';
      end if;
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
    -- Người còn lượt mua không bị chặn của lượt miễn phí: lượt này tính vào nhóm trả phí, trừ kho cũ.
    if v_trial and v_profile.ai_paid_credits > 0 and v_pool_left > 0 then
      v_trial := false;
      v_daily := false;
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

  -- Lượt ngày trừ 1 (không còn lượt có ảnh); kho cũ trừ p_credits nhưng không quá số còn lại.
  v_charge := case
    when v_profile.ai_trial_exempt then 0
    when v_daily then 1
    when v_metered then least(p_credits, v_pool_left)
    else p_credits
  end;

  insert into public.beta_ai_turns
    (user_id, request_id, lease_id, ip_hash, day, admitted_at, expires_at, reserved_micros, trial_charged, paid,
     credits_charged, charged_daily)
  values
    (p_user_id, p_request_id, p_lease_id, p_ip_hash, v_day, v_now, v_now + interval '3 minutes', p_reserved_micros,
     not v_profile.ai_trial_exempt, v_paid, v_charge, v_daily);
  if not v_profile.ai_trial_exempt then
    if v_trial then
      insert into public.ai_device_claims (device_hash, user_id) values (p_device_hash, p_user_id) on conflict do nothing;
    end if;
    v_first_claim := v_trial and v_profile.trial_claimed_on is null;
    if v_first_claim then
      update public.beta_ai_trial_slots_daily
      set claimed = claimed + 1
      where day = v_day and claimed < v_switch.new_trial_accounts_per_day;
      if not found then
        raise exception 'beta_ai_trial_slots_daily limit exceeded';
      end if;
    end if;
    update public.profiles
    set ai_used = ai_used + case when v_daily then 0 else v_charge end,
        ai_daily_used = case when v_daily then v_daily_used + v_charge
                             when ai_daily_day = v_day then ai_daily_used else 0 end,
        ai_daily_day = case when v_daily then v_day else ai_daily_day end,
        trial_claimed_on = case when v_trial then coalesce(trial_claimed_on, v_day) else trial_claimed_on end,
        updated_at = v_now
    where user_id = p_user_id returning * into v_profile;
    if v_first_claim then
      perform public.trial_identity_register(p_user_id, v_day);
    end if;
  end if;

  return jsonb_build_object('ok', true, 'quota', public.beta_ai_quota(v_profile));
end;
$function$;

-- 5. Đối soát: hoàn đúng loại lượt đã trừ (lượt ngày chỉ hoàn khi vẫn còn trong ngày đó).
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
set search_path to ''
as $function$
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
    v_refund := p_refund and v_turn.trial_charged;
    -- Lượt đã gọi model (tốn tiền thật): mỗi ngày tối đa 2 lần hoàn cho một tài khoản.
    if v_refund and coalesce(p_model_calls, 1) > 0 and (
      select count(*) from public.beta_ai_turns
      where user_id = p_user_id and day = v_turn.day and refunded and coalesce(model_calls, 1) > 0
    ) >= 2 then
      v_refund := false;
    end if;
    update public.beta_ai_turns
    set used_micros = p_used_micros,
        settled_at = clock_timestamp(),
        refunded = v_refund,
        model_calls = p_model_calls,
        input_tokens = p_input_tokens,
        cached_tokens = p_cached_tokens,
        output_tokens = p_output_tokens
    where user_id = p_user_id and request_id = p_request_id;
    if v_refund and v_turn.charged_daily then
      update public.profiles
      set ai_daily_used = greatest(0, ai_daily_used - v_turn.credits_charged), updated_at = clock_timestamp()
      where user_id = p_user_id and ai_daily_day = v_turn.day;
    elsif v_refund then
      update public.profiles set ai_used = greatest(0, ai_used - v_turn.credits_charged), updated_at = clock_timestamp()
      where user_id = p_user_id;
    end if;
  end if;
  select * into v_profile from public.profiles where user_id = p_user_id;
  if not found then return null; end if;
  return public.beta_ai_quota(v_profile);
end;
$function$;

-- 6. Xóa tài khoản: chốt thêm số lượt ngày đã dùng.
create or replace function public.trial_identity_profile_deleted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin
    perform 1 from public.trial_identity_claims
    where user_id = old.user_id
    order by identity_hash
    for update;

    update public.trial_identity_claims
    set user_id = null,
        trial_remaining = greatest(0, old.ai_credits - old.ai_used),
        trial_claimed_on = least(trial_claimed_on, old.trial_claimed_on),
        feedback_bonus_granted = feedback_bonus_granted or old.feedback_bonus_granted,
        daily_day = old.ai_daily_day,
        daily_used = old.ai_daily_used,
        updated_at = now()
    where user_id = old.user_id;
  exception when others then
    raise warning 'trial_identity_profile_deleted failed: %', sqlstate;
  end;
  return old;
end;
$$;
revoke all on function public.trial_identity_profile_deleted() from public, anon, authenticated, service_role;

-- 7. Người quay lại cùng danh tính: như cũ, thêm nhận lại số lượt ngày đã dùng nếu cùng ngày.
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
  v_today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  v_daily_used integer;
begin
  if p_user_id is null then
    return false;
  end if;

  perform 1 from public.profiles where user_id = p_user_id for update;
  if not found then
    return false;
  end if;

  v_hashes := public.trial_identity_hashes(p_user_id, coalesce(p_at_signup, false));
  if cardinality(v_hashes) = 0 then
    return false;
  end if;

  perform 1 from public.trial_identity_claims
  where identity_hash = any(v_hashes)
  order by identity_hash
  for update;

  select count(*),
         min(case when c.user_id is null then coalesce(c.trial_remaining, 0) else 0 end),
         min(c.trial_claimed_on),
         bool_or(c.user_id is not null or c.feedback_bonus_granted),
         max(case when c.user_id is null and c.daily_day = v_today then c.daily_used end)
    into v_found, v_remaining, v_claimed, v_bonus, v_daily_used
  from public.trial_identity_claims c
  where c.identity_hash = any(v_hashes)
    and c.user_id is distinct from p_user_id;
  if v_found = 0 then
    return false;
  end if;

  update public.profiles
  set ai_credits = case
        when ai_used = 0
         and not feedback_bonus_granted
         and trial_claimed_on is null
         and ai_credits in (0, 3, 5)  -- hồ sơ mới tinh: mặc định 0 từ 20261221090000, 3 hay 5 trước đó
        then v_remaining
        else least(ai_credits, v_remaining)
      end,
      ai_daily_used = case
        when v_daily_used is null then ai_daily_used
        when ai_daily_day = v_today then greatest(ai_daily_used, v_daily_used)
        else v_daily_used
      end,
      ai_daily_day = case when v_daily_used is null then ai_daily_day else v_today end,
      feedback_bonus_granted = feedback_bonus_granted or v_bonus,
      trial_claimed_on = least(trial_claimed_on, v_claimed),
      updated_at = now()
  where user_id = p_user_id
  returning trial_claimed_on into v_claimed;
  if not found then
    return false;
  end if;

  perform public.trial_identity_register(p_user_id, v_claimed, v_hashes);
  return true;
end;
$$;
revoke all on function public.trial_identity_apply(uuid, boolean) from public, anon, authenticated, service_role;

commit;
