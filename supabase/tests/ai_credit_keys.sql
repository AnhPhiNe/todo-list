-- Mã gói lượt và trần chi phí riêng của lượt trả phí. Chạy sau khi áp các migration lên DB kiểm thử.
-- Hoàn tác toàn bộ dữ liệu mẫu ở cuối. Trần được đặt tương đối với chi tiêu sẵn có nên không phụ thuộc dữ liệu cũ.
begin;

-- Tệp này thử kho lượt cũ (lượt thử trọn đời, lượt mua). Trong giao dịch này tắt lượt miễn phí mỗi ngày và đặt lại
-- 5 lượt thử cho tài khoản mới; lượt ngày có tệp thử riêng là free_daily_turns.sql.
alter table public.profiles alter column ai_credits set default 5;
update public.beta_ai_switch set free_daily_turns = 0;

-- 1. Quyền, mặc định và tạo mã (chạy với quyền chủ DB như SQL Editor).
do $$
declare
  a uuid := '63000000-0000-0000-0000-000000000001';
  b uuid := '63000000-0000-0000-0000-000000000002';
  c uuid := '63000000-0000-0000-0000-000000000003';
  v_codes text[];
  v_code text;
  v_expired text := 'NHIP-ZZ22-YY33-XX44';
begin
  insert into auth.users (id, email) values
    (a, 'key-a@example.invalid'), (b, 'key-b@example.invalid'), (c, 'key-c@example.invalid');
  if (select ai_credits from public.profiles where user_id = a) <> 5
     or (select ai_paid_credits from public.profiles where user_id = a) <> 0 then
    raise exception 'profile defaults';
  end if;
  -- Mặc định bigint hiện dạng '10000000'::bigint nên chỉ so phần số.
  if (select regexp_replace(column_default, '[^0-9]', '', 'g') from information_schema.columns
      where table_schema = 'public' and table_name = 'beta_ai_switch' and column_name = 'new_trial_accounts_per_day') <> '1000000'
     or (select regexp_replace(column_default, '[^0-9]', '', 'g') from information_schema.columns
      where table_schema = 'public' and table_name = 'beta_ai_switch' and column_name = 'paid_daily_cap_micros') <> '10000000'
     then
    raise exception 'switch defaults';
  end if;

  if has_table_privilege('anon', 'public.ai_credit_keys', 'select')
     or has_function_privilege('service_role', 'public.admin_create_credit_keys(integer,integer,text,timestamptz)', 'execute')
     or has_table_privilege('authenticated', 'public.ai_credit_keys', 'select')
     or has_table_privilege('authenticated', 'public.ai_credit_keys', 'insert')
     or has_table_privilege('authenticated', 'public.ai_credit_keys', 'update')
     or has_table_privilege('authenticated', 'public.ai_credit_key_failures', 'select')
     or has_table_privilege('authenticated', 'public.ai_credit_key_failures', 'delete')
     or has_table_privilege('service_role', 'public.ai_credit_keys', 'insert')
     or has_function_privilege('anon', 'public.admin_create_credit_keys(integer,integer,text,timestamptz)', 'execute')
     or has_function_privilege('authenticated', 'public.admin_create_credit_keys(integer,integer,text,timestamptz)', 'execute')
     or has_function_privilege('anon', 'public.redeem_credit_key(text)', 'execute')
     or has_function_privilege('anon', 'public.my_credit_keys()', 'execute')
     or has_function_privilege('authenticated', 'public.beta_ai_quota(public.profiles)', 'execute')
     or has_function_privilege('authenticated', 'public.beta_ai_spend(date)', 'execute')
     or has_column_privilege('authenticated', 'public.profiles', 'ai_paid_credits', 'UPDATE')
     or has_column_privilege('authenticated', 'public.profiles', 'ai_used', 'UPDATE')
     or has_column_privilege('authenticated', 'public.profiles', 'ai_paid_credits', 'INSERT') then
    raise exception 'unexpected grant';
  end if;
  if not has_function_privilege('authenticated', 'public.redeem_credit_key(text)', 'execute')
     or not has_function_privilege('authenticated', 'public.my_credit_keys()', 'execute')
     or not has_table_privilege('service_role', 'public.ai_credit_keys', 'select') then
    raise exception 'missing grant';
  end if;

  -- Tham số ngoài giới hạn bị từ chối.
  begin
    perform public.admin_create_credit_keys(0, 60, 'Gói Nhẹ');
    raise exception 'p_count 0 accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.admin_create_credit_keys(101, 60, 'Gói Nhẹ');
    raise exception 'p_count 101 accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.admin_create_credit_keys(1, 1001, 'Gói Nhẹ');
    raise exception 'p_credits 1001 accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.admin_create_credit_keys(1, 60, '   ');
    raise exception 'blank label accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform public.admin_create_credit_keys(1, 60, 'Gói Nhẹ', now() - interval '1 day');
    raise exception 'past expiry accepted';
  exception when invalid_parameter_value then null;
  end;

  select array_agg(k) into v_codes from public.admin_create_credit_keys(3, 60, 'Gói Nhẹ') as k;
  if coalesce(array_length(v_codes, 1), 0) <> 3
     or (select count(distinct x) from unnest(v_codes) as x) <> 3 then
    raise exception 'expected 3 distinct codes: %', v_codes;
  end if;
  foreach v_code in array v_codes loop
    if v_code !~ '^NHIP-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}-[2-9A-HJ-NP-Z]{4}$' then
      raise exception 'code format %', v_code;
    end if;
    -- Chỉ lưu băm của mã đã chuẩn hóa và 4 ký tự cuối, không lưu mã gốc ở bất kỳ cột nào.
    if not exists (
      select 1 from public.ai_credit_keys
      where code_hash = encode(extensions.digest(v_code, 'sha256'), 'hex')
        and code_tail = right(v_code, 4) and credits = 60 and label = 'Gói Nhẹ'
        and expires_at is null and redeemed_by is null and redeemed_at is null
    ) then raise exception 'key row for % not stored as hash', v_code; end if;
    if exists (
      select 1 from public.ai_credit_keys k
      where to_jsonb(k)::text like '%' || substr(v_code, 6) || '%'
         or to_jsonb(k)::text like '%' || replace(v_code, '-', '') || '%'
    ) then raise exception 'raw code stored'; end if;
  end loop;

  -- Mã hết hạn (chèn trực tiếp vì hàm tạo không nhận hạn đã qua).
  insert into public.ai_credit_keys (code_hash, credits, label, code_tail, expires_at)
  values (encode(extensions.digest(v_expired, 'sha256'), 'hex'), 10, 'Hết hạn', right(v_expired, 4), now() - interval '1 minute');

  perform set_config('nhip.test_code_1', v_codes[1], true);
  perform set_config('nhip.test_code_2', v_codes[2], true);
  perform set_config('nhip.test_code_3', v_codes[3], true);
  perform set_config('nhip.test_code_expired', v_expired, true);
end;
$$;

-- 2. A nạp mã: chuẩn hóa khoảng trắng, chữ thường; nạp lại và mã hết hạn đều 'invalid'.
set local role authenticated;
select set_config('request.jwt.claim.sub', '63000000-0000-0000-0000-000000000001', true);

do $$
declare
  v jsonb;
  v_code text := current_setting('nhip.test_code_1');
begin
  begin
    perform 1 from public.ai_credit_keys limit 1;
    raise exception 'client can read the key table';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.profiles set ai_paid_credits = 999 where user_id = auth.uid();
    raise exception 'client can grant itself paid credits';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.admin_create_credit_keys(1, 1000, 'Tự tạo');
    raise exception 'client can mint keys';
  exception when insufficient_privilege then null;
  end;

  v := public.redeem_credit_key('  ' || lower(replace(v_code, '-', ' - ')) || E'\t');
  if v->>'ok' is distinct from 'true' or (v->>'credits_added')::integer <> 60 or v->>'label' is distinct from 'Gói Nhẹ'
     or (v->>'paid_credits')::integer <> 60 or (v->>'remaining')::integer <> 65 then
    raise exception 'redeem %', v;
  end if;
  if (select ai_paid_credits from public.profiles where user_id = auth.uid()) <> 60 then
    raise exception 'paid credits not stored';
  end if;

  v := public.redeem_credit_key(v_code);
  if v is distinct from '{"ok": false, "reason": "invalid"}'::jsonb then raise exception 'reuse %', v; end if;
  v := public.redeem_credit_key(current_setting('nhip.test_code_expired'));
  if v is distinct from '{"ok": false, "reason": "invalid"}'::jsonb then raise exception 'expired %', v; end if;
  if (select ai_paid_credits from public.profiles where user_id = auth.uid()) <> 60 then
    raise exception 'failed redeem changed credits';
  end if;

  if (select count(*) from public.my_credit_keys()) <> 1
     or (select row(label, credits, code_tail)::text from public.my_credit_keys())
        is distinct from row('Gói Nhẹ'::text, 60, right(v_code, 4))::text
     or (select redeemed_at from public.my_credit_keys()) is null then
    raise exception 'my_credit_keys for A';
  end if;
end;
$$;

-- 3. B nạp mã của mình (gõ liền không gạch nối) và chỉ thấy mã của mình.
select set_config('request.jwt.claim.sub', '63000000-0000-0000-0000-000000000002', true);

do $$
declare
  v jsonb;
  v_code text := current_setting('nhip.test_code_2');
begin
  v := public.redeem_credit_key(replace(v_code, '-', ''));
  if v->>'ok' is distinct from 'true' or (v->>'paid_credits')::integer <> 60 then raise exception 'redeem B %', v; end if;
  if (select count(*) from public.my_credit_keys()) <> 1
     or (select code_tail from public.my_credit_keys()) <> right(v_code, 4) then
    raise exception 'my_credit_keys leaked or missed rows for B';
  end if;
  -- Mã A đã nạp không dùng lại được ở tài khoản khác.
  v := public.redeem_credit_key(current_setting('nhip.test_code_1'));
  if v->>'reason' is distinct from 'invalid' then raise exception 'cross-account reuse %', v; end if;
end;
$$;

-- 4. C nhập sai 5 lần: lần thứ 6 bị chặn kể cả với mã đúng.
select set_config('request.jwt.claim.sub', '63000000-0000-0000-0000-000000000003', true);

do $$
declare
  v jsonb;
  v_wrong text[] := array['NHIP-2345-6789-ABCD', 'không phải mã', '', null, 'NHIP-0000-1111-OOOO'];
begin
  for i in 1..5 loop
    v := public.redeem_credit_key(v_wrong[i]);
    if v is distinct from '{"ok": false, "reason": "invalid"}'::jsonb then raise exception 'wrong attempt % %', i, v; end if;
  end loop;
  v := public.redeem_credit_key(current_setting('nhip.test_code_3'));
  if v is distinct from '{"ok": false, "reason": "rate_limited"}'::jsonb then raise exception 'rate limit %', v; end if;
  if (select ai_paid_credits from public.profiles where user_id = auth.uid()) <> 0 then
    raise exception 'rate-limited redeem added credits';
  end if;
end;
$$;

reset role;
do $$
begin
  if exists (
    select 1 from public.ai_credit_keys
    where code_hash = encode(extensions.digest(current_setting('nhip.test_code_3'), 'sha256'), 'hex') and redeemed_at is not null
  ) then raise exception 'rate-limited attempt consumed the key'; end if;
  if (select count(*) from public.ai_credit_key_failures where user_id = '63000000-0000-0000-0000-000000000003') <> 5 then
    raise exception 'failures not counted';
  end if;
  if (select redeemed_by from public.ai_credit_keys
      where code_hash = encode(extensions.digest(current_setting('nhip.test_code_1'), 'sha256'), 'hex'))
     is distinct from '63000000-0000-0000-0000-000000000001' then
    raise exception 'redeemer not recorded';
  end if;
  -- Sau 1 giờ các lần sai cũ hết tính.
  update public.ai_credit_key_failures set failed_at = failed_at - interval '61 minutes'
  where user_id = '63000000-0000-0000-0000-000000000003';
end;
$$;

set local role authenticated;
do $$
declare
  v jsonb;
begin
  v := public.redeem_credit_key(current_setting('nhip.test_code_3'));
  if v->>'ok' is distinct from 'true' then raise exception 'redeem after window %', v; end if;
end;
$$;

-- 5. Phiên ẩn danh và phiên không đăng nhập bị chặn.
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '{"sub":"63000000-0000-0000-0000-000000000003","role":"authenticated","is_anonymous":true}', true);
do $$
declare
  v jsonb;
begin
  if auth.uid() is distinct from '63000000-0000-0000-0000-000000000003' then raise exception 'test setup: claims not read'; end if;
  v := public.redeem_credit_key('NHIP-2345-6789-ABCD');
  if v is distinct from '{"ok": false, "reason": "not_signed_in"}'::jsonb then raise exception 'anonymous redeem %', v; end if;
  if exists (select 1 from public.my_credit_keys()) then raise exception 'anonymous session sees redeemed keys'; end if;
end;
$$;
select set_config('request.jwt.claims', '', true);
do $$
begin
  if public.redeem_credit_key('NHIP-2345-6789-ABCD') is distinct from '{"ok": false, "reason": "not_signed_in"}'::jsonb then
    raise exception 'signed-out redeem';
  end if;
end;
$$;
reset role;

-- 6. Lượt trả phí: không chịu trần ngày/tổng của lượt thử, không cần thiết bị, không bị trial_full; chỉ chịu trần riêng.
do $$
declare
  p uuid := '63000000-0000-0000-0000-000000000004'; -- đã hết lượt thử, còn 2 lượt mua
  q uuid := '63000000-0000-0000-0000-000000000005'; -- còn lượt thử, có lượt mua, nhưng đường lượt thử bị chặn
  t uuid := '63000000-0000-0000-0000-000000000006'; -- chỉ có lượt thử
  r uuid := '63000000-0000-0000-0000-000000000007'; -- còn lượt thử và lượt mua, đường lượt thử thông
  req_p uuid := '73000000-0000-0000-0000-000000000004';
  lease_p uuid := '83000000-0000-0000-0000-000000000004';
  req_q uuid := '73000000-0000-0000-0000-000000000005';
  lease_q uuid := '83000000-0000-0000-0000-000000000005';
  v_day date := (clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date;
  v_base record;
  v_spend record;
  v_already integer;
  v_result jsonb;
begin
  insert into auth.users (id, email) values
    (p, 'paid-p@example.invalid'), (q, 'paid-q@example.invalid'), (t, 'trial-t@example.invalid'), (r, 'paid-r@example.invalid');
  update public.profiles set ai_used = 5, ai_paid_credits = 2 where user_id = p;
  update public.profiles set ai_paid_credits = 1 where user_id = q;
  update public.profiles set trial_claimed_on = v_day where user_id = t;
  update public.profiles set ai_paid_credits = 3 where user_id = r;

  select * into v_base from public.beta_ai_spend(v_day);
  select count(*) into v_already from public.profiles where trial_claimed_on = v_day;
  -- Lượt thử đã chạm trần ngày và hết suất tài khoản mới; lượt trả phí còn 1000 micro-USD.
  update public.beta_ai_switch
  set enabled = true,
      daily_cap_micros = v_base.daily_micros,
      total_cap_micros = v_base.total_micros + 10000000,
      new_trial_accounts_per_day = v_already,
      paid_daily_cap_micros = v_base.paid_daily_micros + 1000;

  v_result := public.reserve_beta_ai_turn(t, gen_random_uuid(), gen_random_uuid(), repeat('e', 64), '', 1, 2, 40);
  if v_result->>'reason' is distinct from 'daily_budget' or (v_result->'quota'->>'paid_credits')::integer <> 0 then
    raise exception 'trial user should hit the trial daily cap %', v_result;
  end if;

  -- p: hết lượt thử, không mã thiết bị, ngày đã hết suất thử, trần ngày lượt thử đầy: vẫn nhận lượt trả phí.
  v_result := public.reserve_beta_ai_turn(p, req_p, lease_p, '', '', 600, 2, 40);
  if v_result->>'ok' is distinct from 'true' or (v_result->'quota'->>'used')::integer <> 6
     or (v_result->'quota'->>'credits')::integer <> 5 or (v_result->'quota'->>'paid_credits')::integer <> 2
     or (v_result->'quota'->>'remaining')::integer <> 1 then
    raise exception 'paid turn %', v_result;
  end if;
  if not exists (select 1 from public.beta_ai_turns where user_id = p and request_id = req_p and paid and trial_charged) then
    raise exception 'paid flag not recorded';
  end if;
  if (select trial_claimed_on from public.profiles where user_id = p) is not null
     or exists (select 1 from public.ai_device_claims where user_id = p) then
    raise exception 'paid turn claimed a trial slot';
  end if;
  select * into v_spend from public.beta_ai_spend(v_day);
  if v_spend.daily_micros <> v_base.daily_micros or v_spend.total_micros <> v_base.total_micros
     or v_spend.paid_daily_micros <> v_base.paid_daily_micros + 600 then
    raise exception 'paid spend counted in the wrong group %', v_spend;
  end if;

  -- Gia hạn lượt trả phí theo trần riêng: tới đúng trần thì được, vượt thì 'paid_daily_budget'.
  v_result := public.extend_beta_ai_turn(p, req_p, lease_p, 401);
  if v_result->>'reason' is distinct from 'paid_daily_budget' then raise exception 'paid extend over cap %', v_result; end if;
  v_result := public.extend_beta_ai_turn(p, req_p, lease_p, 400);
  if v_result->>'ok' is distinct from 'true' or (v_result->>'reserved_micros')::bigint <> 1000 then
    raise exception 'paid extend within cap %', v_result;
  end if;

  -- Hoàn lượt chưa gọi model: trả lại đúng một lượt, lượt kế tiếp vẫn là lượt trả phí.
  v_result := public.settle_beta_ai_turn(p, req_p, lease_p, 0, true, 0, 0, 0, 0);
  if (v_result->>'used')::integer <> 5 or (v_result->>'remaining')::integer <> 2 or (v_result->>'paid_credits')::integer <> 2 then
    raise exception 'paid refund %', v_result;
  end if;

  -- q còn lượt thử nhưng đường lượt thử bị chặn (không mã thiết bị, hết suất, trần ngày): người đã mua không bị chặn.
  v_result := public.reserve_beta_ai_turn(q, req_q, lease_q, '', '', 1000, 2, 40);
  if v_result->>'ok' is distinct from 'true' or (v_result->'quota'->>'remaining')::integer <> 5 then
    raise exception 'buyer with trial left was blocked %', v_result;
  end if;
  if not exists (select 1 from public.beta_ai_turns where user_id = q and request_id = req_q and paid) then
    raise exception 'blocked trial path did not fall back to the paid group';
  end if;
  if (select trial_claimed_on from public.profiles where user_id = q) is not null then
    raise exception 'fallback turn claimed a trial slot';
  end if;

  -- Trần lượt trả phí đã đầy (q đang giữ 1000): p bị 'paid_daily_budget', không bị trừ lượt.
  v_result := public.reserve_beta_ai_turn(p, gen_random_uuid(), gen_random_uuid(), '', '', 1, 2, 40);
  if v_result->>'reason' is distinct from 'paid_daily_budget' or (v_result->'quota'->>'used')::integer <> 5 then
    raise exception 'paid cap %', v_result;
  end if;
  v_result := public.settle_beta_ai_turn(q, req_q, lease_q, 0, false, 1, 10, 0, 1);
  if (v_result->>'used')::integer <> 1 then raise exception 'settle q %', v_result; end if;

  -- Trần tổng của lượt thử đầy: lượt thử bị 'beta_budget', lượt trả phí vẫn chạy.
  update public.beta_ai_switch
  set total_cap_micros = v_base.total_micros,
      daily_cap_micros = v_base.daily_micros + 1000000,
      new_trial_accounts_per_day = v_already + 10;
  v_result := public.reserve_beta_ai_turn(t, gen_random_uuid(), gen_random_uuid(), repeat('e', 64), '', 1, 2, 40);
  if v_result->>'reason' is distinct from 'beta_budget' then raise exception 'trial total cap %', v_result; end if;
  v_result := public.reserve_beta_ai_turn(p, gen_random_uuid(), gen_random_uuid(), '', '', 1, 2, 40);
  if v_result->>'ok' is distinct from 'true' or (v_result->'quota'->>'remaining')::integer <> 1 then
    raise exception 'paid turn blocked by trial total cap %', v_result;
  end if;
  update public.beta_ai_turns set settled_at = now(), used_micros = 0 where user_id = p and settled_at is null;

  -- Hết cả lượt thử lẫn lượt mua thì 'no_credits'.
  update public.profiles set ai_used = 7 where user_id = p;
  v_result := public.reserve_beta_ai_turn(p, gen_random_uuid(), gen_random_uuid(), '', '', 1, 2, 40);
  if v_result->>'reason' is distinct from 'no_credits' or (v_result->'quota'->>'remaining')::integer <> 0 then
    raise exception 'no credits %', v_result;
  end if;

  -- Lượt thử dùng trước: r còn lượt thử và đường lượt thử thông thì lượt là lượt thử, chịu chống lạm dụng như cũ.
  update public.beta_ai_switch set total_cap_micros = v_base.total_micros + 1000000;
  v_result := public.reserve_beta_ai_turn(r, gen_random_uuid(), gen_random_uuid(), repeat('7', 64), '', 1, 2, 40);
  if v_result->>'ok' is distinct from 'true' or (v_result->'quota'->>'remaining')::integer <> 7 then
    raise exception 'trial-first turn %', v_result;
  end if;
  if exists (select 1 from public.beta_ai_turns where user_id = r and paid)
     or (select trial_claimed_on from public.profiles where user_id = r) is distinct from v_day then
    raise exception 'trial credits were not used first';
  end if;

  if not exists (select 1 from public.beta_ai_daily_cost where day = v_day and paid_turns >= 3) then
    raise exception 'daily cost view paid columns';
  end if;
end;
$$;

rollback;
