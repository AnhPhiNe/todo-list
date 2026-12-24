-- Phòng học: nhân vật và đồ đang mặc, rủ cả phòng học chung một đồng hồ, giờ hẹn của phòng (24/12/2026).
--
-- * Đã áp lên máy chủ thật 25/12/2026. Chưa có các hàm này thì app vẫn chạy: nhân vật chỉ nhớ trên máy, nút Rủ cả phòng và Hẹn giờ học không hiện.
-- * Đồ là tám từ cách nhau dấu phẩy (con vật, lông, mũ, màu mũ và khăn, kính, cổ, áo, màu áo). App chỉ nhận từ nó biết,
--   từ lạ thì dùng đồ mặc định, và không bao giờ hiện các từ này thành chữ.
-- * Rủ và hẹn chỉ có ở phòng bạn bè. Phòng mở chỉ thêm đồ đang mặc.
-- Áp SAU 20261224230000_truoc_public.sql, rồi chạy supabase/tests/study_room_looks.sql (tệp tự hoàn tác). Chỉ thêm, app cũ vẫn chạy được.
begin;

create table public.room_looks (
  user_id uuid primary key references auth.users (id) on delete cascade,
  look text not null check (look ~ '^[a-z]{2,6}(,[a-z]{2,6}){7}$')
);

create table public.study_room_calls (
  -- mỗi phòng một lời rủ, lời sau thay lời trước
  room_id uuid primary key references public.study_rooms (id) on delete cascade,
  id uuid not null default gen_random_uuid(),
  from_user uuid not null references auth.users (id) on delete cascade,
  minutes smallint not null check (minutes in (25, 50, 90)),
  created_at timestamptz not null default now(),
  -- lúc cả nhóm cùng bắt đầu; null là đã thôi
  starts_at timestamptz,
  joined uuid[] not null default '{}'
);
create index study_room_calls_from on public.study_room_calls (from_user);

alter table public.room_looks enable row level security;
alter table public.study_room_calls enable row level security;
revoke all on public.room_looks, public.study_room_calls from public, anon, authenticated;

-- Giờ hẹn theo giờ Việt Nam; ngày 0 là chủ nhật.
alter table public.study_rooms
  add column plan_time text check (plan_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  add column plan_days smallint[],
  add column plan_minutes smallint check (plan_minutes in (25, 50, 90)),
  add constraint study_rooms_plan check (
    (plan_time is null and plan_days is null and plan_minutes is null)
    or (plan_time is not null and plan_minutes is not null and cardinality(plan_days) between 1 and 7
        and plan_days <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]));

create function public.set_room_look(p_look text) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := public.study_room_caller();
  v_room uuid;
begin
  if p_look is null or p_look !~ '^[a-z]{2,6}(,[a-z]{2,6}){7}$' then
    return 'invalid';
  end if;
  insert into public.room_looks as l (user_id, look) values (v_user, p_look)
  on conflict (user_id) do update set look = excluded.look where l.look <> excluded.look;
  if not found then
    return 'ok';
  end if;
  select room_id into v_room from public.study_room_members where user_id = v_user;
  if found then
    perform public.study_room_ping(v_room);
  end if;
  select room_id into v_room from public.open_seats where user_id = v_user;
  if found then
    perform public.open_room_ping(v_room);
  end if;
  return 'ok';
end;
$$;

-- Rủ cả phòng: 12 giây sau thì cả nhóm cùng bắt đầu.
create function public.study_room_call(p_minutes integer) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := public.study_room_caller();
  v_room uuid;
  v_old public.study_room_calls;
begin
  if p_minutes is null or p_minutes not in (25, 50, 90) then
    return 'invalid';
  end if;
  select room_id into v_room from public.study_room_members where user_id = v_user;
  if not found then
    return 'no_room';
  end if;
  -- hai người cùng rủ một lúc thì người sau thấy lời của người trước
  perform 1 from public.study_rooms where id = v_room for update;
  select * into v_old from public.study_room_calls where room_id = v_room;
  if v_old.starts_at > now() then
    return 'busy';
  end if;
  if v_old.from_user = v_user and v_old.created_at > now() - interval '15 seconds' then
    return 'wait';
  end if;
  insert into public.study_room_calls as c (room_id, from_user, minutes, starts_at)
  values (v_room, v_user, p_minutes, now() + interval '12 seconds')
  on conflict (room_id) do update set
    id = gen_random_uuid(), from_user = excluded.from_user, minutes = excluded.minutes,
    created_at = now(), starts_at = excluded.starts_at, joined = '{}';
  perform public.study_room_ping(v_room);
  return 'ok';
end;
$$;

-- Vào cùng: được tới 2 phút sau khi nhóm bắt đầu.
create function public.study_room_call_join(p_call uuid) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := public.study_room_caller();
  v_room uuid;
begin
  update public.study_room_calls c set joined = array_append(c.joined, v_user)
    from public.study_room_members m
   where m.user_id = v_user and c.room_id = m.room_id and c.id = p_call and c.from_user <> v_user
     and c.starts_at > now() - interval '2 minutes' and v_user <> all (c.joined)
   returning c.room_id into v_room;
  if found then
    perform public.study_room_ping(v_room);
    return 'ok';
  end if;
  if exists (select 1 from public.study_room_calls c join public.study_room_members m on m.user_id = v_user and m.room_id = c.room_id
              where c.id = p_call and v_user = any (c.joined)) then
    return 'ok';
  end if;
  return 'gone';
end;
$$;

-- Người rủ bấm Bắt đầu luôn, hoặc Thôi.
create function public.study_room_call_end(p_call uuid, p_go boolean) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_room uuid;
begin
  update public.study_room_calls c set starts_at = case when p_go then now() end
   where c.id = p_call and c.from_user = public.study_room_caller() and c.starts_at > now()
   returning c.room_id into v_room;
  if not found then
    return 'gone';
  end if;
  perform public.study_room_ping(v_room);
  return 'ok';
end;
$$;

-- Hẹn giờ học của phòng: ai trong phòng cũng đặt, đổi hoặc bỏ được. p_time null là bỏ hẹn.
create function public.study_room_plan(p_time text, p_days integer[], p_minutes integer) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := public.study_room_caller();
  v_room uuid;
  v_days smallint[];
begin
  if p_time is not null then
    select array_agg(distinct d::smallint order by d::smallint) into v_days from unnest(p_days) d where d between 0 and 6;
    if p_time !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or v_days is null or p_minutes is null or p_minutes not in (25, 50, 90) then
      return 'invalid';
    end if;
  end if;
  update public.study_rooms r set
    plan_time = p_time, plan_days = v_days, plan_minutes = case when p_time is null then null else p_minutes end
    from public.study_room_members m
   where m.user_id = v_user and r.id = m.room_id
   returning r.id into v_room;
  if not found then
    return 'no_room';
  end if;
  perform public.study_room_ping(v_room);
  return 'ok';
end;
$$;

-- như cũ, thêm đồ đang mặc (look), giờ hẹn (plan) và lời rủ (call)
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
      'plan', case when r.plan_time is not null then jsonb_build_object('time', r.plan_time, 'days', to_jsonb(r.plan_days), 'minutes', r.plan_minutes) end,
      'call', (
        select jsonb_build_object(
          'id', c.id, 'by', f.member_id, 'minutes', c.minutes, 'starts_at', c.starts_at,
          'joined', coalesce((select jsonb_agg(j.member_id) from public.study_room_members j
                               where j.room_id = r.id and j.user_id = any (c.joined)), '[]'::jsonb))
          from public.study_room_calls c
          join public.study_room_members f on f.user_id = c.from_user and f.room_id = r.id
         where c.room_id = r.id and c.starts_at > now() - interval '2 minutes'),
      'members', (
        select jsonb_agg(jsonb_build_object(
          'id', m.member_id, 'name', m.name, 'me', m.user_id = v_user, 'owner', m.is_owner,
          'state', m.state, 'ends_at', m.ends_at, 'session_at', m.session_at,
          'today', case when m.day = v_today then m.today_minutes else 0 end,
          'week', case when date_trunc('week', m.day) = date_trunc('week', v_today) then m.week_minutes else 0 end,
          'rank', m.rank, 'stars', m.stars,
          'photo', public.study_room_photo(m.user_id),
          'look', (select l.look from public.room_looks l where l.user_id = m.user_id),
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

-- như cũ, thêm đồ đang mặc (look)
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
        'look', (select l.look from public.room_looks l where l.user_id = s.user_id),
        'cheered', exists (select 1 from public.open_cheers c
                            where c.to_seat = s.seat_id and c.session_at = s.session_at and c.from_seat = v_me.seat_id)
      ) order by s.joined_at, s.seat_id)
      from public.open_seats s where s.room_id = v_me.room_id and public.open_seat_live(s)),
    -- bao nhiêu người đã cổ vũ phiên gần nhất của tôi; không nói là ai
    'cheer_count', (select count(*) from public.open_cheers c where c.to_seat = v_me.seat_id and c.session_at = v_me.session_at));
end;
$$;

revoke all on function public.set_room_look(text), public.study_room_call(integer), public.study_room_call_join(uuid),
  public.study_room_call_end(uuid, boolean), public.study_room_plan(text, integer[], integer) from public, anon;
grant execute on function public.set_room_look(text), public.study_room_call(integer), public.study_room_call_join(uuid),
  public.study_room_call_end(uuid, boolean), public.study_room_plan(text, integer[], integer) to authenticated;

commit;
