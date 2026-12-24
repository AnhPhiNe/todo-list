-- Mười tài khoản thử trong cùng một giao dịch. Dữ liệu mẫu bị hoàn tác ở cuối.
begin;
delete from public.open_rooms;

insert into auth.users (id, email)
select ('65000000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'))::uuid, 'ck-' || i || '@example.invalid' from generate_series(1, 10) i;
create function pg_temp.la(i integer) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '65000000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'), true),
         set_config('request.jwt.claims', json_build_object('sub', '65000000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'), 'role', 'authenticated')::text, true);
$$;
create function pg_temp.hoc() returns text language sql as $$
  select public.open_room_status('study', now() - interval '5 minutes', now() + interval '20 minutes', null, null);
$$;
create temp table nho (k text primary key, v text);
grant all on nho to authenticated;

do $$
begin
  if exists (select 1 from unnest(array['anon', 'authenticated']) r, unnest(array['select', 'insert', 'update', 'delete']) p
              where has_table_privilege(r, 'public.open_bans', p)) then raise exception 'direct table access'; end if;
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'public' and p.proname like 'open\_%' and has_function_privilege('anon', p.oid, 'execute')) then raise exception 'anon can call'; end if;
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
              where n.nspname = 'public' and p.proname in ('open_room_common', 'open_room_sweep', 'open_room_put', 'open_room_faces')
                and has_function_privilege('authenticated', p.oid, 'execute')) then raise exception 'internal function exposed'; end if;
end;
$$;

set local role authenticated;
-- mở phòng: chỉ hiện khi có người khác đang học
do $$
declare a text; l jsonb; s jsonb;
begin
  perform pg_temp.la(1);
  if public.open_room_create(0) <> 'invalid' or public.open_room_create(7) <> 'invalid' or public.open_room_create(null) <> 'invalid' then raise exception 'bad topic'; end if;
  if public.set_room_look('meo,trang,tai,do,khong,trang,len,reu') <> 'ok' then raise exception 'look'; end if;
  a := public.open_room_create(1);
  insert into nho values ('a', a);
  s := public.open_room_state();
  if s ->> 'id' <> a or (s ->> 'topic')::int <> 1 or not (s ->> 'owner')::boolean then raise exception 'state %', s; end if;
  perform pg_temp.la(2);
  if jsonb_array_length(public.open_room_list() -> 'rooms') <> 0 then raise exception 'idle room listed'; end if;
  perform pg_temp.la(1);
  if pg_temp.hoc() <> 'ok' then raise exception 'study'; end if;
  if jsonb_array_length(public.open_room_list() -> 'rooms') <> 0 then raise exception 'room of only me listed'; end if;
  perform pg_temp.la(2);
  l := public.open_room_list();
  if l #>> '{rooms,0,id}' <> a or (l #>> '{rooms,0,topic}')::int <> 1 or l #>> '{rooms,0,host}' <> s #>> '{members,0,name}'
     or (l #>> '{rooms,0,mine}')::boolean or l #>> '{rooms,0,faces,0,look}' <> 'meo,trang,tai,do,khong,trang,len,reu'
     or not (l #>> '{rooms,0,faces,0,study}')::boolean or (l ->> 'studying')::int <> 1 then raise exception 'list %', l; end if;
  if l::text like '%65000000-%' or l::text like '%example.invalid%' then raise exception 'account leaked'; end if;
  if exists (select 1 from jsonb_object_keys(l #> '{rooms,0,faces,0}') k where k not in ('id', 'study', 'look')) then raise exception 'extra field'; end if;
end;
$$;

-- Vào học ngay không bao giờ xếp vào phòng theo chủ đề; chuyển phòng thì rời chỗ cũ
do $$
declare a text := (select v from nho where k = 'a'); s jsonb;
begin
  perform pg_temp.la(2);
  if public.open_room_join() <> 'ok' or public.open_room_state() ->> 'id' = a then raise exception 'common join went to topic room'; end if;
  if public.open_room_state() ->> 'topic' is not null or (public.open_room_state() ->> 'owner')::boolean then raise exception 'common room has topic'; end if;
  perform pg_temp.la(3);
  if jsonb_array_length(public.open_room_list() -> 'common') <> 1 then raise exception 'common faces'; end if;
  perform pg_temp.la(2);
  if public.open_room_sit(a::uuid) <> 'ok' or public.open_room_sit(a::uuid) <> 'ok' then raise exception 'sit'; end if;
  s := public.open_room_state();
  if s ->> 'id' <> a or jsonb_array_length(s -> 'members') <> 2 or (s ->> 'owner')::boolean then raise exception 'sat %', s; end if;
  if (select count(*) from jsonb_array_elements(s -> 'members') m where (m ->> 'owner')::boolean) <> 1 then raise exception 'owner flag'; end if;
  if exists (select 1 from jsonb_array_elements(s -> 'members') m where m ? 'photo') then raise exception 'photo in public room'; end if;
  if public.open_room_sit(gen_random_uuid()) <> 'gone' then raise exception 'sat in nowhere'; end if;
  if public.open_room_state() ->> 'id' <> a then raise exception 'lost seat after failed sit'; end if;
end;
$$;

-- quyền chủ phòng
do $$
declare a text := (select v from nho where k = 'a'); m1 uuid; m2 uuid;
begin
  perform pg_temp.la(2);
  select (m ->> 'id')::uuid into m1 from jsonb_array_elements(public.open_room_state() -> 'members') m where not (m ->> 'me')::boolean;
  if public.open_room_kick(m1) <> 'not_owner' then raise exception 'guest has host rights'; end if;
  perform pg_temp.la(1);
  select (m ->> 'id')::uuid into m2 from jsonb_array_elements(public.open_room_state() -> 'members') m where not (m ->> 'me')::boolean;
  if public.open_room_kick(m1) <> 'gone' then raise exception 'kicked myself'; end if;
  if public.open_room_kick(m2) <> 'ok' or public.open_room_kick(m2) <> 'gone' then raise exception 'kick'; end if;
  perform pg_temp.la(2);
  if public.open_room_state() is not null or public.open_room_sit(a::uuid) <> 'out' then raise exception 'back after kick'; end if;
  if jsonb_array_length(public.open_room_list() -> 'rooms') <> 0 then raise exception 'banned room listed'; end if;
  perform pg_temp.la(3);
  if public.open_room_sit(a::uuid) <> 'ok' or pg_temp.hoc() <> 'ok' then raise exception 'sit 3'; end if;
  -- chủ phòng ra rồi quay lại vẫn là chủ
  perform pg_temp.la(1);
  if public.open_room_leave() <> 'ok' or public.open_room_kick(m1) <> 'not_owner' then raise exception 'host rights outside'; end if;
  if not (public.open_room_list() #>> '{rooms,0,mine}')::boolean then raise exception 'own room hidden'; end if;
  if public.open_room_sit(a::uuid) <> 'ok' or not (public.open_room_state() ->> 'owner')::boolean then raise exception 'host back'; end if;
end;
$$;

-- đủ tám người thì thôi
do $$
declare a text := (select v from nho where k = 'a');
begin
  for i in 4..9 loop
    perform pg_temp.la(i);
    if public.open_room_sit(a::uuid) <> 'ok' then raise exception 'sit %', i; end if;
  end loop;
  perform pg_temp.la(10);
  if public.open_room_sit(a::uuid) <> 'full' then raise exception 'ninth seat'; end if;
  if jsonb_array_length(public.open_room_list() #> '{rooms,0,faces}') <> 8 then raise exception 'full room not listed'; end if;
end;
$$;

-- mở phòng mới: phòng cũ còn người vẫn chạy, không còn chủ
do $$
declare a text := (select v from nho where k = 'a'); b text;
begin
  perform pg_temp.la(1);
  b := public.open_room_create(5);
  if b = a or public.open_room_state() ->> 'id' <> b then raise exception 'second room'; end if;
  perform pg_temp.la(3);
  if public.open_room_state() ->> 'id' <> a then raise exception 'old room closed'; end if;
  if exists (select 1 from jsonb_array_elements(public.open_room_state() -> 'members') m where (m ->> 'owner')::boolean) then raise exception 'old room keeps host'; end if;
end;
$$;

-- khách ẩn danh không dùng được
select set_config('request.jwt.claims', '{"sub":"65000000-0000-0000-0000-000000000004","role":"authenticated","is_anonymous":true}', true);
do $$
begin
  perform public.open_room_list();
  raise exception 'anonymous user listed';
exception when insufficient_privilege then null;
end;
$$;

reset role;
do $$
begin
  delete from auth.users where id::text like '65000000-%';
  if exists (select 1 from public.open_seats) or exists (select 1 from public.open_bans) or exists (select 1 from public.open_rooms where host is not null) then raise exception 'rows kept after delete'; end if;
end;
$$;
rollback;
