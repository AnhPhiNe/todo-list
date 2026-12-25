-- Phòng ai cũng vào được cũng có mã 6 số để rủ bạn vào đúng phòng mình đang ngồi (25/12/2026).
--
-- * CHƯA áp lên máy chủ thật. Chưa áp thì app chỉ không hiện mã, mọi thứ khác như cũ.
-- * Mã dùng chung một ô nhập với phòng bạn bè, nên không bao giờ trùng nhau. Vẫn qua bộ đếm số lần nhập sai có sẵn.
-- * Kết quả là đường dẫn 'mo?p=<phòng>', bản app cũ cũng đi tiếp được.
-- * Vào bằng mã vẫn theo luật cũ: tối đa 8 người, người bị mời ra không vào lại được, chỉ hiện biệt danh.
-- Áp SAU 20261225120000_public_rooms.sql, rồi chạy supabase/tests/open_room_pin.sql (tệp tự hoàn tác).
begin;

alter table public.open_rooms add column pin text unique check (pin ~ '^[0-9]{6}$');

-- một mã chưa phòng nào dùng, kể cả phòng bạn bè. Khóa để hai phòng mở cùng lúc không nhận trùng mã.
create function public.room_new_pin() returns text
language plpgsql set search_path = ''
as $$
declare
  v_pin text;
begin
  perform pg_advisory_xact_lock(hashtextextended('ma-phong', 0));
  loop
    v_pin := lpad(((('x' || left(md5(gen_random_uuid()::text), 8))::bit(32)::bigint) % 1000000)::text, 6, '0');
    exit when not exists (select 1 from public.study_rooms where pin = v_pin)
          and not exists (select 1 from public.open_rooms where pin = v_pin);
  end loop;
  return v_pin;
end;
$$;

-- như cũ, chỉ đổi cách lấy mã
create or replace function public.study_room_set_pin() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.code is not distinct from old.code and new.pin is not null then
    return new;
  end if;
  new.pin := public.room_new_pin();
  return new;
end;
$$;

create function public.open_room_set_pin() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  new.pin := coalesce(new.pin, public.room_new_pin());
  return new;
end;
$$;
create trigger open_room_set_pin
  before insert or update on public.open_rooms
  for each row execute function public.open_room_set_pin();

-- phòng đang mở cũng được cấp mã, từng phòng một để không trùng nhau
do $$
declare r uuid;
begin
  for r in select id from public.open_rooms loop
    update public.open_rooms set pin = null where id = r;
  end loop;
end;
$$;
alter table public.open_rooms alter column pin set not null;

-- như cũ, thêm phòng ai cũng vào được
create or replace function public.study_room_pin_found() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_pin text;
  v_code text;
begin
  select t.pin into v_pin from public.study_room_pin_asks t where t.user_id = public.study_room_caller();
  if not found then
    return jsonb_build_object('status', 'broken');
  end if;
  if v_pin is null then
    return jsonb_build_object('status', 'wait');
  end if;
  select r.code into v_code from public.study_rooms r where r.pin = v_pin;
  if not found then
    -- phòng không còn ai ngồi thì coi như đã đóng
    select 'mo?p=' || r.id into v_code from public.open_rooms r
     where r.pin = v_pin and exists (select 1 from public.open_seats s where s.room_id = r.id and public.open_seat_live(s));
  end if;
  if v_code is null then
    return jsonb_build_object('status', 'broken');
  end if;
  return jsonb_build_object('status', 'ok', 'code', v_code);
end;
$$;

-- như cũ, nhưng ngồi thẳng vào một phòng chung cũng được (bạn đưa mã hoặc link)
create or replace function public.open_room_sit(p_room uuid) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := public.study_room_caller();
begin
  perform pg_advisory_xact_lock(hashtextextended('phong-mo', 0));
  update public.open_seats s set seen_at = now() where s.user_id = v_user and s.room_id = p_room and public.open_seat_live(s);
  if found then
    return 'ok';
  end if;
  if exists (select 1 from public.open_bans where room_id = p_room and user_id = v_user) then
    return 'out';
  end if;
  if not exists (select 1 from public.open_rooms where id = p_room) then
    return 'gone';
  end if;
  perform public.open_room_sweep(p_room);
  if (select count(*) from public.open_seats where room_id = p_room) >= 8 then
    return 'full';
  end if;
  perform public.open_room_put(v_user, p_room);
  return 'ok';
end;
$$;

-- như cũ, thêm mã phòng (pin)
create or replace function public.open_room_state() returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_me public.open_seats;
  v_room public.open_rooms;
begin
  update public.open_seats s set seen_at = now()
   where s.user_id = public.study_room_caller() and public.open_seat_live(s)
   returning s.* into v_me;
  if not found then
    return null;
  end if;
  select * into v_room from public.open_rooms where id = v_me.room_id;
  return jsonb_build_object(
    'id', v_me.room_id, 'now', now(), 'topic', v_room.topic, 'pin', v_room.pin,
    'owner', coalesce(v_room.host = v_me.user_id, false),
    'members', (
      select jsonb_agg(jsonb_build_object(
        'id', s.seat_id, 'name', s.name, 'me', s.user_id = v_me.user_id, 'owner', coalesce(s.user_id = v_room.host, false),
        'state', s.state, 'ends_at', s.ends_at, 'session_at', s.session_at, 'rank', s.rank, 'stars', s.stars,
        'look', (select l.look from public.room_looks l where l.user_id = s.user_id),
        'cheered', exists (select 1 from public.open_cheers c
                            where c.to_seat = s.seat_id and c.session_at = s.session_at and c.from_seat = v_me.seat_id)
      ) order by s.joined_at, s.seat_id)
      from public.open_seats s where s.room_id = v_me.room_id and public.open_seat_live(s)),
    -- bao nhiêu người đã cổ vũ phiên gần nhất của tôi; không nói là ai
    'cheer_count', (select count(*) from public.open_cheers c where c.to_seat = v_me.seat_id and c.session_at = v_me.session_at));
end;
$$;

revoke all on function public.room_new_pin(), public.open_room_set_pin() from public, anon, authenticated;

commit;
