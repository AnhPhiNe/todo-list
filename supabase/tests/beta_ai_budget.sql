-- Chạy sau khi áp các migration lên DB kiểm thử. Hoàn tác toàn bộ dữ liệu mẫu ở cuối.
begin;

do $$
declare
  a uuid := '10000000-0000-0000-0000-000000000001';
  b uuid := '10000000-0000-0000-0000-000000000002';
  owner_account uuid := '10000000-0000-0000-0000-000000000003';
  req uuid := '20000000-0000-0000-0000-000000000001';
  other_req uuid := '20000000-0000-0000-0000-000000000002';
  lease uuid := '30000000-0000-0000-0000-000000000001';
  other_lease uuid := '30000000-0000-0000-0000-000000000002';
  v_result jsonb;
  v_day date := (clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
  insert into auth.users (id, email) values (a, 'a@example.invalid'), (b, 'b@example.invalid'), (owner_account, 'owner@example.invalid');
  if (select ai_credits from public.profiles where user_id = a) <> 2 then raise exception 'trial default'; end if;
  if has_function_privilege('authenticated', 'public.reserve_beta_ai_turn(uuid,uuid,uuid,text,text,bigint,integer,integer)', 'execute')
     or has_function_privilege('anon', 'public.submit_beta_feedback(text,smallint,text,text,text,text)', 'execute')
     or has_table_privilege('authenticated', 'public.feedback', 'insert')
     or has_column_privilege('authenticated', 'public.profiles', 'ai_trial_exempt', 'update')
     or has_function_privilege('service_role', 'public.consume_ai_credit(uuid,text,text,date,integer,integer)', 'execute') then
    raise exception 'unexpected grant';
  end if;

  update public.beta_ai_switch set enabled = false;
  v_result := public.reserve_beta_ai_turn(a, req, lease, '', '', 999999, 2, 40);
  if v_result->>'reason' is distinct from 'ai_paused' then raise exception 'kill switch %', v_result; end if;
  update public.beta_ai_switch set enabled = true;

  -- Chủ dự án được miễn lượt thử dù trước đó đã dùng hết, nhưng chi phí model vẫn vào sổ.
  update public.profiles set ai_trial_exempt = true, ai_used = 2 where user_id = owner_account;
  v_result := public.reserve_beta_ai_turn(owner_account, req, lease, '', '', 1, 2, 40);
  if v_result->>'ok' is distinct from 'true' or v_result->'quota'->>'trial_exempt' is distinct from 'true'
     or v_result->'quota'->>'used' is distinct from '2' then raise exception 'owner exemption %', v_result; end if;
  v_result := public.settle_beta_ai_turn(owner_account, req, lease, 1, true);
  if v_result->>'used' is distinct from '2' then raise exception 'owner settlement changed trial usage %', v_result; end if;
  if not exists (
    select 1 from public.beta_ai_turns
    where user_id = owner_account and request_id = req and not trial_charged and used_micros = 1
  ) then raise exception 'owner cost not counted'; end if;

  v_result := public.reserve_beta_ai_turn(a, req, lease, '', '', 999998, 2, 40);
  if v_result->>'ok' is distinct from 'true' then raise exception 'first reservation %', v_result; end if;
  v_result := public.reserve_beta_ai_turn(a, req, lease, '', '', 999998, 2, 40);
  if v_result->'quota'->>'used' is distinct from '1' then raise exception 'retry debited again %', v_result; end if;
  v_result := public.reserve_beta_ai_turn(a, req, other_lease, '', '', 999998, 2, 40);
  if v_result->>'reason' is distinct from 'turn_in_progress' then raise exception 'new lease %', v_result; end if;
  v_result := public.reserve_beta_ai_turn(a, other_req, other_lease, '', '', 1, 2, 40);
  if v_result->>'reason' is distinct from 'turn_in_progress' then raise exception 'two active turns %', v_result; end if;
  v_result := public.reserve_beta_ai_turn(b, other_req, other_lease, '', '', 2, 2, 40);
  if v_result->>'reason' is distinct from 'daily_budget' then raise exception 'ignored in-flight cost %', v_result; end if;
  v_result := public.reserve_beta_ai_turn(owner_account, other_req, other_lease, '', '', 2, 2, 40);
  if v_result->>'reason' is distinct from 'daily_budget' then raise exception 'owner bypassed budget %', v_result; end if;

  v_result := public.settle_beta_ai_turn(a, req, lease, null, true);
  if v_result->>'used' is distinct from '0' then raise exception 'refund %', v_result; end if;
  v_result := public.settle_beta_ai_turn(a, req, lease, null, true);
  if v_result->>'used' is distinct from '0' then raise exception 'refund replay %', v_result; end if;
  v_result := public.reserve_beta_ai_turn(b, other_req, other_lease, '', '', 2, 2, 40);
  if v_result->>'reason' is distinct from 'daily_budget' then raise exception 'unknown spend was released %', v_result; end if;

  -- Lượt bắt đầu hôm qua và kết thúc hôm nay vẫn giữ chỗ trong ngày mới.
  update public.beta_ai_turns set day = v_day - 1 where user_id = a and request_id = req;
  v_result := public.reserve_beta_ai_turn(b, other_req, other_lease, '', '', 2, 2, 40);
  if v_result->>'reason' is distinct from 'daily_budget' then raise exception 'cross-midnight spend %', v_result; end if;

  -- Giả lập các lượt đã đối soát ở các ngày trước.
  for i in 1..4 loop
    insert into public.beta_ai_turns
      (user_id, request_id, lease_id, ip_hash, day, admitted_at, expires_at, reserved_micros, used_micros, settled_at)
    values (b, gen_random_uuid(), gen_random_uuid(), '', v_day - i, now() - i * interval '1 day',
            now() - i * interval '1 day', 1000000, 1000000, now() - i * interval '1 day');
  end loop;
  v_result := public.reserve_beta_ai_turn(b, other_req, other_lease, '', '', 2, 2, 40);
  if v_result->>'reason' is distinct from 'beta_budget' then raise exception 'total budget %', v_result; end if;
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
