-- Thông báo đẩy: quyền, RLS, replace_push_reminders, claim_due_push_reminders và dọn dẹp.
-- Chạy sau migration 20261130090000_push_reminders.sql. Dữ liệu mẫu bị hoàn tác ở cuối.
begin;

insert into auth.users (id, email) values
  ('62000000-0000-0000-0000-000000000001', 'push-a@example.invalid'),
  ('62000000-0000-0000-0000-000000000002', 'push-b@example.invalid');

-- Quyền: khách không có gì; client không ghi trực tiếp push_reminders; hàm nội bộ không lộ ra ngoài.
do $$
begin
  if has_table_privilege('anon', 'public.push_subscriptions', 'select')
     or has_table_privilege('anon', 'public.push_reminders', 'select')
     or has_table_privilege('anon', 'public.push_reminder_rate', 'select')
     or has_table_privilege('authenticated', 'public.push_reminder_rate', 'select')
     or has_table_privilege('authenticated', 'public.push_reminders', 'insert')
     or has_table_privilege('authenticated', 'public.push_reminders', 'update')
     or has_table_privilege('authenticated', 'public.push_reminders', 'delete') then
    raise exception 'unexpected table grant';
  end if;
  if has_function_privilege('anon', 'public.replace_push_reminders(jsonb)', 'execute')
     or has_function_privilege('anon', 'public.claim_due_push_reminders(integer)', 'execute')
     or has_function_privilege('authenticated', 'public.claim_due_push_reminders(integer)', 'execute')
     or has_function_privilege('anon', 'public.invoke_send_reminders()', 'execute')
     or has_function_privilege('authenticated', 'public.invoke_send_reminders()', 'execute')
     or has_function_privilege('service_role', 'public.invoke_send_reminders()', 'execute')
     or has_function_privilege('authenticated', 'public.cleanup_push_reminders()', 'execute')
     or has_function_privilege('service_role', 'public.cleanup_push_reminders()', 'execute')
     or has_function_privilege('authenticated', 'public.push_subscriptions_before_insert()', 'execute') then
    raise exception 'unexpected function grant';
  end if;
  if not has_function_privilege('authenticated', 'public.replace_push_reminders(jsonb)', 'execute')
     or not has_function_privilege('service_role', 'public.claim_due_push_reminders(integer)', 'execute') then
    raise exception 'missing function grant';
  end if;
  if (select count(*) from cron.job where jobname in ('nhip-send-reminders', 'nhip-cleanup-push-reminders')) <> 2 then
    raise exception 'cron jobs missing';
  end if;
  -- Xóa tài khoản: các bảng mới đi theo auth.users.
  if (
    select count(*) from pg_constraint
    where contype = 'f' and confdeltype = 'c' and confrelid = 'auth.users'::regclass
      and conrelid in ('public.push_subscriptions'::regclass, 'public.push_reminders'::regclass,
                       'public.push_reminder_rate'::regclass)
  ) <> 3 then
    raise exception 'push tables do not cascade with the account';
  end if;
end;
$$;

-- Dữ liệu sẵn cho B (ghi bằng quyền quản trị).
insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values
  ('62000000-0000-0000-0000-000000000002', 'https://fcm.googleapis.com/fcm/send/b-1', 'pb', 'ab');
insert into public.push_reminders (user_id, key, fire_at, title) values
  ('62000000-0000-0000-0000-000000000002', 'b-future', now() + interval '2 hours', 'Việc của B');

-- Khách chưa đăng nhập không đọc được gì.
set local role anon;
do $$
begin
  begin
    perform 1 from public.push_subscriptions limit 1;
    raise exception 'anon can read push_subscriptions';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.push_reminders limit 1;
    raise exception 'anon can read push_reminders';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.replace_push_reminders('[]'::jsonb);
    raise exception 'anon can call replace_push_reminders';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub', '62000000-0000-0000-0000-000000000001', true);

-- A: đăng ký thiết bị, upsert lại cùng endpoint, không thấy hay ghi được của B, tối đa 10 thiết bị.
do $$
declare
  a uuid := '62000000-0000-0000-0000-000000000001';
  b uuid := '62000000-0000-0000-0000-000000000002';
  i integer;
begin
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (a, 'https://fcm.googleapis.com/fcm/send/a-1', 'p1', 'a1', 'test');
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
  values (a, 'https://fcm.googleapis.com/fcm/send/a-1', 'p2', 'a2', 'test')
  on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth, user_agent = excluded.user_agent;
  if (select count(*) from public.push_subscriptions where user_id = a) <> 1
     or (select p256dh from public.push_subscriptions where endpoint = 'https://fcm.googleapis.com/fcm/send/a-1') <> 'p2' then
    raise exception 'upsert by endpoint failed';
  end if;

  if exists (select 1 from public.push_subscriptions where user_id = b)
     or exists (select 1 from public.push_reminders where user_id = b) then
    raise exception 'A can read rows belonging to B';
  end if;
  begin
    insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
    values (b, 'https://fcm.googleapis.com/fcm/send/a-for-b', 'p', 'a');
    raise exception 'A can insert a subscription for B';
  exception when insufficient_privilege then null;
  end;
  delete from public.push_subscriptions where user_id = b;
  if found then raise exception 'A can delete subscriptions of B'; end if;
  update public.push_subscriptions set p256dh = 'x' where user_id = b;
  if found then raise exception 'A can update subscriptions of B'; end if;

  begin
    insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
    values (a, 'http://insecure.example.invalid/push', 'p', 'a');
    raise exception 'non-https endpoint accepted';
  exception when check_violation then null;
  end;

  -- Không ghi trực tiếp push_reminders.
  begin
    insert into public.push_reminders (user_id, key, fire_at, title) values (a, 'direct', now() + interval '1 hour', 'x');
    raise exception 'A can insert push_reminders directly';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.push_reminders set title = 'x' where user_id = a;
    raise exception 'A can update push_reminders directly';
  exception when insufficient_privilege then null;
  end;
  begin
    delete from public.push_reminders where user_id = a;
    raise exception 'A can delete push_reminders directly';
  exception when insufficient_privilege then null;
  end;

  for i in 2..12 loop
    insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
    values (a, 'https://fcm.googleapis.com/fcm/send/a-' || i, 'p', 'a');
  end loop;
  if (select count(*) from public.push_subscriptions where user_id = a) <> 10 then
    raise exception 'device limit not enforced: %', (select count(*) from public.push_subscriptions where user_id = a);
  end if;
  if not exists (select 1 from public.push_subscriptions where endpoint = 'https://fcm.googleapis.com/fcm/send/a-12') then
    raise exception 'newest device was dropped';
  end if;

  begin
    perform 1 from public.claim_due_push_reminders(10);
    raise exception 'authenticated can claim reminders';
  exception when insufficient_privilege then null;
  end;
end;
$$;

-- replace_push_reminders: cắt 200, bỏ phần tử sai, trùng key lấy phần tử sau, thay lịch cũ, giữ nhắc đã gửi.
do $$
declare
  a uuid := '62000000-0000-0000-0000-000000000001';
  v_items jsonb;
  v_n integer;
begin
  select jsonb_agg(jsonb_build_object(
    'key', 'bulk-' || g,
    'fire_at', (now() + interval '1 hour' + g * interval '1 minute')::text,
    'title', 'Việc ' || g
  ) order by g)
  into v_items
  from generate_series(1, 250) g;
  v_n := public.replace_push_reminders(v_items);
  if v_n <> 200 or (select count(*) from public.push_reminders where user_id = a) <> 200 then
    raise exception 'replace did not cap at 200: %', v_n;
  end if;
  if exists (select 1 from public.push_reminders where user_id = a and key = 'bulk-201') then
    raise exception 'item past the cap was written';
  end if;

  v_items := jsonb_build_array(
    jsonb_build_object('key', 'ok-1', 'fire_at', to_char((now() + interval '30 minutes') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
                       'title', 'Uống nước', 'body', 'Một cốc nhé', 'url', '/thoi-quen'),
    jsonb_build_object('key', 'ok-2', 'fire_at', (now() + interval '7 days')::text, 'title', 'Tuần sau'),
    jsonb_build_object('key', 'dup', 'fire_at', (now() + interval '1 hour')::text, 'title', 'Bản cũ'),
    jsonb_build_object('key', 'dup', 'fire_at', (now() + interval '2 hours')::text, 'title', 'Bản mới'),
    jsonb_build_object('key', 'past', 'fire_at', (now() - interval '1 minute')::text, 'title', 'Đã qua'),
    jsonb_build_object('key', 'far', 'fire_at', (now() + interval '9 days')::text, 'title', 'Quá xa'),
    jsonb_build_object('key', 'bad-date', 'fire_at', 'ngày mai', 'title', 'Sai ngày'),
    jsonb_build_object('key', 'now-word', 'fire_at', 'infinity', 'title', 'Vô hạn'),
    jsonb_build_object('key', 'bad-url', 'fire_at', (now() + interval '1 hour')::text, 'title', 'X', 'url', '//evil.example'),
    jsonb_build_object('key', 'abs-url', 'fire_at', (now() + interval '1 hour')::text, 'title', 'X', 'url', 'https://evil.example'),
    jsonb_build_object('key', 'long-title', 'fire_at', (now() + interval '1 hour')::text, 'title', repeat('t', 121)),
    jsonb_build_object('key', 'long-body', 'fire_at', (now() + interval '1 hour')::text, 'title', 'X', 'body', repeat('b', 201)),
    jsonb_build_object('key', repeat('k', 121), 'fire_at', (now() + interval '1 hour')::text, 'title', 'X'),
    jsonb_build_object('key', 'blank-title', 'fire_at', (now() + interval '1 hour')::text, 'title', '   '),
    jsonb_build_object('key', 'num-title', 'fire_at', (now() + interval '1 hour')::text, 'title', 5),
    jsonb_build_object('fire_at', (now() + interval '1 hour')::text, 'title', 'Không key'),
    to_jsonb('chuỗi'::text),
    'null'::jsonb
  );
  v_n := public.replace_push_reminders(v_items);
  if v_n <> 3 then raise exception 'expected 3 valid reminders, got %', v_n; end if;
  if (select count(*) from public.push_reminders where user_id = a) <> 3 then
    raise exception 'old unsent reminders were not replaced';
  end if;
  if (select title from public.push_reminders where user_id = a and key = 'dup') <> 'Bản mới' then
    raise exception 'later duplicate did not win';
  end if;
  if (select url from public.push_reminders where user_id = a and key = 'ok-2') <> '/hom-nay'
     or (select url from public.push_reminders where user_id = a and key = 'ok-1') <> '/thoi-quen'
     or (select body from public.push_reminders where user_id = a and key = 'ok-1') <> 'Một cốc nhé' then
    raise exception 'url default or body lost';
  end if;

  begin
    perform public.replace_push_reminders('{"key":"x"}'::jsonb);
    raise exception 'non-array accepted';
  exception when invalid_parameter_value then null;
  end;

  -- Mảng rỗng xóa lịch chưa gửi.
  -- gọi trước rồi mới kiểm: trong cùng một điều kiện, Postgres có thể chạy subquery exists trước hàm
  v_n := public.replace_push_reminders('[]'::jsonb);
  if v_n <> 0 or exists (select 1 from public.push_reminders where user_id = a) then
    raise exception 'empty list did not clear reminders';
  end if;
end;
$$;

-- Nhắc đã gửi không bị ghi đè hay xóa khi client gửi lại cùng key.
reset role;
insert into public.push_reminders (user_id, key, fire_at, title, sent_at) values
  ('62000000-0000-0000-0000-000000000001', 'sent-key', now() + interval '3 hours', 'Đã gửi', now());
set local role authenticated;

do $$
declare
  a uuid := '62000000-0000-0000-0000-000000000001';
  v_n integer;
begin
  v_n := public.replace_push_reminders(jsonb_build_array(
    jsonb_build_object('key', 'sent-key', 'fire_at', (now() + interval '4 hours')::text, 'title', 'Ghi đè'),
    jsonb_build_object('key', 'fresh', 'fire_at', (now() + interval '4 hours')::text, 'title', 'Mới')
  ));
  if v_n <> 1 then raise exception 'sent reminder counted as written: %', v_n; end if;
  if (select title from public.push_reminders where user_id = a and key = 'sent-key') <> 'Đã gửi'
     or (select sent_at from public.push_reminders where user_id = a and key = 'sent-key') is null then
    raise exception 'sent reminder was overwritten';
  end if;
  if (select title from public.push_reminders where key = 'b-future') is not null then
    raise exception 'A can read reminders of B';
  end if;
end;
$$;

-- Giới hạn tần suất: quá 120 lần mỗi giờ thì bị từ chối và lịch cũ được giữ.
reset role;
update public.push_reminder_rate set calls = 120 where user_id = '62000000-0000-0000-0000-000000000001';
set local role authenticated;

do $$
begin
  begin
    perform public.replace_push_reminders('[]'::jsonb);
    raise exception 'rate limit not enforced';
  exception when raise_exception then
    if sqlerrm <> 'rate_limited' then raise; end if;
  end;
  if not exists (select 1 from public.push_reminders where user_id = auth.uid() and key = 'fresh') then
    raise exception 'rate-limited call changed reminders';
  end if;
end;
$$;

-- B không thấy hàng của A; B xóa được đăng ký của mình. Cùng trình duyệt đổi sang B: endpoint chuyển sang B.
select set_config('request.jwt.claim.sub', '62000000-0000-0000-0000-000000000002', true);

do $$
declare
  a uuid := '62000000-0000-0000-0000-000000000001';
  b uuid := '62000000-0000-0000-0000-000000000002';
begin
  if exists (select 1 from public.push_subscriptions where user_id = a)
     or exists (select 1 from public.push_reminders where user_id = a) then
    raise exception 'B can read rows belonging to A';
  end if;
  if (select count(*) from public.push_reminders) <> 1 then
    raise exception 'B cannot read its reminders';
  end if;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
  values (b, 'https://fcm.googleapis.com/fcm/send/a-12', 'pb2', 'ab2')
  on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth;
  if (select user_id from public.push_subscriptions where endpoint = 'https://fcm.googleapis.com/fcm/send/a-12') is distinct from b then
    raise exception 'endpoint did not move to the signed-in account';
  end if;
  delete from public.push_subscriptions where endpoint = 'https://fcm.googleapis.com/fcm/send/b-1';
  if not found then raise exception 'B cannot delete its subscription'; end if;
end;
$$;

-- Phiên ẩn danh bị từ chối.
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '{"sub":"62000000-0000-0000-0000-000000000001","role":"authenticated","is_anonymous":true}', true);

do $$
begin
  if auth.uid() is distinct from '62000000-0000-0000-0000-000000000001' then
    raise exception 'test setup: claims not read';
  end if;
  if exists (select 1 from public.push_subscriptions) or exists (select 1 from public.push_reminders) then
    raise exception 'anonymous session can read push rows';
  end if;
  begin
    perform public.replace_push_reminders('[]'::jsonb);
    raise exception 'anonymous session can replace reminders';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.push_subscriptions (user_id, endpoint, p256dh, auth)
    values (auth.uid(), 'https://fcm.googleapis.com/fcm/send/anon', 'p', 'a');
    raise exception 'anonymous session can add a subscription';
  exception when insufficient_privilege then null;
  end;
end;
$$;

select set_config('request.jwt.claims', '', true);
reset role;

-- Nhắc đến hạn cho B: một cái đúng hạn, một cái trễ quá 10 phút, một cái chưa tới.
insert into public.push_reminders (user_id, key, fire_at, title) values
  ('62000000-0000-0000-0000-000000000002', 'b-due', now() - interval '1 minute', 'Đến hạn'),
  ('62000000-0000-0000-0000-000000000002', 'b-stale', now() - interval '20 minutes', 'Trễ quá');

-- Hàm gọi cron chạy được (không có secret Vault thì trả null; có thì yêu cầu bị hoàn tác cùng giao dịch).
select public.invoke_send_reminders();

set local role service_role;

do $$
declare
  v_keys text[];
begin
  select array_agg(key order by key) into v_keys from public.claim_due_push_reminders(100);
  if v_keys is distinct from array['b-due'] then
    raise exception 'unexpected claim: %', v_keys;
  end if;
  if (select sent_at from public.push_reminders where key = 'b-stale') is null then
    raise exception 'stale reminder not skipped';
  end if;
  if (select sent_at from public.push_reminders where key = 'b-future') is not null then
    raise exception 'future reminder claimed';
  end if;
  if exists (select 1 from public.claim_due_push_reminders(100)) then
    raise exception 'second claim returned reminders again';
  end if;
end;
$$;

reset role;

-- Dọn dẹp: xóa nhắc đã gửi/bỏ qua và nhắc quá hạn hơn 1 ngày, giữ nhắc sắp tới.
insert into public.push_reminders (user_id, key, fire_at, title) values
  ('62000000-0000-0000-0000-000000000002', 'b-old', now() - interval '2 days', 'Cũ');

do $$
begin
  perform public.cleanup_push_reminders();
  if exists (select 1 from public.push_reminders where sent_at is not null or fire_at < now() - interval '1 day') then
    raise exception 'cleanup left old reminders';
  end if;
  if not exists (select 1 from public.push_reminders where key = 'b-future')
     or not exists (select 1 from public.push_reminders where key = 'fresh') then
    raise exception 'cleanup removed upcoming reminders';
  end if;
end;
$$;

-- Xóa tài khoản kéo theo đăng ký, lịch nhắc và bộ đếm.
do $$
declare
  a uuid := '62000000-0000-0000-0000-000000000001';
begin
  if public.prepare_account_deletion(a) is not true then raise exception 'prepare deletion failed'; end if;
  delete from auth.users where id = a;
  if exists (select 1 from public.push_subscriptions where user_id = a)
     or exists (select 1 from public.push_reminders where user_id = a)
     or exists (select 1 from public.push_reminder_rate where user_id = a) then
    raise exception 'push data kept after account deletion';
  end if;
end;
$$;

rollback;
