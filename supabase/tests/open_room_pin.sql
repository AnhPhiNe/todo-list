-- Mã 6 số của phòng ai cũng vào được. Dữ liệu mẫu bị hoàn tác ở cuối.
begin;
insert into auth.users (id, email)
select ('66000000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'))::uuid, 'mp-' || i || '@example.invalid' from generate_series(1, 3) i;
create function pg_temp.la(i integer) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '66000000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'), true),
         set_config('request.jwt.claims', json_build_object('sub', '66000000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'), 'role', 'authenticated')::text, true);
$$;

do $$
begin
  if exists (select 1 from unnest(array['anon', 'authenticated']) r, unnest(array['public.room_new_pin()', 'public.open_room_set_pin()']) f
              where has_function_privilege(r, f, 'execute')) then raise exception 'internal function exposed'; end if;
  if exists (select 1 from public.open_rooms o join public.study_rooms s on s.pin = o.pin) then raise exception 'shared pin'; end if;
end;
$$;

set local role authenticated;
do $$
declare s jsonb; f jsonb; t text;
begin
  -- phòng chung: có mã, người khác nhập mã thì tới đúng phòng đó
  perform pg_temp.la(1);
  if public.open_room_join() <> 'ok' then raise exception 'join'; end if;
  s := public.open_room_state();
  if s ->> 'pin' !~ '^[0-9]{6}$' then raise exception 'no pin %', s; end if;
  perform pg_temp.la(2);
  perform public.study_room_pin_try(s ->> 'pin');
  f := public.study_room_pin_found();
  if f <> jsonb_build_object('status', 'ok', 'code', 'mo?p=' || (s ->> 'id')) then raise exception 'found %', f; end if;
  if public.open_room_sit((s ->> 'id')::uuid) not in ('ok', 'full') then raise exception 'sit common'; end if;

  -- phòng theo chủ đề: mã giữ nguyên, bị mời ra thì mã không giúp vào lại
  perform pg_temp.la(1);
  t := public.open_room_create(1);
  s := public.open_room_state();
  perform pg_temp.la(3);
  perform public.study_room_pin_try(s ->> 'pin');
  if public.study_room_pin_found() ->> 'code' <> 'mo?p=' || t then raise exception 'topic pin'; end if;
  if public.open_room_sit(t::uuid) <> 'ok' then raise exception 'sit topic'; end if;
  if public.open_room_state() ->> 'pin' <> s ->> 'pin' then raise exception 'pin changed'; end if;
  perform pg_temp.la(1);
  select m ->> 'id' into t from jsonb_array_elements(public.open_room_state() -> 'members') m where not (m ->> 'me')::boolean;
  if public.open_room_kick(t::uuid) <> 'ok' then raise exception 'kick'; end if;
  perform pg_temp.la(3);
  if public.open_room_sit((s ->> 'id')::uuid) <> 'out' then raise exception 'kicked person back'; end if;

  -- mọi người đi hết thì mã hết dùng
  perform pg_temp.la(1);
  perform public.open_room_leave();
  perform pg_temp.la(3);
  perform public.study_room_pin_try(s ->> 'pin');
  if public.study_room_pin_found() ->> 'status' <> 'broken' then raise exception 'empty room found'; end if;
end;
$$;
rollback;
