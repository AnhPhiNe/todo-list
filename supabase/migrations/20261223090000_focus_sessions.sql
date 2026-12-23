-- Phiên tập trung trên máy chủ: nền cho phòng học và bảng xếp hạng (docs/phong-hoc/ke-hoach.md, bước 1).
--
-- * Đã áp 24/12/2026. App chưa gửi gì vào bảng này; phiên vẫn nằm trong user_states như cũ, nên áp sớm hay muộn đều không mất gì.
-- * Không lưu tên việc, chỉ thời điểm và số phút.
-- * App chỉ ghi qua record_focus_session: máy chủ tự kiểm giờ, chặn hai phiên chồng nhau và chỉ cho bớt phút.
-- * Xóa tài khoản thì phiên xóa theo (on delete cascade).
-- Áp SAU 20261221090000_free_daily_turns.sql, rồi chạy supabase/tests/focus_sessions.sql (tệp tự hoàn tác).
begin;

create table public.focus_sessions (
  user_id uuid not null references auth.users (id) on delete cascade,
  -- mã phiên do app tạo, gửi lại nhiều lần vẫn là một phiên
  client_id text not null check (client_id ~ '^f[a-z0-9]{6,40}$'),
  started_at timestamptz not null,
  ended_at timestamptz not null,
  minutes integer not null check (minutes between 1 and 600),
  -- ngày theo giờ Việt Nam lúc bắt đầu, dùng cho trần 10 giờ mỗi ngày
  day date not null,
  created_at timestamptz not null default now(),
  primary key (user_id, client_id),
  check (ended_at > started_at),
  check (extract(epoch from ended_at - started_at) >= minutes * 60 - 60)
);
comment on table public.focus_sessions is
  'Phiên tập trung đã xong, không có tên việc. Chỉ ghi qua record_focus_session.';

create index focus_sessions_user_start on public.focus_sessions (user_id, started_at);
create index focus_sessions_day on public.focus_sessions (day);

alter table public.focus_sessions enable row level security;
revoke all on public.focus_sessions from public, anon, authenticated;
grant select on public.focus_sessions to authenticated;
create policy focus_sessions_select_own on public.focus_sessions
  for select to authenticated using ((select auth.uid()) = user_id);

-- Ghi một phiên, hoặc bớt phút của phiên đã ghi. Trả về:
--   saved     đã ghi, đã bớt, hoặc gửi lại đúng phiên cũ
--   overlap   chồng lên một phiên khác quá 1 phút
--   too_late  kết thúc quá 29 ngày trước (bảng Đều đặn xét 28 ngày)
--   invalid   giờ hoặc số phút không hợp lý
create function public.record_focus_session(
  p_client_id text,
  p_started_at timestamptz,
  p_ended_at timestamptz,
  p_minutes integer
) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_old integer;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_client_id is null or p_client_id !~ '^f[a-z0-9]{6,40}$'
     or p_started_at is null or p_ended_at is null or p_minutes is null
     or p_minutes not between 1 and 600
     or p_ended_at <= p_started_at
     or p_ended_at > now() + interval '2 minutes'
     or p_ended_at - p_started_at > interval '24 hours'
     or extract(epoch from p_ended_at - p_started_at) < p_minutes * 60 - 60 then
    return 'invalid';
  end if;

  -- hai máy cùng gửi một lúc thì lần lượt từng phiên
  perform pg_advisory_xact_lock(hashtextextended('focus:' || v_user::text, 0));

  select minutes into v_old from public.focus_sessions
   where user_id = v_user and client_id = p_client_id;
  if found then
    -- chỉ bớt, không thêm
    if p_minutes < v_old then
      update public.focus_sessions set minutes = p_minutes
       where user_id = v_user and client_id = p_client_id;
    end if;
    return 'saved';
  end if;

  if p_ended_at < now() - interval '29 days' then
    return 'too_late';
  end if;
  -- cho lệch 1 phút vì hai phiên liền nhau có thể sát giây
  if exists (
    select 1 from public.focus_sessions
     where user_id = v_user
       and started_at < p_ended_at - interval '1 minute'
       and ended_at > p_started_at + interval '1 minute'
  ) then
    return 'overlap';
  end if;

  insert into public.focus_sessions (user_id, client_id, started_at, ended_at, minutes, day)
  values (v_user, p_client_id, p_started_at, p_ended_at, p_minutes,
          (p_started_at at time zone 'Asia/Ho_Chi_Minh')::date);
  return 'saved';
end;
$$;
revoke all on function public.record_focus_session(text, timestamptz, timestamptz, integer) from public, anon;
grant execute on function public.record_focus_session(text, timestamptz, timestamptz, integer) to authenticated;

commit;
