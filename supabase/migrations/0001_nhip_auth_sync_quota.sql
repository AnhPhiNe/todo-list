-- Nhịp Chặng 1: Auth profiles, Cloud Sync (user_states), Anti-Abuse AI Credits, và Feedback
-- Chuẩn bảo mật Supabase Postgres + RLS

-- 1. Hồ sơ người dùng & lượt dùng thử AI (mặc định 5 lượt miễn phí)
create table if not exists public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text,
  avatar_url text,
  plan text not null default 'free' check (plan in ('free', 'pro')),
  ai_credits integer not null default 5 check (ai_credits >= 0),
  ai_used integer not null default 0 check (ai_used >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

revoke all on table public.profiles from public, anon, authenticated;
grant select on table public.profiles to authenticated;
grant all on table public.profiles to service_role;

create policy profiles_select_own
  on public.profiles
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

-- Tự tạo hồ sơ khi người dùng đăng nhập lần đầu
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text;
  v_avatar text;
begin
  v_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
    split_part(coalesce(new.email, ''), '@', 1)
  );
  v_avatar := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'avatar_url'), ''),
    nullif(trim(new.raw_user_meta_data ->> 'picture'), '')
  );

  insert into public.profiles (user_id, display_name, avatar_url)
  values (new.id, nullif(v_name, ''), v_avatar)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 2. Đồng bộ dữ liệu AppData hai chiều Desktop <-> Mobile
create table if not exists public.user_states (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null,
  version bigint not null default 1 check (version >= 1),
  updated_at timestamptz not null default now()
);

alter table public.user_states enable row level security;

revoke all on table public.user_states from public, anon, authenticated;
grant select, insert, update, delete on table public.user_states to authenticated;
grant all on table public.user_states to service_role;

create policy user_states_select_own
  on public.user_states
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy user_states_insert_own
  on public.user_states
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

create policy user_states_update_own
  on public.user_states
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy user_states_delete_own
  on public.user_states
  for delete
  to authenticated
  using ((select auth.uid()) = user_id);

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1
       from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'user_states'
     ) then
    alter publication supabase_realtime add table public.user_states;
  end if;
end;
$$;

-- 3. Chống farm acc theo thiết bị (chỉ server backend dùng service_role truy cập)
create table if not exists public.ai_device_claims (
  device_hash text not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (device_hash, user_id)
);

create index if not exists ai_device_claims_user_id_idx
  on public.ai_device_claims (user_id);

alter table public.ai_device_claims enable row level security;

revoke all on table public.ai_device_claims from public, anon, authenticated;
grant all on table public.ai_device_claims to service_role;

-- 4. Van an toàn theo mạng (hash SHA-256 + salt, không lưu IP thô; chỉ server backend truy cập)
create table if not exists public.ai_ip_usage_daily (
  ip_hash text not null,
  day date not null,
  used_count integer not null default 0 check (used_count >= 0),
  updated_at timestamptz not null default now(),
  primary key (ip_hash, day)
);

alter table public.ai_ip_usage_daily enable row level security;

revoke all on table public.ai_ip_usage_daily from public, anon, authenticated;
grant all on table public.ai_ip_usage_daily to service_role;

-- 5. Góp ý người dùng (không cần đăng nhập vẫn gửi được; chỉ quản trị xem được trong Supabase)
create table if not exists public.feedback (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users (id) on delete set null,
  kind text not null check (kind in ('bug', 'idea', 'feeling')),
  mood smallint check (mood is null or (mood >= 0 and mood <= 4)),
  message text not null check (char_length(trim(message)) between 3 and 2000),
  contact text check (contact is null or char_length(contact) <= 160),
  page text check (page is null or char_length(page) <= 120),
  viewport text check (viewport is null or viewport in ('desktop', 'mobile')),
  created_at timestamptz not null default now()
);

create index if not exists feedback_created_at_idx
  on public.feedback (created_at desc);

create index if not exists feedback_user_id_idx
  on public.feedback (user_id)
  where user_id is not null;

alter table public.feedback enable row level security;

revoke all on table public.feedback from public, anon, authenticated;
grant insert on table public.feedback to anon, authenticated;
grant all on table public.feedback to service_role;

create policy feedback_insert_anon
  on public.feedback
  for insert
  to anon
  with check (user_id is null);

create policy feedback_insert_authenticated
  on public.feedback
  for insert
  to authenticated
  with check (user_id is null or user_id = (select auth.uid()));

-- 6. Hàm atomic kiểm tra & trừ 1 lượt AI (chỉ service_role của backend được gọi)
create or replace function public.consume_ai_credit(
  p_user_id uuid,
  p_device_hash text,
  p_ip_hash text,
  p_day date,
  p_max_accounts_per_device integer default 2,
  p_ip_daily_limit integer default 40
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_plan text;
  v_credits integer;
  v_used integer;
  v_device_count integer;
  v_ip_used integer;
begin
  insert into public.profiles (user_id)
  values (p_user_id)
  on conflict (user_id) do nothing;

  select plan, ai_credits, ai_used
    into v_plan, v_credits, v_used
  from public.profiles
  where user_id = p_user_id
  for update;

  if v_plan <> 'pro' and v_used >= v_credits then
    return jsonb_build_object(
      'ok', false,
      'reason', 'no_credits',
      'plan', v_plan,
      'credits', v_credits,
      'used', v_used,
      'remaining', 0
    );
  end if;

  if v_plan <> 'pro' and coalesce(p_device_hash, '') <> '' then
    perform pg_advisory_xact_lock(hashtext('nhip_dev:' || p_device_hash));

    if not exists (
      select 1
      from public.ai_device_claims
      where device_hash = p_device_hash
        and user_id = p_user_id
    ) then
      select count(*) into v_device_count
      from public.ai_device_claims
      where device_hash = p_device_hash;

      if v_device_count >= p_max_accounts_per_device then
        return jsonb_build_object(
          'ok', false,
          'reason', 'device_limit',
          'plan', v_plan,
          'credits', v_credits,
          'used', v_used,
          'remaining', greatest(0, v_credits - v_used)
        );
      end if;

      insert into public.ai_device_claims (device_hash, user_id)
      values (p_device_hash, p_user_id)
      on conflict do nothing;
    end if;
  end if;

  if coalesce(p_ip_hash, '') <> '' then
    insert into public.ai_ip_usage_daily (ip_hash, day, used_count)
    values (p_ip_hash, p_day, 0)
    on conflict (ip_hash, day) do nothing;

    select used_count into v_ip_used
    from public.ai_ip_usage_daily
    where ip_hash = p_ip_hash
      and day = p_day
    for update;

    if v_ip_used >= p_ip_daily_limit then
      return jsonb_build_object(
        'ok', false,
        'reason', 'ip_limit',
        'plan', v_plan,
        'credits', v_credits,
        'used', v_used,
        'remaining', greatest(0, v_credits - v_used)
      );
    end if;

    update public.ai_ip_usage_daily
    set used_count = used_count + 1,
        updated_at = now()
    where ip_hash = p_ip_hash
      and day = p_day;
  end if;

  update public.profiles
  set ai_used = ai_used + 1,
      updated_at = now()
  where user_id = p_user_id
  returning ai_used into v_used;

  return jsonb_build_object(
    'ok', true,
    'plan', v_plan,
    'credits', v_credits,
    'used', v_used,
    'remaining', case when v_plan = 'pro' then 999 else greatest(0, v_credits - v_used) end
  );
end;
$$;

revoke all on function public.consume_ai_credit(uuid, text, text, date, integer, integer) from public, anon, authenticated;
grant execute on function public.consume_ai_credit(uuid, text, text, date, integer, integer) to service_role;

-- 7. Hoàn 1 lượt nếu máy chủ AI gặp lỗi nội bộ trước khi trả lời
create or replace function public.refund_ai_credit(
  p_user_id uuid,
  p_ip_hash text,
  p_day date
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles
  set ai_used = greatest(0, ai_used - 1),
      updated_at = now()
  where user_id = p_user_id;

  if coalesce(p_ip_hash, '') <> '' then
    update public.ai_ip_usage_daily
    set used_count = greatest(0, used_count - 1),
        updated_at = now()
    where ip_hash = p_ip_hash
      and day = p_day;
  end if;
end;
$$;

revoke all on function public.refund_ai_credit(uuid, text, date) from public, anon, authenticated;
grant execute on function public.refund_ai_credit(uuid, text, date) to service_role;
