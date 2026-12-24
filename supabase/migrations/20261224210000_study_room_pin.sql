-- Phòng học: mã phòng 6 số để gõ tay; ảnh Google ở phòng bạn bè, phòng mở và bảng xếp hạng (24/12/2026).
-- Áp SAU 20261224151000_study_room_quiet_status.sql, 20261223180000_leaderboard.sql và 20261223210000_open_rooms.sql. Chỉ thêm, app cũ vẫn chạy được.
begin;

alter table public.study_rooms add column pin text unique check (pin ~ '^[0-9]{6}$');

-- mã phòng đổi cùng lúc với link (tạo phòng, đổi link, mời ai đó ra)
create function public.study_room_set_pin() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.code is not distinct from old.code and new.pin is not null then
    return new;
  end if;
  loop
    new.pin := lpad(((('x' || left(md5(gen_random_uuid()::text), 8))::bit(32)::bigint) % 1000000)::text, 6, '0');
    exit when not exists (select 1 from public.study_rooms where pin = new.pin);
  end loop;
  return new;
end;
$$;
create trigger study_room_set_pin
  before insert or update on public.study_rooms
  for each row execute function public.study_room_set_pin();

-- phòng đang có cũng được cấp mã, từng phòng một để không trùng nhau
do $$
declare r uuid;
begin
  for r in select id from public.study_rooms loop
    update public.study_rooms set name = name where id = r;
  end loop;
end;
$$;
alter table public.study_rooms alter column pin set not null;

-- Mã ngắn thì đoán được, nên mỗi tài khoản chỉ được nhập sai 10 lần trong 10 phút.
create table public.study_room_pin_tries (
  user_id uuid primary key references auth.users (id) on delete cascade,
  since timestamptz not null default now(),
  wrong integer not null default 0
);
alter table public.study_room_pin_tries enable row level security;
revoke all on public.study_room_pin_tries from public, anon, authenticated;

-- Đổi mã 6 số thành mã trong link; app đi tiếp bằng link như cũ.
create function public.study_room_by_pin(p_pin text) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := public.study_room_caller();
  v_wrong integer;
  v_code text;
begin
  insert into public.study_room_pin_tries as t (user_id) values (v_user)
  on conflict (user_id) do update set
    since = case when t.since < now() - interval '10 minutes' then now() else t.since end,
    wrong = case when t.since < now() - interval '10 minutes' then 0 else t.wrong end
  returning wrong into v_wrong;
  if v_wrong >= 10 then
    return jsonb_build_object('status', 'wait');
  end if;
  select code into v_code from public.study_rooms where pin = p_pin;
  if not found then
    update public.study_room_pin_tries set wrong = wrong + 1 where user_id = v_user;
    return jsonb_build_object('status', 'broken');
  end if;
  return jsonb_build_object('status', 'ok', 'code', v_code);
end;
$$;

-- Ai không muốn hiện ảnh thì có tên ở đây; mặc định là hiện.
create table public.photo_hidden (
  user_id uuid primary key references auth.users (id) on delete cascade
);
alter table public.photo_hidden enable row level security;
revoke all on public.photo_hidden from public, anon, authenticated;

create function public.photo_shown() returns boolean
language sql stable security definer set search_path = ''
as $$ select not exists (select 1 from public.photo_hidden where user_id = public.study_room_caller()) $$;

create function public.set_photo_shown(p_shown boolean) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := public.study_room_caller();
  v_room uuid;
begin
  if p_shown is null then
    return 'invalid';
  end if;
  if p_shown then
    delete from public.photo_hidden where user_id = v_user;
  else
    insert into public.photo_hidden (user_id) values (v_user) on conflict do nothing;
  end if;
  select room_id into v_room from public.study_room_members where user_id = v_user;
  if found then
    perform public.study_room_ping(v_room);
  end if;
  return 'ok';
end;
$$;

-- Ảnh lấy từ thông tin Google trả về lúc đăng nhập, không lấy từ phần người dùng tự sửa được.
create function public.study_room_photo(p_user uuid) returns text
language sql stable security definer set search_path = ''
as $$
  select u.url from (
    select coalesce(i.identity_data ->> 'avatar_url', i.identity_data ->> 'picture') as url
      from auth.identities i where i.user_id = p_user and i.provider = 'google' limit 1) u
   where not exists (select 1 from public.photo_hidden h where h.user_id = p_user)
     and u.url like 'https://lh3.googleusercontent.com/%' and char_length(u.url) <= 500
$$;

-- như cũ, thêm mã phòng (pin) và ảnh (photo)
create or replace function public.study_room_state() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_user uuid := public.study_room_caller();
  v_me public.study_room_members;
  v_today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
begin
  select * into v_me from public.study_room_members where user_id = v_user;
  if not found then
    return null;
  end if;
  return (
    select jsonb_build_object(
      'id', r.id, 'name', r.name, 'code', r.code, 'pin', r.pin, 'owner', v_me.is_owner, 'now', now(),
      'members', (
        select jsonb_agg(jsonb_build_object(
          'id', m.member_id, 'name', m.name, 'me', m.user_id = v_user, 'owner', m.is_owner,
          'state', m.state, 'ends_at', m.ends_at, 'session_at', m.session_at,
          'today', case when m.day = v_today then m.today_minutes else 0 end,
          'week', case when date_trunc('week', m.day) = date_trunc('week', v_today) then m.week_minutes else 0 end,
          'rank', m.rank, 'stars', m.stars,
          'photo', public.study_room_photo(m.user_id),
          'cheered', exists (select 1 from public.study_room_cheers c
                              where c.to_user = m.user_id and c.session_at = m.session_at and c.from_user = v_user)
        ) order by m.joined_at, m.user_id)
        from public.study_room_members m where m.room_id = r.id),
      -- ai đã cổ vũ phiên gần nhất của tôi
      'cheers', coalesce((
        select jsonb_agg(f.name order by c.created_at, f.user_id)
          from public.study_room_cheers c
          join public.study_room_members f on f.user_id = c.from_user and f.room_id = r.id
         where c.to_user = v_user and c.session_at = v_me.session_at), '[]'::jsonb)
    ) from public.study_rooms r where r.id = v_me.room_id);
end;
$$;

-- như cũ, thêm ảnh (photo)
create or replace function public.open_room_state() returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_me public.open_seats;
begin
  update public.open_seats s set seen_at = now()
   where s.user_id = public.study_room_caller() and public.open_seat_live(s)
   returning s.* into v_me;
  if not found then
    return null;
  end if;
  return jsonb_build_object(
    'id', v_me.room_id, 'now', now(),
    'members', (
      select jsonb_agg(jsonb_build_object(
        'id', s.seat_id, 'name', s.name, 'me', s.user_id = v_me.user_id,
        'state', s.state, 'ends_at', s.ends_at, 'session_at', s.session_at, 'rank', s.rank, 'stars', s.stars,
        'photo', public.study_room_photo(s.user_id),
        'cheered', exists (select 1 from public.open_cheers c
                            where c.to_seat = s.seat_id and c.session_at = s.session_at and c.from_seat = v_me.seat_id)
      ) order by s.joined_at, s.seat_id)
      from public.open_seats s where s.room_id = v_me.room_id and public.open_seat_live(s)),
    -- bao nhiêu người đã cổ vũ phiên gần nhất của tôi; không nói là ai
    'cheer_count', (select count(*) from public.open_cheers c where c.to_seat = v_me.seat_id and c.session_at = v_me.session_at));
end;
$$;

-- như cũ, thêm ảnh (photo)
create or replace function public.leaderboard_state(p_board text) returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_user uuid := public.study_room_caller();
  v_today date := public.leaderboard_today();
  v_total bigint;
  v_pos bigint;
  v_rows jsonb;
  v_mark public.leaderboard_marks;
  v_up integer := 0;
begin
  if p_board is null or p_board not in ('focus', 'steady') then
    raise exception 'invalid board' using errcode = '22023';
  end if;
  with s as materialized (select * from public.leaderboard_scores(p_board)),
  dem as (select count(*) as total, max(s.pos) filter (where s.user_id = v_user) as toi from s)
  select dem.total, dem.toi,
         coalesce((
           select jsonb_agg(jsonb_build_object(
             'id', m.member_id, 'n', s.pos, 'name', m.name, 'rank', m.rank, 'score', s.score, 'minutes', s.minutes, 'me', s.user_id = v_user,
             'photo', public.study_room_photo(s.user_id),
             'reported', exists (select 1 from public.leaderboard_reports r where r.target = s.user_id and r.name = m.name and r.reporter = v_user)
           ) order by s.pos)
             from s join public.leaderboard_members m on m.user_id = s.user_id
            where s.pos <= 10 or dem.total < 20 or abs(s.pos - dem.toi) <= 2), '[]'::jsonb)
    into v_total, v_pos, v_rows from dem;

  if v_pos is not null then
    insert into public.leaderboard_marks as k (user_id, board, day, pos) values (v_user, p_board, v_today, v_pos)
    on conflict (user_id, board) do update set
      prev_day = case when k.day < v_today then k.day else k.prev_day end,
      prev_pos = case when k.day < v_today then k.pos else k.prev_pos end,
      day = v_today, pos = excluded.pos
    returning * into v_mark;
    -- bảng tuần thì không so với thứ hạng của tuần trước
    if v_mark.prev_pos > v_pos and (p_board = 'steady' or v_mark.prev_day >= date_trunc('week', v_today)::date) then
      v_up := v_mark.prev_pos - v_pos;
    end if;
  end if;
  return jsonb_build_object('total', v_total, 'rows', v_rows, 'up', v_up, 'today', v_today, 'me', public.leaderboard_me());
end;
$$;

revoke all on function public.photo_shown(), public.set_photo_shown(boolean), public.study_room_set_pin(), public.study_room_photo(uuid), public.study_room_by_pin(text) from public, anon, authenticated;
grant execute on function public.study_room_by_pin(text), public.photo_shown(), public.set_photo_shown(boolean) to authenticated;

commit;
