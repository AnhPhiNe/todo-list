-- Đồng bộ nhẹ hơn: báo "có bản mới" bằng số phiên bản, không gửi kèm cả dữ liệu.
--
-- * App cũ nghe postgres_changes trên user_states nên mỗi lần sửa, mọi máy (kể cả máy vừa sửa) nhận lại cả dữ liệu.
-- * App mới nghe kênh riêng "nhip-state:<user_id>", chỉ có {"version": n}, rồi tự tải khi phiên bản đó khác bản đang giữ.
-- * Giữ user_states trong publication supabase_realtime để app cũ chưa tải lại vẫn đồng bộ được.
-- Áp TRƯỚC khi đưa web mới lên, rồi chạy supabase/tests/state_version_signal.sql (tệp tự hoàn tác).
begin;

create function public.user_states_signal() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  -- Realtime trục trặc thì bỏ qua: không bao giờ làm hỏng lần lưu, app vẫn tự hỏi phiên bản khi mở lại.
  begin
    perform realtime.send(jsonb_build_object('version', new.version), 'doi', 'nhip-state:' || new.user_id::text, true);
  exception when others then
    null;
  end;
  return null;
end;
$$;
revoke all on function public.user_states_signal() from public, anon, authenticated;

create trigger user_states_signal
  after insert or update on public.user_states
  for each row execute function public.user_states_signal();

-- Mỗi tài khoản chỉ nghe được kênh của mình; không có quyền gửi từ app.
create policy user_state_listen on realtime.messages
  for select to authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and (select realtime.topic()) = 'nhip-state:' || (select auth.uid())::text
    and coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false) = false
  );

commit;
