-- Theo dõi việc dùng app để đánh giá sản phẩm: ai quay lại, dùng phần nào, có làm được việc không.
--
-- * Mỗi tài khoản, mỗi ngày, mỗi nơi (web hay Android) một dòng. Chỉ có số đếm và tên trang; không có tên việc hay nội dung người dùng nhập.
-- * Lượt hỏi Trợ lý đã có ở beta_ai_turns, hai bảng xem bên dưới gộp sẵn.
-- * App chỉ ghi qua track_usage. Không ai đọc được từ app; chủ dự án xem trong SQL Editor:
--     select * from public.usage_report;      từng ngày: người dùng, người mới, việc xong, phút tập trung, người hỏi Trợ lý
--     select * from public.usage_retention;   theo tuần tạo tài khoản: bao nhiêu người còn quay lại ở tuần thứ 1, 2, 3...
-- * Xóa tài khoản thì xóa theo.
begin;

create table public.usage_days (
  user_id uuid not null references auth.users (id) on delete cascade,
  -- theo giờ Việt Nam
  day date not null,
  app text not null check (app in ('web', 'android')),
  first_at timestamptz not null default now(),
  last_at timestamptz not null default now(),
  -- số lần mở app; quay lại sau 30 phút tính là một lần mới
  opens integer not null default 0,
  tasks_done integer not null default 0 check (tasks_done between 0 and 1000),
  focus_minutes integer not null default 0 check (focus_minutes between 0 and 1440),
  habits_done integer not null default 0 check (habits_done between 0 and 1000),
  -- các trang đã mở, chỉ phần đầu của địa chỉ
  pages text[] not null default '{}',
  primary key (user_id, day, app)
);
create index usage_days_day on public.usage_days (day);
alter table public.usage_days enable row level security;
revoke all on public.usage_days from public, anon, authenticated;

create function public.track_usage(
  p_app text,
  p_open boolean,
  p_tasks integer,
  p_focus integer,
  p_habits integer,
  p_pages text[]
) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := public.study_room_caller();
  v_pages text[];
begin
  if p_app is null or p_app not in ('web', 'android') then
    return;
  end if;
  select coalesce(array_agg(x order by x), '{}') into v_pages
    from (select distinct x from unnest(p_pages) x where x ~ '^[a-z-]{1,24}$' limit 30) t;
  insert into public.usage_days as u (user_id, day, app, opens, tasks_done, focus_minutes, habits_done, pages)
  values (v_user, (now() at time zone 'Asia/Ho_Chi_Minh')::date, p_app, coalesce(p_open, false)::integer,
          least(1000, greatest(0, coalesce(p_tasks, 0))), least(1440, greatest(0, coalesce(p_focus, 0))),
          least(1000, greatest(0, coalesce(p_habits, 0))), v_pages)
  on conflict (user_id, day, app) do update set
    last_at = now(),
    opens = least(1000, u.opens + excluded.opens),
    -- số trong ngày do app tính lại mỗi lần gửi; bỏ dấu xong thì giảm theo
    tasks_done = excluded.tasks_done, focus_minutes = excluded.focus_minutes, habits_done = excluded.habits_done,
    pages = (select array_agg(x order by x) from (select distinct x from unnest(u.pages || excluded.pages) x limit 30) t);
end;
$$;
revoke all on function public.track_usage(text, boolean, integer, integer, integer, text[]) from public, anon;
grant execute on function public.track_usage(text, boolean, integer, integer, integer, text[]) to authenticated;

-- Cùng tài khoản dùng cả web lẫn Android thì việc và phút giống nhau, nên lấy số lớn nhất chứ không cộng.
create view public.usage_report with (security_invoker = true) as
with nguoi as (
  select day, user_id, max(tasks_done) as viec, max(focus_minutes) as phut, max(habits_done) as quen,
         bool_or(app = 'web') as web, bool_or(app = 'android') as android
    from public.usage_days group by day, user_id
), hoi as (
  select day, user_id, count(*) as luot from public.beta_ai_turns where not refunded group by day, user_id
), ngay as (
  select day from nguoi union select day from hoi
)
select g.day as ngay,
       (select count(*) from nguoi n where n.day = g.day) as nguoi_dung,
       (select count(*) from auth.users u where (u.created_at at time zone 'Asia/Ho_Chi_Minh')::date = g.day) as nguoi_moi,
       (select count(*) from nguoi n where n.day = g.day and n.web) as dung_web,
       (select count(*) from nguoi n where n.day = g.day and n.android) as dung_android,
       (select count(*) from nguoi n where n.day = g.day and n.viec > 0) as nguoi_xong_viec,
       (select count(*) from nguoi n where n.day = g.day and n.phut > 0) as nguoi_tap_trung,
       (select count(*) from nguoi n where n.day = g.day and n.quen > 0) as nguoi_giu_thoi_quen,
       (select count(*) from hoi h where h.day = g.day) as nguoi_hoi_tro_ly,
       (select coalesce(sum(h.luot), 0) from hoi h where h.day = g.day) as luot_hoi,
       (select count(*) from hoi h where h.day = g.day and h.luot >= 3) as nguoi_dung_het_3_luot
  from ngay g order by g.day desc;

create view public.usage_retention with (security_invoker = true) as
with moi as (
  select id, date_trunc('week', created_at at time zone 'Asia/Ho_Chi_Minh')::date as tuan,
         (created_at at time zone 'Asia/Ho_Chi_Minh')::date as ngay from auth.users
)
select m.tuan as tuan_tao_tai_khoan,
       count(distinct m.id) as so_nguoi,
       count(distinct d.user_id) filter (where d.day - m.ngay between 1 and 6) as quay_lai_trong_tuan_dau,
       count(distinct d.user_id) filter (where d.day - m.ngay between 7 and 13) as con_dung_tuan_2,
       count(distinct d.user_id) filter (where d.day - m.ngay between 14 and 20) as con_dung_tuan_3,
       count(distinct d.user_id) filter (where d.day - m.ngay between 28 and 41) as con_dung_sau_1_thang
  from moi m left join public.usage_days d on d.user_id = m.id
 group by m.tuan order by m.tuan desc;
revoke all on public.usage_report, public.usage_retention from public, anon, authenticated;

commit;
