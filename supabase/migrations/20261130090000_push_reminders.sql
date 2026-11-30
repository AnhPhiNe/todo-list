-- Thông báo đẩy (Web Push) nhắc việc và thói quen kể cả khi đã đóng app. Chỉ cho tài khoản thật (không ẩn danh).
-- Trình duyệt lưu đăng ký đẩy vào push_subscriptions và gửi lịch nhắc 8 ngày tới qua replace_push_reminders.
-- pg_cron gọi Edge Function send-reminders mỗi phút; function nhận nhắc đến hạn qua claim_due_push_reminders.
begin;

-- 0. Tiện ích lập lịch. pg_cron chỉ cài được vào pg_catalog (tạo schema cron riêng), pg_net tạo schema net.
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;

-- 1. Đăng ký đẩy của từng thiết bị. Client upsert theo endpoint (onConflict: 'endpoint').
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique
    check (char_length(endpoint) <= 1000 and endpoint like 'https://%'),
  p256dh text not null check (char_length(p256dh) between 1 and 200),
  auth text not null check (char_length(auth) between 1 and 100),
  user_agent text check (char_length(user_agent) <= 300),
  created_at timestamptz not null default now(),
  last_ok_at timestamptz
);

create index push_subscriptions_user_id_idx on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;
revoke all on table public.push_subscriptions from public, anon, authenticated;
grant select, insert, update, delete on table public.push_subscriptions to authenticated;
grant all on table public.push_subscriptions to service_role;

create policy push_subscriptions_select_own
  on public.push_subscriptions
  for select
  to authenticated
  using (
    (select auth.uid()) = user_id
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
  );

create policy push_subscriptions_insert_own
  on public.push_subscriptions
  for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
  );

-- Chỉ để upsert theo endpoint cập nhật được hàng của chính mình.
create policy push_subscriptions_update_own
  on public.push_subscriptions
  for update
  to authenticated
  using (
    (select auth.uid()) = user_id
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
  )
  with check (
    (select auth.uid()) = user_id
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
  );

create policy push_subscriptions_delete_own
  on public.push_subscriptions
  for delete
  to authenticated
  using (
    (select auth.uid()) = user_id
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
  );

-- Trước khi thêm đăng ký:
-- a) Cùng trình duyệt đổi sang tài khoản khác: endpoint vẫn của tài khoản cũ, upsert sẽ va RLS. Chuyển endpoint
--    sang tài khoản mới bằng cách xóa hàng cũ (endpoint là URL bí mật của trình duyệt, biết nó tức là đang giữ máy đó).
-- b) Tối đa 10 thiết bị mỗi người: bỏ các đăng ký lâu không gửi được nhất thay vì từ chối thiết bị mới.
-- Nếu lệnh insert bị RLS từ chối sau đó, cả câu lệnh hoàn tác nên các lệnh xóa ở đây cũng bị hoàn tác.
create function public.push_subscriptions_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is not null and new.user_id is distinct from v_uid then
    raise exception 'push subscription belongs to another account' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('nhip.push_subscriptions:' || new.user_id::text, 0));

  delete from public.push_subscriptions
  where endpoint = new.endpoint and user_id <> new.user_id;

  delete from public.push_subscriptions
  where id in (
    select s.id
    from public.push_subscriptions s
    where s.user_id = new.user_id and s.endpoint <> new.endpoint
    order by coalesce(s.last_ok_at, s.created_at) desc, s.created_at desc
    offset 9
  );
  return new;
end;
$$;
revoke all on function public.push_subscriptions_before_insert() from public, anon, authenticated;

create trigger push_subscriptions_before_insert
  before insert on public.push_subscriptions
  for each row execute function public.push_subscriptions_before_insert();

-- 2. Lịch nhắc đã tính sẵn ở trình duyệt. Client chỉ đọc; ghi qua replace_push_reminders.
create table public.push_reminders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  key text not null check (char_length(key) between 1 and 120),
  fire_at timestamptz not null,
  title text not null check (char_length(title) between 1 and 120),
  body text check (char_length(body) <= 200),
  -- Đường dẫn trong app: bắt đầu bằng '/', không cho '//' hay '/\' (trình duyệt hiểu là trang ngoài).
  url text not null default '/hom-nay'
    check (char_length(url) <= 200 and left(url, 1) = '/' and substr(url, 2, 1) not in ('/', '\')),
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, key)
);

create index push_reminders_due_idx on public.push_reminders (fire_at) where sent_at is null;

alter table public.push_reminders enable row level security;
revoke all on table public.push_reminders from public, anon, authenticated;
grant select on table public.push_reminders to authenticated;
grant all on table public.push_reminders to service_role;

create policy push_reminders_select_own
  on public.push_reminders
  for select
  to authenticated
  using (
    (select auth.uid()) = user_id
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
  );

-- Đếm số lần gọi replace_push_reminders theo cửa sổ 1 giờ. Không ai ngoài hàm đọc ghi bảng này.
create table public.push_reminder_rate (
  user_id uuid primary key references auth.users (id) on delete cascade,
  window_start timestamptz not null,
  calls integer not null
);

alter table public.push_reminder_rate enable row level security;
revoke all on table public.push_reminder_rate from public, anon, authenticated;
grant all on table public.push_reminder_rate to service_role;

-- 3. Thay toàn bộ lịch nhắc sắp tới của người đang đăng nhập.
-- p_items: mảng tối đa 200 phần tử {key, fire_at, title, body?, url?}; phần dư bị cắt.
-- Bỏ qua phần tử sai kiểu, sai độ dài, fire_at đã qua hoặc xa hơn 8 ngày. Trùng key thì phần tử sau thắng.
-- Nhắc đã gửi giữ nguyên (không gửi lại cùng key). Trả số hàng đã ghi.
-- Quá 120 lần gọi/giờ thì báo lỗi 'rate_limited' (P0001); lịch cũ vẫn giữ.
create function public.replace_push_reminders(p_items jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_now timestamptz := now();
  v_calls integer;
  v_row record;
  v_item jsonb;
  v_key text;
  v_title text;
  v_body text;
  v_url text;
  v_fire timestamptz;
  v_idx integer;
  v_keys text[] := '{}';
  v_fires timestamptz[] := '{}';
  v_titles text[] := '{}';
  v_bodies text[] := '{}';
  v_urls text[] := '{}';
  v_count integer;
begin
  if v_user is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'push reminders require a signed-in account' using errcode = '42501';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'p_items must be a JSON array' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('nhip.push_reminders:' || v_user::text, 0));

  insert into public.push_reminder_rate as r (user_id, window_start, calls)
  values (v_user, v_now, 1)
  on conflict (user_id) do update set
    window_start = case when r.window_start <= v_now - interval '1 hour' then v_now else r.window_start end,
    calls = case when r.window_start <= v_now - interval '1 hour' then 1 else r.calls + 1 end
  returning calls into v_calls;
  if v_calls > 120 then
    raise exception 'rate_limited' using errcode = 'P0001', hint = 'Tối đa 120 lần cập nhật lịch nhắc mỗi giờ.';
  end if;

  for v_row in
    select t.e as item
    from jsonb_array_elements(p_items) with ordinality as t(e, o)
    where t.o <= 200
    order by t.o
  loop
    v_item := v_row.item;
    continue when jsonb_typeof(v_item) is distinct from 'object';
    continue when jsonb_typeof(v_item -> 'key') is distinct from 'string'
      or jsonb_typeof(v_item -> 'fire_at') is distinct from 'string'
      or jsonb_typeof(v_item -> 'title') is distinct from 'string'
      or coalesce(jsonb_typeof(v_item -> 'body'), 'null') not in ('string', 'null')
      or coalesce(jsonb_typeof(v_item -> 'url'), 'null') not in ('string', 'null');

    v_key := v_item ->> 'key';
    v_title := v_item ->> 'title';
    v_body := nullif(v_item ->> 'body', '');
    v_url := coalesce(nullif(v_item ->> 'url', ''), '/hom-nay');
    continue when char_length(v_key) not between 1 and 120
      or char_length(btrim(v_title)) = 0
      or char_length(v_title) > 120
      or coalesce(char_length(v_body), 0) > 200
      or char_length(v_url) > 200
      or left(v_url, 1) <> '/'
      or substr(v_url, 2, 1) in ('/', '\');

    -- Chỉ nhận chuỗi thời gian dạng ISO (chặn 'now', 'infinity'...).
    continue when (v_item ->> 'fire_at') !~ '^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}';
    begin
      v_fire := (v_item ->> 'fire_at')::timestamptz;
    exception when others then
      continue;
    end;
    continue when v_fire <= v_now or v_fire > v_now + interval '8 days';

    v_idx := array_position(v_keys, v_key);
    if v_idx is null then
      v_keys := array_append(v_keys, v_key);
      v_fires := array_append(v_fires, v_fire);
      v_titles := array_append(v_titles, v_title);
      v_bodies := array_append(v_bodies, v_body);
      v_urls := array_append(v_urls, v_url);
    else
      v_fires[v_idx] := v_fire;
      v_titles[v_idx] := v_title;
      v_bodies[v_idx] := v_body;
      v_urls[v_idx] := v_url;
    end if;
  end loop;

  delete from public.push_reminders
  where user_id = v_user and sent_at is null and fire_at > v_now;

  insert into public.push_reminders as r (user_id, key, fire_at, title, body, url)
  select v_user, x.k, x.f, x.t, x.b, x.u
  from unnest(v_keys, v_fires, v_titles, v_bodies, v_urls) as x(k, f, t, b, u)
  on conflict (user_id, key) do update set
    fire_at = excluded.fire_at,
    title = excluded.title,
    body = excluded.body,
    url = excluded.url
  where r.sent_at is null;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.replace_push_reminders(jsonb) from public, anon, authenticated;
grant execute on function public.replace_push_reminders(jsonb) to authenticated;

-- 4. Edge Function nhận nhắc đến hạn. Đánh dấu sent_at trước khi gửi (gửi tối đa một lần): hai lần chạy chồng nhau
-- không nhận trùng nhờ skip locked. Nhắc trễ quá 10 phút bị đánh dấu bỏ qua, không gửi muộn.
create function public.claim_due_push_reminders(p_limit integer default 100)
returns setof public.push_reminders
language sql
security definer
set search_path = ''
as $$
  with stale as (
    select id
    from public.push_reminders
    where sent_at is null and fire_at <= now() - interval '10 minutes'
    for update skip locked
  ), skipped as (
    update public.push_reminders r
    set sent_at = now()
    from stale
    where r.id = stale.id
    returning r.id
  ), due as (
    select id
    from public.push_reminders
    where sent_at is null
      and fire_at <= now()
      and fire_at > now() - interval '10 minutes'
    order by fire_at
    limit greatest(1, least(coalesce(p_limit, 100), 500))
    for update skip locked
  )
  update public.push_reminders r
  set sent_at = now()
  from due
  where r.id = due.id
  returning r.*;
$$;

revoke all on function public.claim_due_push_reminders(integer) from public, anon, authenticated;
grant execute on function public.claim_due_push_reminders(integer) to service_role;

-- 5. pg_cron gọi Edge Function. URL và secret nằm trong Vault ('send_reminders_url', 'cron_secret').
-- Không có nhắc đến hạn thì không gọi, đỡ tốn hạn mức lượt gọi function. Chưa tạo secret thì không làm gì.
create function public.invoke_send_reminders()
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_url text;
  v_secret text;
begin
  if not exists (
    select 1
    from public.push_reminders
    where sent_at is null
      and fire_at <= now()
      and fire_at > now() - interval '10 minutes'
  ) then
    return null;
  end if;

  select decrypted_secret into v_url from vault.decrypted_secrets where name = 'send_reminders_url' limit 1;
  select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'cron_secret' limit 1;
  if v_url is null or v_secret is null or v_url not like 'https://%' then
    return null;
  end if;

  return net.http_post(
    url := v_url,
    body := '{}'::jsonb,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', v_secret),
    timeout_milliseconds := 30000
  );
end;
$$;

revoke all on function public.invoke_send_reminders() from public, anon, authenticated, service_role;

-- Dọn hằng ngày: nhắc đã gửi (hoặc đã bỏ qua) và nhắc quá hạn hơn 1 ngày; bộ đếm tần suất cũ.
create function public.cleanup_push_reminders()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  delete from public.push_reminders
  where sent_at is not null or fire_at < now() - interval '1 day';
  get diagnostics v_count = row_count;
  delete from public.push_reminder_rate where window_start < now() - interval '1 day';
  return v_count;
end;
$$;

revoke all on function public.cleanup_push_reminders() from public, anon, authenticated, service_role;

-- cron.schedule cùng tên sẽ cập nhật job cũ, chạy lại migration không tạo job trùng.
select cron.schedule('nhip-send-reminders', '* * * * *', 'select public.invoke_send_reminders()');
select cron.schedule('nhip-cleanup-push-reminders', '17 20 * * *', 'select public.cleanup_push_reminders()');

commit;
