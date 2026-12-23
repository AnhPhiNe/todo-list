-- Phòng mở, nút "Vào học ngay" (docs/phong-hoc/ke-hoach.md, bước 4).
--
-- * Đã áp 24/12/2026. Chưa có các hàm này thì app không hiện nút Vào học ngay, phòng bạn bè vẫn dùng bình thường.
--   Nên áp khi thường có từ 3 người học cùng khung giờ.
-- * Máy chủ tự xếp chỗ: phòng đang có nhiều người học nhất mà còn chỗ, hết chỗ thì mở phòng mới. Không có danh sách phòng.
-- * Người khác chỉ thấy: tên do máy chủ đặt, hạng (nếu không ẩn), đang học hay nghỉ và giờ hết phiên.
--   Tên thật, mã tài khoản, số phút hôm nay, tuần này và tên việc không có cột nào ở đây.
-- * Tên đổi mỗi lần vào, để không ai lần theo được một người qua nhiều ngày.
-- * Ghế tự trống: đóng app quá 3 phút là mất chỗ, trừ khi phiên hoặc giờ nghỉ đang chạy chưa hết.
-- * Ngồi phòng mở không đụng tới phòng bạn bè.
-- Áp SAU 20261223150000_study_rooms.sql, rồi chạy supabase/tests/open_rooms.sql (tệp tự hoàn tác).
begin;

create table public.open_rooms (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now()
);

create table public.open_seats (
  user_id uuid primary key references auth.users (id) on delete cascade,
  room_id uuid not null references public.open_rooms (id) on delete cascade,
  -- mã đưa cho app, đổi mỗi lần vào
  seat_id uuid not null unique default gen_random_uuid(),
  name text not null,
  joined_at timestamptz not null default clock_timestamp(),
  -- lần cuối app của người này còn hỏi máy chủ
  seen_at timestamptz not null default now(),
  state text not null default 'idle' check (state in ('idle', 'study', 'break')),
  session_at timestamptz,
  ends_at timestamptz,
  rank smallint check (rank between 0 and 7),
  stars smallint check (stars between 1 and 3),
  unique (room_id, name)
);

create table public.open_cheers (
  to_seat uuid not null references public.open_seats (seat_id) on delete cascade,
  from_seat uuid not null,
  session_at timestamptz not null,
  -- 1 Cố lên!, 2 Học tốt nhé, 3 Giỏi quá!
  phrase smallint not null check (phrase between 1 and 3),
  primary key (to_seat, session_at, from_seat)
);

alter table public.open_rooms enable row level security;
alter table public.open_seats enable row level security;
alter table public.open_cheers enable row level security;
revoke all on public.open_rooms, public.open_seats, public.open_cheers from public, anon, authenticated;

-- ===== hàm nội bộ =====

create function public.open_seat_live(s public.open_seats) returns boolean
language sql stable set search_path = ''
as $$ select s.seen_at > now() - interval '3 minutes' or (s.state <> 'idle' and coalesce(s.ends_at > now(), false)) $$;

create function public.open_seat_studying(s public.open_seats) returns boolean
language sql stable set search_path = ''
as $$ select s.state = 'study' and coalesce(s.ends_at > now(), s.session_at > now() - interval '6 hours') and public.open_seat_live(s) $$;

-- Báo cho cả phòng là có thay đổi, không kèm dữ liệu.
create function public.open_room_ping(p_room uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform realtime.send('{}'::jsonb, 'doi', 'phong:mo:' || p_room::text, true);
exception when others then
  null;
end;
$$;

revoke all on function public.open_seat_live(public.open_seats), public.open_seat_studying(public.open_seats),
  public.open_room_ping(uuid) from public, anon, authenticated;

-- ===== hàm app gọi =====

-- Bao nhiêu người khác đang học ở các phòng mở. Có hàm này nghĩa là phòng mở đã bật.
create function public.open_room_count() returns integer
language sql stable security definer set search_path = ''
as $$
  select count(*)::integer from public.open_seats s
   where s.user_id <> public.study_room_caller() and public.open_seat_studying(s)
$$;

-- Ngồi vào một phòng. Đang có chỗ thì giữ nguyên chỗ đó.
create function public.open_room_join() returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := public.study_room_caller();
  v_room uuid;
  v_name text;
begin
  -- xếp chỗ lần lượt từng người: không phòng nào quá 8, không ai trùng tên
  perform pg_advisory_xact_lock(hashtextextended('phong-mo', 0));
  update public.open_seats s set seen_at = now() where s.user_id = v_user and public.open_seat_live(s);
  if found then
    return 'ok';
  end if;
  delete from public.open_seats s where not public.open_seat_live(s);
  delete from public.open_rooms r where not exists (select 1 from public.open_seats s where s.room_id = r.id);

  select s.room_id into v_room from public.open_seats s
   group by s.room_id having count(*) < 8
   order by count(*) filter (where public.open_seat_studying(s)) desc, count(*) desc, min(s.joined_at)
   limit 1;
  if v_room is null then
    insert into public.open_rooms default values returning id into v_room;
  end if;
  select t.ten into v_name
    from (select a || ' ' || b as ten
            from unnest(array['Thuyền', 'Sao', 'Mây', 'Gió', 'Đèn', 'Trăng', 'Lá', 'Sóng', 'Nắng', 'Mưa']) a,
                 unnest(array['Xanh', 'Sớm', 'Hồng', 'Nhỏ', 'Khuya', 'Êm', 'Trôi', 'Bạc', 'Xa', 'Mai']) b) t
   where not exists (select 1 from public.open_seats s where s.room_id = v_room and s.name = t.ten)
   order by random() limit 1;
  insert into public.open_seats (user_id, room_id, name) values (v_user, v_room, v_name);
  perform public.open_room_ping(v_room);
  return 'ok';
end;
$$;

-- Phòng tôi đang ngồi, hoặc null khi không còn chỗ. Hỏi cũng là báo app còn mở.
create function public.open_room_state() returns jsonb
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
        'cheered', exists (select 1 from public.open_cheers c
                            where c.to_seat = s.seat_id and c.session_at = s.session_at and c.from_seat = v_me.seat_id)
      ) order by s.joined_at, s.seat_id)
      from public.open_seats s where s.room_id = v_me.room_id and public.open_seat_live(s)),
    -- bao nhiêu người đã cổ vũ phiên gần nhất của tôi; không nói là ai
    'cheer_count', (select count(*) from public.open_cheers c where c.to_seat = v_me.seat_id and c.session_at = v_me.session_at));
end;
$$;

create function public.open_room_status(
  p_state text,
  p_session_at timestamptz,
  p_ends_at timestamptz,
  p_rank integer,
  p_stars integer
) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := public.study_room_caller();
  v_me public.open_seats;
begin
  if p_state is null or p_state not in ('idle', 'study', 'break')
     or (p_state = 'study' and (p_session_at is null or p_session_at > now() + interval '5 minutes' or p_session_at < now() - interval '24 hours'))
     or p_ends_at > now() + interval '6 hours'
     or (p_rank is not null and (p_rank not between 0 and 7 or p_stars is null or p_stars not between 1 and 3)) then
    return 'invalid';
  end if;
  update public.open_seats s set
    state = p_state,
    session_at = case when p_state = 'study' then p_session_at else s.session_at end,
    ends_at = case when p_state = 'idle' then null else p_ends_at end,
    rank = p_rank,
    stars = case when p_rank is null then null else p_stars end,
    seen_at = now()
   where s.user_id = v_user and public.open_seat_live(s)
   returning s.* into v_me;
  if not found then
    return 'no_room';
  end if;
  delete from public.open_cheers where to_seat = v_me.seat_id and session_at <> v_me.session_at;
  perform public.open_room_ping(v_me.room_id);
  return 'ok';
end;
$$;

create function public.open_room_leave() returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_room uuid;
begin
  delete from public.open_seats where user_id = public.study_room_caller() returning room_id into v_room;
  if found then
    perform public.open_room_ping(v_room);
  end if;
  return 'ok';
end;
$$;

-- Cổ vũ: chỉ nhận mã câu, chỉ người cùng phòng, chỉ khi người kia đang học, một lần mỗi phiên.
create function public.open_room_cheer(p_member uuid, p_phrase integer) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := public.study_room_caller();
  v_me public.open_seats;
  v_to public.open_seats;
begin
  if p_phrase is null or p_phrase not between 1 and 3 then
    return 'invalid';
  end if;
  select * into v_me from public.open_seats where user_id = v_user;
  select * into v_to from public.open_seats where seat_id = p_member and room_id = v_me.room_id and user_id <> v_user;
  if not found then
    return 'gone';
  end if;
  if not public.open_seat_studying(v_to) then
    return 'not_studying';
  end if;
  insert into public.open_cheers (to_seat, from_seat, session_at, phrase)
  values (v_to.seat_id, v_me.seat_id, v_to.session_at, p_phrase)
  on conflict do nothing;
  if found then
    perform public.open_room_ping(v_to.room_id);
  end if;
  return 'ok';
end;
$$;

create function public.open_room_can_listen(p_topic text) returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.open_seats
                  where user_id = auth.uid() and p_topic = 'phong:mo:' || room_id::text)
$$;

revoke all on function public.open_room_count(), public.open_room_join(), public.open_room_state(),
  public.open_room_status(text, timestamptz, timestamptz, integer, integer), public.open_room_leave(),
  public.open_room_cheer(uuid, integer), public.open_room_can_listen(text) from public, anon;
grant execute on function public.open_room_count(), public.open_room_join(), public.open_room_state(),
  public.open_room_status(text, timestamptz, timestamptz, integer, integer), public.open_room_leave(),
  public.open_room_cheer(uuid, integer), public.open_room_can_listen(text) to authenticated;

-- Chỉ nghe, không ai gửi được vào kênh từ app.
create policy open_room_listen on realtime.messages
  for select to authenticated
  using (realtime.messages.extension = 'broadcast' and (select public.open_room_can_listen((select realtime.topic()))));

commit;
