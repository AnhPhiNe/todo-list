-- Bỏ qua hàng đánh dấu bấm mua gói ('[Mua gói] Threads') khỏi giới hạn 1 phút/lần và 3 góp ý/ngày mỗi người,
-- đồng thời giới hạn tối đa 1 lần/ngày mỗi người cho chính '[Mua gói] Threads' để tránh spam bảng feedback.
create or replace function public.submit_beta_feedback(p_kind text, p_mood smallint, p_message text, p_contact text, p_page text, p_viewport text)
 returns boolean
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_user uuid := auth.uid();
  v_now timestamptz;
  v_start timestamptz;
  v_is_plan_click boolean := coalesce(p_message = '[Mua gói] Threads', false);
begin
  if v_user is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    return false;
  end if;
  perform pg_advisory_xact_lock(38910263);
  v_now := clock_timestamp();
  v_start := date_trunc('day', v_now at time zone 'Asia/Ho_Chi_Minh') at time zone 'Asia/Ho_Chi_Minh';
  if (select count(*) from public.feedback where created_at >= v_start) >= 300 then
    return false;
  end if;
  if v_is_plan_click then
    if exists (
      select 1 from public.feedback
      where user_id = v_user and message = '[Mua gói] Threads' and created_at >= v_start
    ) then
      return false;
    end if;
  else
    if exists (
      select 1 from public.feedback
      where user_id = v_user and message is distinct from '[Mua gói] Threads' and created_at > v_now - interval '1 minute'
    ) or (
      select count(*) from public.feedback
      where user_id = v_user and message is distinct from '[Mua gói] Threads' and created_at >= v_start
    ) >= 3 then
      return false;
    end if;
  end if;
  insert into public.feedback (user_id, kind, mood, message, contact, page, viewport, created_at)
  values (v_user, p_kind, p_mood, p_message, p_contact, p_page, p_viewport, v_now);
  return true;
end;
$function$;
