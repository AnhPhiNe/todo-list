-- Phòng học bạn bè và Cổ vũ (docs/phong-hoc/ke-hoach.md, bước 2).
--
-- * Đã áp 24/12/2026. Chưa có bảng này thì app hiện "Phòng học chưa mở", các phần khác không đổi.
-- * Không ai đọc hay ghi thẳng ba bảng; mọi thứ qua hàm bên dưới, hàm nào cũng kiểm người gọi là thành viên.
-- * Bạn cùng phòng chỉ thấy: tên hiện trong phòng, hạng (nếu không ẩn), đang học hay nghỉ, giờ hết phiên, phút hôm nay và tuần này.
--   Tên việc không bao giờ được gửi lên, nên cũng không có cột nào để chứa.
-- * Mỗi người ở một phòng bạn bè, mỗi phòng tối đa 8 người.
-- * Kênh Realtime riêng "phong:<id>" chỉ mang tín hiệu "có thay đổi", không kèm dữ liệu; app nhận tín hiệu rồi tự gọi study_room_state.
-- * Xóa tài khoản thì rời phòng, chủ phòng chuyển cho người vào sớm nhất.
-- Áp SAU 20261223090000_focus_sessions.sql, rồi chạy supabase/tests/study_rooms.sql (tệp tự hoàn tác).
begin;

create table public.study_rooms (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 32),
  -- mã trong link mời; đổi link là đổi mã
  code text not null unique check (code ~ '^[a-f0-9]{12}$'),
  created_at timestamptz not null default now()
);

create table public.study_room_members (
  -- một người một phòng
  user_id uuid primary key references auth.users (id) on delete cascade,
  room_id uuid not null references public.study_rooms (id) on delete cascade,
  -- mã đưa cho app, để không lộ mã tài khoản của người khác
  member_id uuid not null unique default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 16),
  is_owner boolean not null default false,
  joined_at timestamptz not null default clock_timestamp(),
  state text not null default 'idle' check (state in ('idle', 'study', 'break')),
  -- lúc bắt đầu phiên học gần nhất, giữ nguyên khi đã sang nghỉ để còn đếm cổ vũ của phiên đó
  session_at timestamptz,
  ends_at timestamptz,
  -- phút do máy người dùng gửi, ứng với ngày `day` theo giờ Việt Nam
  day date,
  today_minutes integer not null default 0 check (today_minutes between 0 and 1440),
  week_minutes integer not null default 0 check (week_minutes between 0 and 10080),
  -- hạng 0 đến 7, null là đang ẩn hạng
  rank smallint check (rank between 0 and 7),
  stars smallint check (stars between 1 and 3),
  updated_at timestamptz not null default now()
);
create index study_room_members_room on public.study_room_members (room_id, joined_at);

create table public.study_room_cheers (
  room_id uuid not null references public.study_rooms (id) on delete cascade,
  to_user uuid not null references auth.users (id) on delete cascade,
  from_user uuid not null references auth.users (id) on delete cascade,
  session_at timestamptz not null,
  -- 1 Cố lên!, 2 Học tốt nhé, 3 Giỏi quá!
  phrase smallint not null check (phrase between 1 and 3),
  created_at timestamptz not null default now(),
  -- mỗi người gửi một lần cho mỗi phiên của người nhận
  primary key (to_user, session_at, from_user)
);
create index study_room_cheers_from on public.study_room_cheers (from_user);
create index study_room_cheers_room on public.study_room_cheers (room_id);

alter table public.study_rooms enable row level security;
alter table public.study_room_members enable row level security;
alter table public.study_room_cheers enable row level security;
revoke all on public.study_rooms, public.study_room_members, public.study_room_cheers from public, anon, authenticated;

-- ===== hàm nội bộ =====

-- Người gọi phải đăng nhập bằng tài khoản thật.
create function public.study_room_caller() returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  return v_user;
end;
$$;

-- Báo cho cả phòng là có thay đổi. Realtime trục trặc thì bỏ qua, app vẫn tự hỏi lại định kỳ.
create function public.study_room_ping(p_room uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform realtime.send('{}'::jsonb, 'doi', 'phong:' || p_room::text, true);
exception when others then
  null;
end;
$$;

-- Sau khi có người rời: phòng trống thì xóa, mất chủ phòng thì người vào sớm nhất lên thay.
create function public.study_room_after_leave() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform 1 from public.study_rooms where id = old.room_id for update;
  if not found then
    return null;
  end if;
  if not exists (select 1 from public.study_room_members where room_id = old.room_id) then
    delete from public.study_rooms where id = old.room_id;
    return null;
  end if;
  if old.is_owner then
    update public.study_room_members set is_owner = true
     where user_id = (select user_id from public.study_room_members
                       where room_id = old.room_id order by joined_at, user_id limit 1);
  end if;
  delete from public.study_room_cheers
   where room_id = old.room_id and (to_user = old.user_id or from_user = old.user_id);
  perform public.study_room_ping(old.room_id);
  return null;
end;
$$;
create trigger study_room_after_leave
  after delete on public.study_room_members
  for each row execute function public.study_room_after_leave();

create function public.study_room_new_code() returns text
language sql volatile set search_path = ''
as $$ select left(replace(gen_random_uuid()::text, '-', ''), 12) $$;

-- Tên gọn: bỏ ký tự điều khiển và khoảng trắng thừa, cắt đúng độ dài.
create function public.study_room_clean(p_text text, p_max integer) returns text
language sql immutable set search_path = ''
as $$ select btrim(left(btrim(regexp_replace(coalesce(p_text, ''), '[[:cntrl:][:space:]]+', ' ', 'g')), p_max)) $$;

revoke all on function public.study_room_caller(), public.study_room_ping(uuid), public.study_room_after_leave(),
  public.study_room_new_code(), public.study_room_clean(text, integer) from public, anon, authenticated;

-- ===== hàm app gọi =====

-- Phòng của tôi, hoặc null khi chưa ở phòng nào.
create function public.study_room_state() returns jsonb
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
      'id', r.id, 'name', r.name, 'code', r.code, 'owner', v_me.is_owner, 'now', now(),
      'members', (
        select jsonb_agg(jsonb_build_object(
          'id', m.member_id, 'name', m.name, 'me', m.user_id = v_user, 'owner', m.is_owner,
          'state', m.state, 'ends_at', m.ends_at, 'session_at', m.session_at,
          'today', case when m.day = v_today then m.today_minutes else 0 end,
          'week', case when date_trunc('week', m.day) = date_trunc('week', v_today) then m.week_minutes else 0 end,
          'rank', m.rank, 'stars', m.stars,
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

create function public.study_room_create(p_name text, p_my_name text) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := public.study_room_caller();
  v_name text := public.study_room_clean(p_name, 32);
  v_mine text := public.study_room_clean(p_my_name, 16);
  v_room uuid;
begin
  if v_name = '' or v_mine = '' then
    return 'invalid';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('phong:' || v_user::text, 0));
  if exists (select 1 from public.study_room_members where user_id = v_user) then
    return 'other_room';
  end if;
  insert into public.study_rooms (name, code) values (v_name, public.study_room_new_code()) returning id into v_room;
  insert into public.study_room_members (user_id, room_id, name, is_owner) values (v_user, v_room, v_mine, true);
  return 'ok';
end;
$$;

-- Xem trước phòng từ link mời, đủ để quyết định vào hay không.
create function public.study_room_peek(p_code text) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_user uuid := public.study_room_caller();
  v_room public.study_rooms;
  v_mine uuid;
begin
  select * into v_room from public.study_rooms where code = p_code;
  if not found then
    return jsonb_build_object('status', 'broken');
  end if;
  select room_id into v_mine from public.study_room_members where user_id = v_user;
  return (
    select jsonb_build_object(
      'status', case when v_mine = v_room.id then 'member' when count(*) >= 8 then 'full' else 'ok' end,
      'name', v_room.name,
      'inviter', max(m.name) filter (where m.is_owner),
      'count', count(*),
      'studying', count(*) filter (where m.state = 'study' and (m.ends_at > now() or m.ends_at is null and m.session_at > now() - interval '6 hours')),
      'my_room', (select name from public.study_rooms where id = v_mine and id <> v_room.id))
    from public.study_room_members m where m.room_id = v_room.id);
end;
$$;

-- p_switch: người dùng đã đồng ý rời phòng đang ở. Phòng mới đầy hoặc link hỏng thì vẫn ở yên phòng cũ.
create function public.study_room_join(p_code text, p_my_name text, p_switch boolean default false) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := public.study_room_caller();
  v_mine text := public.study_room_clean(p_my_name, 16);
  v_room uuid;
  v_old uuid;
begin
  if v_mine = '' then
    return 'invalid';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('phong:' || v_user::text, 0));
  select room_id into v_old from public.study_room_members where user_id = v_user;
  -- khóa phòng: hai người giành chỗ cuối thì người sau thấy đã đủ 8
  select id into v_room from public.study_rooms where code = p_code for update;
  if not found then
    return 'broken';
  end if;
  if v_old = v_room then
    return 'ok';
  end if;
  if (select count(*) from public.study_room_members where room_id = v_room) >= 8 then
    return 'full';
  end if;
  if v_old is not null then
    if not p_switch then
      return 'other_room';
    end if;
    delete from public.study_room_members where user_id = v_user;
  end if;
  insert into public.study_room_members (user_id, room_id, name) values (v_user, v_room, v_mine);
  perform public.study_room_ping(v_room);
  return 'ok';
end;
$$;

create function public.study_room_leave() returns text
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.study_room_members where user_id = public.study_room_caller();
  return 'ok';
end;
$$;

-- Trạng thái của tôi: gọi khi bắt đầu, tạm dừng, nghỉ, dừng, và khi số phút đổi.
create function public.study_room_status(
  p_state text,
  p_session_at timestamptz,
  p_ends_at timestamptz,
  p_today integer,
  p_week integer,
  p_rank integer,
  p_stars integer
) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := public.study_room_caller();
  v_room uuid;
begin
  if p_state is null or p_state not in ('idle', 'study', 'break')
     or (p_state = 'study' and (p_session_at is null or p_session_at > now() + interval '5 minutes' or p_session_at < now() - interval '24 hours'))
     or p_ends_at > now() + interval '6 hours'
     or (p_rank is not null and (p_rank not between 0 and 7 or p_stars is null or p_stars not between 1 and 3)) then
    return 'invalid';
  end if;
  update public.study_room_members set
    state = p_state,
    session_at = case when p_state = 'study' then p_session_at else session_at end,
    ends_at = case when p_state = 'idle' then null else p_ends_at end,
    day = (now() at time zone 'Asia/Ho_Chi_Minh')::date,
    today_minutes = least(1440, greatest(0, coalesce(p_today, 0))),
    week_minutes = least(10080, greatest(0, coalesce(p_week, 0))),
    rank = p_rank,
    stars = case when p_rank is null then null else p_stars end,
    updated_at = now()
   where user_id = v_user
   returning room_id into v_room;
  if not found then
    return 'no_room';
  end if;
  -- cổ vũ của các phiên cũ không còn dùng tới
  delete from public.study_room_cheers c using public.study_room_members m
   where c.to_user = v_user and m.user_id = v_user and c.session_at <> m.session_at;
  perform public.study_room_ping(v_room);
  return 'ok';
end;
$$;

-- Chủ phòng: đổi link (link cũ hết dùng) và mời ra. Mời ra thì đổi link luôn để người đó không vào lại bằng link cũ.
create function public.study_room_new_link() returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := public.study_room_caller();
  v_room uuid;
begin
  update public.study_rooms r set code = public.study_room_new_code()
    from public.study_room_members m
   where m.user_id = v_user and m.is_owner and r.id = m.room_id
   returning r.id into v_room;
  if not found then
    return 'not_owner';
  end if;
  perform public.study_room_ping(v_room);
  return 'ok';
end;
$$;

create function public.study_room_kick(p_member uuid) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := public.study_room_caller();
  v_room uuid;
begin
  select room_id into v_room from public.study_room_members where user_id = v_user and is_owner;
  if not found then
    return 'not_owner';
  end if;
  delete from public.study_room_members where member_id = p_member and room_id = v_room and user_id <> v_user;
  if not found then
    return 'gone';
  end if;
  update public.study_rooms set code = public.study_room_new_code() where id = v_room;
  return 'ok';
end;
$$;

-- Cổ vũ: chỉ nhận mã câu, chỉ người cùng phòng, chỉ khi người kia đang học, một lần mỗi phiên.
create function public.study_room_cheer(p_member uuid, p_phrase integer) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := public.study_room_caller();
  v_to public.study_room_members;
begin
  if p_phrase is null or p_phrase not between 1 and 3 then
    return 'invalid';
  end if;
  select t.* into v_to from public.study_room_members t
    join public.study_room_members me on me.user_id = v_user and me.room_id = t.room_id
   where t.member_id = p_member and t.user_id <> v_user;
  if not found then
    return 'gone';
  end if;
  if v_to.state <> 'study' or v_to.session_at is null or v_to.ends_at < now() then
    return 'not_studying';
  end if;
  insert into public.study_room_cheers (room_id, to_user, from_user, session_at, phrase)
  values (v_to.room_id, v_to.user_id, v_user, v_to.session_at, p_phrase)
  on conflict do nothing;
  if found then
    perform public.study_room_ping(v_to.room_id);
  end if;
  return 'ok';
end;
$$;

-- Realtime hỏi hàm này trước khi cho nghe kênh của phòng.
create function public.study_room_can_listen(p_topic text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.study_room_members
                  where user_id = auth.uid() and p_topic = 'phong:' || room_id::text)
$$;

revoke all on function public.study_room_state(), public.study_room_create(text, text), public.study_room_peek(text),
  public.study_room_join(text, text, boolean), public.study_room_leave(),
  public.study_room_status(text, timestamptz, timestamptz, integer, integer, integer, integer),
  public.study_room_new_link(), public.study_room_kick(uuid), public.study_room_cheer(uuid, integer),
  public.study_room_can_listen(text) from public, anon;
grant execute on function public.study_room_state(), public.study_room_create(text, text), public.study_room_peek(text),
  public.study_room_join(text, text, boolean), public.study_room_leave(),
  public.study_room_status(text, timestamptz, timestamptz, integer, integer, integer, integer),
  public.study_room_new_link(), public.study_room_kick(uuid), public.study_room_cheer(uuid, integer),
  public.study_room_can_listen(text) to authenticated;

-- Chỉ nghe, không ai gửi được vào kênh từ app.
create policy study_room_listen on realtime.messages
  for select to authenticated
  using (realtime.messages.extension = 'broadcast' and (select public.study_room_can_listen((select realtime.topic()))));

commit;
