begin;

alter table public.profiles alter column ai_credits set default 2;
alter table public.profiles add column ai_trial_exempt boolean not null default false;
update public.profiles
set ai_credits = 2
where plan = 'free' and ai_credits = 5 and ai_used = 0;

-- Mọi lượt trên cùng pilot dùng chung ngân sách, kể cả lúc restart hoặc khi có nhiều tiến trình.
create table public.beta_ai_switch (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false
);
insert into public.beta_ai_switch default values;

create table public.beta_ai_turns (
  user_id uuid not null,
  request_id uuid not null,
  lease_id uuid not null,
  ip_hash text not null,
  day date not null,
  admitted_at timestamptz not null,
  expires_at timestamptz not null,
  reserved_micros bigint not null check (reserved_micros between 0 and 1000000),
  used_micros bigint check (used_micros >= 0),
  settled_at timestamptz,
  trial_charged boolean not null default true,
  refunded boolean not null default false,
  primary key (user_id, request_id)
);

create index beta_ai_turns_user_recent_idx on public.beta_ai_turns (user_id, admitted_at desc);
create index beta_ai_turns_ip_day_idx on public.beta_ai_turns (ip_hash, day) where ip_hash <> '';
alter table public.beta_ai_switch enable row level security;
alter table public.beta_ai_turns enable row level security;
revoke all on table public.beta_ai_switch, public.beta_ai_turns from public, anon, authenticated;
grant select, update on table public.beta_ai_switch to service_role;
grant select on table public.beta_ai_turns to service_role;

create function public.reserve_beta_ai_turn(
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
  v_now timestamptz := clock_timestamp();
  v_day date := (v_now at time zone 'Asia/Ho_Chi_Minh')::date;
  v_enabled boolean;
  v_profile public.profiles%rowtype;
  v_turn public.beta_ai_turns%rowtype;
  v_total bigint;
  v_daily bigint;
  v_reason text;
  v_quota jsonb;
begin
  if p_user_id is null or p_request_id is null or p_lease_id is null
     or p_reserved_micros is null or p_reserved_micros not between 0 and 1000000
     or p_max_accounts_per_device is null or p_max_accounts_per_device not between 1 and 2
     or p_ip_daily_limit is null or p_ip_daily_limit not between 1 and 40
     or p_device_hash is null or p_device_hash !~ '^(|[0-9a-f]{64})$'
     or p_ip_hash is null or p_ip_hash !~ '^(|[0-9a-f]{64})$' then
    return jsonb_build_object('ok', false, 'reason', 'unavailable');
  end if;

  -- Cùng một khóa cho nhận lượt, đối soát và công tắc. Kiểm và ghi diễn ra trong một giao dịch.
  select enabled into v_enabled from public.beta_ai_switch where singleton for update;
  v_now := clock_timestamp();
  v_day := (v_now at time zone 'Asia/Ho_Chi_Minh')::date;
  if v_enabled is distinct from true then
    return jsonb_build_object('ok', false, 'reason', 'ai_paused');
  end if;

  insert into public.profiles (user_id) values (p_user_id) on conflict (user_id) do nothing;
  select * into strict v_profile from public.profiles where user_id = p_user_id for update;
  v_quota := jsonb_build_object(
    'plan', v_profile.plan, 'credits', v_profile.ai_credits, 'used', v_profile.ai_used,
    'trial_exempt', v_profile.ai_trial_exempt,
    'remaining', case when v_profile.ai_trial_exempt or v_profile.plan = 'pro' then 999 else greatest(0, v_profile.ai_credits - v_profile.ai_used) end
  );

  select * into v_turn from public.beta_ai_turns where user_id = p_user_id and request_id = p_request_id;
  if found then
    if v_turn.settled_at is null and v_turn.expires_at > v_now then
      if v_turn.lease_id = p_lease_id and v_turn.reserved_micros = p_reserved_micros then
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
  elsif not v_profile.ai_trial_exempt and v_profile.plan <> 'pro' and v_profile.ai_used >= v_profile.ai_credits then
    v_reason := 'no_credits';
  elsif (select count(*) from public.beta_ai_turns where user_id = p_user_id and admitted_at > v_now - interval '1 minute') >= 3 then
    v_reason := 'account_rate';
  elsif p_ip_hash <> '' and (
    select count(*) from public.beta_ai_turns where ip_hash = p_ip_hash and day = v_day
  ) >= p_ip_daily_limit then
    v_reason := 'ip_limit';
  elsif not v_profile.ai_trial_exempt and v_profile.plan <> 'pro' and p_device_hash <> '' and not exists (
    select 1 from public.ai_device_claims where device_hash = p_device_hash and user_id = p_user_id
  ) and (select count(*) from public.ai_device_claims where device_hash = p_device_hash) >= p_max_accounts_per_device then
    v_reason := 'device_limit';
  end if;
  if v_reason is not null then
    return jsonb_build_object('ok', false, 'reason', v_reason, 'quota', v_quota);
  end if;

  select coalesce(sum(coalesce(used_micros, reserved_micros)), 0),
         coalesce(sum(coalesce(used_micros, reserved_micros)) filter (
           where day = v_day
              or (coalesce(settled_at, expires_at) at time zone 'Asia/Ho_Chi_Minh')::date = v_day
         ), 0)
    into v_total, v_daily
  from public.beta_ai_turns;
  if v_total + p_reserved_micros > 5000000 or v_total >= 5000000 then
    return jsonb_build_object('ok', false, 'reason', 'beta_budget', 'quota', v_quota);
  elsif v_daily + p_reserved_micros > 1000000 or v_daily >= 1000000 then
    return jsonb_build_object('ok', false, 'reason', 'daily_budget', 'quota', v_quota);
  end if;

  insert into public.beta_ai_turns (user_id, request_id, lease_id, ip_hash, day, admitted_at, expires_at, reserved_micros, trial_charged)
  values (p_user_id, p_request_id, p_lease_id, p_ip_hash, v_day, v_now, v_now + interval '3 minutes', p_reserved_micros, not v_profile.ai_trial_exempt);
  if not v_profile.ai_trial_exempt then
    if v_profile.plan <> 'pro' and p_device_hash <> '' then
      insert into public.ai_device_claims (device_hash, user_id) values (p_device_hash, p_user_id) on conflict do nothing;
    end if;
    update public.profiles set ai_used = ai_used + 1, updated_at = v_now
    where user_id = p_user_id returning * into v_profile;
  end if;

  return jsonb_build_object('ok', true, 'quota', jsonb_build_object(
    'plan', v_profile.plan, 'credits', v_profile.ai_credits, 'used', v_profile.ai_used,
    'trial_exempt', v_profile.ai_trial_exempt,
    'remaining', case when v_profile.ai_trial_exempt or v_profile.plan = 'pro' then 999 else greatest(0, v_profile.ai_credits - v_profile.ai_used) end
  ));
end;
$$;

create function public.settle_beta_ai_turn(
  p_user_id uuid,
  p_request_id uuid,
  p_lease_id uuid,
  p_used_micros bigint,
  p_refund boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_turn public.beta_ai_turns%rowtype;
  v_profile public.profiles%rowtype;
begin
  if p_refund is null or p_used_micros < 0 then return null; end if;
  perform 1 from public.beta_ai_switch where singleton for update;
  select * into v_turn from public.beta_ai_turns
  where user_id = p_user_id and request_id = p_request_id and lease_id = p_lease_id for update;
  if not found then return null; end if;

  if v_turn.settled_at is null then
    update public.beta_ai_turns set used_micros = p_used_micros, settled_at = clock_timestamp(), refunded = p_refund and v_turn.trial_charged
    where user_id = p_user_id and request_id = p_request_id;
    if p_refund and v_turn.trial_charged then
      update public.profiles set ai_used = greatest(0, ai_used - 1), updated_at = clock_timestamp()
      where user_id = p_user_id;
    end if;
  end if;
  select * into v_profile from public.profiles where user_id = p_user_id;
  if not found then return null; end if;
  return jsonb_build_object(
    'plan', v_profile.plan, 'credits', v_profile.ai_credits, 'used', v_profile.ai_used,
    'trial_exempt', v_profile.ai_trial_exempt,
    'remaining', case when v_profile.ai_trial_exempt or v_profile.plan = 'pro' then 999 else greatest(0, v_profile.ai_credits - v_profile.ai_used) end
  );
end;
$$;

revoke all on function public.reserve_beta_ai_turn(uuid, uuid, uuid, text, text, bigint, integer, integer) from public, anon, authenticated;
revoke all on function public.settle_beta_ai_turn(uuid, uuid, uuid, bigint, boolean) from public, anon, authenticated;
grant execute on function public.reserve_beta_ai_turn(uuid, uuid, uuid, text, text, bigint, integer, integer) to service_role;
grant execute on function public.settle_beta_ai_turn(uuid, uuid, uuid, bigint, boolean) to service_role;

-- Đường ghi cũ bỏ qua sổ ngân sách. Bản backend cũ sẽ dừng nhận lượt khi migration này có hiệu lực.
revoke execute on function public.consume_ai_credit(uuid, text, text, date, integer, integer) from service_role;
revoke execute on function public.refund_ai_credit(uuid, text, date) from service_role;

-- Góp ý của beta: chỉ tài khoản đã xác thực, giữ giới hạn cả khi gọi API trực tiếp.
revoke insert on table public.feedback from anon, authenticated;
drop policy feedback_insert_anon on public.feedback;
drop policy feedback_insert_authenticated on public.feedback;

create function public.submit_beta_feedback(
  p_kind text, p_mood smallint, p_message text, p_contact text, p_page text, p_viewport text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_now timestamptz;
  v_start timestamptz;
begin
  if v_user is null then return false; end if;
  perform pg_advisory_xact_lock(38910263);
  v_now := clock_timestamp();
  v_start := date_trunc('day', v_now at time zone 'Asia/Ho_Chi_Minh') at time zone 'Asia/Ho_Chi_Minh';
  if exists (select 1 from public.feedback where user_id = v_user and created_at > v_now - interval '1 minute')
      or (select count(*) from public.feedback where user_id = v_user and created_at >= v_start) >= 3
      or (select count(*) from public.feedback where created_at >= v_start) >= 100 then
    return false;
  end if;
  insert into public.feedback (user_id, kind, mood, message, contact, page, viewport, created_at)
  values (v_user, p_kind, p_mood, p_message, p_contact, p_page, p_viewport, v_now);
  return true;
end;
$$;

revoke all on function public.submit_beta_feedback(text, smallint, text, text, text, text) from public, anon;
grant execute on function public.submit_beta_feedback(text, smallint, text, text, text, text) to authenticated;

commit;
