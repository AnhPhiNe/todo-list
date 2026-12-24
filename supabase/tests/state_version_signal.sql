-- Hai tài khoản thử trong cùng một giao dịch. Dữ liệu mẫu bị hoàn tác ở cuối.
begin;
insert into auth.users (id, email) values
  ('66000000-0000-0000-0000-000000000001', 'dong-bo-a@example.invalid'),
  ('66000000-0000-0000-0000-000000000002', 'dong-bo-b@example.invalid');

do $$
begin
  if has_function_privilege('authenticated', 'public.user_states_signal()', 'execute') then raise exception 'signal function exposed'; end if;
  if exists (select 1 from pg_policies where schemaname = 'realtime' and tablename = 'messages' and policyname = 'user_state_listen' and cmd <> 'SELECT') then
    raise exception 'listen policy allows writing';
  end if;
end;
$$;

set local role authenticated;
select set_config('request.jwt.claim.sub', '66000000-0000-0000-0000-000000000001', true),
       set_config('request.jwt.claims', '{"sub":"66000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
insert into public.user_states (user_id, data) values ('66000000-0000-0000-0000-000000000001', '{"bi_mat":"nội dung riêng"}');
update public.user_states set data = '{"bi_mat":"lần hai"}' where version = 1;
-- phiên bản cũ: không ghi, không báo
update public.user_states set data = '{"bi_mat":"đè"}' where version = 1;
reset role;

do $$
declare m record; n integer := 0;
begin
  for m in select * from realtime.messages where topic = 'nhip-state:66000000-0000-0000-0000-000000000001' order by (payload ->> 'version')::int loop
    n := n + 1;
    if (m.payload ->> 'version')::int <> n or m.payload::text like '%bi_mat%' or m.event <> 'doi' or not m.private then raise exception 'signal %', m; end if;
  end loop;
  if n <> 2 then raise exception 'expected 2 signals, got %', n; end if;
  if (select data ->> 'bi_mat' from public.user_states where user_id = '66000000-0000-0000-0000-000000000001') <> 'lần hai' then raise exception 'stale write won'; end if;
end;
$$;
rollback;
