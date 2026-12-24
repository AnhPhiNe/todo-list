-- Chạy sau khi áp các migration lên DB kiểm thử. Hoàn tác toàn bộ dữ liệu mẫu ở cuối.
-- Trần được đặt tương đối với chi tiêu sẵn có trong DB nên các ca không phụ thuộc dữ liệu cũ.
begin;

-- Tệp này thử kho lượt cũ (lượt thử trọn đời, lượt mua). Trong giao dịch này tắt lượt miễn phí mỗi ngày và đặt lại
-- 5 lượt thử cho tài khoản mới; lượt ngày có tệp thử riêng là free_daily_turns.sql.
alter table public.profiles alter column ai_credits set default 5;
update public.beta_ai_switch set free_daily_turns = 0;

do $$
declare
  a uuid := '10000000-0000-0000-0000-000000000001';
  b uuid := '10000000-0000-0000-0000-000000000002';
  owner_account uuid := '10000000-0000-0000-0000-000000000003';
  req uuid := '20000000-0000-0000-0000-000000000001';
  other_req uuid := '20000000-0000-0000-0000-000000000002';
  lease uuid := '30000000-0000-0000-0000-000000000001';
  other_lease uuid := '30000000-0000-0000-0000-000000000002';
  dev_a text := repeat('a', 64);
  dev_b text := repeat('b', 64);
  v_result jsonb;
  v_spend record;
  v_day date := (clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
  insert into auth.users (id, email) values (a, 'a@example.invalid'), (b, 'b@example.invalid'), (owner_account, 'owner@example.invalid');
  if (select ai_credits from public.profiles where user_id = a) <> 5 then raise exception 'trial default'; end if;
  if (select daily_cap_micros from public.beta_ai_switch) is null
     or (select total_cap_micros from public.beta_ai_switch) is null
     or (select new_trial_accounts_per_day from public.beta_ai_switch) is null then
    raise exception 'budget config columns';
  end if;
  if has_function_privilege('authenticated', 'public.reserve_beta_ai_turn(uuid,uuid,uuid,text,text,bigint,integer,integer,integer)', 'execute')
     or has_function_privilege('authenticated', 'public.extend_beta_ai_turn(uuid,uuid,uuid,bigint)', 'execute')
     or has_function_privilege('anon', 'public.extend_beta_ai_turn(uuid,uuid,uuid,bigint)', 'execute')
     or has_function_privilege('authenticated', 'public.settle_beta_ai_turn(uuid,uuid,uuid,bigint,boolean,integer,bigint,bigint,bigint)', 'execute')
     or has_function_privilege('authenticated', 'public.beta_ai_spend(date)', 'execute')
     or has_function_privilege('anon', 'public.submit_beta_feedback(text,smallint,text,text,text,text)', 'execute')
     or has_table_privilege('authenticated', 'public.feedback', 'insert')
     or has_table_privilege('anon', 'public.beta_ai_daily_cost', 'select')
     or has_table_privilege('authenticated', 'public.beta_ai_daily_cost', 'select')
     or has_column_privilege('authenticated', 'public.profiles', 'ai_trial_exempt', 'update')
     or has_function_privilege('service_role', 'public.consume_ai_credit(uuid,text,text,date,integer,integer)', 'execute') then
    raise exception 'unexpected grant';
  end if;
  if not has_function_privilege('service_role', 'public.extend_beta_ai_turn(uuid,uuid,uuid,bigint)', 'execute')
     or not has_table_privilege('service_role', 'public.beta_ai_daily_cost', 'select') then
    raise exception 'missing service grant';
  end if;

  select * into v_spend from public.beta_ai_spend(v_day);
  update public.beta_ai_switch
  set daily_cap_micros = v_spend.daily_micros + 1000000,
      total_cap_micros = v_spend.total_micros + 5000000,
      new_trial_accounts_per_day = 1000;

  update public.beta_ai_switch set enabled = false;
  v_result := public.reserve_beta_ai_turn(a, req, lease, dev_a, '', 999999, 2, 40);
  if v_result->>'reason' is distinct from 'ai_paused' then raise exception 'kill switch %', v_result; end if;
  update public.beta_ai_switch set enabled = true;

  -- Thiếu mã thiết bị thì không cấp lượt thử.
  v_result := public.reserve_beta_ai_turn(a, req, lease, '', '', 1, 2, 40);
  if v_result->>'reason' is distinct from 'device_required' then raise exception 'device required %', v_result; end if;

  -- Chủ dự án được miễn lượt thử dù trước đó đã dùng hết, nhưng chi phí model vẫn vào sổ.
  update public.profiles set ai_trial_exempt = true, ai_used = 10 where user_id = owner_account;
  v_result := public.reserve_beta_ai_turn(owner_account, req, lease, '', '', 1, 2, 40);
  if v_result->>'ok' is distinct from 'true' or v_result->'quota'->>'trial_exempt' is distinct from 'true'
     or v_result->'quota'->>'used' is distinct from '10' then raise exception 'owner exemption %', v_result; end if;
  v_result := public.settle_beta_ai_turn(owner_account, req, lease, 1, true, 0, 0, 0, 0);
  if v_result->>'used' is distinct from '10' then raise exception 'owner settlement changed trial usage %', v_result; end if;
  if not exists (
    select 1 from public.beta_ai_turns
    where user_id = owner_account and request_id = req and not trial_charged and used_micros = 1
  ) then raise exception 'owner cost not counted'; end if;

  v_result := public.reserve_beta_ai_turn(a, req, lease, dev_a, '', 999998, 2, 40);
  if v_result->>'ok' is distinct from 'true' then raise exception 'first reservation %', v_result; end if;
  if (select trial_claimed_on from public.profiles where user_id = a) is distinct from v_day then
    raise exception 'trial claim day not recorded';
  end if;
  v_result := public.reserve_beta_ai_turn(a, req, lease, dev_a, '', 999998, 2, 40);
  if v_result->'quota'->>'used' is distinct from '1' then raise exception 'retry debited again %', v_result; end if;
  v_result := public.reserve_beta_ai_turn(a, req, other_lease, dev_a, '', 999998, 2, 40);
  if v_result->>'reason' is distinct from 'turn_in_progress' then raise exception 'new lease %', v_result; end if;
  v_result := public.reserve_beta_ai_turn(a, other_req, other_lease, dev_a, '', 1, 2, 40);
  if v_result->>'reason' is distinct from 'turn_in_progress' then raise exception 'two active turns %', v_result; end if;
  v_result := public.reserve_beta_ai_turn(b, other_req, other_lease, dev_b, '', 2, 2, 40);
  if v_result->>'reason' is distinct from 'daily_budget' then raise exception 'ignored in-flight cost %', v_result; end if;
  v_result := public.reserve_beta_ai_turn(owner_account, other_req, other_lease, '', '', 2, 2, 40);
  if v_result->>'reason' is distinct from 'daily_budget' then raise exception 'owner bypassed budget %', v_result; end if;

  -- Gia hạn cũng chịu trần ngày.
  v_result := public.extend_beta_ai_turn(a, req, lease, 2);
  if v_result->>'reason' is distinct from 'daily_budget' then raise exception 'extend ignored daily cap %', v_result; end if;
  if (select reserved_micros from public.beta_ai_turns where user_id = a and request_id = req) <> 999998 then
    raise exception 'rejected extension changed reservation';
  end if;

  -- Backend cũ (5 tham số, không số bước) vẫn hoàn được lượt chưa gọi model.
  v_result := public.settle_beta_ai_turn(a, req, lease, null, true);
  if v_result->>'used' is distinct from '0' then raise exception 'refund %', v_result; end if;
  v_result := public.settle_beta_ai_turn(a, req, lease, null, true);
  if v_result->>'used' is distinct from '0' then raise exception 'refund replay %', v_result; end if;
  v_result := public.reserve_beta_ai_turn(b, other_req, other_lease, dev_b, '', 2, 2, 40);
  if v_result->>'reason' is distinct from 'daily_budget' then raise exception 'unknown spend was released %', v_result; end if;
  v_result := public.extend_beta_ai_turn(a, req, lease, 0);
  if v_result->>'reason' is distinct from 'turn_closed' then raise exception 'extend after settle %', v_result; end if;

  -- Lượt bắt đầu hôm qua và kết thúc hôm nay vẫn giữ chỗ trong ngày mới.
  update public.beta_ai_turns set day = v_day - 1 where user_id = a and request_id = req;
  v_result := public.reserve_beta_ai_turn(b, other_req, other_lease, dev_b, '', 2, 2, 40);
  if v_result->>'reason' is distinct from 'daily_budget' then raise exception 'cross-midnight spend %', v_result; end if;

  -- Giả lập các lượt đã đối soát ở các ngày trước.
  for i in 1..4 loop
    insert into public.beta_ai_turns
      (user_id, request_id, lease_id, ip_hash, day, admitted_at, expires_at, reserved_micros, used_micros, settled_at)
    values (b, gen_random_uuid(), gen_random_uuid(), '', v_day - i, now() - i * interval '1 day',
            now() - i * interval '1 day', 1000000, 1000000, now() - i * interval '1 day');
  end loop;
  v_result := public.reserve_beta_ai_turn(b, other_req, other_lease, dev_b, '', 2, 2, 40);
  if v_result->>'reason' is distinct from 'beta_budget' then raise exception 'total budget %', v_result; end if;
end;
$$;

-- Dự trù theo bước: lượt nhận với 1 bước, gia hạn từng bước, đối soát theo số bước và token thật.
do $$
declare
  c uuid := '10000000-0000-0000-0000-000000000004';
  d uuid := '10000000-0000-0000-0000-000000000005';
  req_c uuid := '20000000-0000-0000-0000-000000000004';
  req_d uuid := '20000000-0000-0000-0000-000000000005';
  lease_c uuid := '30000000-0000-0000-0000-000000000004';
  lease_d uuid := '30000000-0000-0000-0000-000000000005';
  v_result jsonb;
  v_spend record;
  v_day date := (clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
  insert into auth.users (id, email) values (c, 'c@example.invalid'), (d, 'd@example.invalid');
  select * into v_spend from public.beta_ai_spend(v_day);
  update public.beta_ai_switch
  set daily_cap_micros = v_spend.daily_micros + 500000,
      total_cap_micros = v_spend.total_micros + 10000000;

  -- Hai lượt song song đều được nhận vì mỗi lượt chỉ giữ chỗ cho một bước.
  v_result := public.reserve_beta_ai_turn(c, req_c, lease_c, repeat('c', 64), '', 100000, 2, 40);
  if v_result->>'ok' is distinct from 'true' then raise exception 'concurrent turn c %', v_result; end if;
  v_result := public.reserve_beta_ai_turn(d, req_d, lease_d, repeat('d', 64), '', 100000, 2, 40);
  if v_result->>'ok' is distinct from 'true' then raise exception 'concurrent turn d %', v_result; end if;

  v_result := public.extend_beta_ai_turn(c, req_c, lease_c, 100000);
  if v_result->>'ok' is distinct from 'true' or (v_result->>'reserved_micros')::bigint <> 200000 then
    raise exception 'extend %', v_result;
  end if;
  v_result := public.extend_beta_ai_turn(c, req_c, '30000000-0000-0000-0000-0000000000ff', 100000);
  if v_result->>'reason' is distinct from 'turn_closed' then raise exception 'extend wrong lease %', v_result; end if;
  -- c giữ 200k, d giữ 100k: còn 200k trong trần 500k.
  v_result := public.extend_beta_ai_turn(c, req_c, lease_c, 200001);
  if v_result->>'reason' is distinct from 'daily_budget' then raise exception 'extend over cap %', v_result; end if;
  update public.beta_ai_switch set enabled = false;
  v_result := public.extend_beta_ai_turn(c, req_c, lease_c, 1);
  if v_result->>'reason' is distinct from 'ai_paused' then raise exception 'extend kill switch %', v_result; end if;
  update public.beta_ai_switch set enabled = true;

  -- Đã gọi model mà lỗi phía máy chủ: hoàn lượt (tối đa 2 lần mỗi ngày), chi phí và token vẫn ghi đủ.
  v_result := public.settle_beta_ai_turn(c, req_c, lease_c, 12345, true, 2, 30000, 27000, 900);
  if v_result->>'used' is distinct from '0' then raise exception 'server fault not refunded %', v_result; end if;
  if not exists (
    select 1 from public.beta_ai_turns
    where user_id = c and request_id = req_c and used_micros = 12345 and refunded
      and model_calls = 2 and input_tokens = 30000 and cached_tokens = 27000 and output_tokens = 900
  ) then raise exception 'settle did not record tokens'; end if;

  -- Chưa gọi model: ghi 0 và hoàn lượt.
  v_result := public.settle_beta_ai_turn(d, req_d, lease_d, 0, true, 0, 0, 0, 0);
  if v_result->>'used' is distinct from '0' then raise exception 'refund before model %', v_result; end if;
  if (select used_micros from public.beta_ai_turns where user_id = d and request_id = req_d) <> 0 then
    raise exception 'zero-cost settle';
  end if;

  if not exists (
    select 1 from public.beta_ai_daily_cost where day = v_day and model_calls >= 2 and cached_tokens >= 27000
  ) then raise exception 'daily cost view'; end if;
end;
$$;

-- Trần số tài khoản mới nhận lượt thử trong ngày: tài khoản thứ 31 bị từ chối, người đã nhận vẫn dùng tiếp.
do $$
declare
  v_day date := (clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date;
  v_already integer;
  v_user uuid;
  v_result jsonb;
  v_spend record;
  exempt uuid := '40000000-0000-0000-0000-0000000000ee';
begin
  select greatest(
    (select count(*)::integer from public.profiles where trial_claimed_on = v_day),
    coalesce((select claimed from public.beta_ai_trial_slots_daily where day = v_day), 0)
  ) into v_already;
  select * into v_spend from public.beta_ai_spend(v_day);
  update public.beta_ai_switch
  set new_trial_accounts_per_day = v_already + 30,
      daily_cap_micros = v_spend.daily_micros + 1000000,
      total_cap_micros = v_spend.total_micros + 1000000;

  for i in 1..31 loop
    v_user := ('40000000-0000-0000-0000-' || lpad(i::text, 12, '0'))::uuid;
    insert into auth.users (id, email) values (v_user, 'trial' || i || '@example.invalid');
    v_result := public.reserve_beta_ai_turn(v_user, gen_random_uuid(), gen_random_uuid(), md5('dev' || i) || md5('x' || i), '', 0, 2, 40);
    if i <= 30 and v_result->>'ok' is distinct from 'true' then raise exception 'trial % rejected %', i, v_result; end if;
    if i = 31 and v_result->>'reason' is distinct from 'trial_full' then raise exception 'account 31 got a trial %', v_result; end if;
  end loop;
  if (select trial_claimed_on from public.profiles where user_id = '40000000-0000-0000-0000-000000000031') is not null then
    raise exception 'rejected account recorded a claim';
  end if;

  -- Tài khoản đã nhận suất hôm nay vẫn dùng lượt tiếp theo.
  update public.beta_ai_turns set settled_at = now(), used_micros = 0 where user_id = '40000000-0000-0000-0000-000000000001';
  v_result := public.reserve_beta_ai_turn('40000000-0000-0000-0000-000000000001', gen_random_uuid(), gen_random_uuid(),
    md5('dev1') || md5('x1'), '', 0, 2, 40);
  if v_result->>'ok' is distinct from 'true' then raise exception 'claimed account blocked %', v_result; end if;

  -- Tài khoản miễn lượt thử không bị trần này chặn.
  insert into auth.users (id, email) values (exempt, 'exempt@example.invalid');
  update public.profiles set ai_trial_exempt = true where user_id = exempt;
  v_result := public.reserve_beta_ai_turn(exempt, gen_random_uuid(), gen_random_uuid(), '', '', 0, 2, 40);
  if v_result->>'ok' is distinct from 'true' then raise exception 'exempt blocked by trial cap %', v_result; end if;
end;
$$;

set local role authenticated;
select set_config('request.jwt.claim.sub', '10000000-0000-0000-0000-000000000001', true);
do $$
begin
  if not public.submit_beta_feedback('idea', null, 'Bản beta hữu ích.', null, null, 'mobile') then
    raise exception 'first feedback';
  end if;
  if public.submit_beta_feedback('idea', null, 'Góp ý gửi ngay sau đó.', null, null, 'mobile') then
    raise exception 'feedback rate limit';
  end if;
end;
$$;

rollback;
