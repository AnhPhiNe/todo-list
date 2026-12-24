-- Chín tài khoản thử trong cùng một giao dịch. Dữ liệu mẫu bị hoàn tác ở cuối.
begin;

insert into auth.users (id, email)
select ('63000000-0000-0000-0000-00000000000' || i)::uuid, 'phong-' || i || '@example.invalid' from generate_series(1, 9) i;

create function pg_temp.la(i integer) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '63000000-0000-0000-0000-00000000000' || i, true),
         set_config('request.jwt.claims', json_build_object('sub', '63000000-0000-0000-0000-00000000000' || i, 'role', 'authenticated')::text, true);
$$;
create function pg_temp.so_tin() returns bigint language sql security definer as $$ select count(*) from realtime.messages $$;
create temp table nho (k text primary key, v text);
grant all on nho to authenticated;

do $$
begin
  if exists (select 1 from unnest(array['study_rooms', 'study_room_members', 'study_room_cheers']) t, unnest(array['anon', 'authenticated']) r,
             unnest(array['select', 'insert', 'update', 'delete']) p where has_table_privilege(r, 'public.' || t, p)) then
    raise exception 'direct table access';
  end if;
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'public' and p.proname like 'study\_room%' and has_function_privilege('anon', p.oid, 'execute')) then
    raise exception 'anon can call';
  end if;
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'public' and p.proname in ('study_room_caller', 'study_room_ping', 'study_room_new_code', 'study_room_after_leave')
                and has_function_privilege('authenticated', p.oid, 'execute')) then
    raise exception 'internal function exposed';
  end if;
end;
$$;

set local role authenticated;
select pg_temp.la(1);
do $$
declare s jsonb;
begin
  if public.study_room_state() is not null then raise exception 'state before create'; end if;
  if public.study_room_create('   ', 'An') <> 'invalid' then raise exception 'blank name'; end if;
  if public.study_room_create(E'  Ôn thi\n cuối   kỳ ', 'An') <> 'ok' then raise exception 'create'; end if;
  if public.study_room_create('Phòng hai', 'An') <> 'other_room' then raise exception 'two rooms'; end if;
  s := public.study_room_state();
  if s ->> 'name' <> 'Ôn thi cuối kỳ' or not (s ->> 'owner')::boolean or jsonb_array_length(s -> 'members') <> 1 then raise exception 'state %', s; end if;
  insert into nho values ('code', s ->> 'code'), ('id', s ->> 'id');
end;
$$;

-- bảy người nữa vào, người thứ chín hết chỗ
do $$
declare c text := (select v from nho where k = 'code');
begin
  for i in 2..8 loop
    perform pg_temp.la(i);
    if public.study_room_join(c, 'Bạn ' || i) <> 'ok' then raise exception 'join %', i; end if;
  end loop;
  perform pg_temp.la(9);
  if public.study_room_join(c, 'Bạn 9') <> 'full' then raise exception 'ninth person'; end if;
  if public.study_room_peek(c) ->> 'status' <> 'full' then raise exception 'peek full'; end if;
  if public.study_room_state() is not null then raise exception 'outsider reads the room'; end if;
  if public.study_room_can_listen('phong:' || (select v from nho where k = 'id')) then raise exception 'outsider listens'; end if;
  if public.study_room_join('000000000000', 'Bạn 9') <> 'broken' or public.study_room_peek('x') ->> 'status' <> 'broken' then raise exception 'broken link'; end if;
  perform pg_temp.la(2);
  if not public.study_room_can_listen('phong:' || (select v from nho where k = 'id')) then raise exception 'member cannot listen'; end if;
end;
$$;

-- học, cổ vũ
do $$
declare s jsonb; m1 uuid; n bigint; t timestamptz := now() - interval '2 minutes';
begin
  perform pg_temp.la(1);
  if public.study_room_status('study', t, now() + interval '23 minutes', 95, 255, 3, 2) <> 'ok' then raise exception 'status'; end if;
  if public.study_room_status('study', t, now() + interval '9 hours', 0, 0, null, null) <> 'invalid' then raise exception 'ends too far'; end if;
  if public.study_room_status('study', t, now(), 0, 0, 8, 1) <> 'invalid' then raise exception 'rank'; end if;
  perform pg_temp.la(2);
  s := public.study_room_state();
  if s::text like '%63000000-%' then raise exception 'account id leaks'; end if;
  select (m ->> 'id')::uuid into m1 from jsonb_array_elements(s -> 'members') m where (m ->> 'owner')::boolean;
  if (select m ->> 'today' from jsonb_array_elements(s -> 'members') m where m ->> 'id' = m1::text) <> '95' then raise exception 'today'; end if;
  if public.study_room_cheer(m1, 4) <> 'invalid' then raise exception 'phrase'; end if;
  if public.study_room_cheer(m1, 1) <> 'ok' or public.study_room_cheer(m1, 2) <> 'ok' then raise exception 'cheer'; end if;
  if not (select (m ->> 'cheered')::boolean from jsonb_array_elements(public.study_room_state() -> 'members') m where m ->> 'id' = m1::text) then raise exception 'cheered flag'; end if;
  -- gửi lại đúng trạng thái cũ, giờ lệch chút ít: không báo cả phòng, không mất cổ vũ; đổi thật thì có báo
  perform pg_temp.la(1);
  n := pg_temp.so_tin();
  perform public.study_room_status('study', t + interval '40 milliseconds', now() + interval '23 minutes 1 second', 95, 255, 3, 2);
  if pg_temp.so_tin() <> n then raise exception 'unchanged status pings the room'; end if;
  if jsonb_array_length(public.study_room_state() -> 'cheers') <> 1 then raise exception 'clock drift drops cheers'; end if;
  perform public.study_room_status('study', t, now() + interval '23 minutes', 96, 256, 3, 2);
  if pg_temp.so_tin() <> n + 1 then raise exception 'changed status is silent'; end if;
  perform pg_temp.la(9);
  if public.study_room_cheer(m1, 1) <> 'gone' then raise exception 'outsider cheers'; end if;
  -- xong phiên vẫn thấy ai cổ vũ, đúng một lần; phiên mới thì hết
  perform pg_temp.la(1);
  perform public.study_room_status('break', null, now() + interval '5 minutes', 120, 280, 3, 2);
  if public.study_room_state() -> 'cheers' <> '["Bạn 2"]'::jsonb then raise exception 'cheers %', public.study_room_state() -> 'cheers'; end if;
  perform pg_temp.la(3);
  if public.study_room_cheer(m1, 1) <> 'not_studying' then raise exception 'cheer during break'; end if;
  perform pg_temp.la(1);
  perform public.study_room_status('study', now(), now() + interval '25 minutes', 120, 280, null, null);
  if public.study_room_state() -> 'cheers' <> '[]'::jsonb then raise exception 'old cheers stay'; end if;
end;
$$;

-- mời ra, đổi link, rời phòng, chuyển phòng
do $$
declare s jsonb; c text := (select v from nho where k = 'code'); m2 uuid; c2 text;
begin
  perform pg_temp.la(2);
  s := public.study_room_state();
  select (m ->> 'id')::uuid into m2 from jsonb_array_elements(s -> 'members') m where (m ->> 'me')::boolean;
  if public.study_room_kick(m2) <> 'not_owner' or public.study_room_new_link() <> 'not_owner' then raise exception 'not owner'; end if;
  perform pg_temp.la(1);
  if public.study_room_kick(m2) <> 'ok' then raise exception 'kick'; end if;
  perform pg_temp.la(2);
  if public.study_room_state() is not null then raise exception 'kicked person still reads'; end if;
  if public.study_room_join(c, 'Bạn 2') <> 'broken' then raise exception 'old link works after kick'; end if;
  perform pg_temp.la(1);
  c2 := public.study_room_state() ->> 'code';
  perform pg_temp.la(9);
  if public.study_room_create('Phòng khác', 'Chín') <> 'ok' then raise exception 'create 9'; end if;
  if public.study_room_join(c2, 'Chín') <> 'other_room' then raise exception 'switch without consent'; end if;
  if public.study_room_peek(c2) ->> 'my_room' <> 'Phòng khác' then raise exception 'my_room'; end if;
  if public.study_room_join(c2, 'Chín', true) <> 'ok' then raise exception 'switch'; end if;
  -- chủ phòng rời thì người vào sớm nhất (3) lên thay
  perform pg_temp.la(1);
  perform public.study_room_leave();
  perform pg_temp.la(3);
  if not (public.study_room_state() ->> 'owner')::boolean then raise exception 'owner not passed on'; end if;
end;
$$;

-- khách ẩn danh không dùng được
select set_config('request.jwt.claims', '{"sub":"63000000-0000-0000-0000-000000000002","role":"authenticated","is_anonymous":true}', true);
do $$
begin
  perform public.study_room_create('Khách', 'Khách');
  raise exception 'anonymous user created a room';
exception when insufficient_privilege then null;
end;
$$;

reset role;
do $$
begin
  if exists (select 1 from public.study_rooms where name = 'Phòng khác') then raise exception 'empty room kept'; end if;
  delete from auth.users where id::text like '63000000-%';
  if exists (select 1 from public.study_rooms where id = (select v::uuid from nho where k = 'id')) then raise exception 'room kept after everyone deleted'; end if;
end;
$$;

rollback;
