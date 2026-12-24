-- Phòng ai cũng vào được: người dùng tự mở phòng theo chủ đề, người khác chọn từ danh sách (25/12/2026).
--
-- * Đã áp lên máy chủ thật 25/12/2026. Chưa có các hàm này thì app chỉ hiện phòng chung và phòng bạn bè.
-- * Dùng lại phòng mở (open_rooms, open_seats): phòng có chủ đề (topic) là phòng do người dùng mở, không có là phòng chung.
-- * Tên phòng chỉ là một trong sáu chủ đề có sẵn, tên người do máy chủ đặt, không chat, không ảnh: không có chỗ nào để viết bậy.
-- * Phòng mở (cả phòng chung) thôi trả ảnh Google. Người lạ chỉ thấy biệt danh, nhân vật, hạng và giờ học.
-- * Danh sách chỉ có phòng đang có người khác học, nên không bao giờ hiện phòng trống.
-- * Chủ phòng ra ngoài thì phòng vẫn chạy tới khi hết người; quay lại thì vẫn là chủ. Mỗi người làm chủ một phòng.
-- * Phòng bạn bè không đổi thành phòng này được, vì bạn trong đó đang hiện tên và ảnh thật.
-- Áp SAU 20261224233000_study_room_looks.sql, rồi chạy supabase/tests/public_rooms.sql (tệp tự hoàn tác). App cũ vẫn chạy được.
begin;

alter table public.open_rooms
  -- 1 Ôn thi, 2 Ngoại ngữ, 3 Lập trình, 4 Làm bài tập, 5 Đọc sách, 6 Làm việc
  add column topic smallint check (topic between 1 and 6),
  add column host uuid references auth.users (id) on delete set null,
  add constraint open_rooms_host check (host is null or topic is not null);
create unique index open_rooms_one_host on public.open_rooms (host);

-- Người bị chủ phòng mời ra thì không vào lại phòng đó được.
create table public.open_bans (
  room_id uuid not null references public.open_rooms (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  primary key (room_id, user_id)
);
create index open_bans_user on public.open_bans (user_id);
alter table public.open_bans enable row level security;
revoke all on public.open_bans from public, anon, authenticated;

-- ===== hàm nội bộ =====

-- Phòng chung sẽ xếp người mới vào: đông người học nhất mà còn chỗ.
create function public.open_room_common() returns uuid
language sql stable set search_path = ''
as $$
  select s.room_id from public.open_seats s join public.open_rooms r on r.id = s.room_id and r.topic is null
   where public.open_seat_live(s)
   group by s.room_id having count(*) < 8
   order by count(*) filter (where public.open_seat_studying(s)) desc, count(*) desc, min(s.joined_at)
   limit 1
$$;

-- Dọn ghế và phòng bỏ trống, trừ phòng `p_keep`. Người gọi đang giữ khóa xếp chỗ.
create function public.open_room_sweep(p_keep uuid) returns void
language sql set search_path = ''
as $$
  delete from public.open_seats s where not public.open_seat_live(s);
  delete from public.open_rooms r
   where r.id is distinct from p_keep and not exists (select 1 from public.open_seats s where s.room_id = r.id);
$$;

-- Đặt một người vào phòng, rời chỗ cũ nếu có. Người gọi đang giữ khóa xếp chỗ và đã biết phòng còn chỗ.
create function public.open_room_put(p_user uuid, p_room uuid) returns void
language plpgsql set search_path = ''
as $$
declare
  v_old uuid;
  v_name text;
begin
  delete from public.open_seats where user_id = p_user returning room_id into v_old;
  if v_old <> p_room then
    perform public.open_room_ping(v_old);
  end if;
  select t.ten into v_name
    from (select a || ' ' || b as ten
            from unnest(array['Thuyền', 'Sao', 'Mây', 'Gió', 'Đèn', 'Trăng', 'Lá', 'Sóng', 'Nắng', 'Mưa']) a,
                 unnest(array['Xanh', 'Sớm', 'Hồng', 'Nhỏ', 'Khuya', 'Êm', 'Trôi', 'Bạc', 'Xa', 'Mai']) b) t
   where not exists (select 1 from public.open_seats s where s.room_id = p_room and s.name = t.ten)
   order by random() limit 1;
  insert into public.open_seats (user_id, room_id, name) values (p_user, p_room, v_name);
  perform public.open_room_ping(p_room);
end;
$$;

-- Ai đang ngồi trong phòng, đủ để vẽ một ô cửa; không kể người hỏi.
create function public.open_room_faces(p_room uuid, p_user uuid) returns jsonb
language sql stable set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', s.seat_id, 'study', public.open_seat_studying(s),
           'look', (select l.look from public.room_looks l where l.user_id = s.user_id)) order by s.joined_at, s.seat_id), '[]'::jsonb)
    from public.open_seats s where s.room_id = p_room and s.user_id <> p_user and public.open_seat_live(s)
$$;

revoke all on function public.open_room_common(), public.open_room_sweep(uuid), public.open_room_put(uuid, uuid),
  public.open_room_faces(uuid, uuid) from public, anon, authenticated;

-- ===== hàm app gọi =====

-- như cũ, chỉ xếp vào phòng chung; đang ngồi phòng theo chủ đề thì chuyển sang
create or replace function public.open_room_join() returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := public.study_room_caller();
  v_room uuid;
begin
  -- xếp chỗ lần lượt từng người: không phòng nào quá 8, không ai trùng tên
  perform pg_advisory_xact_lock(hashtextextended('phong-mo', 0));
  update public.open_seats s set seen_at = now() from public.open_rooms r
   where s.user_id = v_user and r.id = s.room_id and r.topic is null and public.open_seat_live(s);
  if found then
    return 'ok';
  end if;
  perform public.open_room_sweep(null);
  v_room := public.open_room_common();
  if v_room is null then
    insert into public.open_rooms default values returning id into v_room;
  end if;
  perform public.open_room_put(v_user, v_room);
  return 'ok';
end;
$$;

-- Các phòng đang có người học để chọn, và phòng chung mà mình sẽ được xếp vào.
create function public.open_room_list() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_user uuid := public.study_room_caller();
begin
  return jsonb_build_object(
    'studying', public.open_room_count(),
    'common', public.open_room_faces(public.open_room_common(), v_user),
    'rooms', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', p.id, 'topic', p.topic, 'mine', p.mine, 'faces', p.faces,
               'host', (select h.name from public.open_seats h where h.room_id = p.id and h.user_id = p.host and public.open_seat_live(h)))
             order by p.n >= 8, p.studying desc, p.created_at, p.id)
        from (select r.id, r.topic, r.host, r.created_at, coalesce(r.host = v_user, false) as mine,
                     public.open_room_faces(r.id, v_user) as faces, count(*) as n,
                     count(*) filter (where public.open_seat_studying(s)) as studying
                from public.open_rooms r join public.open_seats s on s.room_id = r.id and s.user_id <> v_user and public.open_seat_live(s)
               where r.topic is not null
                 and not exists (select 1 from public.open_bans b where b.room_id = r.id and b.user_id = v_user)
               group by r.id
              having count(*) filter (where public.open_seat_studying(s)) > 0
               order by count(*) >= 8, count(*) filter (where public.open_seat_studying(s)) desc, r.created_at, r.id
               limit 24) p), '[]'::jsonb));
end;
$$;

-- Mở phòng theo chủ đề và ngồi vào. Trả về mã phòng, hoặc 'invalid'.
create function public.open_room_create(p_topic integer) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := public.study_room_caller();
  v_room uuid;
begin
  if p_topic is null or p_topic not between 1 and 6 then
    return 'invalid';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('phong-mo', 0));
  -- mỗi người làm chủ một phòng: phòng cũ còn người thì chạy tiếp, không còn chủ
  update public.open_rooms set host = null where host = v_user;
  insert into public.open_rooms (topic, host) values (p_topic, v_user) returning id into v_room;
  perform public.open_room_put(v_user, v_room);
  perform public.open_room_sweep(v_room);
  return v_room::text;
end;
$$;

-- Ngồi vào đúng một phòng trong danh sách. 'gone': phòng đã đóng; 'out': đã bị mời ra.
create function public.open_room_sit(p_room uuid) returns text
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
  if not exists (select 1 from public.open_rooms where id = p_room and topic is not null) then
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

-- Chủ phòng mời một người ra; người đó không vào lại phòng này được.
create function public.open_room_kick(p_member uuid) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := public.study_room_caller();
  v_room uuid;
  v_out uuid;
begin
  select r.id into v_room from public.open_rooms r join public.open_seats s on s.room_id = r.id and s.user_id = r.host where r.host = v_user;
  if not found then
    return 'not_owner';
  end if;
  delete from public.open_seats where seat_id = p_member and room_id = v_room and user_id <> v_user returning user_id into v_out;
  if not found then
    return 'gone';
  end if;
  insert into public.open_bans (room_id, user_id) values (v_room, v_out) on conflict do nothing;
  perform public.open_room_ping(v_room);
  return 'ok';
end;
$$;

-- như cũ, thêm chủ đề, chủ phòng; bỏ ảnh Google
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
    'id', v_me.room_id, 'now', now(), 'topic', v_room.topic,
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

revoke all on function public.open_room_list(), public.open_room_create(integer), public.open_room_sit(uuid),
  public.open_room_kick(uuid) from public, anon;
grant execute on function public.open_room_list(), public.open_room_create(integer), public.open_room_sit(uuid),
  public.open_room_kick(uuid) to authenticated;

commit;
