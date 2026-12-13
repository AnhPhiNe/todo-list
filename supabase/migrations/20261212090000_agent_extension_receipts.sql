-- One receipt per model step, with the same retention as its turn.
alter table public.beta_ai_turns
  add column if not exists extension_receipts jsonb not null default '{}'::jsonb;

grant update (extension_receipts) on public.beta_ai_turns to service_role;

create or replace function public.extend_beta_ai_turn_once(
  p_user_id uuid, p_request_id uuid, p_lease_id uuid, p_extra_micros bigint, p_step_id uuid
) returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  receipt jsonb;
  result jsonb;
begin
  if p_step_id is null or p_extra_micros is null or p_extra_micros < 0 then
    return jsonb_build_object('ok', false, 'reason', 'unavailable');
  end if;
  -- Use the same lock order as reserve/extend. A concurrent retry waits for the receipt.
  perform 1 from public.beta_ai_switch where singleton for update;
  select extension_receipts -> p_step_id::text into receipt
  from public.beta_ai_turns
  where user_id = p_user_id and request_id = p_request_id and lease_id = p_lease_id
    and settled_at is null and expires_at > clock_timestamp() for update;
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'turn_closed');
  end if;
  if receipt is not null then
    if (receipt ->> 'amount')::bigint <> p_extra_micros then
      return jsonb_build_object('ok', false, 'reason', 'step_mismatch');
    end if;
    return receipt -> 'result';
  end if;
  result := public.extend_beta_ai_turn(p_user_id, p_request_id, p_lease_id, p_extra_micros);
  update public.beta_ai_turns
    set extension_receipts = extension_receipts || jsonb_build_object(
      p_step_id::text, jsonb_build_object('amount', p_extra_micros, 'result', result))
    where user_id = p_user_id and request_id = p_request_id and lease_id = p_lease_id;
  return result;
end;
$$;

revoke all on function public.extend_beta_ai_turn_once(uuid, uuid, uuid, bigint, uuid) from public, anon, authenticated;
grant execute on function public.extend_beta_ai_turn_once(uuid, uuid, uuid, bigint, uuid) to service_role;
