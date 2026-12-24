-- Phòng học: gửi lại đúng trạng thái cũ thì không báo cả phòng tải lại (24/12/2026).
-- Trước đây mỗi lần ai mở lại app, mọi người trong phòng đều hỏi máy chủ một lần dù không có gì đổi.
-- Áp SAU 20261223150000_study_rooms.sql. App cũ và mới đều chạy được.
begin;

create or replace function public.study_room_status(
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
  v_old public.study_room_members;
  v_new public.study_room_members;
begin
  if p_state is null or p_state not in ('idle', 'study', 'break')
     or (p_state = 'study' and (p_session_at is null or p_session_at > now() + interval '5 minutes' or p_session_at < now() - interval '24 hours'))
     or p_ends_at > now() + interval '6 hours'
     or (p_rank is not null and (p_rank not between 0 and 7 or p_stars is null or p_stars not between 1 and 3)) then
    return 'invalid';
  end if;
  select * into v_old from public.study_room_members where user_id = v_user for update;
  if not found then
    return 'no_room';
  end if;
  -- App đổi giờ máy sang giờ máy chủ nên mỗi lần gửi lệch chút ít. Lệch dưới 5 giây là cùng một mốc: giữ mốc cũ,
  -- nếu không thì phiên bị coi là phiên mới và lời cổ vũ mất.
  if abs(extract(epoch from p_session_at - v_old.session_at)) < 5 then p_session_at := v_old.session_at; end if;
  if abs(extract(epoch from p_ends_at - v_old.ends_at)) < 5 then p_ends_at := v_old.ends_at; end if;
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
   returning * into v_new;
  v_old.updated_at := v_new.updated_at;
  if v_old is not distinct from v_new then
    return 'ok';
  end if;
  -- cổ vũ của các phiên cũ không còn dùng tới
  delete from public.study_room_cheers c using public.study_room_members m
   where c.to_user = v_user and m.user_id = v_user and c.session_at <> m.session_at;
  perform public.study_room_ping(v_new.room_id);
  return 'ok';
end;
$$;

commit;
