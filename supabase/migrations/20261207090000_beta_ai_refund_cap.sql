-- Giới hạn số lần hoàn lượt khi lỗi phía máy chủ: mỗi tài khoản tối đa 2 lượt đã gọi model được hoàn mỗi ngày.
-- Trước đây lượt hết giờ hay lỗi model luôn được hoàn, nên ai cố tình hỏi câu khiến Trợ lý chạy quá giờ thì dùng mãi
-- không hết lượt và đốt trần chi phí ngày của mọi người. Lượt chưa gọi model (quá cỡ, bị chặn trước) không tốn tiền nên
-- vẫn hoàn không giới hạn. Sổ chi phí không đổi: used_micros luôn ghi chi phí thật.
-- Giữ nguyên chữ ký hàm. Áp SAU 20261206120000_beta_ai_server_fault_refund.sql.
begin;

create or replace function public.settle_beta_ai_turn(
  p_user_id uuid,
  p_request_id uuid,
  p_lease_id uuid,
  p_used_micros bigint,
  p_refund boolean,
  p_model_calls integer default null,
  p_input_tokens bigint default null,
  p_cached_tokens bigint default null,
  p_output_tokens bigint default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_turn public.beta_ai_turns%rowtype;
  v_profile public.profiles%rowtype;
  v_refund boolean;
begin
  if p_refund is null or p_used_micros < 0 or p_model_calls < 0
     or p_input_tokens < 0 or p_cached_tokens < 0 or p_output_tokens < 0 then
    return null;
  end if;
  perform 1 from public.beta_ai_switch where singleton for update;
  select * into v_turn from public.beta_ai_turns
  where user_id = p_user_id and request_id = p_request_id and lease_id = p_lease_id for update;
  if not found then return null; end if;

  if v_turn.settled_at is null then
    -- Hoàn theo quyết định của backend; chỉ trừ lại ai_used khi lượt đã được cộng vào ai_used.
    v_refund := p_refund and v_turn.trial_charged;
    -- Lượt đã gọi model (tốn tiền thật): mỗi ngày tối đa 2 lần hoàn cho một tài khoản.
    if v_refund and coalesce(p_model_calls, 1) > 0 and (
      select count(*) from public.beta_ai_turns
      where user_id = p_user_id and day = v_turn.day and refunded and coalesce(model_calls, 1) > 0
    ) >= 2 then
      v_refund := false;
    end if;
    update public.beta_ai_turns
    set used_micros = p_used_micros,
        settled_at = clock_timestamp(),
        refunded = v_refund,
        model_calls = p_model_calls,
        input_tokens = p_input_tokens,
        cached_tokens = p_cached_tokens,
        output_tokens = p_output_tokens
    where user_id = p_user_id and request_id = p_request_id;
    if v_refund then
      update public.profiles set ai_used = greatest(0, ai_used - 1), updated_at = clock_timestamp()
      where user_id = p_user_id;
    end if;
  end if;
  select * into v_profile from public.profiles where user_id = p_user_id;
  if not found then return null; end if;
  return public.beta_ai_quota(v_profile);
end;
$$;

revoke all on function public.settle_beta_ai_turn(uuid, uuid, uuid, bigint, boolean, integer, bigint, bigint, bigint) from public, anon, authenticated;
grant execute on function public.settle_beta_ai_turn(uuid, uuid, uuid, bigint, boolean, integer, bigint, bigint, bigint) to service_role;

commit;
