-- Ảnh góp ý có trần, xóa tài khoản không để lại mã tài khoản, xóa rồi tạo lại không làm mới số lần hoàn lượt.
-- Dữ liệu mẫu bị hoàn tác ở cuối.
begin;

create function pg_temp.vao(p_id uuid, p_sub text) returns void language plpgsql as $$
begin
  insert into auth.users (id, email, email_confirmed_at, raw_app_meta_data, raw_user_meta_data)
  values (p_id, p_sub || '@example.invalid', now(), '{"provider":"google","providers":["google"]}', jsonb_build_object('sub', p_sub));
  insert into auth.identities (provider_id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
  values (p_sub, p_id, jsonb_build_object('sub', p_sub, 'email', p_sub || '@example.invalid'), 'google', now(), now(), now());
end;
$$;
-- một lượt đã gọi model rồi hỏng; trả về có được hoàn không
create function pg_temp.hong(p_id uuid) returns boolean language plpgsql as $$
declare
  r uuid := gen_random_uuid();
  l uuid := gen_random_uuid();
  v jsonb;
begin
  update public.beta_ai_turns set admitted_at = admitted_at - interval '2 minutes' where user_id = p_id;
  v := public.reserve_beta_ai_turn(p_id, r, l, repeat('a', 64), '', 1, 2, 300);
  if v ->> 'ok' is distinct from 'true' then raise exception 'reserve %', v; end if;
  perform public.settle_beta_ai_turn(p_id, r, l, 1, true, 1, 1, 0, 1);
  return (select refunded from public.beta_ai_turns where user_id = p_id and request_id = r);
end;
$$;

do $$
declare
  a uuid := '65000000-0000-0000-0000-000000000001';
  a2 uuid := '65000000-0000-0000-0000-000000000002';
begin
  if has_function_privilege('authenticated', 'public.beta_ai_refunds(uuid,date)', 'execute') then raise exception 'refund count exposed'; end if;
  update public.beta_ai_switch set enabled = true, daily_cap_micros = 1000000000, total_cap_micros = 1000000000;
  perform pg_temp.vao(a, 'truoc-public');
  if not pg_temp.hong(a) or not pg_temp.hong(a) then raise exception 'first two not refunded'; end if;
  if pg_temp.hong(a) then raise exception 'third refunded'; end if;

  insert into public.user_states (user_id, data) values (a, '{}');
  insert into public.feedback (user_id, kind, message, contact, image_path) values (a, 'idea', 'thử xóa tài khoản', 'toi@example.invalid', a || '/x.jpg');
  -- lần xóa đầu có thể hỏng ở bước sau: gọi lại vẫn nhớ
  perform public.prepare_account_deletion(a);
  if pg_temp.hong(a) then raise exception 'failed deletion reset refunds'; end if;
  perform public.prepare_account_deletion(a);
  if exists (select 1 from public.feedback where message = 'thử xóa tài khoản' and (contact is not null or image_path is not null)) then raise exception 'feedback keeps account id'; end if;
  if exists (select 1 from realtime.messages where topic like '%' || a) then raise exception 'realtime keeps account id'; end if;
  delete from auth.identities where user_id = a;
  delete from auth.users where id = a;

  perform pg_temp.vao(a2, 'truoc-public');
  update public.profiles set ai_paid_credits = 5 where user_id = a2;
  if pg_temp.hong(a2) then raise exception 'new account got fresh refunds'; end if;
end;
$$;

-- mỗi người tối đa 20 ảnh, chỉ trong thư mục của mình
select set_config('request.jwt.claim.sub', '65000000-0000-0000-0000-000000000002', true);
set local role authenticated;
do $$
begin
  for i in 1..20 loop
    insert into storage.objects (bucket_id, name) values ('feedback-shots', '65000000-0000-0000-0000-000000000002/' || i || '.jpg');
  end loop;
  begin
    insert into storage.objects (bucket_id, name) values ('feedback-shots', '65000000-0000-0000-0000-000000000002/21.jpg');
    raise exception 'no limit on shots';
  exception when insufficient_privilege then null;
  end;
end;
$$;
select set_config('request.jwt.claim.sub', '65000000-0000-0000-0000-000000000003', true);
do $$
begin
  insert into storage.objects (bucket_id, name) values ('feedback-shots', '65000000-0000-0000-0000-000000000002/x.jpg');
  raise exception 'wrote into another folder';
exception when insufficient_privilege then null;
end;
$$;

rollback;
