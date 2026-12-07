-- Lượt thử cho tài khoản mới: 3 -> 4, và góp ý không còn được tặng lượt (quyết định 08/12/2026).
-- Chỉ đổi mặc định cột: tài khoản đã có giữ nguyên số lượt. Cột feedback_bonus_granted giữ lại cho dữ liệu cũ.
-- Khớp FREE_BETA_CREDITS (src/store/auth.ts) và free_ai_credits (agent/app/config.py).
alter table public.profiles alter column ai_credits set default 4;

-- submit_beta_feedback: giữ nguyên giới hạn gửi (1 phút/lần, 3 lần/ngày mỗi người, 300 lần/ngày toàn hệ thống),
-- bỏ phần cộng 3 lượt cho góp ý đầu tiên.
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
  return true;
end;
$function$;
