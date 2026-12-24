-- Chín tài khoản thử trong cùng một giao dịch. Dữ liệu mẫu bị hoàn tác ở cuối.
begin;
delete from public.open_rooms;

insert into auth.users (id, email)
select ('64000000-0000-0000-0000-00000000000' || i)::uuid, 'mo-' || i || '@example.invalid' from generate_series(1, 9) i;

create function pg_temp.la(i integer) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '64000000-0000-0000-0000-00000000000' || i, true),
         set_config('request.jwt.claims', json_build_object('sub', '64000000-0000-0000-0000-00000000000' || i, 'role', 'authenticated')::text, true);
$$;
create temp table nho (k text primary key, v text);
grant all on nho to authenticated;

do $$
begin
  if exists (select 1 from unnest(array['open_rooms', 'open_seats', 'open_cheers']) t, unnest(array['anon', 'authenticated']) r,
             unnest(array['select', 'insert', 'update', 'delete']) p where has_table_privilege(r, 'public.' || t, p)) then
    raise exception 'direct table access';
  end if;
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'public' and p.proname like 'open\_%' and has_function_privilege('anon', p.oid, 'execute')) then
    raise exception 'anon can call';
  end if;
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'public' and p.proname in ('open_seat_live', 'open_seat_studying', 'open_room_ping', 'open_room_put')
                and has_function_privilege('authenticated', p.oid, 'execute')) then
    raise exception 'internal function exposed';
  end if;
end;
$$;

set local role authenticated;
-- tám người đầu chung một phòng, người thứ chín sang phòng mới
do $$
declare s jsonb; r text;
begin
  for i in 1..9 loop
    perform pg_temp.la(i);
    if public.open_room_state() is not null then raise exception 'seat before join %', i; end if;
    if public.open_room_join() <> 'ok' or public.open_room_join() <> 'ok' then raise exception 'join %', i; end if;
    s := public.open_room_state();
    if i = 1 then r := s ->> 'id'; insert into nho values ('id', r); end if;
    if (s ->> 'id' = r) <> (i <= 8) then raise exception 'wrong room for %', i; end if;
    if jsonb_array_length(s -> 'members') <> (case when i = 9 then 1 else i end) then raise exception 'members %', s; end if;
  end loop;
  if public.open_room_can_listen('phong:mo:' || r) then raise exception 'other room can listen'; end if;
  perform pg_temp.la(1);
  if not public.open_room_can_listen('phong:mo:' || r) then raise exception 'member cannot listen'; end if;
  s := public.open_room_state();
  if (select count(distinct m ->> 'name') from jsonb_array_elements(s -> 'members') m) <> 8 then raise exception 'duplicate names'; end if;
  -- không lộ gì ngoài những ô đã hứa
  if exists (select 1 from jsonb_array_elements(s -> 'members') m, jsonb_object_keys(m) k
              where k not in ('id', 'name', 'me', 'state', 'ends_at', 'session_at', 'rank', 'stars', 'owner', 'look', 'cheered')) then raise exception 'extra field'; end if;
  if s::text like '%64000000-%' then raise exception 'account id leaked'; end if;
  if public.open_room_count() <> 0 then raise exception 'count idle'; end if;
end;
$$;

-- học, cổ vũ, đổi phiên
do $$
declare s jsonb; m2 uuid; t timestamptz := now() - interval '5 minutes';
begin
  perform pg_temp.la(2);
  if public.open_room_status('study', t, now() + interval '20 minutes', 3, null) <> 'invalid'
     or public.open_room_status('study', null, null, null, null) <> 'invalid'
     or public.open_room_status('study', t, now() + interval '7 hours', null, null) <> 'invalid' then raise exception 'bad status accepted'; end if;
  if public.open_room_status('study', t, now() + interval '20 minutes', 3, 2) <> 'ok' then raise exception 'status'; end if;
  if public.open_room_count() <> 0 then raise exception 'counts myself'; end if;
  select (m ->> 'id')::uuid into m2 from jsonb_array_elements(public.open_room_state() -> 'members') m where (m ->> 'me')::boolean;
  if public.open_room_cheer(m2, 1) <> 'gone' then raise exception 'cheered myself'; end if;
  perform pg_temp.la(1);
  if public.open_room_count() <> 1 then raise exception 'count'; end if;
  if public.open_room_cheer(m2, 4) <> 'invalid' then raise exception 'phrase'; end if;
  if public.open_room_cheer(m2, 1) <> 'ok' or public.open_room_cheer(m2, 2) <> 'ok' then raise exception 'cheer'; end if;
  if not exists (select 1 from jsonb_array_elements(public.open_room_state() -> 'members') m where (m ->> 'id')::uuid = m2 and (m ->> 'cheered')::boolean) then raise exception 'cheered flag'; end if;
  perform pg_temp.la(9);
  if public.open_room_cheer(m2, 1) <> 'gone' then raise exception 'cheer across rooms'; end if;
  perform pg_temp.la(2);
  if (public.open_room_state() ->> 'cheer_count')::integer <> 1 then raise exception 'cheer count'; end if;
  perform public.open_room_status('break', null, now() + interval '5 minutes', null, null);
  if (public.open_room_state() ->> 'cheer_count')::integer <> 1 then raise exception 'cheers lost in break'; end if;
  perform pg_temp.la(1);
  if public.open_room_cheer(m2, 1) <> 'not_studying' then raise exception 'cheer in break'; end if;
  perform pg_temp.la(2);
  perform public.open_room_status('study', now(), now() + interval '25 minutes', 3, 2);
  if (public.open_room_state() ->> 'cheer_count')::integer <> 0 then raise exception 'cheers carried over'; end if;
end;
$$;

-- đóng app 4 phút: người đang có phiên còn chỗ, người không học mất chỗ và ghế trống cho người khác
reset role;
update public.open_seats set seen_at = now() - interval '4 minutes' where user_id::text like '64000000-%' and user_id::text not like '%1';
set local role authenticated;
do $$
declare s jsonb;
begin
  perform pg_temp.la(1);
  s := public.open_room_state();
  if jsonb_array_length(s -> 'members') <> 2 then raise exception 'stale seats shown %', s; end if;
  perform pg_temp.la(3);
  if public.open_room_state() is not null or public.open_room_status('idle', null, null, null, null) <> 'no_room' then raise exception 'stale seat kept'; end if;
  if public.open_room_join() <> 'ok' or public.open_room_state() ->> 'id' <> (select v from nho where k = 'id') then raise exception 'rejoin'; end if;
  if public.open_room_leave() <> 'ok' or public.open_room_state() is not null then raise exception 'leave'; end if;
end;
$$;

-- khách ẩn danh không dùng được
select set_config('request.jwt.claims', '{"sub":"64000000-0000-0000-0000-000000000004","role":"authenticated","is_anonymous":true}', true);
do $$
begin
  perform public.open_room_join();
  raise exception 'anonymous user joined';
exception when insufficient_privilege then null;
end;
$$;

reset role;
do $$
begin
  delete from auth.users where id::text like '64000000-%';
  if exists (select 1 from public.open_seats) then raise exception 'seats kept after delete'; end if;
end;
$$;

rollback;
