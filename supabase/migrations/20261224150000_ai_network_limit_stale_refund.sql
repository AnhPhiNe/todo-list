-- Trợ lý: nới giới hạn theo mạng và hoàn lượt bị đứt (24/12/2026, reports/suc-chiu-tai.md mục 1 và 8).
--
-- * Giới hạn lượt mỗi mạng mỗi ngày: nhận tới 1000 (trước là 40), không đếm lượt đã hoàn. Backend mới gửi 300.
-- * Lượt quá hạn mà chưa đối soát (máy chủ khởi động lại giữa chừng) được khép lại và hoàn cho người dùng, lúc họ hỏi số lượt
--   hoặc gửi lượt mới. Vẫn theo trần 2 lần hoàn mỗi ngày. Chi phí giữ nguyên ở mức dự trù vì không biết đã tốn bao nhiêu.
-- Áp SAU 20261224090000_usage_days.sql và TRƯỚC khi đưa backend mới lên: hàm cũ từ chối mọi giới hạn trên 40.
-- Backend cũ chạy được với bản này.
begin;

-- Người gọi phải giữ khóa beta_ai_switch rồi hồ sơ, cùng thứ tự với reserve/settle.
create function public.beta_ai_refund_stale(p_user_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_turn public.beta_ai_turns%rowtype;
  v_refund boolean;
begin
  for v_turn in
    select * from public.beta_ai_turns
     where user_id = p_user_id and settled_at is null and expires_at <= clock_timestamp()
     order by admitted_at for update
  loop
    v_refund := v_turn.trial_charged and (
      select count(*) from public.beta_ai_turns
       where user_id = p_user_id and day = v_turn.day and refunded and coalesce(model_calls, 1) > 0
    ) < 2;
    -- settled_at lấy mốc hết hạn để chi phí nằm đúng ngày của lượt
    update public.beta_ai_turns
       set used_micros = reserved_micros, settled_at = expires_at, refunded = v_refund
     where user_id = p_user_id and request_id = v_turn.request_id;
    if v_refund and v_turn.charged_daily then
      update public.profiles
         set ai_daily_used = greatest(0, ai_daily_used - v_turn.credits_charged), updated_at = clock_timestamp()
       where user_id = p_user_id and ai_daily_day = v_turn.day;
    elsif v_refund then
      update public.profiles set ai_used = greatest(0, ai_used - v_turn.credits_charged), updated_at = clock_timestamp()
       where user_id = p_user_id;
    end if;
  end loop;
end;
$$;
revoke all on function public.beta_ai_refund_stale(uuid) from public, anon, authenticated, service_role;

-- Hết lượt thì app khóa ô gửi, nên phải hoàn cả ở chỗ hỏi số lượt. Không có lượt treo thì chỉ đọc, không khóa.
create or replace function public.get_beta_ai_quota(p_user_id uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if exists (
    select 1 from public.beta_ai_turns
     where user_id = p_user_id and settled_at is null and expires_at <= clock_timestamp()
  ) then
    perform 1 from public.beta_ai_switch where singleton for update;
    perform 1 from public.profiles where user_id = p_user_id for update;
    perform public.beta_ai_refund_stale(p_user_id);
  end if;
  return (select public.beta_ai_quota(p) from public.profiles p where p.user_id = p_user_id);
end;
$$;

-- Như 20261221090000, khác ba chỗ: gọi beta_ai_refund_stale, giới hạn mạng tới 1000, không đếm lượt đã hoàn.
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
     or p_ip_daily_limit is null or p_ip_daily_limit not between 1 and 1000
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
  perform 1 from public.profiles where user_id = p_user_id for update;
  perform public.beta_ai_refund_stale(p_user_id);
  select * into strict v_profile from public.profiles where user_id = p_user_id;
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
    select count(*) from public.beta_ai_turns where ip_hash = p_ip_hash and day = v_day and not refunded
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

commit;
