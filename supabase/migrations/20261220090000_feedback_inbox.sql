-- Trang Góp ý (20/12): người dùng xem lại góp ý của chính mình, kèm trạng thái và câu trả lời của Nhịp,
-- và gửi được một ảnh chụp màn hình.
--
-- 1. Bảng feedback thêm: status (new | doing | done), reply, replied_at, image_path, updated_at.
--    Người quản trị đổi trạng thái và trả lời ngay trong bảng của Supabase (service_role); updated_at tự đổi theo.
-- 2. Tài khoản đã đăng nhập (không ẩn danh) đọc được các hàng của chính mình, chỉ những cột an toàn.
-- 3. Hàm submit_feedback_v2: như submit_beta_feedback (cùng giới hạn và cùng khóa 38910263) nhưng nhận
--    thêm đường dẫn ảnh và trả về id hàng mới (null khi bị chặn). submit_beta_feedback giữ nguyên cho hộp Góp ý cũ.
-- 4. Bucket riêng tư feedback-shots: mỗi người chỉ ghi và đọc trong thư mục <user_id>/, ảnh tối đa 2 MB.

-- 1 ------------------------------------------------------------------------------------------------
alter table public.feedback add column if not exists status text not null default 'new';
alter table public.feedback add column if not exists reply text;
alter table public.feedback add column if not exists replied_at timestamptz;
alter table public.feedback add column if not exists image_path text;
alter table public.feedback add column if not exists updated_at timestamptz not null default now();

do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'feedback_status_check') then
    alter table public.feedback add constraint feedback_status_check check (status in ('new', 'doing', 'done'));
  end if;
  if not exists (select 1 from pg_constraint where conname = 'feedback_reply_len') then
    alter table public.feedback add constraint feedback_reply_len check (reply is null or char_length(reply) <= 1000);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'feedback_image_path_len') then
    alter table public.feedback add constraint feedback_image_path_len check (image_path is null or char_length(image_path) <= 200);
  end if;
end $$;

-- hàng cũ: mốc cập nhật = lúc gửi (chạy trước khi có trigger)
update public.feedback set updated_at = created_at;

create or replace function public.feedback_touch()
 returns trigger
 language plpgsql
 set search_path to ''
as $function$
begin
  if new.status is distinct from old.status or new.reply is distinct from old.reply then
    new.updated_at := now();
    if new.reply is distinct from old.reply and new.reply is not null then
      new.replied_at := now();
    end if;
  end if;
  return new;
end;
$function$;

drop trigger if exists feedback_touch on public.feedback;
create trigger feedback_touch before update on public.feedback
  for each row execute function public.feedback_touch();

create index if not exists feedback_user_updated_idx
  on public.feedback (user_id, updated_at desc)
  where user_id is not null;

-- 2 ------------------------------------------------------------------------------------------------
grant select (id, kind, mood, message, page, created_at, status, reply, replied_at, image_path, updated_at)
  on table public.feedback to authenticated;

drop policy if exists feedback_select_own on public.feedback;
create policy feedback_select_own
  on public.feedback
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    and not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false)
  );

-- 3 ------------------------------------------------------------------------------------------------
create or replace function public.submit_feedback_v2(
  p_kind text, p_mood smallint, p_message text, p_contact text, p_page text, p_viewport text, p_image text
)
 returns bigint
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_user uuid := auth.uid();
  v_now timestamptz;
  v_start timestamptz;
  v_id bigint;
begin
  if v_user is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    return null;
  end if;
  -- ảnh phải nằm trong thư mục của chính người gửi
  if p_image is not null and (p_image not like (v_user::text || '/%') or char_length(p_image) > 200) then
    return null;
  end if;
  perform pg_advisory_xact_lock(38910263);
  v_now := clock_timestamp();
  v_start := date_trunc('day', v_now at time zone 'Asia/Ho_Chi_Minh') at time zone 'Asia/Ho_Chi_Minh';
  if (select count(*) from public.feedback where created_at >= v_start) >= 300 then
    return null;
  end if;
  if exists (
    select 1 from public.feedback
    where user_id = v_user and message is distinct from '[Mua gói] Threads' and created_at > v_now - interval '1 minute'
  ) or (
    select count(*) from public.feedback
    where user_id = v_user and message is distinct from '[Mua gói] Threads' and created_at >= v_start
  ) >= 5 then
    return null;
  end if;
  insert into public.feedback (user_id, kind, mood, message, contact, page, viewport, image_path, created_at, updated_at)
  values (v_user, p_kind, p_mood, p_message, p_contact, p_page, p_viewport, p_image, v_now, v_now)
  returning id into v_id;
  return v_id;
end;
$function$;

revoke all on function public.submit_feedback_v2(text, smallint, text, text, text, text, text) from public, anon;
grant execute on function public.submit_feedback_v2(text, smallint, text, text, text, text, text) to authenticated;

-- 4 ------------------------------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('feedback-shots', 'feedback-shots', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists feedback_shots_insert_own on storage.objects;
create policy feedback_shots_insert_own
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'feedback-shots'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false)
  );

drop policy if exists feedback_shots_select_own on storage.objects;
create policy feedback_shots_select_own
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'feedback-shots'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
