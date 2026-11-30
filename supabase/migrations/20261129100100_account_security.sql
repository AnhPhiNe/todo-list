-- Bảo vệ dữ liệu đồng bộ, chặn tài khoản ẩn danh, góp ý có thưởng lượt thử và chuẩn bị xóa tài khoản.
begin;

-- 1. Giới hạn kích thước dữ liệu đồng bộ. NOT VALID: chỉ kiểm các lần ghi mới, không chặn migration vì hàng cũ.
alter table public.user_states
  add constraint user_states_data_size_check check (pg_column_size(data) < 2000000) not valid;

-- Phiên bản do server quyết định. Client vẫn gửi kèm version và lọc eq('version', bản đã đọc);
-- trigger bỏ qua số client gửi, tự tăng 1 và trả bản mới qua returning.
create function public.user_states_server_version()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.version := 1;
  else
    new.version := old.version + 1;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.user_states_server_version() from public, anon, authenticated;

create trigger user_states_server_version
  before insert or update on public.user_states
  for each row execute function public.user_states_server_version();

-- 2. Chỉ tài khoản thật (không ẩn danh) đọc ghi dữ liệu đồng bộ, kể cả khi provider Anonymous lỡ được bật lại.
drop policy user_states_select_own on public.user_states;
drop policy user_states_insert_own on public.user_states;
drop policy user_states_update_own on public.user_states;
drop policy user_states_delete_own on public.user_states;

create policy user_states_select_own
  on public.user_states
  for select
  to authenticated
  using (
    (select auth.uid()) = user_id
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
  );

create policy user_states_insert_own
  on public.user_states
  for insert
  to authenticated
  with check (
    (select auth.uid()) = user_id
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
  );

create policy user_states_update_own
  on public.user_states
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

create policy user_states_delete_own
  on public.user_states
  for delete
  to authenticated
  using (
    (select auth.uid()) = user_id
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
  );

-- 3. Góp ý: 3 lượt mỗi người mỗi ngày, tối đa 300 lượt toàn hệ thống mỗi ngày.
-- Góp ý đầu tiên có nội dung (từ 20 ký tự) được cộng một lần 5 lượt dùng thử Trợ lý.
alter table public.profiles add column feedback_bonus_granted boolean not null default false;

create or replace function public.submit_beta_feedback(
  p_kind text, p_mood smallint, p_message text, p_contact text, p_page text, p_viewport text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_now timestamptz;
  v_start timestamptz;
begin
  if v_user is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    return false;
  end if;
  perform pg_advisory_xact_lock(38910263);
  v_now := clock_timestamp();
  v_start := date_trunc('day', v_now at time zone 'Asia/Ho_Chi_Minh') at time zone 'Asia/Ho_Chi_Minh';
  if exists (select 1 from public.feedback where user_id = v_user and created_at > v_now - interval '1 minute')
      or (select count(*) from public.feedback where user_id = v_user and created_at >= v_start) >= 3
      or (select count(*) from public.feedback where created_at >= v_start) >= 300 then
    return false;
  end if;
  insert into public.feedback (user_id, kind, mood, message, contact, page, viewport, created_at)
  values (v_user, p_kind, p_mood, p_message, p_contact, p_page, p_viewport, v_now);

  -- Tin do app dựng sẵn (yêu cầu mua gói, câu trả lời ý định trả phí) không phải góp ý nên không được tặng lượt.
  if char_length(trim(p_message)) >= 20
      and left(trim(p_message), 9) <> '[Mua gói]'
      and left(trim(p_message), 14) <> 'Ý định trả phí' then
    insert into public.profiles (user_id) values (v_user) on conflict (user_id) do nothing;
    update public.profiles
    set ai_credits = ai_credits + 5, feedback_bonus_granted = true, updated_at = v_now
    where user_id = v_user and not feedback_bonus_granted;
  end if;
  return true;
end;
$$;

revoke all on function public.submit_beta_feedback(text, smallint, text, text, text, text) from public, anon;
grant execute on function public.submit_beta_feedback(text, smallint, text, text, text, text) to authenticated;

-- 4. Trước khi backend xóa auth user: gỡ liên hệ trong góp ý và ẩn danh sổ lượt AI.
-- Sổ lượt giữ lại chi phí để trần ngân sách không bị nới khi tài khoản bị xóa.
create function public.prepare_account_deletion(p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_user_id is null then
    return false;
  end if;
  perform 1 from public.beta_ai_switch where singleton for update;
  update public.feedback set contact = null where user_id = p_user_id;
  update public.beta_ai_turns
  set user_id = '00000000-0000-0000-0000-000000000000',
      request_id = gen_random_uuid(),
      lease_id = gen_random_uuid(),
      ip_hash = ''
  where user_id = p_user_id;
  return true;
end;
$$;

revoke all on function public.prepare_account_deletion(uuid) from public, anon, authenticated;
grant execute on function public.prepare_account_deletion(uuid) to service_role;

-- 5. Giữ dấu thiết bị đã nhận lượt thử sau khi tài khoản bị xóa. Nếu cascade xóa theo user, người dùng có thể
-- xóa rồi đăng nhập lại cùng thiết bị để nhận lại lượt thử; giữ lại thì vẫn tính vào trần tài khoản mỗi thiết bị.
alter table public.ai_device_claims drop constraint if exists ai_device_claims_user_id_fkey;

commit;
