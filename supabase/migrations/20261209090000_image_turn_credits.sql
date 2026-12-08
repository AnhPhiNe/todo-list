-- Lượt có ảnh gửi kèm tính 2 lượt (chủ dự án duyệt 09/12/2026).
-- Đo thật: lượt thường ~0,012 USD, lượt có ảnh ~0,025 USD; tính 1 lượt thì gói Pro lỗ nếu người mua gửi ảnh nhiều.
--
-- * beta_ai_turns.credits_charged: số lượt đã cộng vào profiles.ai_used cho lượt này (mặc định 1, các lượt cũ = 1).
-- * reserve_beta_ai_turn thêm p_credits (1..2, mặc định 1 để backend cũ vẫn chạy). Người bị tính lượt mà chỉ còn 1 lượt
--   thì chỉ trừ 1 (không chặn), nên không ai bị "còn lượt mà không hỏi được".
-- * settle_beta_ai_turn hoàn đúng credits_charged thay vì luôn 1.
-- Hàm cũ 8 tham số bị bỏ: để hai bản cùng tồn tại thì PostgREST báo nhập nhằng khi gọi không kèm p_credits.

alter table public.beta_ai_turns
  add column if not exists credits_charged smallint not null default 1
  check (credits_charged between 0 and 2);

drop function if exists public.reserve_beta_ai_turn(uuid, uuid, uuid, text, text, bigint, integer, integer);

create function public.reserve_beta_ai_turn(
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
  v_paid boolean;
  v_trial boolean;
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
  v_paid := v_metered and v_profile.ai_used >= v_profile.ai_credits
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

  -- Số lượt trừ: lượt có ảnh 2, nhưng không quá số lượt còn lại (đã chắc còn ít nhất 1 ở bước no_credits).
  v_charge := case
    when v_profile.ai_trial_exempt then 0
    when v_metered then least(p_credits, v_profile.ai_credits + v_profile.ai_paid_credits - v_profile.ai_used)
    else p_credits
  end;

  insert into public.beta_ai_turns
    (user_id, request_id, lease_id, ip_hash, day, admitted_at, expires_at, reserved_micros, trial_charged, paid, credits_charged)
  values
    (p_user_id, p_request_id, p_lease_id, p_ip_hash, v_day, v_now, v_now + interval '3 minutes', p_reserved_micros,
     not v_profile.ai_trial_exempt, v_paid, v_charge);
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
    set ai_used = ai_used + v_charge,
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

revoke all on function public.reserve_beta_ai_turn(uuid, uuid, uuid, text, text, bigint, integer, integer, integer) from public, anon, authenticated;
grant execute on function public.reserve_beta_ai_turn(uuid, uuid, uuid, text, text, bigint, integer, integer, integer) to service_role;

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
    -- Hoàn theo quyết định của backend; chỉ trừ lại ai_used khi lượt đã được cộng vào ai_used.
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
    if v_refund then
      -- trả đúng số lượt đã trừ (lượt có ảnh là 2)
      update public.profiles set ai_used = greatest(0, ai_used - v_turn.credits_charged), updated_at = clock_timestamp()
      where user_id = p_user_id;
    end if;
  end if;
  select * into v_profile from public.profiles where user_id = p_user_id;
  if not found then return null; end if;
  return public.beta_ai_quota(v_profile);
end;
$function$;

revoke all on function public.settle_beta_ai_turn(uuid, uuid, uuid, bigint, boolean, integer, bigint, bigint, bigint) from public, anon, authenticated;
grant execute on function public.settle_beta_ai_turn(uuid, uuid, uuid, bigint, boolean, integer, bigint, bigint, bigint) to service_role;
