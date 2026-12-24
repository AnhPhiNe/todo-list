-- 3 lượt miễn phí mỗi ngày (20261221090000_free_daily_turns.sql). Chạy sau khi áp các migration lên DB kiểm thử.
-- Hoàn tác toàn bộ dữ liệu mẫu ở cuối. Trần được nới trong giao dịch nên không phụ thuộc chi tiêu sẵn có.
begin;

update public.beta_ai_switch
set enabled = true, free_daily_turns = 3, total_cap_micros = 1000000000000, daily_cap_micros = 1000000000000,
    paid_daily_cap_micros = 1000000000000, new_trial_accounts_per_day = 100000
where singleton;

create function pg_temp.turn(p_user uuid, p_device text)
returns jsonb
language sql
as $$
  select public.reserve_beta_ai_turn(
    p_user, gen_random_uuid(), gen_random_uuid(), p_device, '', 1000, 2, 40, 1
  );
$$;

-- Đối soát ngay để lượt sau không vướng "turn_in_progress".
create function pg_temp.turn_settled(p_user uuid, p_device text, p_refund boolean default false)
returns jsonb
language plpgsql
as $$
declare
  v_req uuid := gen_random_uuid();
  v_lease uuid := gen_random_uuid();
  v jsonb;
begin
  v := public.reserve_beta_ai_turn(p_user, v_req, v_lease, p_device, '', 1000, 2, 40, 1);
  if (v ->> 'ok')::boolean then
    perform public.settle_beta_ai_turn(p_user, v_req, v_lease, 500, p_refund, 0);
    -- bỏ giới hạn 3 lượt/phút trong kiểm thử
    update public.beta_ai_turns set admitted_at = admitted_at - interval '2 minutes' where user_id = p_user and request_id = v_req;
  end if;
  return v;
end;
$$;

do $$
declare
  a uuid := '64000000-0000-0000-0000-000000000001';
  b uuid := '64000000-0000-0000-0000-000000000002';
  dev text := repeat('a', 64);
  dev_b text := repeat('b', 64);
  today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  v jsonb;
  q jsonb;
begin
  insert into auth.users (id, email) values (a, 'daily-a@example.invalid'), (b, 'daily-b@example.invalid');

  -- Mặc định: không còn lượt thử trọn đời, 3 lượt ngày.
  if (select ai_credits from public.profiles where user_id = a) <> 0 then
    raise exception 'ai_credits default should be 0';
  end if;
  q := public.get_beta_ai_quota(a);
  if (q ->> 'remaining')::int <> 3 or (q ->> 'daily_limit')::int <> 3 or (q ->> 'daily_used')::int <> 0 then
    raise exception 'fresh quota %', q;
  end if;
  if has_function_privilege('authenticated', 'public.get_beta_ai_quota(uuid)', 'execute')
     or has_function_privilege('anon', 'public.get_beta_ai_quota(uuid)', 'execute')
     or not has_function_privilege('service_role', 'public.get_beta_ai_quota(uuid)', 'execute') then
    raise exception 'get_beta_ai_quota grants';
  end if;

  -- 3 lượt trong ngày, lượt thứ 4 bị từ chối.
  for i in 1..3 loop
    v := pg_temp.turn_settled(a, dev);
    if not (v ->> 'ok')::boolean then
      raise exception 'turn % rejected: %', i, v;
    end if;
  end loop;
  if (v -> 'quota' ->> 'remaining')::int <> 0 or (v -> 'quota' ->> 'daily_used')::int <> 3 then
    raise exception 'after 3 turns %', v;
  end if;
  if (select ai_used from public.profiles where user_id = a) <> 0 then
    raise exception 'daily turns must not touch ai_used';
  end if;
  v := pg_temp.turn(a, dev);
  if (v ->> 'ok')::boolean or v ->> 'reason' <> 'no_credits' then
    raise exception 'fourth turn %', v;
  end if;

  -- Lỗi máy chủ thì hoàn lượt ngày.
  update public.profiles set ai_daily_used = 2 where user_id = a;
  v := pg_temp.turn_settled(a, dev, true);
  if not (v ->> 'ok')::boolean or (select ai_daily_used from public.profiles where user_id = a) <> 2 then
    raise exception 'refund daily %', (select ai_daily_used from public.profiles where user_id = a);
  end if;

  -- Sang ngày mới: lượt ngày làm mới.
  update public.profiles set ai_daily_day = today - 1, ai_daily_used = 3 where user_id = a;
  q := public.get_beta_ai_quota(a);
  if (q ->> 'remaining')::int <> 3 or (q ->> 'daily_used')::int <> 0 then
    raise exception 'new day quota %', q;
  end if;
  v := pg_temp.turn_settled(a, dev);
  if not (v ->> 'ok')::boolean
     or (select ai_daily_day from public.profiles where user_id = a) <> today
     or (select ai_daily_used from public.profiles where user_id = a) <> 1 then
    raise exception 'new day turn %', v;
  end if;

  -- Hết lượt ngày mà còn lượt mua: dùng lượt mua, tính vào nhóm trả phí.
  update public.profiles set ai_daily_day = today, ai_daily_used = 3, ai_paid_credits = 2 where user_id = a;
  v := pg_temp.turn_settled(a, dev);
  if not (v ->> 'ok')::boolean or (select ai_used from public.profiles where user_id = a) <> 1
     or not (select paid from public.beta_ai_turns where user_id = a order by admitted_at desc limit 1) then
    raise exception 'paid after daily %', v;
  end if;
  if (v -> 'quota' ->> 'remaining')::int <> 1 then
    raise exception 'remaining with paid %', v;
  end if;

  -- Thiết bị đã có 2 tài khoản thì tài khoản thứ ba không nhận lượt miễn phí.
  v := pg_temp.turn_settled(b, dev);
  if not (v ->> 'ok')::boolean then
    raise exception 'second account on device %', v;
  end if;
  insert into auth.users (id, email) values ('64000000-0000-0000-0000-000000000003', 'daily-c@example.invalid');
  v := pg_temp.turn('64000000-0000-0000-0000-000000000003', dev);
  if (v ->> 'ok')::boolean or v ->> 'reason' <> 'device_limit' then
    raise exception 'third account on device %', v;
  end if;
  v := pg_temp.turn(b, '');
  if (v ->> 'ok')::boolean or v ->> 'reason' <> 'device_required' then
    raise exception 'device required %', v;
  end if;

  -- Chi tiêu: total_micros chỉ tính trong tháng.
  insert into public.beta_ai_turns (user_id, request_id, lease_id, ip_hash, day, admitted_at, expires_at, reserved_micros,
                                    used_micros, settled_at, trial_charged, paid)
  values (b, gen_random_uuid(), gen_random_uuid(), '', (date_trunc('month', today) - interval '1 day')::date,
          now() - interval '40 days', now() - interval '40 days', 1000, 777777, now() - interval '40 days', true, false);
  if (select total_micros from public.beta_ai_spend(today))
     >= (select sum(coalesce(used_micros, reserved_micros)) from public.beta_ai_turns where not paid) then
    raise exception 'monthly spend includes last month';
  end if;
end;
$$;

-- Xóa tài khoản rồi đăng nhập lại cùng Google trong ngày: không có thêm lượt ngày.
-- Dùng lại pg_temp.signup như trial_identity_claims.sql (bản rút gọn).
create function pg_temp.signup(p_id uuid, p_sub text, p_email text)
returns void
language plpgsql
as $$
begin
  insert into auth.users (id, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data)
  values (p_id, p_email, now(), '{"provider": "google", "providers": ["google"]}'::jsonb,
          jsonb_build_object('sub', p_sub, 'email', p_email));
  insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (p_sub, p_id, jsonb_build_object('sub', p_sub, 'email', p_email, 'email_verified', true), 'google', now(), now(), now());
end;
$$;

do $$
declare
  first_id uuid := '64000000-0000-0000-0000-000000000010';
  again_id uuid := '64000000-0000-0000-0000-000000000011';
  dev text := repeat('c', 64);
  v jsonb;
begin
  perform pg_temp.signup(first_id, 'daily-google-sub-1', 'daily-again@example.invalid');
  for i in 1..2 loop
    v := pg_temp.turn_settled(first_id, dev);
    if not (v ->> 'ok')::boolean then
      raise exception 'first account turn % %', i, v;
    end if;
  end loop;
  perform public.prepare_account_deletion(first_id);
  delete from auth.users where id = first_id;

  perform pg_temp.signup(again_id, 'daily-google-sub-1', 'daily-again@example.invalid');
  v := public.get_beta_ai_quota(again_id);
  if (v ->> 'daily_used')::int <> 2 or (v ->> 'remaining')::int <> 1 then
    raise exception 'recreated account quota %', v;
  end if;
  v := pg_temp.turn_settled(again_id, dev);
  if not (v ->> 'ok')::boolean then
    raise exception 'recreated account last turn %', v;
  end if;
  v := pg_temp.turn(again_id, dev);
  if (v ->> 'ok')::boolean or v ->> 'reason' <> 'no_credits' then
    raise exception 'recreated account over limit %', v;
  end if;
end;
$$;

-- Lượt bị đứt vì máy chủ khởi động lại (20261224150000): quá hạn thì hoàn ngay lúc hỏi số lượt, tối đa 2 lần mỗi ngày.
do $$
declare
  c uuid := '64000000-0000-0000-0000-000000000020';
  dev text := repeat('d', 64);
  q jsonb;
  v jsonb;
begin
  insert into auth.users (id, email) values (c, 'daily-c@example.invalid');
  for i in 1..3 loop
    v := pg_temp.turn(c, dev);
    if not (v ->> 'ok')::boolean then raise exception 'cut turn % %', i, v; end if;
    if (public.get_beta_ai_quota(c) ->> 'daily_used')::int <> least(i, 1) + greatest(0, i - 3) then
      raise exception 'running turn refunded early % %', i, public.get_beta_ai_quota(c);
    end if;
    update public.beta_ai_turns set admitted_at = admitted_at - interval '10 minutes', expires_at = expires_at - interval '10 minutes'
     where user_id = c and settled_at is null;
    q := public.get_beta_ai_quota(c);
    if (q ->> 'daily_used')::int <> greatest(0, i - 2) then raise exception 'cut turn % quota %', i, q; end if;
  end loop;
  if exists (select 1 from public.beta_ai_turns where user_id = c and (settled_at is null or used_micros <> reserved_micros)) then
    raise exception 'cut turn left open or cost lost';
  end if;
end;
$$;

-- Giới hạn theo mạng: nhận số trên 40, không đếm lượt đã hoàn.
do $$
declare
  d uuid := '64000000-0000-0000-0000-000000000030';
  net text := repeat('e', 64);
  today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  v jsonb;
begin
  insert into auth.users (id, email) values (d, 'daily-d@example.invalid');
  insert into public.beta_ai_turns (user_id, request_id, lease_id, ip_hash, day, admitted_at, expires_at, reserved_micros, used_micros, settled_at, refunded)
  select gen_random_uuid(), gen_random_uuid(), gen_random_uuid(), net, today, now(), now(), 0, 0, now(), i > 299 from generate_series(1, 320) i;
  v := public.reserve_beta_ai_turn(d, gen_random_uuid(), gen_random_uuid(), repeat('f', 64), net, 1000, 2, 299, 1);
  if v ->> 'reason' is distinct from 'ip_limit' then raise exception 'network limit %', v; end if;
  v := public.reserve_beta_ai_turn(d, gen_random_uuid(), gen_random_uuid(), repeat('f', 64), net, 1000, 2, 300, 1);
  if not (v ->> 'ok')::boolean then raise exception 'refunded turns counted %', v; end if;
  v := public.reserve_beta_ai_turn(d, gen_random_uuid(), gen_random_uuid(), repeat('f', 64), net, 1000, 2, 1001, 1);
  if v ->> 'reason' is distinct from 'unavailable' then raise exception 'limit bound %', v; end if;
end;
$$;

rollback;
