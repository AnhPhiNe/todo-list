-- Hai tài khoản thử trong cùng một giao dịch. Dữ liệu mẫu bị hoàn tác ở cuối.
-- App chỉ ghi phiên qua leaderboard_sync; ở đây mở tạm quyền gọi thẳng để thử từng luật.
begin;

insert into auth.users (id, email) values
  ('62000000-0000-0000-0000-000000000001', 'focus-a@example.invalid'),
  ('62000000-0000-0000-0000-000000000002', 'focus-b@example.invalid');

do $$
begin
  if has_table_privilege('anon', 'public.focus_sessions', 'select')
     or has_table_privilege('authenticated', 'public.focus_sessions', 'insert')
     or has_table_privilege('authenticated', 'public.focus_sessions', 'update')
     or has_table_privilege('authenticated', 'public.focus_sessions', 'delete')
     or has_function_privilege('authenticated', 'public.record_focus_session(text,timestamptz,timestamptz,integer)', 'execute')
     or has_function_privilege('anon', 'public.record_focus_session(text,timestamptz,timestamptz,integer)', 'execute') then
    raise exception 'unexpected grant';
  end if;
end;
$$;

grant execute on function public.record_focus_session(text, timestamptz, timestamptz, integer) to authenticated;
set local role authenticated;
select set_config('request.jwt.claim.sub', '62000000-0000-0000-0000-000000000001', true);
do $$
declare
  t timestamptz := now() - interval '3 hours';
begin
  if public.record_focus_session('ftest0001', t, t + interval '25 minutes', 25) <> 'saved' then raise exception 'save'; end if;
  if public.record_focus_session('ftest0001', t, t + interval '25 minutes', 25) <> 'saved' then raise exception 'resend'; end if;
  if (select count(*) from public.focus_sessions) <> 1 then raise exception 'resend duplicated'; end if;
  -- bớt được, thêm thì giữ nguyên
  perform public.record_focus_session('ftest0001', t, t + interval '25 minutes', 15);
  perform public.record_focus_session('ftest0001', t, t + interval '25 minutes', 20);
  if (select minutes from public.focus_sessions) <> 15 then raise exception 'minutes can grow'; end if;
  -- chồng giờ bị chặn, phiên liền sau thì được
  if public.record_focus_session('ftest0002', t + interval '10 minutes', t + interval '40 minutes', 30) <> 'overlap' then raise exception 'overlap'; end if;
  if public.record_focus_session('ftest0003', t + interval '25 minutes', t + interval '50 minutes', 25) <> 'saved' then raise exception 'back to back'; end if;
  -- giờ vô lý
  if public.record_focus_session('ftest0004', t + interval '60 minutes', t + interval '70 minutes', 50) <> 'invalid' then raise exception 'more minutes than time'; end if;
  if public.record_focus_session('ftest0005', now() + interval '1 hour', now() + interval '2 hours', 30) <> 'invalid' then raise exception 'future'; end if;
  if public.record_focus_session('ftest0006', now() - interval '4 days', now() - interval '4 days' + interval '30 minutes', 30) <> 'too_late' then raise exception 'too old'; end if;
  if public.record_focus_session('ftest0007', now() - interval '2 days', now() - interval '2 days' + interval '30 minutes', 30) <> 'saved' then raise exception 'two days old'; end if;
end;
$$;

select set_config('request.jwt.claim.sub', '62000000-0000-0000-0000-000000000002', true);
do $$
begin
  if exists (select 1 from public.focus_sessions) then raise exception 'B can read the sessions of A'; end if;
end;
$$;

reset role;
delete from auth.users where id = '62000000-0000-0000-0000-000000000001';
do $$
begin
  if exists (select 1 from public.focus_sessions where user_id = '62000000-0000-0000-0000-000000000001') then
    raise exception 'sessions kept after deletion';
  end if;
end;
$$;

rollback;
