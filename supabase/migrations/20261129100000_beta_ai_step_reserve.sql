-- Ngân sách beta theo từng bước model, trần chi phí ra cấu hình, đo token thật và chính sách lượt dùng thử mới.
-- Không sửa hai migration cũ vì đã áp lên project thật. Áp migration này TRƯỚC khi deploy backend mới:
-- backend mới gọi extend_beta_ai_turn và settle_beta_ai_turn kèm số token.
begin;

-- 1. Trần chi phí và suất dùng thử mỗi ngày nằm trong hàng công tắc, sửa được trong Table Editor.
alter table public.beta_ai_switch
  add column daily_cap_micros bigint not null default 2000000 check (daily_cap_micros >= 0),
  add column total_cap_micros bigint not null default 20000000 check (total_cap_micros >= 0),
  add column new_trial_accounts_per_day integer not null default 30 check (new_trial_accounts_per_day >= 0);

-- 2. Sổ lượt: dự trù cộng dần theo từng bước nên không còn trần 1 USD cho mỗi lượt; ghi token thật khi đối soát.
alter table public.beta_ai_turns drop constraint if exists beta_ai_turns_reserved_micros_check;
alter table public.beta_ai_turns
  add constraint beta_ai_turns_reserved_micros_check check (reserved_micros >= 0),
  add column model_calls integer check (model_calls >= 0),
  add column input_tokens bigint check (input_tokens >= 0),
  add column cached_tokens bigint check (cached_tokens >= 0),
  add column output_tokens bigint check (output_tokens >= 0);

-- 3. Lượt dùng thử: 10 lượt cho tài khoản mới; ngày nhận lượt thử đầu tiên để giới hạn số tài khoản mới mỗi ngày.
alter table public.profiles alter column ai_credits set default 10;
alter table public.profiles add column trial_claimed_on date;
update public.profiles
set ai_credits = 10, updated_at = now()
where plan = 'free' and ai_credits = 2 and ai_used = 0;
-- Tài khoản đã dùng lượt thử trước migration được coi là đã nhận suất vào ngày tạo tài khoản.
update public.profiles
set trial_claimed_on = (created_at at time zone 'Asia/Ho_Chi_Minh')::date
where plan = 'free' and not ai_trial_exempt and ai_used > 0;
create index profiles_trial_claimed_on_idx on public.profiles (trial_claimed_on) where trial_claimed_on is not null;

-- Tổng chi tiêu đã ghi hoặc đang giữ chỗ. Lượt chưa đối soát tính theo khoản dự trù.
create function public.beta_ai_spend(p_day date, out total_micros bigint, out daily_micros bigint)
language sql
stable
set search_path = ''
as $$
  select coalesce(sum(coalesce(used_micros, reserved_micros)), 0)::bigint,
         coalesce(sum(coalesce(used_micros, reserved_micros)) filter (
           where day = p_day
              or (coalesce(settled_at, expires_at) at time zone 'Asia/Ho_Chi_Minh')::date = p_day
         ), 0)::bigint
  from public.beta_ai_turns;
$$;
revoke all on function public.beta_ai_spend(date) from public, anon, authenticated, service_role;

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
  v_trial := not v_profile.ai_trial_exempt and v_profile.plan <> 'pro';
  v_quota := jsonb_build_object(
    'plan', v_profile.plan, 'credits', v_profile.ai_credits, 'used', v_profile.ai_used,
    'trial_exempt', v_profile.ai_trial_exempt,
    'remaining', case when v_profile.ai_trial_exempt or v_profile.plan = 'pro' then 999 else greatest(0, v_profile.ai_credits - v_profile.ai_used) end
  );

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

  if exists (
    select 1 from public.beta_ai_turns where user_id = p_user_id and settled_at is null and expires_at > v_now
  ) then
    v_reason := 'turn_in_progress';
  elsif v_trial and v_profile.ai_used >= v_profile.ai_credits then
    v_reason := 'no_credits';
  elsif (select count(*) from public.beta_ai_turns where user_id = p_user_id and admitted_at > v_now - interval '1 minute') >= 3 then
    v_reason := 'account_rate';
  elsif p_ip_hash <> '' and (
    select count(*) from public.beta_ai_turns where ip_hash = p_ip_hash and day = v_day
  ) >= p_ip_daily_limit then
    v_reason := 'ip_limit';
  elsif v_trial and p_device_hash = '' then
    -- Không nhận diện được thiết bị thì không cấp lượt thử. Đây vẫn chỉ là giới hạn mềm.
    v_reason := 'device_required';
  elsif v_trial and not exists (
    select 1 from public.ai_device_claims where device_hash = p_device_hash and user_id = p_user_id
  ) and (select count(*) from public.ai_device_claims where device_hash = p_device_hash) >= p_max_accounts_per_device then
    v_reason := 'device_limit';
  elsif v_trial and v_profile.trial_claimed_on is null and (
    select count(*) from public.profiles where trial_claimed_on = v_day
  ) >= v_switch.new_trial_accounts_per_day then
    v_reason := 'trial_full';
  end if;
  if v_reason is not null then
    return jsonb_build_object('ok', false, 'reason', v_reason, 'quota', v_quota);
  end if;

  select * into v_spend from public.beta_ai_spend(v_day);
  if v_spend.total_micros + p_reserved_micros > v_switch.total_cap_micros or v_spend.total_micros >= v_switch.total_cap_micros then
    return jsonb_build_object('ok', false, 'reason', 'beta_budget', 'quota', v_quota);
  elsif v_spend.daily_micros + p_reserved_micros > v_switch.daily_cap_micros or v_spend.daily_micros >= v_switch.daily_cap_micros then
    return jsonb_build_object('ok', false, 'reason', 'daily_budget', 'quota', v_quota);
  end if;

  insert into public.beta_ai_turns (user_id, request_id, lease_id, ip_hash, day, admitted_at, expires_at, reserved_micros, trial_charged)
  values (p_user_id, p_request_id, p_lease_id, p_ip_hash, v_day, v_now, v_now + interval '3 minutes', p_reserved_micros, not v_profile.ai_trial_exempt);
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

  return jsonb_build_object('ok', true, 'quota', jsonb_build_object(
    'plan', v_profile.plan, 'credits', v_profile.ai_credits, 'used', v_profile.ai_used,
    'trial_exempt', v_profile.ai_trial_exempt,
    'remaining', case when v_profile.ai_trial_exempt or v_profile.plan = 'pro' then 999 else greatest(0, v_profile.ai_credits - v_profile.ai_used) end
  ));
end;
$$;

-- Xin thêm dự trù cho một bước model của lượt đang chạy. Kiểm lại trần ngày và trần tổng dưới cùng khóa.
create function public.extend_beta_ai_turn(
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
  if v_spend.total_micros + p_extra_micros > v_switch.total_cap_micros then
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

-- Đối soát nhận thêm số bước và token thật. Tham số mới có mặc định nên backend cũ vẫn gọi được.
drop function public.settle_beta_ai_turn(uuid, uuid, uuid, bigint, boolean);
create function public.settle_beta_ai_turn(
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
    -- Chỉ hoàn lượt thử khi chưa gọi model lần nào.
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
  return jsonb_build_object(
    'plan', v_profile.plan, 'credits', v_profile.ai_credits, 'used', v_profile.ai_used,
    'trial_exempt', v_profile.ai_trial_exempt,
    'remaining', case when v_profile.ai_trial_exempt or v_profile.plan = 'pro' then 999 else greatest(0, v_profile.ai_credits - v_profile.ai_used) end
  );
end;
$$;

revoke all on function public.reserve_beta_ai_turn(uuid, uuid, uuid, text, text, bigint, integer, integer) from public, anon, authenticated;
revoke all on function public.extend_beta_ai_turn(uuid, uuid, uuid, bigint) from public, anon, authenticated;
revoke all on function public.settle_beta_ai_turn(uuid, uuid, uuid, bigint, boolean, integer, bigint, bigint, bigint) from public, anon, authenticated;
grant execute on function public.reserve_beta_ai_turn(uuid, uuid, uuid, text, text, bigint, integer, integer) to service_role;
grant execute on function public.extend_beta_ai_turn(uuid, uuid, uuid, bigint) to service_role;
grant execute on function public.settle_beta_ai_turn(uuid, uuid, uuid, bigint, boolean, integer, bigint, bigint, bigint) to service_role;

-- 4. Bảng tóm tắt chi phí theo ngày nhận lượt (giờ Việt Nam). Chỉ backend/quản trị đọc được.
create view public.beta_ai_daily_cost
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
  coalesce(sum(output_tokens), 0)::bigint as output_tokens
from public.beta_ai_turns
group by day;

revoke all on table public.beta_ai_daily_cost from public, anon, authenticated;
grant select on table public.beta_ai_daily_cost to service_role;

commit;
