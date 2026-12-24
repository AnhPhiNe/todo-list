-- Mã phòng 6 số và ảnh Google. Dữ liệu mẫu bị hoàn tác ở cuối.
begin;

insert into auth.users (id, email)
select ('64000000-0000-0000-0000-00000000000' || i)::uuid, 'ma-' || i || '@example.invalid' from generate_series(1, 3) i;
insert into auth.identities (provider_id, user_id, provider, identity_data) values
  ('g1', '64000000-0000-0000-0000-000000000001', 'google', '{"sub":"g1","avatar_url":"https://lh3.googleusercontent.com/a/an=s96-c"}'),
  ('g2', '64000000-0000-0000-0000-000000000002', 'google', '{"sub":"g2","avatar_url":"https://ke-xau.example/theo-doi.png"}');

-- nhập mã như app: hai lần gọi
create function pg_temp.nhap(p text) returns jsonb language plpgsql as $$
begin
  perform public.study_room_pin_try(p);
  return public.study_room_pin_found();
end;
$$;

create function pg_temp.la(i integer) returns void language sql as $$
  select set_config('request.jwt.claim.sub', '64000000-0000-0000-0000-00000000000' || i, true),
         set_config('request.jwt.claims', json_build_object('sub', '64000000-0000-0000-0000-00000000000' || i, 'role', 'authenticated')::text, true);
$$;

do $$
begin
  if has_table_privilege('authenticated', 'public.study_room_pin_asks', 'select') then raise exception 'tries readable'; end if;
  if has_function_privilege('anon', 'public.study_room_pin_try(text)', 'execute') then raise exception 'anon can guess'; end if;
  if has_function_privilege('authenticated', 'public.study_room_by_pin(text)', 'execute') then raise exception 'old guessing still open'; end if;
  if has_function_privilege('authenticated', 'public.study_room_photo(uuid)', 'execute') then raise exception 'photo of anyone'; end if;
end;
$$;

set local role authenticated;
do $$
declare s jsonb; p text; p2 text; r jsonb; sai text;
begin
  perform pg_temp.la(1);
  if public.study_room_create('Ôn thi', 'An') <> 'ok' then raise exception 'create'; end if;
  s := public.study_room_state();
  p := s ->> 'pin';
  if p !~ '^[0-9]{6}$' then raise exception 'pin %', p; end if;
  sai := lpad(((p::integer + 1) % 1000000)::text, 6, '0');

  perform pg_temp.la(2);
  r := pg_temp.nhap(p);
  if r ->> 'status' <> 'ok' or public.study_room_join(r ->> 'code', 'Bình') <> 'ok' then raise exception 'join by pin %', r; end if;
  s := public.study_room_state();
  if (select m ->> 'photo' from jsonb_array_elements(s -> 'members') m where m ->> 'name' = 'An') <> 'https://lh3.googleusercontent.com/a/an=s96-c' then raise exception 'photo %', s; end if;
  if (select m ->> 'photo' from jsonb_array_elements(s -> 'members') m where m ->> 'name' = 'Bình') is not null then raise exception 'strange photo host kept'; end if;

  -- phòng mở và bảng xếp hạng cũng có ảnh; tắt đi thì mất ở mọi nơi
  perform pg_temp.la(1);
  if not public.photo_shown() then raise exception 'photo off by default'; end if;
  if public.open_room_join() <> 'ok' then raise exception 'open join'; end if;
  -- từ 20261225120000 phòng mở không còn ảnh Google
  if public.open_room_state() #>> '{members,0,photo}' is not null then raise exception 'photo in open room'; end if;
  if public.leaderboard_join('Thuyền Xanh', null) <> 'ok' then raise exception 'board join'; end if;
  perform public.leaderboard_sync(jsonb_build_array(jsonb_build_object('id', 'faaaaaa1', 'from', now() - interval '26 minutes', 'to', now() - interval '1 minute', 'minutes', 25)), array[]::text[], null);
  s := public.leaderboard_state('steady');
  if s #>> '{rows,0,photo}' is null then raise exception 'no photo on board %', s; end if;
  if public.set_photo_shown(false) <> 'ok' then raise exception 'set hide'; end if;
  if public.photo_shown() then raise exception 'cannot hide photo'; end if;
  if public.open_room_state() #>> '{members,0,photo}' is not null or public.leaderboard_state('steady') #>> '{rows,0,photo}' is not null
     or jsonb_path_exists(public.study_room_state(), '$.members[*].photo ? (@ != null)') then raise exception 'hidden photo still shown'; end if;
  if public.set_photo_shown(true) <> 'ok' then raise exception 'set show'; end if;
  if not public.photo_shown() then raise exception 'cannot show photo again'; end if;

  -- đổi link thì mã cũ hết dùng
  perform pg_temp.la(1);
  if public.study_room_new_link() <> 'ok' then raise exception 'new link'; end if;
  p2 := public.study_room_state() ->> 'pin';
  if p2 = p then raise exception 'pin kept after new link'; end if;
  perform public.study_room_status('study', now(), now() + interval '25 minutes', 0, 0, null, null);
  if public.study_room_state() ->> 'pin' <> p2 then raise exception 'pin changes by itself'; end if;

  -- sai 10 lần thì phải đợi, kể cả khi sau đó nhập đúng
  perform pg_temp.la(3);
  sai := lpad(((p2::integer + 1) % 1000000)::text, 6, '0');
  for i in 1..10 loop
    if pg_temp.nhap(sai) ->> 'status' <> 'broken' then raise exception 'wrong pin %', i; end if;
  end loop;
  if pg_temp.nhap(p2) ->> 'status' <> 'wait' then raise exception 'no limit on guessing'; end if;
  if pg_get_function_result('public.study_room_pin_try(text)'::regprocedure) <> 'void' then raise exception 'first call must say nothing'; end if;
end;
$$;

reset role;
update public.study_room_pin_asks set since = now() - interval '11 minutes';
set local role authenticated;
do $$
begin
  perform pg_temp.la(1);
  perform pg_temp.la(3);
  if pg_temp.nhap('x') ->> 'status' <> 'broken' then raise exception 'limit never ends'; end if;
end;
$$;

-- làm hỏng câu đọc kết quả thì lần nhập vẫn bị đếm
do $$
declare d integer; s integer;
begin
  perform pg_temp.la(3);
  perform public.study_room_pin_try('x');
  begin
    s := (public.study_room_pin_found() ->> 'status')::integer;
    raise exception 'cast must fail';
  exception when invalid_text_representation then null;
  end;
end;
$$;
reset role;
do $$
begin
  if (select tries from public.study_room_pin_asks where user_id = '64000000-0000-0000-0000-000000000003') <> 2 then raise exception 'failed read was not counted'; end if;
end;
$$;

-- hết 30 lần trong ngày, hay cả app hết 3000 lần, thì cũng phải đợi
update public.study_room_pin_asks set since = now() - interval '11 minutes', day_tries = 30;
set local role authenticated;
do $$
begin
  perform pg_temp.la(3);
  if pg_temp.nhap('x') ->> 'status' <> 'wait' then raise exception 'no daily limit'; end if;
end;
$$;
reset role;
update public.study_room_pin_asks set day_tries = 0;
update public.study_room_pin_days set tries = 3000;
set local role authenticated;
do $$
begin
  perform pg_temp.la(3);
  if pg_temp.nhap('x') ->> 'status' <> 'wait' then raise exception 'no app-wide limit'; end if;
end;
$$;

rollback;
