-- Xóa tài khoản rồi đăng nhập lại cùng tài khoản Google không nhận lại lượt thử, lượt tặng góp ý hay suất tài khoản mới.
-- Chạy sau khi áp các migration lên DB kiểm thử. Hoàn tác toàn bộ dữ liệu mẫu ở cuối.
-- Mô phỏng thứ tự của Supabase Auth: chèn auth.users (trigger tạo hồ sơ) rồi mới chèn auth.identities.
-- Trần được đặt tương đối với chi tiêu và số suất sẵn có nên không phụ thuộc dữ liệu cũ.
begin;

-- Các số trong tệp này viết theo mặc định 5 lượt thử cũ. Nay là 0, thay bằng lượt miễn phí mỗi ngày (thử ở free_daily_turns.sql);
-- tắt lượt ngày và đặt lại 5 trong giao dịch này (bị rollback ở cuối) để giữ nguyên các kiểm tra.
alter table public.profiles alter column ai_credits set default 5;
update public.beta_ai_switch set free_daily_turns = 0;

-- Góp ý không còn tặng lượt từ 20261208090000, nhưng tài khoản cũ vẫn mang lượt tặng. Trigger này (chỉ trong giao dịch
-- thử) tặng như trước, để vẫn kiểm được là xóa rồi tạo lại không mất và không nhân đôi lượt tặng đó.
create function public.thu_tang_gop_y() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_claimed date;
begin
  if char_length(trim(new.message)) >= 20 then
    perform public.trial_identity_apply(new.user_id, false);
    update public.profiles set ai_credits = ai_credits + 3, feedback_bonus_granted = true
     where user_id = new.user_id and not feedback_bonus_granted returning trial_claimed_on into v_claimed;
    if found then
      perform public.trial_identity_register(new.user_id, v_claimed);
    end if;
  end if;
  return null;
end;
$$;
create trigger thu_tang_gop_y after insert on public.feedback for each row execute function public.thu_tang_gop_y();

-- Đăng nhập Google lần đầu. p_meta = false mô phỏng trường hợp xấu nhất: lúc trigger chạy chưa có provider và email
-- chưa xác nhận, nên chỉ nhận diện được ở lượt thử đầu tiên hoặc lần gửi góp ý đầu tiên.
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

-- 1. Quyền, thuộc tính hàm, Vault salt HMAC; tài khoản gốc dùng lượt thử.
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
  v_salt text;
  v_hash text;
  v jsonb;
  v_role text;
  v_fn text;
begin
  foreach v_role in array array['anon', 'authenticated', 'service_role'] loop
    if has_table_privilege(v_role, 'public.trial_identity_claims', 'select,insert,update,delete,truncate,references,trigger') then
      raise exception '% has a privilege on trial_identity_claims', v_role;
    end if;
    if has_table_privilege(v_role, 'public.beta_ai_trial_slots_daily', 'select,insert,update,delete,truncate,references,trigger') then
      raise exception '% has a privilege on beta_ai_trial_slots_daily', v_role;
    end if;
    foreach v_fn in array array[
      'public.trial_identity_hash(text,text)',
      'public.trial_identity_hashes(uuid,boolean)',
      'public.trial_identity_register(uuid,date,text[])',
      'public.trial_identity_apply(uuid,boolean)',
      'public.trial_identity_profile_deleted()',
      'public.handle_new_user()'
    ] loop
      if has_function_privilege(v_role, v_fn, 'execute') then raise exception '% can execute %', v_role, v_fn; end if;
    end loop;
  end loop;
  if has_function_privilege('anon', 'public.prepare_account_deletion(uuid)', 'execute')
     or has_function_privilege('authenticated', 'public.prepare_account_deletion(uuid)', 'execute')
     or has_function_privilege('anon', 'public.reserve_beta_ai_turn(uuid,uuid,uuid,text,text,bigint,integer,integer,integer)', 'execute')
     or has_function_privilege('authenticated', 'public.reserve_beta_ai_turn(uuid,uuid,uuid,text,text,bigint,integer,integer,integer)', 'execute')
     or has_function_privilege('anon', 'public.submit_beta_feedback(text,smallint,text,text,text,text)', 'execute') then
    raise exception 'unexpected grant';
  end if;
  if not has_function_privilege('service_role', 'public.prepare_account_deletion(uuid)', 'execute')
     or not has_function_privilege('service_role', 'public.reserve_beta_ai_turn(uuid,uuid,uuid,text,text,bigint,integer,integer,integer)', 'execute')
     or not has_function_privilege('authenticated', 'public.submit_beta_feedback(text,smallint,text,text,text,text)', 'execute') then
    raise exception 'missing grant';
  end if;
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('trial_identity_hash', 'trial_identity_hashes', 'trial_identity_register', 'trial_identity_apply',
                        'trial_identity_profile_deleted', 'handle_new_user', 'submit_beta_feedback',
                        'prepare_account_deletion', 'reserve_beta_ai_turn')
      and (not p.prosecdef or not coalesce('search_path=""' = any(p.proconfig), false))
  ) then raise exception 'function must be security definer with empty search_path'; end if;
  if not (select relrowsecurity from pg_class where oid = 'public.trial_identity_claims'::regclass)
     or not (select relrowsecurity from pg_class where oid = 'public.beta_ai_trial_slots_daily'::regclass) then
    raise exception 'rls off';
  end if;
  if exists (
    select 1 from information_schema.table_constraints
    where table_schema = 'public' and table_name = 'trial_identity_claims' and constraint_type = 'FOREIGN KEY'
  ) then raise exception 'claims must survive account deletion (no foreign key)'; end if;

  -- Vault salt HMAC hoạt động và khác SHA-256 trơn (kể cả có tiền tố miền).
  select decrypted_secret into v_salt
  from vault.decrypted_secrets
  where name = 'trial_identity_salt'
  limit 1;
  if coalesce(v_salt, '') = '' then
    raise exception 'trial_identity_salt missing from Vault';
  end if;
  v_hash := public.trial_identity_hash('email', 'p5-hash@example.invalid');
  if v_hash is distinct from encode(extensions.hmac('nhip.trial_identity.v1:email:p5-hash@example.invalid', v_salt, 'sha256'), 'hex')
     or v_hash = encode(extensions.digest('nhip.trial_identity.v1:email:p5-hash@example.invalid', 'sha256'), 'hex')
     or v_hash = encode(extensions.digest('p5-hash@example.invalid', 'sha256'), 'hex') then
    raise exception 'trial_identity_hash is not using Vault HMAC salt';
  end if;

  -- Băm: chuẩn hóa hoa thường và khoảng trắng, tách loại, loại đầu vào rỗng/không hợp lệ.
  if public.trial_identity_hash('email', ' P5-Hash@Example.INVALID ') is distinct from v_hash
     or v_hash !~ '^[0-9a-f]{64}$'
     or public.trial_identity_hash('email', '123') = public.trial_identity_hash('google', '123')
     or public.trial_identity_hash('email', '  ') is not null
     or public.trial_identity_hash('phone', '123') is not null then
    raise exception 'hash normalization';
  end if;

  select * into v_spend from public.beta_ai_spend(v_day);
  v_already := coalesce((select claimed from public.beta_ai_trial_slots_daily where day = v_day), 0);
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
  -- Đăng ký mới không để lại dấu; chỉ ghi khi nhận suất thử, nhận thưởng góp ý hoặc khi xóa tài khoản.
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

  if (select claimed from public.beta_ai_trial_slots_daily where day = v_day) is distinct from v_already + 4 then
    raise exception 'daily trial slots counter not incremented by 4';
  end if;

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

-- 2. Người dùng không đọc được sổ/bộ đếm suất ngày, không gọi được hàm nội bộ. A gửi góp ý và nhận 3 lượt tặng.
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
    perform 1 from public.beta_ai_trial_slots_daily limit 1;
    raise exception 'client can read beta_ai_trial_slots_daily';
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
    perform 1 from public.beta_ai_trial_slots_daily limit 1;
    raise exception 'anon can read beta_ai_trial_slots_daily';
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

-- 3. Xóa tài khoản, đăng nhập lại cùng tài khoản Google và kiểm trần ngày bất biến.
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
  c_next uuid := '64000000-0000-0000-0000-000000000013';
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
  v_before := coalesce((select claimed from public.beta_ai_trial_slots_daily where day = v_day), 0);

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
  -- Xóa tài khoản không làm giảm bộ đếm suất thử trong ngày.
  if (select claimed from public.beta_ai_trial_slots_daily where day = v_day) is distinct from v_before then
    raise exception 'deleting accounts reduced daily trial slots';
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

  -- Người quay lại không tính thêm suất mới trong ngày.
  select claimed into v_count from public.beta_ai_trial_slots_daily where day = v_day;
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

  -- Danh tính Google khác vẫn nhận lượt thử bình thường khi còn 1 suất; xóa đi thì suất đó KHÔNG bị giải phóng.
  update public.beta_ai_switch set new_trial_accounts_per_day = v_count + 1;
  v := pg_temp.turn(c, repeat('3', 64));
  if v->>'ok' is distinct from 'true' or (v->'quota'->>'credits')::integer <> 5 or (v->'quota'->>'remaining')::integer <> 4 then
    raise exception 'new identity C %', v;
  end if;
  if (select count(*) from public.trial_identity_claims where user_id = c and trial_claimed_on = v_day) <> 2 then
    raise exception 'C not registered';
  end if;
  if (select claimed from public.beta_ai_trial_slots_daily where day = v_day) is distinct from v_count + 1 then
    raise exception 'C did not increment daily slots';
  end if;
  -- Ghi lại là idempotent.
  if public.trial_identity_register(c, null) <> 2
     or (select count(*) from public.trial_identity_claims where user_id = c and trial_claimed_on = v_day) <> 2 then
    raise exception 'register not idempotent';
  end if;

  -- Xóa C sau khi đã nhận suất hôm nay: số suất ngày vẫn giữ nguyên v_count + 1, danh tính mới kế tiếp bị trial_full.
  if public.prepare_account_deletion(c) is not true then raise exception 'prepare C'; end if;
  delete from auth.users where id = c;
  if (select claimed from public.beta_ai_trial_slots_daily where day = v_day) is distinct from v_count + 1 then
    raise exception 'deleting C released its daily trial slot';
  end if;
  perform pg_temp.signup(c_next, 'nhip-p5-sub-c-next', 'p5-c-next@example.invalid', true);
  v := pg_temp.turn(c_next, md5('p5-dev-c-next-1') || md5('p5-dev-c-next-2'));
  if v->>'reason' is distinct from 'trial_full' then
    raise exception 'deleted slot was reused by new identity %', v;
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

  -- Nới suất ngày cho các ca kiểm thử bổ sung phía sau.
  update public.beta_ai_switch set new_trial_accounts_per_day = v_count + 100;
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

-- 5. Xóa trực tiếp auth.users (bỏ qua prepare_account_deletion, ví dụ từ Dashboard) sau lượt thử đầu.
do $$
declare
  f uuid := '64000000-0000-0000-0000-000000000007';
  f2 uuid := '64000000-0000-0000-0000-000000000017';
  v_day date := (clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date;
  h_f_sub text := public.trial_identity_hash('google', 'nhip-p5-sub-f');
  h_f_email text := public.trial_identity_hash('email', 'p5-f@example.invalid');
  v_dev text := md5('p5-dev-f-1') || md5('p5-dev-f-2');
  v jsonb;
begin
  perform pg_temp.signup(f, 'nhip-p5-sub-f', 'p5-f@example.invalid', true);
  for i in 1..2 loop
    v := pg_temp.turn(f, v_dev);
    if v->>'ok' is distinct from 'true' then raise exception 'f turn % %', i, v; end if;
  end loop;

  -- Không gọi prepare_account_deletion: trigger after delete trên profiles vẫn phải chốt đúng 3 lượt còn lại.
  delete from auth.users where id = f;
  if exists (select 1 from public.trial_identity_claims where user_id = f) then
    raise exception 'direct delete left user_id linked';
  end if;
  if (select count(*) from public.trial_identity_claims
      where identity_hash in (h_f_sub, h_f_email)
        and user_id is null and trial_remaining = 3 and not feedback_bonus_granted and trial_claimed_on = v_day) <> 2 then
    raise exception 'direct delete did not snapshot F';
  end if;

  perform pg_temp.signup(f2, 'nhip-p5-sub-f', 'p5-f@example.invalid', true);
  if (select row(ai_credits, ai_used, feedback_bonus_granted, trial_claimed_on)::text
      from public.profiles where user_id = f2)
     is distinct from row(3, 0, false, v_day)::text then
    raise exception 'returning F2 after direct delete got wrong credits';
  end if;
end;
$$;

-- 6. Thực thi end-to-end dưới role service_role cho reserve_beta_ai_turn & prepare_account_deletion;
-- service_role vẫn bị permission denied khi truy cập trực tiếp bảng/hàm nội bộ P5.
do $$
declare
  s1 uuid := '64000000-0000-0000-0000-000000000008';
begin
  perform pg_temp.signup(s1, 'nhip-p5-sub-s', 'p5-s@example.invalid', true);
end;
$$;

set local role service_role;
do $$
declare
  s1 uuid := '64000000-0000-0000-0000-000000000008';
  v_req uuid := gen_random_uuid();
  v_lease uuid := gen_random_uuid();
  v_dev text := md5('p5-dev-s1-a') || md5('p5-dev-s1-b');
  v jsonb;
begin
  begin
    perform 1 from public.trial_identity_claims limit 1;
    raise exception 'service_role can read trial_identity_claims';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.beta_ai_trial_slots_daily limit 1;
    raise exception 'service_role can read beta_ai_trial_slots_daily';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.trial_identity_hash('email', 'p5-s@example.invalid');
    raise exception 'service_role can call trial_identity_hash';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.trial_identity_apply(s1, false);
    raise exception 'service_role can call trial_identity_apply';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.trial_identity_register(s1, null);
    raise exception 'service_role can call trial_identity_register';
  exception when insufficient_privilege then null;
  end;

  v := public.reserve_beta_ai_turn(s1, v_req, v_lease, v_dev, '', 1, 2, 40);
  if v->>'ok' is distinct from 'true' or (v->'quota'->>'remaining')::integer <> 4 then
    raise exception 'service_role reserve s1 %', v;
  end if;
  perform public.settle_beta_ai_turn(s1, v_req, v_lease, 1, false, 1, 10, 0, 1);

  if public.prepare_account_deletion(s1) is not true then
    raise exception 'service_role prepare_account_deletion s1';
  end if;
end;
$$;
reset role;

do $$
declare
  s1 uuid := '64000000-0000-0000-0000-000000000008';
  s2 uuid := '64000000-0000-0000-0000-000000000018';
begin
  if (select count(*) from public.trial_identity_claims where user_id = s1) <> 2 then
    raise exception 'service_role path did not register s1';
  end if;
  delete from auth.users where id = s1;
  -- Quay lại theo đường muộn để service_role tự kích hoạt trial_identity_apply trong reserve_beta_ai_turn.
  perform pg_temp.signup(s2, 'nhip-p5-sub-s', 'p5-s@example.invalid', false);
end;
$$;

set local role service_role;
do $$
declare
  s2 uuid := '64000000-0000-0000-0000-000000000018';
  v_req uuid := gen_random_uuid();
  v_lease uuid := gen_random_uuid();
  v_dev text := md5('p5-dev-s2-a') || md5('p5-dev-s2-b');
  v jsonb;
begin
  v := public.reserve_beta_ai_turn(s2, v_req, v_lease, v_dev, '', 1, 2, 40);
  if v->>'ok' is distinct from 'true'
     or (v->'quota'->>'credits')::integer <> 4
     or (v->'quota'->>'used')::integer <> 1
     or (v->'quota'->>'remaining')::integer <> 3 then
    raise exception 'service_role returning late path s2 %', v;
  end if;
  perform public.settle_beta_ai_turn(s2, v_req, v_lease, 1, false, 1, 10, 0, 1);
end;
$$;
reset role;

-- 7. Đường muộn (late path) + submit_beta_feedback và bảo toàn lượt thưởng > 5 khi chưa dùng lượt nào.
do $$
declare
  la uuid := '64000000-0000-0000-0000-000000000021';
  lb uuid := '64000000-0000-0000-0000-000000000022';
  le uuid := '64000000-0000-0000-0000-000000000023';
  v jsonb;
begin
  perform pg_temp.signup(la, 'nhip-p5-sub-la', 'p5-la@example.invalid', true);
  perform pg_temp.signup(lb, 'nhip-p5-sub-lb', 'p5-lb@example.invalid', true);
  perform pg_temp.signup(le, 'nhip-p5-sub-le', 'p5-le@example.invalid', true);

  v := pg_temp.turn(la, md5('p5-dev-la-1') || md5('p5-dev-la-2'));
  if v->>'ok' is distinct from 'true' then raise exception 'la turn %', v; end if;
  for i in 1..2 loop
    v := pg_temp.turn(lb, md5('p5-dev-lb-1') || md5('p5-dev-lb-2'));
    if v->>'ok' is distinct from 'true' then raise exception 'lb turn % %', i, v; end if;
  end loop;
end;
$$;

set local role authenticated;
select set_config('request.jwt.claim.sub', '64000000-0000-0000-0000-000000000021', true);
do $$
begin
  if not public.submit_beta_feedback('idea', null, 'LA gửi góp ý để nhận thưởng lần đầu tiên.', null, null, 'mobile') then
    raise exception 'feedback LA';
  end if;
  if (select row(ai_credits, feedback_bonus_granted)::text from public.profiles where user_id = auth.uid())
     is distinct from row(8, true)::text then
    raise exception 'LA bonus';
  end if;
end;
$$;

select set_config('request.jwt.claim.sub', '64000000-0000-0000-0000-000000000023', true);
do $$
begin
  if not public.submit_beta_feedback('idea', null, 'LE gửi góp ý khi chưa dùng lượt thử nào.', null, null, 'desktop') then
    raise exception 'feedback LE';
  end if;
  if (select row(ai_credits, ai_used, feedback_bonus_granted, trial_claimed_on)::text from public.profiles where user_id = auth.uid())
     is distinct from row(8, 0, true, null::date)::text then
    raise exception 'LE bonus';
  end if;
end;
$$;
select set_config('request.jwt.claim.sub', '', true);
reset role;

do $$
declare
  la uuid := '64000000-0000-0000-0000-000000000021';
  lb uuid := '64000000-0000-0000-0000-000000000022';
  le uuid := '64000000-0000-0000-0000-000000000023';
  la2 uuid := '64000000-0000-0000-0000-000000000031';
  lb2 uuid := '64000000-0000-0000-0000-000000000032';
  le2 uuid := '64000000-0000-0000-0000-000000000033';
  le3 uuid := '64000000-0000-0000-0000-000000000043';
  v_day date := (clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
  -- LA hết sạch 8 lượt; LB còn 3 lượt chưa từng nhận thưởng; LE còn nguyên 8 lượt (chưa dùng AI lần nào).
  update public.profiles set ai_used = 8 where user_id = la;
  if public.prepare_account_deletion(la) is not true then raise exception 'prepare LA'; end if;
  if public.prepare_account_deletion(lb) is not true then raise exception 'prepare LB'; end if;
  -- LE xóa trực tiếp không gọi prepare_account_deletion: submit_beta_feedback đã ghi dấu nên vẫn giữ đủ 8 lượt và cờ thưởng.
  delete from auth.users where id in (la, lb, le);
  if (select row(user_id, trial_remaining, feedback_bonus_granted, trial_claimed_on)::text
      from public.trial_identity_claims where identity_hash = public.trial_identity_hash('google', 'nhip-p5-sub-la'))
     is distinct from row(null::uuid, 0, true, v_day)::text
     or (select row(user_id, trial_remaining, feedback_bonus_granted, trial_claimed_on)::text
         from public.trial_identity_claims where identity_hash = public.trial_identity_hash('google', 'nhip-p5-sub-lb'))
        is distinct from row(null::uuid, 3, false, v_day)::text
     or (select row(user_id, trial_remaining, feedback_bonus_granted, trial_claimed_on)::text
         from public.trial_identity_claims where identity_hash = public.trial_identity_hash('google', 'nhip-p5-sub-le'))
        is distinct from row(null::uuid, 8, true, null::date)::text then
    raise exception 'snapshot of LA, LB or LE';
  end if;

  -- LE2 quay lại đường bình thường: giữ nguyên 8 lượt (không tụt về 5), giữ cờ thưởng, chưa chiếm suất ngày.
  perform pg_temp.signup(le2, 'nhip-p5-sub-le', 'p5-le@example.invalid', true);
  if (select row(ai_credits, ai_used, feedback_bonus_granted, trial_claimed_on)::text from public.profiles where user_id = le2)
     is distinct from row(8, 0, true, null::date)::text then
    raise exception 'returning LE2 normal path lost bonus credits';
  end if;
  delete from auth.users where id = le2;

  -- LA2, LB2, LE3 quay lại theo đường muộn (lúc đăng ký vẫn trông như tài khoản mới 5 lượt).
  perform pg_temp.signup(la2, 'nhip-p5-sub-la', 'p5-la@example.invalid', false);
  perform pg_temp.signup(lb2, 'nhip-p5-sub-lb', 'p5-lb@example.invalid', false);
  perform pg_temp.signup(le3, 'nhip-p5-sub-le', 'p5-le@example.invalid', false);
  if exists (
    select 1 from public.profiles
    where user_id in (la2, lb2, le3) and (ai_credits <> 5 or feedback_bonus_granted or trial_claimed_on is not null)
  ) then
    raise exception 'late path setup failed';
  end if;
end;
$$;

set local role authenticated;
-- LA2 (đã nhận thưởng + hết lượt) gửi góp ý trên đường muộn: không được cộng ảo, về đúng 0 lượt.
select set_config('request.jwt.claim.sub', '64000000-0000-0000-0000-000000000031', true);
do $$
declare
  v_day date := (clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
  if not public.submit_beta_feedback('idea', null, 'LA2 quay lại theo đường muộn và gửi góp ý.', null, null, 'mobile') then
    raise exception 'feedback LA2';
  end if;
  if (select row(ai_credits, feedback_bonus_granted, trial_claimed_on)::text from public.profiles where user_id = auth.uid())
     is distinct from row(0, true, v_day)::text then
    raise exception 'LA2 late-path feedback granted phantom credits';
  end if;
end;
$$;

-- LB2 (còn 3 lượt, chưa từng nhận thưởng) gửi góp ý trên đường muộn: thành 6 lượt (3 + 3).
select set_config('request.jwt.claim.sub', '64000000-0000-0000-0000-000000000032', true);
do $$
declare
  v_day date := (clock_timestamp() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
  if not public.submit_beta_feedback('idea', null, 'LB2 quay lại theo đường muộn và nhận thưởng lần đầu.', null, null, 'mobile') then
    raise exception 'feedback LB2';
  end if;
  if (select row(ai_credits, feedback_bonus_granted, trial_claimed_on)::text from public.profiles where user_id = auth.uid())
     is distinct from row(6, true, v_day)::text then
    raise exception 'LB2 late-path feedback wrong credits';
  end if;
end;
$$;

-- LE3 (đã nhận thưởng, còn nguyên 8 lượt) gửi góp ý trên đường muộn: giữ đúng 8 lượt (không tụt về 5, không cộng thành 11).
select set_config('request.jwt.claim.sub', '64000000-0000-0000-0000-000000000043', true);
do $$
begin
  if not public.submit_beta_feedback('idea', null, 'LE3 quay lại theo đường muộn và gửi góp ý lại.', null, null, 'desktop') then
    raise exception 'feedback LE3';
  end if;
  if (select row(ai_credits, feedback_bonus_granted, trial_claimed_on)::text from public.profiles where user_id = auth.uid())
     is distinct from row(8, true, null::date)::text then
    raise exception 'LE3 late-path feedback wrong credits';
  end if;
end;
$$;
select set_config('request.jwt.claim.sub', '', true);
reset role;

do $$
declare
  lb2 uuid := '64000000-0000-0000-0000-000000000032';
  le3 uuid := '64000000-0000-0000-0000-000000000043';
  le4 uuid := '64000000-0000-0000-0000-000000000053';
  v jsonb;
begin
  -- LB2 chạy AI sau khi nhận thưởng góp ý: vẫn giữ đủ 6 lượt (dùng 1 còn 5).
  v := pg_temp.turn(lb2, md5('p5-dev-lb2-1') || md5('p5-dev-lb2-2'));
  if v->>'ok' is distinct from 'true'
     or (v->'quota'->>'credits')::integer <> 6
     or (v->'quota'->>'used')::integer <> 1
     or (v->'quota'->>'remaining')::integer <> 5 then
    raise exception 'LB2 turn after feedback lost credits %', v;
  end if;

  -- LE3 chạy AI: giữ đủ 8 lượt (dùng 1 còn 7).
  v := pg_temp.turn(le3, md5('p5-dev-le3-1') || md5('p5-dev-le3-2'));
  if v->>'ok' is distinct from 'true'
     or (v->'quota'->>'credits')::integer <> 8
     or (v->'quota'->>'used')::integer <> 1
     or (v->'quota'->>'remaining')::integer <> 7 then
    raise exception 'LE3 turn lost credits %', v;
  end if;

  -- LE4 quay lại đường muộn (còn 7 > 5) và chạy AI ngay không qua góp ý: vẫn giữ đủ 7 lượt (dùng 1 còn 6).
  delete from auth.users where id = le3;
  perform pg_temp.signup(le4, 'nhip-p5-sub-le', 'p5-le@example.invalid', false);
  v := pg_temp.turn(le4, md5('p5-dev-le4-1') || md5('p5-dev-le4-2'));
  if v->>'ok' is distinct from 'true'
     or (v->'quota'->>'credits')::integer <> 7
     or (v->'quota'->>'used')::integer <> 1
     or (v->'quota'->>'remaining')::integer <> 6 then
    raise exception 'LE4 late-path direct turn clamped credits to 5 %', v;
  end if;
end;
$$;

-- 8. Chống đầu độc danh tính, lọc provider_id/sub = user_id và chống UUID mồ côi khi hồ sơ đã bị xóa.
do $$
declare
  atk1 uuid := '64000000-0000-0000-0000-000000000061';
  atk2 uuid := '64000000-0000-0000-0000-000000000062';
  vic uuid := '64000000-0000-0000-0000-000000000063';
  u_sub_id uuid := '64000000-0000-0000-0000-000000000064';
  u_prov uuid := '64000000-0000-0000-0000-000000000065';
  orphan_u uuid := '64000000-0000-0000-0000-000000000066';
  orphan_prev uuid := '64000000-0000-0000-0000-000000000067';
  orphan_race uuid := '64000000-0000-0000-0000-000000000068';
  h_vic_email text := public.trial_identity_hash('email', 'p5-victim@example.invalid');
  h_vic_sub text := public.trial_identity_hash('google', 'nhip-p5-sub-victim');
  h_orphan2_sub text := public.trial_identity_hash('google', 'nhip-p5-sub-orphan2');
  v_hashes text[];
  v jsonb;
begin
  -- Kẻ tấn công 1: đăng ký bằng email chưa xác nhận của nạn nhân + giả mạo sub/provider_id trong metadata.
  insert into auth.users (id, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data)
  values (
    atk1, 'p5-victim@example.invalid', null,
    '{"provider": "email", "providers": ["email"]}'::jsonb,
    jsonb_build_object('sub', 'nhip-p5-sub-victim', 'provider_id', 'nhip-p5-sub-victim')
  );
  if cardinality(public.trial_identity_hashes(atk1, true)) <> 0
     or cardinality(public.trial_identity_hashes(atk1, false)) <> 0 then
    raise exception 'unconfirmed email or spoofed metadata produced hashes';
  end if;
  v := pg_temp.turn(atk1, md5('p5-dev-atk1-a') || md5('p5-dev-atk1-b'));
  if v->>'ok' is distinct from 'true' then raise exception 'atk1 turn %', v; end if;
  update public.profiles set ai_used = 5 where user_id = atk1;
  if public.prepare_account_deletion(atk1) is not true then raise exception 'prepare atk1'; end if;
  delete from auth.users where id = atk1;

  -- Kẻ tấn công 2: đăng ký bằng email của mình đã xác nhận + cố nhét sub Google của nạn nhân vào raw_user_meta_data.
  insert into auth.users (id, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data)
  values (
    atk2, 'p5-atk2@example.invalid', now(),
    '{"provider": "email", "providers": ["email"]}'::jsonb,
    jsonb_build_object('sub', 'nhip-p5-sub-victim', 'provider_id', 'nhip-p5-sub-victim')
  );
  v := pg_temp.turn(atk2, md5('p5-dev-atk2-a') || md5('p5-dev-atk2-b'));
  if v->>'ok' is distinct from 'true' then raise exception 'atk2 turn %', v; end if;
  update public.profiles set ai_used = 5 where user_id = atk2;
  if public.prepare_account_deletion(atk2) is not true then raise exception 'prepare atk2'; end if;
  delete from auth.users where id = atk2;

  if exists (select 1 from public.trial_identity_claims where identity_hash in (h_vic_email, h_vic_sub)) then
    raise exception 'victim identity was poisoned';
  end if;

  -- Nạn nhân đăng nhập Google thật: vẫn nhận đủ 5 lượt thử bình thường.
  perform pg_temp.signup(vic, 'nhip-p5-sub-victim', 'p5-victim@example.invalid', true);
  if (select row(ai_credits, ai_used, feedback_bonus_granted, trial_claimed_on)::text from public.profiles where user_id = vic)
     is distinct from row(5, 0, false, null::date)::text then
    raise exception 'victim lost trial credits after poisoning attempt';
  end if;
  v := pg_temp.turn(vic, md5('p5-dev-vic-a') || md5('p5-dev-vic-b'));
  if v->>'ok' is distinct from 'true' or (v->'quota'->>'credits')::integer <> 5 or (v->'quota'->>'remaining')::integer <> 4 then
    raise exception 'victim turn failed %', v;
  end if;

  -- Lọc provider_id/sub ở signup: bỏ qua sub trùng u.id::text, ưu tiên provider_id.
  insert into auth.users (id, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data)
  values (
    u_sub_id, 'p5-sub-id@example.invalid', now(),
    '{"provider": "google", "providers": ["google"]}'::jsonb,
    jsonb_build_object('sub', u_sub_id::text)
  );
  v_hashes := public.trial_identity_hashes(u_sub_id, true);
  if public.trial_identity_hash('google', u_sub_id::text) = any(v_hashes) then
    raise exception 'supabase user UUID in sub was hashed as google sub';
  end if;

  insert into auth.users (id, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data)
  values (
    u_prov, 'p5-prov@example.invalid', now(),
    '{"provider": "google", "providers": ["google"]}'::jsonb,
    jsonb_build_object('sub', u_prov::text, 'provider_id', 'nhip-p5-prov-real')
  );
  v_hashes := public.trial_identity_hashes(u_prov, true);
  if not (public.trial_identity_hash('google', 'nhip-p5-prov-real') = any(v_hashes))
     or public.trial_identity_hash('google', u_prov::text) = any(v_hashes) then
    raise exception 'provider_id was not preferred over supabase user UUID';
  end if;

  -- Race/orphan 1: gọi prepare_account_deletion khi profiles đã bị xóa không tạo dòng user_id mồ côi.
  perform pg_temp.signup(orphan_u, 'nhip-p5-sub-orphan', 'p5-orphan@example.invalid', true);
  delete from public.profiles where user_id = orphan_u;
  if cardinality(public.trial_identity_hashes(orphan_u, false)) <> 2 then
    raise exception 'orphan test setup expected 2 hashes';
  end if;
  if public.prepare_account_deletion(orphan_u) is not true then raise exception 'prepare orphan_u'; end if;
  if exists (select 1 from public.trial_identity_claims where user_id = orphan_u)
     or exists (select 1 from public.trial_identity_claims where identity_hash = public.trial_identity_hash('google', 'nhip-p5-sub-orphan')) then
    raise exception 'prepare_account_deletion wrote orphan claim without profile';
  end if;

  -- Race/orphan 2: hồ sơ đã bị xóa mà danh tính từng có dấu đã chốt thì apply/prepare không ghi đè user_id mồ côi.
  perform pg_temp.signup(orphan_prev, 'nhip-p5-sub-orphan2', 'p5-orphan2@example.invalid', true);
  v := pg_temp.turn(orphan_prev, md5('p5-dev-orp-a') || md5('p5-dev-orp-b'));
  if v->>'ok' is distinct from 'true' then raise exception 'orphan_prev turn %', v; end if;
  update public.profiles set ai_used = 5 where user_id = orphan_prev;
  if public.prepare_account_deletion(orphan_prev) is not true then raise exception 'prepare orphan_prev'; end if;
  delete from auth.users where id = orphan_prev;

  perform pg_temp.signup(orphan_race, 'nhip-p5-sub-orphan2', 'p5-orphan2@example.invalid', false);
  delete from public.profiles where user_id = orphan_race;
  if public.trial_identity_apply(orphan_race, false) is not false then
    raise exception 'trial_identity_apply should return false when profile is missing';
  end if;
  if public.prepare_account_deletion(orphan_race) is not true then raise exception 'prepare orphan_race'; end if;
  if exists (select 1 from public.trial_identity_claims where user_id = orphan_race)
     or (select row(user_id, trial_remaining)::text from public.trial_identity_claims where identity_hash = h_orphan2_sub)
        is distinct from row(null::uuid, 0)::text then
    raise exception 'missing-profile deletion corrupted prior claim snapshot';
  end if;

  -- User hoàn toàn không tồn tại.
  if public.prepare_account_deletion('64000000-0000-0000-0000-000000000099'::uuid) is not true then
    raise exception 'prepare unknown uuid';
  end if;
  if exists (select 1 from public.trial_identity_claims where user_id = '64000000-0000-0000-0000-000000000099'::uuid) then
    raise exception 'prepare unknown uuid created orphan row';
  end if;
end;
$$;

rollback;
