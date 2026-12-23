-- Bảng xếp hạng toàn app: Tập trung và Đều đặn (docs/phong-hoc/ke-hoach.md, bước 3).
--
-- * Đã áp 24/12/2026. Chưa có các hàm này thì app ẩn lối vào Xếp hạng, các phần khác không đổi.
-- * Không ai đọc hay ghi thẳng các bảng; mọi thứ qua hàm bên dưới. App chỉ nhận: tên hiển thị, khung hạng, thứ hạng và điểm.
-- * Chỉ người đã tham gia mới gửi phiên học lên. Mỗi phiên chỉ có giờ và số phút, không có tên việc.
-- * Rời bảng là xóa tên và mọi phiên đã gửi. Người bị cấm không rời được, để không vào lại bằng cách rời rồi tham gia.
-- * Phiên từ 10 phút mới tính, mỗi ngày tối đa 10 giờ (cùng luật với hạng trong src/lib/hang.ts).
-- * Quản trị: chủ dự án thêm tài khoản của mình trong SQL Editor: insert into public.app_admins values ('<mã tài khoản>');
-- Áp SAU 20261223150000_study_rooms.sql (dùng chung study_room_caller, study_room_clean),
-- rồi chạy supabase/tests/leaderboard.sql (tệp tự hoàn tác).
begin;

create table public.app_admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);

create table public.leaderboard_members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- mã đưa cho app, để không lộ mã tài khoản của người khác
  member_id uuid not null unique default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 16),
  -- tên cũ đang bị giấu vì đủ người báo, chờ duyệt; lúc đó name là tên app đặt
  held_name text,
  -- tên quản trị đã bấm Tên ổn: không tự đổi vì bị báo nữa
  approved_name text,
  banned boolean not null default false,
  -- hạng 0 đến 7, null là đang ẩn hạng
  rank smallint check (rank between 0 and 7),
  joined_at timestamptz not null default clock_timestamp(),
  renames_day date,
  renames smallint not null default 0
);

create table public.leaderboard_reports (
  reporter uuid not null references auth.users (id) on delete cascade,
  target uuid not null references auth.users (id) on delete cascade,
  name text not null,
  created_at timestamptz not null default now(),
  -- mỗi người báo một tên một lần
  primary key (target, name, reporter)
);
create index leaderboard_reports_by on public.leaderboard_reports (reporter, created_at);

-- Thứ hạng lần xem gần nhất và của ngày xem trước đó, để nói "lên 18 bậc".
create table public.leaderboard_marks (
  user_id uuid not null references auth.users (id) on delete cascade,
  board text not null check (board in ('focus', 'steady')),
  day date not null,
  pos integer not null,
  prev_day date,
  prev_pos integer,
  primary key (user_id, board)
);

alter table public.app_admins enable row level security;
alter table public.leaderboard_members enable row level security;
alter table public.leaderboard_reports enable row level security;
alter table public.leaderboard_marks enable row level security;
revoke all on public.app_admins, public.leaderboard_members, public.leaderboard_reports, public.leaderboard_marks
  from public, anon, authenticated;

-- ===== hàm nội bộ =====

create function public.leaderboard_today() returns date
language sql stable set search_path = ''
as $$ select (now() at time zone 'Asia/Ho_Chi_Minh')::date $$;

create function public.leaderboard_admin(p_user uuid) returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.app_admins where user_id = p_user) $$;

create function public.leaderboard_clean(p_name text) returns text
language sql immutable set search_path = ''
as $$ select btrim(regexp_replace(normalize(coalesce(p_name, ''), nfc), '[[:space:]]+', ' ', 'g')) $$;

-- Tên (đã gọn) có dùng được không: null là được, còn lại là mã lý do. Cùng luật với loiTen trong src/lib/xepHang.ts.
-- Chỉ nhận chữ tiếng Việt, số và dấu cách, nên không giả tên người khác bằng chữ cái trông giống được.
create function public.leaderboard_name_error(p_name text) returns text
language plpgsql immutable set search_path = ''
as $$
declare
  k text := translate(lower(p_name),
    'ÀÁẢÃẠĂẰẮẲẴẶÂẦẤẨẪẬÈÉẺẼẸÊỀẾỂỄỆÌÍỈĨỊÒÓỎÕỌÔỒỐỔỖỘƠỜỚỞỠỢÙÚỦŨỤƯỪỨỬỮỰỲÝỶỸỴĐ',
    'àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ');
begin
  if char_length(p_name) < 2 then return 'short'; end if;
  if char_length(p_name) > 16 then return 'long'; end if;
  if k ~ '(https?|www|zalo|telegram)' then return 'link'; end if;
  if k !~ '^[a-z0-9 àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ]+$' then return 'chars'; end if;
  if char_length(regexp_replace(k, '[^0-9]', '', 'g')) > 4 then return 'digits'; end if;
  if k ~ '^(nhịp|nhip)( |$)' or (' ' || k || ' ') ~ ' (admin|quản trị|quan tri) ' then return 'bad'; end if;
  -- so nguyên từ và có dấu, để "Mèo Ngủ" không bị chặn nhầm
  if (' ' || k || ' ') ~ ' (đm|dm|đmm|dmm|đcm|dcm|vcl|vl|vkl|clm|cmm|đéo|địt|đụ|lồn|cặc|buồi|đĩ|cave|ngu|óc chó|chó đẻ|mẹ mày|bố mày|con mẹ|fuck|shit|bitch|dick|pussy|sex|porn) ' then return 'bad'; end if;
  return null;
end;
$$;

-- Điểm của một bảng. focus: tổng phút từ thứ Hai; steady: số ngày có học trong 28 ngày, bằng nhau thì xét phút.
create function public.leaderboard_scores(p_board text)
returns table (user_id uuid, score bigint, minutes bigint, pos bigint)
language sql stable security definer set search_path = ''
as $$
  with d as (
    select s.user_id, s.day, least(600, sum(s.minutes)) as phut
      from public.focus_sessions s
      join public.leaderboard_members m on m.user_id = s.user_id and not m.banned
     where s.minutes >= 10
       and s.day <= public.leaderboard_today()
       and s.day >= case when p_board = 'steady' then public.leaderboard_today() - 27
                         else date_trunc('week', public.leaderboard_today())::date end
     group by s.user_id, s.day
  ), t as (
    select d.user_id, case when p_board = 'steady' then count(*) else sum(d.phut) end as score, sum(d.phut) as minutes
      from d group by d.user_id
  )
  select t.user_id, t.score, t.minutes, row_number() over (order by t.score desc, t.minutes desc, m.joined_at, t.user_id)
    from t join public.leaderboard_members m on m.user_id = t.user_id
$$;

-- Đủ 3 người khác nhau báo đúng tên đang dùng thì tạm giấu tên đó, trừ tên quản trị đã duyệt.
create function public.leaderboard_hold(p_user uuid) returns void
language plpgsql security definer set search_path = ''
as $$
begin
  update public.leaderboard_members m
     set held_name = m.name,
         name = (array['Thuyền Xanh', 'Sao Sớm', 'Mây Hồng', 'Gió Hồ', 'Đèn Bến', 'Trăng Khuya', 'Lá Thông', 'Sương Mai'])[1 + floor(random() * 8)::integer]
   where m.user_id = p_user and m.held_name is null and m.name is distinct from m.approved_name
     and (select count(*) from public.leaderboard_reports r where r.target = p_user and r.name = m.name) >= 3;
end;
$$;

revoke all on function public.leaderboard_today(), public.leaderboard_admin(uuid), public.leaderboard_clean(text),
  public.leaderboard_name_error(text), public.leaderboard_scores(text), public.leaderboard_hold(uuid)
  from public, anon, authenticated;

-- ===== hàm app gọi =====

-- Tôi có trên bảng không. Gọi lúc mở app, nên chỉ đọc vài dòng.
create function public.leaderboard_me() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_user uuid := public.study_room_caller();
  v_me public.leaderboard_members;
  v_admin boolean := public.leaderboard_admin(v_user);
begin
  select * into v_me from public.leaderboard_members where user_id = v_user;
  return jsonb_build_object(
    'joined', v_me.user_id is not null, 'name', v_me.name, 'renamed', v_me.held_name is not null, 'banned', coalesce(v_me.banned, false),
    'admin', v_admin,
    'waiting', case when v_admin then jsonb_array_length(public.leaderboard_review_list()) else 0 end);
end;
$$;

-- p_board: focus | steady. Trả 10 người đầu và hai người trên, hai người dưới mình; dưới 20 người thì trả cả bảng.
create function public.leaderboard_state(p_board text) returns jsonb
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

-- Tham gia, hoặc đổi tên khi đã tham gia.
create function public.leaderboard_join(p_name text, p_rank integer) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := public.study_room_caller();
  v_name text := public.leaderboard_clean(p_name);
  v_error text := public.leaderboard_name_error(v_name);
  v_me public.leaderboard_members;
  v_today date := public.leaderboard_today();
begin
  if v_error is not null then
    return v_error;
  end if;
  if p_rank is not null and p_rank not between 0 and 7 then
    return 'invalid';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('bang:' || v_user::text, 0));
  select * into v_me from public.leaderboard_members where user_id = v_user for update;
  if v_me.banned then
    return 'banned';
  end if;
  -- tên này của chính mình đã đủ người báo thì không lấy lại được cho tới khi được duyệt
  if v_name is distinct from v_me.approved_name
     and (select count(*) from public.leaderboard_reports where target = v_user and name = v_name) >= 3 then
    return 'bad';
  end if;
  if v_me.user_id is null then
    insert into public.leaderboard_members (user_id, name, rank) values (v_user, v_name, p_rank);
    return 'ok';
  end if;
  if v_name <> v_me.name then
    if v_me.renames_day = v_today and v_me.renames >= 5 then
      return 'limit';
    end if;
    update public.leaderboard_members
       set name = v_name, held_name = null, renames_day = v_today,
           renames = case when v_me.renames_day = v_today then v_me.renames + 1 else 1 end
     where user_id = v_user;
  end if;
  return 'ok';
end;
$$;

create function public.leaderboard_leave() returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := public.study_room_caller();
begin
  perform pg_advisory_xact_lock(hashtextextended('bang:' || v_user::text, 0));
  if exists (select 1 from public.leaderboard_members where user_id = v_user and banned) then
    return 'banned';
  end if;
  delete from public.leaderboard_members where user_id = v_user;
  delete from public.leaderboard_marks where user_id = v_user;
  delete from public.focus_sessions where user_id = v_user;
  return 'ok';
end;
$$;

-- Gửi phiên học của tôi: p_sessions là [{id, from, to, minutes}], p_remove là mã các phiên đã hoàn tác trên máy.
-- Trả {mã phiên: kết quả của record_focus_session}, hoặc null khi chưa tham gia hay bị cấm (không lưu gì).
create function public.leaderboard_sync(p_sessions jsonb, p_remove text[], p_rank integer) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := public.study_room_caller();
  v_item jsonb;
  v_status text;
  v_out jsonb := '{}'::jsonb;
begin
  if jsonb_typeof(p_sessions) is distinct from 'array' or jsonb_array_length(p_sessions) > 200
     or cardinality(p_remove) > 200 or (p_rank is not null and p_rank not between 0 and 7) then
    raise exception 'invalid' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('bang:' || v_user::text, 0));
  update public.leaderboard_members set rank = p_rank where user_id = v_user and not banned;
  if not found then
    return null;
  end if;
  delete from public.focus_sessions where user_id = v_user and client_id = any (coalesce(p_remove, '{}'));
  for v_item in select value from jsonb_array_elements(p_sessions) loop
    begin
      v_status := public.record_focus_session(v_item ->> 'id', (v_item ->> 'from')::timestamptz, (v_item ->> 'to')::timestamptz, (v_item ->> 'minutes')::integer);
    exception when data_exception then
      v_status := 'invalid';
    end;
    if v_item ->> 'id' is not null then
      v_out := v_out || jsonb_build_object(v_item ->> 'id', v_status);
    end if;
  end loop;
  return v_out;
end;
$$;

-- Báo tên. p_name là tên người báo đang thấy: trong lúc đó người kia đổi tên rồi thì thôi.
create function public.leaderboard_report(p_member uuid, p_name text) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := public.study_room_caller();
  v_to public.leaderboard_members;
begin
  perform pg_advisory_xact_lock(hashtextextended('bao:' || v_user::text, 0));
  select * into v_to from public.leaderboard_members where member_id = p_member and not banned for update;
  if not found or v_to.user_id = v_user or v_to.name is distinct from p_name then
    return 'gone';
  end if;
  if (select count(*) from public.leaderboard_reports where reporter = v_user and created_at > now() - interval '1 day') >= 10 then
    return 'limit';
  end if;
  insert into public.leaderboard_reports (reporter, target, name) values (v_user, v_to.user_id, v_to.name) on conflict do nothing;
  perform public.leaderboard_hold(v_to.user_id);
  return 'ok';
end;
$$;

-- ===== chỉ quản trị =====

-- Các tên đang chờ duyệt, nhiều người báo xếp trước.
create function public.leaderboard_review_list() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.leaderboard_admin(public.study_room_caller()) then
    raise exception 'not_admin' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', x.member_id, 'name', x.ten, 'count', x.dem, 'last', x.cuoi, 'held', x.held) order by x.dem desc, x.cuoi desc)
      from (select m.member_id, r.name as ten, count(*) as dem, max(r.created_at) as cuoi, m.held_name is not null as held
              from public.leaderboard_members m
              join public.leaderboard_reports r on r.target = m.user_id and r.name = coalesce(m.held_name, m.name)
             where not m.banned and r.name is distinct from m.approved_name
             group by m.member_id, r.name, m.held_name
             order by count(*) desc, max(r.created_at) desc limit 50) x), '[]'::jsonb);
end;
$$;

-- p_decision: ok (Tên ổn), ban (Cấm lên bảng), undo (hoàn tác một trong hai).
create function public.leaderboard_review(p_member uuid, p_decision text) returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_to public.leaderboard_members;
begin
  if not public.leaderboard_admin(public.study_room_caller()) then
    raise exception 'not_admin' using errcode = '42501';
  end if;
  select * into v_to from public.leaderboard_members where member_id = p_member for update;
  if not found then
    return 'gone';
  end if;
  if p_decision = 'ok' then
    update public.leaderboard_members
       set name = coalesce(held_name, name), approved_name = coalesce(held_name, name), held_name = null, banned = false
     where user_id = v_to.user_id;
  elsif p_decision = 'ban' then
    update public.leaderboard_members set banned = true where user_id = v_to.user_id;
  elsif p_decision = 'undo' then
    update public.leaderboard_members set banned = false, approved_name = null where user_id = v_to.user_id;
    perform public.leaderboard_hold(v_to.user_id);
  else
    return 'invalid';
  end if;
  return 'ok';
end;
$$;

revoke all on function public.leaderboard_me(), public.leaderboard_state(text), public.leaderboard_join(text, integer),
  public.leaderboard_leave(), public.leaderboard_sync(jsonb, text[], integer), public.leaderboard_report(uuid, text),
  public.leaderboard_review_list(), public.leaderboard_review(uuid, text) from public, anon;
grant execute on function public.leaderboard_me(), public.leaderboard_state(text), public.leaderboard_join(text, integer),
  public.leaderboard_leave(), public.leaderboard_sync(jsonb, text[], integer), public.leaderboard_report(uuid, text),
  public.leaderboard_review_list(), public.leaderboard_review(uuid, text) to authenticated;
-- phiên chỉ vào bảng qua leaderboard_sync, để người chưa tham gia không gửi gì lên
revoke execute on function public.record_focus_session(text, timestamptz, timestamptz, integer) from authenticated;

commit;
