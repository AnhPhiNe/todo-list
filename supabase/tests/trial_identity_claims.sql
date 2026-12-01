-- Xóa tài khoản rồi đăng nhập lại cùng tài khoản Google không nhận lại lượt thử, lượt tặng góp ý hay suất tài khoản mới.
-- Chạy sau khi áp các migration lên DB kiểm thử. Hoàn tác toàn bộ dữ liệu mẫu ở cuối; không phụ thuộc Vault đã có salt.
-- Mô phỏng thứ tự của Supabase Auth: chèn auth.users (trigger tạo hồ sơ) rồi mới chèn auth.identities.
-- Trần được đặt tương đối với chi tiêu và số suất sẵn có nên không phụ thuộc dữ liệu cũ.
begin;

-- Đăng nhập Google lần đầu. p_meta = false mô phỏng trường hợp xấu nhất: lúc trigger chạy chưa có provider và email
-- chưa xác nhận, nên chỉ nhận diện được ở lượt thử đầu tiên.
create function pg_temp.signup(p_id uuid, p_sub text, p_email text, p_meta boolean)
returns void
language plpgsql
as $$
begin
  insert into auth.users (id, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data)
  values (
    p_id, p_email,
    case when p_meta then now() end,
    case when p_meta then '{"provider": "google", "providers": ["google"]}'::jsonb else '{}'::jsonb end,
    case when p_meta then jsonb_build_object('sub', p_sub, 'email', p_email, 'full_name', 'Nhip P5') else '{}'::jsonb end
  );
  insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (p_sub, p_id, jsonb_build_object('sub', p_sub, 'email', p_email, 'email_verified', true), 'google', now(), now(), now());
  if not p_meta then
    update auth.users
    set email_confirmed_at = now(), raw_app_meta_data = '{"provider": "google", "providers": ["google"]}'::jsonb
    where id = p_id;
  end if;
end;
$$;

-- Một lượt Trợ lý trọn vẹn: nhận lượt, đã gọi model (không hoàn lượt), đối soát.
create function pg_temp.turn(p_user uuid, p_device text)
returns jsonb
language plpgsql
as $$
declare
  v jsonb;
  v_req uuid := gen_random_uuid();
  v_lease uuid := gen_random_uuid();
begin
  v := public.reserve_beta_ai_turn(p_user, v_req, v_lease, p_device, '', 1, 2, 40);
  if v->>'ok' = 'true' then
    perform public.settle_beta_ai_turn(p_user, v_req, v_lease, 1, false, 1, 10, 0, 1);
  end if;
  return v;
end;
$$;

-- 1. Quyền, thuộc tính hàm, băm; tài khoản gốc dùng lượt thử.
do $$
declare
  a uuid := '64000000-0000-0000-0000-000000000001';
  b uuid := '64000000-0000-0000-0000-000000000002';
  c uuid := '64000000-0000-0000-0000-000000000003';
  d uuid := '64000000-0000-0000-0000-000000000004';
  e uuid := '64000000-0000-0000-0000-000000000005';
  o uuid := '64000000-0000-0000-0000-000000000006';
  v_day date := (clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date;
  v_spend record;
  v_already integer;
  v jsonb;
  v_role text;
  v_fn text;
begin
  foreach v_role in array array['anon', 'authenticated', 'service_role'] loop
    if has_table_privilege(v_role, 'public.trial_identity_claims', 'select,insert,update,delete,truncate,references,trigger') then
      raise exception '% has a privilege on trial_identity_claims', v_role;
    end if;
    foreach v_fn in array array[
      'public.trial_identity_hash(text,text)',
      'public.trial_identity_hashes(uuid,boolean)',
      'public.trial_identity_register(uuid,date,text[])',
      'public.trial_identity_apply(uuid,boolean)',
      'public.trial_identity_profile_deleted()'
    ] loop
      if has_function_privilege(v_role, v_fn, 'execute') then raise exception '% can execute %', v_role, v_fn; end if;
    end loop;
  end loop;
  if has_function_privilege('anon', 'public.prepare_account_deletion(uuid)', 'execute')
     or has_function_privilege('authenticated', 'public.prepare_account_deletion(uuid)', 'execute')
     or has_function_privilege('anon', 'public.reserve_beta_ai_turn(uuid,uuid,uuid,text,text,bigint,integer,integer)', 'execute')
     or has_function_privilege('authenticated', 'public.reserve_beta_ai_turn(uuid,uuid,uuid,text,text,bigint,integer,integer)', 'execute')
     or has_function_privilege('authenticated', 'public.handle_new_user()', 'execute') then
    raise exception 'unexpected grant';
  end if;
  if not has_function_privilege('service_role', 'public.prepare_account_deletion(uuid)', 'execute')
     or not has_function_privilege('service_role', 'public.reserve_beta_ai_turn(uuid,uuid,uuid,text,text,bigint,integer,integer)', 'execute') then
    raise exception 'missing service grant';
  end if;
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('trial_identity_hash', 'trial_identity_hashes', 'trial_identity_register', 'trial_identity_apply',
                        'trial_identity_profile_deleted', 'handle_new_user', 'prepare_account_deletion', 'reserve_beta_ai_turn')
      and (not p.prosecdef or not coalesce('search_path=""' = any(p.proconfig), false))
  ) then raise exception 'function must be security definer with empty search_path'; end if;
  if not (select relrowsecurity from pg_class where oid = 'public.trial_identity_claims'::regclass) then
    raise exception 'rls off';
  end if;
  if exists (
    select 1 from information_schema.table_constraints
    where table_schema = 'public' and table_name = 'trial_identity_claims' and constraint_type = 'FOREIGN KEY'
  ) then raise exception 'claims must survive account deletion (no foreign key)'; end if;

  -- Băm: chuẩn hóa hoa thường và khoảng trắng, tách loại, không phải SHA-256 trần của email.
  if public.trial_identity_hash('email', ' P5-Hash@Example.INVALID ') is distinct from public.trial_identity_hash('email', 'p5-hash@example.invalid')
     or public.trial_identity_hash('email', 'p5-hash@example.invalid') !~ '^[0-9a-f]{64}$'
     or public.trial_identity_hash('email', '123') = public.trial_identity_hash('google', '123')
     or public.trial_identity_hash('email', 'p5-hash@example.invalid') = encode(extensions.digest('p5-hash@example.invalid', 'sha256'), 'hex')
     or public.trial_identity_hash('email', '  ') is not null
     or public.trial_identity_hash('phone', '123') is not null then
    raise exception 'hash normalization';
  end if;

  select * into v_spend from public.beta_ai_spend(v_day);
  select count(*) into v_already from public.profiles where trial_claimed_on = v_day;
  update public.beta_ai_switch
  set enabled = true,
      daily_cap_micros = v_spend.daily_micros + 1000000,
      total_cap_micros = v_spend.total_micros + 1000000,
      paid_daily_cap_micros = v_spend.paid_daily_micros + 1000000,
      new_trial_accounts_per_day = v_already + 100;

  perform pg_temp.signup(a, 'nhip-p5-sub-a', 'p5-a@example.invalid', true);
  perform pg_temp.signup(b, 'nhip-p5-sub-b', 'p5-b@example.invalid', true);
  perform pg_temp.signup(c, 'nhip-p5-sub-c', 'p5-c@example.invalid', true);
  perform pg_temp.signup(d, 'nhip-p5-sub-d', 'p5-d@example.invalid', true);
  perform pg_temp.signup(e, 'nhip-p5-sub-e', 'p5-e@example.invalid', true);
  perform pg_temp.signup(o, 'nhip-p5-sub-o', 'p5-o@example.invalid', true);
  if exists (select 1 from public.profiles where user_id in (a, b, c, d, e, o) and (ai_credits <> 5 or feedback_bonus_granted)) then
    raise exception 'new identities must get the normal trial';
  end if;
  -- Đăng ký mới không để lại dấu; chỉ ghi khi nhận suất thử hoặc khi xóa tài khoản.
  if exists (select 1 from public.trial_identity_claims where user_id in (a, b, c, d, e, o)) then
    raise exception 'signup registered a new identity';
  end if;

  v := pg_temp.turn(a, repeat('1', 64));
  if v->>'ok' is distinct from 'true' then raise exception 'a turn %', v; end if;
  for i in 1..2 loop
    v := pg_temp.turn(b, repeat('2', 64));
    if v->>'ok' is distinct from 'true' then raise exception 'b turn % %', i, v; end if;
  end loop;
  v := pg_temp.turn(d, repeat('4', 64));
  if v->>'ok' is distinct from 'true' then raise exception 'd turn %', v; end if;
  v := pg_temp.turn(o, repeat('6', 64));
  if v->>'ok' is distinct from 'true' then raise exception 'o turn %', v; end if;

  -- Nhận suất thử lần đầu ghi 2 băm (sub và email; email trong identity trùng email tài khoản).
  if (select count(*) from public.trial_identity_claims
      where user_id = a and trial_claimed_on = v_day and trial_remaining is null) <> 2
     or (select array_agg(identity_hash order by identity_hash) from public.trial_identity_claims where user_id = a)
        is distinct from public.trial_identity_hashes(a, false) then
    raise exception 'first trial claim did not register the identity';
  end if;

  perform set_config('nhip.p5_code', (select k from public.admin_create_credit_keys(1, 5, 'P5 thử') as k), true);
end;
$$;

-- 2. Người dùng không đọc được sổ, không gọi được hàm nội bộ. A gửi góp ý và nhận 3 lượt tặng.
set local role authenticated;
select set_config('request.jwt.claim.sub', '64000000-0000-0000-0000-000000000001', true);
do $$
begin
  begin
    perform 1 from public.trial_identity_claims limit 1;
    raise exception 'client can read trial_identity_claims';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.trial_identity_hash('email', 'p5-a@example.invalid');
    raise exception 'client can hash identities';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.trial_identity_apply(auth.uid(), false);
    raise exception 'client can call trial_identity_apply';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.trial_identity_register(auth.uid(), null);
    raise exception 'client can call trial_identity_register';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.prepare_account_deletion(auth.uid());
    raise exception 'client can call prepare_account_deletion';
  exception when insufficient_privilege then null;
  end;

  if not public.submit_beta_feedback('idea', null, 'Ứng dụng giúp tôi sắp xếp ngày rất gọn gàng.', null, null, 'mobile') then
    raise exception 'feedback A';
  end if;
  if (select row(ai_credits, feedback_bonus_granted)::text from public.profiles where user_id = auth.uid())
     is distinct from row(8, true)::text then
    raise exception 'feedback bonus for A';
  end if;
end;
$$;

set local role anon;
select set_config('request.jwt.claim.sub', '', true);
do $$
begin
  begin
    perform 1 from public.trial_identity_claims limit 1;
    raise exception 'anon can read trial_identity_claims';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.trial_identity_hash('email', 'p5-a@example.invalid');
    raise exception 'anon can hash identities';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;

-- 3. Xóa tài khoản, đăng nhập lại cùng tài khoản Google.
do $$
declare
  a uuid := '64000000-0000-0000-0000-000000000001';
  b uuid := '64000000-0000-0000-0000-000000000002';
  c uuid := '64000000-0000-0000-0000-000000000003';
  d uuid := '64000000-0000-0000-0000-000000000004';
  e uuid := '64000000-0000-0000-0000-000000000005';
  o uuid := '64000000-0000-0000-0000-000000000006';
  a2 uuid := '64000000-0000-0000-0000-000000000011';
  b2 uuid := '64000000-0000-0000-0000-000000000012';
  d2 uuid := '64000000-0000-0000-0000-000000000014';
  e2 uuid := '64000000-0000-0000-0000-000000000015';
  o2 uuid := '64000000-0000-0000-0000-000000000016';
  v_day date := (clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date;
  h_a_sub text := public.trial_identity_hash('google', 'nhip-p5-sub-a');
  h_a_email text := public.trial_identity_hash('email', 'p5-a@example.invalid');
  h_b_sub text := public.trial_identity_hash('google', 'nhip-p5-sub-b');
  h_b_email text := public.trial_identity_hash('email', 'p5-b@example.invalid');
  h_b_new text := public.trial_identity_hash('email', 'p5-b-new@example.invalid');
  h_e_sub text := public.trial_identity_hash('google', 'nhip-p5-sub-e');
  v_before integer;
  v_count integer;
  v jsonb;
begin
  -- A đã dùng hết 8 lượt thử (5 + 3 tặng) và còn 2 lượt mua chưa dùng; D, O dùng hết lượt thử; B còn 3; E chưa dùng.
  update public.profiles set ai_used = 8, ai_paid_credits = 2 where user_id = a;
  update public.profiles set ai_used = 5 where user_id in (d, o);
  select count(*) into v_before from public.profiles where trial_claimed_on = v_day;

  -- Gọi từng lệnh riêng: Postgres không bảo đảm tính hết mọi vế của OR.
  if public.prepare_account_deletion(a) is not true then raise exception 'prepare A'; end if;
  if public.prepare_account_deletion(a) is not true then raise exception 'prepare A again'; end if;
  if public.prepare_account_deletion(b) is not true then raise exception 'prepare B'; end if;
  if public.prepare_account_deletion(d) is not true then raise exception 'prepare D'; end if;
  if public.prepare_account_deletion(e) is not true then raise exception 'prepare E'; end if;
  if public.prepare_account_deletion(o) is not true then raise exception 'prepare O'; end if;
  if public.prepare_account_deletion(null) is not false then raise exception 'prepare null'; end if;
  if exists (select 1 from public.beta_ai_turns where user_id in (a, b, d, o)) then
    raise exception 'ledger not anonymized';
  end if;
  -- E chưa từng nhận suất thử nhưng xóa tài khoản vẫn ghi dấu (giữ cờ lượt tặng nếu có).
  if (select count(*) from public.trial_identity_claims where user_id = e and trial_claimed_on is null) <> 2 then
    raise exception 'prepare did not register E';
  end if;

  delete from auth.users where id in (a, b, d, e, o);
  if exists (select 1 from public.profiles where user_id in (a, b, d, e, o))
     or exists (select 1 from public.trial_identity_claims where user_id in (a, b, d, e, o)) then
    raise exception 'deleted accounts still linked';
  end if;
  if exists (
    select 1 from public.trial_identity_claims
    where identity_hash in (h_a_sub, h_a_email)
      and (trial_remaining <> 0 or not feedback_bonus_granted or trial_claimed_on is distinct from v_day)
  ) or (select count(*) from public.trial_identity_claims where identity_hash in (h_a_sub, h_a_email)) <> 2 then
    raise exception 'snapshot of A';
  end if;
  if (select trial_remaining from public.trial_identity_claims where identity_hash = h_b_sub) is distinct from 3
     or (select trial_remaining from public.trial_identity_claims where identity_hash = h_e_sub) is distinct from 5
     or (select trial_claimed_on from public.trial_identity_claims where identity_hash = h_e_sub) is not null then
    raise exception 'snapshot of B or E';
  end if;
  -- Sổ không chứa email hay sub thô.
  if exists (
    select 1 from public.trial_identity_claims t
    where to_jsonb(t)::text like '%example.invalid%' or to_jsonb(t)::text like '%nhip-p5-sub%'
  ) then raise exception 'raw identifier stored'; end if;

  -- A quay lại: không lượt thử, không lượt tặng, không suất mới; lượt mua của tài khoản cũ không chuyển sang.
  perform pg_temp.signup(a2, 'nhip-p5-sub-a', 'p5-a@example.invalid', true);
  if (select row(ai_credits, ai_paid_credits, ai_used, feedback_bonus_granted, trial_claimed_on)::text
      from public.profiles where user_id = a2)
     is distinct from row(0, 0, 0, true, v_day)::text then
    raise exception 'returning A got a fresh trial';
  end if;
  if (select count(*) from public.trial_identity_claims where user_id = a2 and trial_remaining is null) <> 2 then
    raise exception 'returning A not re-linked';
  end if;

  -- B quay lại với email Google mới: nhận ra theo sub, nhận đúng 3 lượt còn lại.
  perform pg_temp.signup(b2, 'nhip-p5-sub-b', 'p5-b-new@example.invalid', true);
  if (select row(ai_credits, ai_used, feedback_bonus_granted, trial_claimed_on)::text from public.profiles where user_id = b2)
     is distinct from row(3, 0, false, v_day)::text then
    raise exception 'returning B (changed email)';
  end if;
  if (select count(*) from public.trial_identity_claims where user_id = b2 and identity_hash in (h_b_sub, h_b_new)) <> 2
     or (select user_id from public.trial_identity_claims where identity_hash = h_b_email) is not null then
    raise exception 'B rows';
  end if;

  -- E chưa từng dùng thử: quay lại được đúng 5 lượt, chưa chiếm suất.
  perform pg_temp.signup(e2, 'nhip-p5-sub-e', 'p5-e@example.invalid', true);
  if (select row(ai_credits, feedback_bonus_granted, trial_claimed_on)::text from public.profiles where user_id = e2)
     is distinct from row(5, false, null::date)::text then
    raise exception 'returning E';
  end if;

  perform pg_temp.signup(o2, 'nhip-p5-sub-o', 'p5-o@example.invalid', true);
  if (select ai_credits from public.profiles where user_id = o2) <> 0 then raise exception 'returning O'; end if;

  -- D quay lại mà lúc đăng ký chưa nhận ra (chưa có provider, email chưa xác nhận): lượt đầu tiên mới nhận ra.
  -- D2 đã mua 3 lượt: lượt mua giữ nguyên, lượt này tính vào nhóm trả phí.
  perform pg_temp.signup(d2, 'nhip-p5-sub-d', 'p5-d@example.invalid', false);
  if (select row(ai_credits, feedback_bonus_granted, trial_claimed_on)::text from public.profiles where user_id = d2)
     is distinct from row(5, false, null::date)::text then
    raise exception 'late path should look new at signup';
  end if;
  update public.profiles set ai_paid_credits = 3 where user_id = d2;
  v := pg_temp.turn(d2, repeat('4', 64));
  if v->>'ok' is distinct from 'true' or (v->'quota'->>'credits')::integer <> 0 or (v->'quota'->>'paid_credits')::integer <> 3
     or (v->'quota'->>'used')::integer <> 1 or (v->'quota'->>'remaining')::integer <> 2 then
    raise exception 'returning D2 first turn %', v;
  end if;
  if not exists (select 1 from public.beta_ai_turns where user_id = d2 and paid)
     or (select row(ai_paid_credits, trial_claimed_on)::text from public.profiles where user_id = d2)
        is distinct from row(3, v_day)::text then
    raise exception 'D2 paid credits or claim day';
  end if;

  -- Người quay lại thế chỗ hàng đã xóa, không tính thêm suất mới trong ngày.
  select count(*) into v_count from public.profiles where trial_claimed_on = v_day;
  if v_count <> v_before then raise exception 'trial slots: before % now %', v_before, v_count; end if;

  -- Hết suất tài khoản mới hôm nay: người quay lại còn lượt vẫn dùng được, danh tính mới bị 'trial_full'.
  update public.beta_ai_switch set new_trial_accounts_per_day = v_count;
  v := pg_temp.turn(b2, repeat('2', 64));
  if v->>'ok' is distinct from 'true' or (v->'quota'->>'remaining')::integer <> 2 then
    raise exception 'returning B2 blocked %', v;
  end if;
  v := pg_temp.turn(a2, repeat('1', 64));
  if v->>'reason' is distinct from 'no_credits' or (v->'quota'->>'remaining')::integer <> 0 then
    raise exception 'returning A2 got a turn %', v;
  end if;
  v := pg_temp.turn(c, repeat('3', 64));
  if v->>'reason' is distinct from 'trial_full' then raise exception 'cap not full for new identity %', v; end if;
  v := pg_temp.turn(e2, repeat('5', 64));
  if v->>'reason' is distinct from 'trial_full' then raise exception 'never-claimed identity should need a slot %', v; end if;

  -- Danh tính Google khác vẫn nhận lượt thử bình thường.
  update public.beta_ai_switch set new_trial_accounts_per_day = v_count + 1;
  v := pg_temp.turn(c, repeat('3', 64));
  if v->>'ok' is distinct from 'true' or (v->'quota'->>'credits')::integer <> 5 or (v->'quota'->>'remaining')::integer <> 4 then
    raise exception 'new identity C %', v;
  end if;
  if (select count(*) from public.trial_identity_claims where user_id = c and trial_claimed_on = v_day) <> 2 then
    raise exception 'C not registered';
  end if;
  -- Ghi lại là idempotent.
  if public.trial_identity_register(c, null) <> 2
     or (select count(*) from public.trial_identity_claims where user_id = c and trial_claimed_on = v_day) <> 2 then
    raise exception 'register not idempotent';
  end if;

  -- Chủ dự án quay lại: hết lượt thử, đặt miễn lượt thử thì vẫn dùng được như trước, không cần mã thiết bị.
  v := pg_temp.turn(o2, '');
  if v->>'reason' is distinct from 'no_credits' then raise exception 'returning owner before exemption %', v; end if;
  update public.profiles set ai_trial_exempt = true where user_id = o2;
  v := pg_temp.turn(o2, '');
  if v->>'ok' is distinct from 'true' or v->'quota'->>'trial_exempt' is distinct from 'true'
     or (v->'quota'->>'used')::integer <> 0 then
    raise exception 'owner exemption %', v;
  end if;
end;
$$;

-- 4. A quay lại: góp ý không được tặng lượt lần nữa; vẫn nạp mã mua lượt bình thường.
set local role authenticated;
select set_config('request.jwt.claim.sub', '64000000-0000-0000-0000-000000000011', true);
do $$
declare
  v jsonb;
begin
  if not public.submit_beta_feedback('idea', null, 'Tôi quay lại dùng tiếp, app vẫn rất tốt.', null, null, 'mobile') then
    raise exception 'feedback A2';
  end if;
  if (select ai_credits from public.profiles where user_id = auth.uid()) <> 0 then
    raise exception 'feedback bonus granted twice';
  end if;
  v := public.redeem_credit_key(current_setting('nhip.p5_code'));
  if v->>'ok' is distinct from 'true' or (v->>'paid_credits')::integer <> 5 or (v->>'remaining')::integer <> 5 then
    raise exception 'redeem after return %', v;
  end if;
end;
$$;
reset role;

do $$
declare
  a2 uuid := '64000000-0000-0000-0000-000000000011';
  v jsonb;
begin
  v := pg_temp.turn(a2, repeat('1', 64));
  if v->>'ok' is distinct from 'true' or (v->'quota'->>'paid_credits')::integer <> 5
     or (v->'quota'->>'credits')::integer <> 0 or (v->'quota'->>'remaining')::integer <> 4 then
    raise exception 'paid turn after return %', v;
  end if;
  if not exists (select 1 from public.beta_ai_turns where user_id = a2 and paid) then
    raise exception 'A2 turn not in paid group';
  end if;
end;
$$;

rollback;
