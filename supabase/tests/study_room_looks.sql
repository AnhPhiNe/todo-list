-- Đồ của nhân vật, rủ cả phòng và giờ hẹn. Dữ liệu mẫu bị hoàn tác ở cuối.
begin;

insert into auth.users (id, email)
select ('65000000-0000-0000-0000-00000000000' || i)::uuid, 'do-' || i || '@example.invalid' from generate_series(1, 4) i;

create function pg_temp.la(i integer) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '65000000-0000-0000-0000-00000000000' || i, true),
         set_config('request.jwt.claims', json_build_object('sub', '65000000-0000-0000-0000-00000000000' || i, 'role', 'authenticated')::text, true);
$$;

do $$
begin
  if has_table_privilege('authenticated', 'public.room_looks', 'select') or has_table_privilege('authenticated', 'public.study_room_calls', 'select') then raise exception 'tables readable'; end if;
  if has_function_privilege('anon', 'public.study_room_call(integer)', 'execute') or has_function_privilege('anon', 'public.set_room_look(text)', 'execute') then raise exception 'anon can call'; end if;
end;
$$;

set local role authenticated;
do $$
declare s jsonb; ma text; c uuid; do_ text := 'meo,trang,tai,do,khong,trang,len,reu';
begin
  perform pg_temp.la(1);
  if public.study_room_create('Ôn thi', 'An') <> 'ok' then raise exception 'create'; end if;
  s := public.study_room_state();
  ma := s ->> 'code';
  if not (s ? 'plan') or s -> 'plan' <> 'null'::jsonb or s -> 'call' <> 'null'::jsonb or s #> '{members,0,look}' <> 'null'::jsonb then raise exception 'empty state %', s; end if;

  -- đồ
  if public.set_room_look('<b>,a,b,c,d,e,f,g') <> 'invalid' or public.set_room_look('meo') <> 'invalid' or public.set_room_look(null) <> 'invalid' then raise exception 'bad look kept'; end if;
  if public.set_room_look(do_) <> 'ok' or public.set_room_look(do_) <> 'ok' then raise exception 'look'; end if;
  perform pg_temp.la(2);
  if public.study_room_join(ma, 'Bình') <> 'ok' then raise exception 'join'; end if;
  s := public.study_room_state();
  if (select m ->> 'look' from jsonb_array_elements(s -> 'members') m where m ->> 'name' = 'An') <> do_ then raise exception 'friend look %', s; end if;

  -- rủ
  perform pg_temp.la(1);
  if public.study_room_call(30) <> 'invalid' or public.study_room_call(25) <> 'ok' then raise exception 'call'; end if;
  s := public.study_room_state();
  c := (s #>> '{call,id}')::uuid;
  if public.study_room_call_join(c) <> 'gone' then raise exception 'caller joined own call'; end if;
  perform pg_temp.la(2);
  if public.study_room_call(50) <> 'busy' then raise exception 'two calls at once'; end if;
  if public.study_room_call_end(c, true) <> 'gone' then raise exception 'someone else started'; end if;
  if public.study_room_call_join(c) <> 'ok' or public.study_room_call_join(c) <> 'ok' then raise exception 'join call'; end if;
  if jsonb_array_length(public.study_room_state() #> '{call,joined}') <> 1 then raise exception 'joined twice'; end if;
  -- người ngoài phòng
  perform pg_temp.la(3);
  if public.study_room_call(25) <> 'no_room' or public.study_room_call_join(c) <> 'gone' or public.study_room_plan('20:00', array[1], 25) <> 'no_room' then raise exception 'outsider'; end if;
  perform pg_temp.la(1);
  if public.study_room_call_end(c, false) <> 'ok' then raise exception 'cancel'; end if;
  if public.study_room_state() -> 'call' <> 'null'::jsonb then raise exception 'cancelled call shown'; end if;
  if public.study_room_call(25) <> 'wait' then raise exception 'call again at once'; end if;
  perform pg_temp.la(2);
  if public.study_room_call(50) <> 'ok' then raise exception 'next call'; end if;
  c := (public.study_room_state() #>> '{call,id}')::uuid;
  if public.study_room_call_end(c, true) <> 'ok' then raise exception 'go'; end if;
  perform pg_temp.la(1);
  if public.study_room_call_join(c) <> 'ok' then raise exception 'late join'; end if;

  -- hẹn giờ
  if public.study_room_plan('24:00', array[1], 25) <> 'invalid' or public.study_room_plan('20:00', array[]::integer[], 25) <> 'invalid'
     or public.study_room_plan('20:00', array[9], 25) <> 'invalid' or public.study_room_plan('20:00', array[1], 30) <> 'invalid' then raise exception 'bad plan kept'; end if;
  if public.study_room_plan('20:00', array[5, 1, 1, 3], 50) <> 'ok' then raise exception 'plan'; end if;
  perform pg_temp.la(2);
  if public.study_room_state() -> 'plan' <> '{"time":"20:00","days":[1,3,5],"minutes":50}'::jsonb then raise exception 'plan state %', public.study_room_state() -> 'plan'; end if;
  if public.study_room_plan(null, null, null) <> 'ok' then raise exception 'clear plan'; end if;
  if public.study_room_state() -> 'plan' <> 'null'::jsonb then raise exception 'plan still there'; end if;

  -- phòng mở cũng thấy đồ, không thấy gì khác mới
  perform pg_temp.la(1);
  if public.open_room_join() <> 'ok' or public.open_room_state() #>> '{members,0,look}' <> do_ then raise exception 'open look'; end if;
  if public.open_room_state() ? 'plan' then raise exception 'plan in open room'; end if;
end;
$$;

-- xóa tài khoản thì đồ và lời rủ đi theo
reset role;
delete from auth.users where id = '65000000-0000-0000-0000-000000000002';
do $$
begin
  if exists (select 1 from public.study_room_calls) then raise exception 'call of deleted user'; end if;
end;
$$;

rollback;
