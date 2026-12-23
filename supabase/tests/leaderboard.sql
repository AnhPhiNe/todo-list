-- Hai mươi lăm tài khoản thử trong cùng một giao dịch. Dữ liệu mẫu bị hoàn tác ở cuối.
begin;

create function pg_temp.ma(i integer) returns uuid language sql as $$ select ('64000000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'))::uuid $$;
insert into auth.users (id, email) select pg_temp.ma(i), 'bang-' || i || '@example.invalid' from generate_series(1, 25) i;
create function pg_temp.la(i integer) returns void language sql as $$
  select set_config('request.jwt.claim.sub', pg_temp.ma(i)::text, true),
         set_config('request.jwt.claims', json_build_object('sub', pg_temp.ma(i), 'role', 'authenticated')::text, true);
$$;
-- một phiên p phút, bắt đầu lúc 8 giờ + g giờ của n ngày trước (giờ Việt Nam)
create function pg_temp.phien(ma text, n integer, g integer, p integer) returns jsonb language sql as $$
  select jsonb_build_object('id', ma, 'minutes', p, 'from', t, 'to', t + make_interval(mins => p))
    from (select (((now() at time zone 'Asia/Ho_Chi_Minh')::date - n) + make_interval(hours => g)) at time zone 'Asia/Ho_Chi_Minh' as t) x
$$;
create temp table nho (k text primary key, v text);
grant all on nho to authenticated;
insert into public.app_admins values (pg_temp.ma(25));

do $$
begin
  if exists (select 1 from unnest(array['app_admins', 'leaderboard_members', 'leaderboard_reports', 'leaderboard_marks']) t, unnest(array['anon', 'authenticated']) r,
             unnest(array['select', 'insert', 'update', 'delete']) p where has_table_privilege(r, 'public.' || t, p)) then
    raise exception 'direct table access';
  end if;
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'public' and p.proname like 'leaderboard\_%' and has_function_privilege('anon', p.oid, 'execute')) then
    raise exception 'anon can call';
  end if;
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'public' and p.proname in ('leaderboard_scores', 'leaderboard_hold', 'leaderboard_admin', 'leaderboard_name_error', 'record_focus_session')
                and has_function_privilege('authenticated', p.oid, 'execute')) then
    raise exception 'internal function exposed';
  end if;
  -- tên
  if exists (select 1 from unnest(array['Mèo Ngủ', 'Sao Khuya', 'Đèn Nhỏ 12', 'AN', 'Nguyễn Hữu Đức']) x where public.leaderboard_name_error(x) is not null) then raise exception 'good name refused'; end if;
  if exists (select 1 from (values ('a', 'short'), ('zalo 09', 'link'), ('Gọi 09123', 'digits'), ('a.vn', 'chars'), ('Nhịp App', 'bad'), ('NHỊP', 'bad'), ('Admin', 'bad'),
                                   ('Đồ ngu', 'bad'), ('ĐỊT', 'bad'), ('Аdmin', 'chars'), ('12345678901234567', 'long')) v(x, y)
              where public.leaderboard_name_error(x) is distinct from y) then raise exception 'bad name accepted'; end if;
end;
$$;

set local role authenticated;
do $$
declare s jsonb; r jsonb;
begin
  perform pg_temp.la(1);
  s := public.leaderboard_state('focus');
  if (s #>> '{me,joined}')::boolean or jsonb_array_length(s -> 'rows') <> 0 then raise exception 'empty board %', s; end if;
  -- chưa tham gia thì không lưu gì
  if public.leaderboard_sync(jsonb_build_array(pg_temp.phien('faaaaaa1', 0, 0, 30)), '{}', 2) is not null then raise exception 'stored before joining'; end if;
  if (select count(*) from public.focus_sessions) <> 0 then raise exception 'row before joining'; end if;
  if public.leaderboard_join('ngu', 2) <> 'bad' or public.leaderboard_join('  Sao   Khuya ', 2) <> 'ok' then raise exception 'join'; end if;
  if public.leaderboard_me() ->> 'name' <> 'Sao Khuya' then raise exception 'name not cleaned'; end if;
  -- hôm qua trở về trước cho chắc đã qua; 9 phút không tính, 2 phiên 6 giờ chỉ tính 10 giờ
  r := public.leaderboard_sync(jsonb_build_array(
    pg_temp.phien('faaaaaa1', 1, 1, 360), pg_temp.phien('faaaaaa2', 1, 8, 360), pg_temp.phien('faaaaaa3', 2, 1, 9),
    pg_temp.phien('faaaaaa4', 3, 1, 25), pg_temp.phien('faaaaaa5', 1, 2, 30), pg_temp.phien('faaaaaa6', 40, 2, 30),
    '{"id":"faaaaaa7","from":"hỏng","to":"x","minutes":3}'::jsonb), '{}', 3);
  if r <> '{"faaaaaa1":"saved","faaaaaa2":"saved","faaaaaa3":"saved","faaaaaa4":"saved","faaaaaa5":"overlap","faaaaaa6":"too_late","faaaaaa7":"invalid"}'::jsonb then raise exception 'sync %', r; end if;
  s := public.leaderboard_state('steady');
  if (s #>> '{rows,0,score}')::integer <> 2 or (s #>> '{rows,0,minutes}')::integer <> 625 or (s #>> '{rows,0,rank}')::integer <> 3 then raise exception 'steady %', s; end if;
  -- hoàn tác trên máy thì bảng cũng bỏ
  perform public.leaderboard_sync('[]'::jsonb, array['faaaaaa4'], 3);
  if (public.leaderboard_state('steady') #>> '{rows,0,score}')::integer <> 1 then raise exception 'undo'; end if;
end;
$$;

-- 24 người, người i học 10*i phút hôm qua: người 24 đứng đầu bảng Đều đặn (bằng ngày, hơn phút)
do $$
declare s jsonb;
begin
  for i in 2..24 loop
    perform pg_temp.la(i);
    if public.leaderboard_join('Bạn ' || i, null) <> 'ok' then raise exception 'join %', i; end if;
    perform public.leaderboard_sync(jsonb_build_array(pg_temp.phien('fbbbbbb' || i, 1, 1, 10 * i)), '{}', null);
  end loop;
  perform pg_temp.la(5);
  s := public.leaderboard_state('steady');
  -- người 1 (600 phút) đứng đầu, rồi 24, 23, ... nên người 5 đứng thứ 21; thấy 1 đến 10 và 19 đến 23
  if (s ->> 'total')::integer <> 24 or (select array_agg((x ->> 'n')::integer) from jsonb_array_elements(s -> 'rows') x) <> array[1,2,3,4,5,6,7,8,9,10,19,20,21,22,23] then raise exception 'window %', s; end if;
  if (select x ->> 'n' from jsonb_array_elements(s -> 'rows') x where (x ->> 'me')::boolean) <> '21' then raise exception 'my place'; end if;
  if s::text like '%64000000%' or s::text like '%example.invalid%' then raise exception 'account id leaked'; end if;
  if (s ->> 'up')::integer <> 0 then raise exception 'up on first visit'; end if;
end;
$$;

-- hôm sau vượt lên 3 bậc: báo lên bậc; tụt thì không nói
reset role;
update public.leaderboard_marks set day = day - 1, pos = 24 where user_id = pg_temp.ma(5);
set local role authenticated;
do $$
declare s jsonb;
begin
  perform pg_temp.la(5);
  if (public.leaderboard_state('steady') ->> 'up')::integer <> 3 then raise exception 'up 3'; end if;
  if (public.leaderboard_state('steady') ->> 'up')::integer <> 3 then raise exception 'up kept all day'; end if;
end;
$$;

-- báo tên: ba người khác nhau thì tạm đổi tên
do $$
declare m uuid; s jsonb;
begin
  perform pg_temp.la(3);
  s := public.leaderboard_state('steady');
  select (x ->> 'id')::uuid into m from jsonb_array_elements(s -> 'rows') x where x ->> 'name' = 'Bạn 24';
  insert into nho values ('m', m::text);
  if public.leaderboard_report(m, 'Tên khác') <> 'gone' then raise exception 'report old name'; end if;
  if public.leaderboard_report(m, 'Bạn 24') <> 'ok' or public.leaderboard_report(m, 'Bạn 24') <> 'ok' then raise exception 'report'; end if;
  perform pg_temp.la(4); perform public.leaderboard_report(m, 'Bạn 24');
  perform pg_temp.la(24);
  if public.leaderboard_report(m, 'Bạn 24') <> 'gone' then raise exception 'self report'; end if;
  if (public.leaderboard_me() ->> 'renamed')::boolean then raise exception 'held after two people'; end if;
  perform pg_temp.la(6); perform public.leaderboard_report(m, 'Bạn 24');
  perform pg_temp.la(24);
  if not (public.leaderboard_me() ->> 'renamed')::boolean or public.leaderboard_me() ->> 'name' = 'Bạn 24' then raise exception 'not held after three'; end if;
  if public.leaderboard_join('Bạn 24', null) <> 'bad' then raise exception 'took the held name back'; end if;
  begin
    perform public.leaderboard_review_list();
    raise exception 'member reads reviews';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.leaderboard_review(m, 'ok');
    raise exception 'member reviews';
  exception when insufficient_privilege then null;
  end;
end;
$$;

-- quản trị duyệt, hoàn tác, cấm
do $$
declare m uuid := (select v::uuid from nho where k = 'm'); s jsonb;
begin
  perform pg_temp.la(25);
  s := public.leaderboard_review_list();
  if jsonb_array_length(s) <> 1 or s #>> '{0,name}' <> 'Bạn 24' or (s #>> '{0,count}')::integer <> 3 or not (s #>> '{0,held}')::boolean then raise exception 'list %', s; end if;
  if (public.leaderboard_me() ->> 'waiting')::integer <> 1 then raise exception 'waiting'; end if;
  perform public.leaderboard_review(m, 'ok');
  if jsonb_array_length(public.leaderboard_review_list()) <> 0 then raise exception 'still waiting'; end if;
  -- đã duyệt thì báo thêm cũng không đổi tên
  perform pg_temp.la(7); perform public.leaderboard_report(m, 'Bạn 24');
  perform pg_temp.la(24);
  if public.leaderboard_me() ->> 'name' <> 'Bạn 24' then raise exception 'approved name hidden again'; end if;
  perform pg_temp.la(25); perform public.leaderboard_review(m, 'undo');
  if jsonb_array_length(public.leaderboard_review_list()) <> 1 then raise exception 'undo ok'; end if;
  perform public.leaderboard_review(m, 'ban');
  perform pg_temp.la(24);
  if not (public.leaderboard_me() ->> 'banned')::boolean or public.leaderboard_leave() <> 'banned' or public.leaderboard_join('Tên Mới', null) <> 'banned'
     or public.leaderboard_sync('[]'::jsonb, '{}', null) is not null then raise exception 'ban'; end if;
  if (public.leaderboard_state('steady') ->> 'total')::integer <> 23 then raise exception 'banned person listed'; end if;
  perform pg_temp.la(25); perform public.leaderboard_review(m, 'undo');
  perform pg_temp.la(24);
  if (public.leaderboard_me() ->> 'banned')::boolean or not (public.leaderboard_me() ->> 'renamed')::boolean then raise exception 'undo ban'; end if;
  -- đổi tên khác thì hết bị giấu; quá 5 lần một ngày thì thôi
  for i in 1..5 loop if public.leaderboard_join('Tên ' || i, null) <> 'ok' then raise exception 'rename'; end if; end loop;
  if (public.leaderboard_me() ->> 'renamed')::boolean or public.leaderboard_join('Tên sáu', null) <> 'limit' then raise exception 'rename limit'; end if;
end;
$$;

-- báo tối đa 10 lần một ngày
do $$
declare x record; k integer := 0;
begin
  perform pg_temp.la(1);
  for x in select e ->> 'id' as id, e ->> 'name' as name from jsonb_array_elements(public.leaderboard_state('steady') -> 'rows') e where not (e ->> 'me')::boolean loop
    if public.leaderboard_report(x.id::uuid, x.name) = 'ok' then k := k + 1; end if;
  end loop;
  if k > 10 then raise exception 'report limit %', k; end if;
end;
$$;

-- rời bảng: hết tên, hết phiên
select pg_temp.la(1);
do $$
begin
  if public.leaderboard_leave() <> 'ok' then raise exception 'leave refused'; end if;
  if (public.leaderboard_me() ->> 'joined')::boolean or exists (select 1 from public.focus_sessions) then raise exception 'leave'; end if;
end;
$$;

reset role;
delete from auth.users where id = pg_temp.ma(24);
do $$
begin
  if exists (select 1 from public.leaderboard_members where user_id = pg_temp.ma(24)) or exists (select 1 from public.leaderboard_reports where target = pg_temp.ma(24)) then
    raise exception 'kept after account deletion';
  end if;
end;
$$;
rollback;
