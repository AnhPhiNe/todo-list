-- Hai tài khoản thử trong cùng một giao dịch. Dữ liệu mẫu bị hoàn tác ở cuối.
begin;

insert into auth.users (id, email) values
  ('61000000-0000-0000-0000-000000000001', 'preview-a@example.invalid'),
  ('61000000-0000-0000-0000-000000000002', 'preview-b@example.invalid');
insert into public.user_states (user_id, data, version) values
  ('61000000-0000-0000-0000-000000000001', '{"fixture":"a"}', 7),
  ('61000000-0000-0000-0000-000000000002', '{"fixture":"b"}', 1);

do $$
begin
  -- Phiên bản khi tạo do server đặt, bỏ qua số client gửi.
  if (select version from public.user_states where user_id = '61000000-0000-0000-0000-000000000001') <> 1 then
    raise exception 'insert kept client version';
  end if;
  if has_table_privilege('anon', 'public.profiles', 'select')
     or has_table_privilege('anon', 'public.user_states', 'select')
     or has_function_privilege('authenticated', 'public.prepare_account_deletion(uuid)', 'execute')
     or has_function_privilege('anon', 'public.prepare_account_deletion(uuid)', 'execute') then
    raise exception 'unexpected grant';
  end if;
  if not has_function_privilege('service_role', 'public.prepare_account_deletion(uuid)', 'execute') then
    raise exception 'missing service grant';
  end if;
end;
$$;

-- Khách chưa đăng nhập không đọc được hồ sơ hay dữ liệu đồng bộ.
set local role anon;
do $$
begin
  begin
    perform 1 from public.profiles limit 1;
    raise exception 'anon can read profiles';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.user_states limit 1;
    raise exception 'anon can read user_states';
  exception when insufficient_privilege then null;
  end;
end;
$$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub', '61000000-0000-0000-0000-000000000001', true);

do $$
declare
  v_version bigint;
begin
  if (select data->>'fixture' from public.user_states where user_id = auth.uid()) is distinct from 'a' then
    raise exception 'A cannot read its workspace';
  end if;
  if exists (select 1 from public.user_states where user_id = '61000000-0000-0000-0000-000000000002') then
    raise exception 'A can read the workspace belonging to B';
  end if;
  update public.user_states set data = '{"fixture":"a-updated"}', version = 2
    where user_id = auth.uid() and version = 1
    returning version into v_version;
  if not found or v_version <> 2 then raise exception 'A cannot update its workspace'; end if;

  -- Số version client gửi bị bỏ qua: server tự tăng đúng 1 và trả về qua returning.
  update public.user_states set data = '{"fixture":"a-again"}', version = 999
    where user_id = auth.uid() and version = 2
    returning version into v_version;
  if not found or v_version <> 3 then raise exception 'client version was trusted: %', v_version; end if;
  update public.user_states set data = '{"fixture":"a-stale"}', version = 3
    where user_id = auth.uid() and version = 2;
  if found then raise exception 'stale version overwrote the workspace'; end if;

  -- Dữ liệu quá cỡ bị từ chối.
  begin
    update public.user_states set data = jsonb_build_object('blob', repeat('x', 2100000)) where user_id = auth.uid();
    raise exception 'oversized workspace accepted';
  exception when check_violation then null;
  end;
  if (select version from public.user_states where user_id = auth.uid()) <> 3 then
    raise exception 'rejected write changed the version';
  end if;

  if exists (select 1 from public.profiles where user_id = '61000000-0000-0000-0000-000000000002') then
    raise exception 'A can read the profile belonging to B';
  end if;
end;
$$;

select set_config('request.jwt.claim.sub', '61000000-0000-0000-0000-000000000002', true);

do $$
begin
  if (select data->>'fixture' from public.user_states where user_id = auth.uid()) is distinct from 'b' then
    raise exception 'B cannot read its workspace';
  end if;
  if exists (select 1 from public.user_states where user_id = '61000000-0000-0000-0000-000000000001') then
    raise exception 'B can read the workspace belonging to A';
  end if;
  if has_column_privilege('authenticated', 'public.profiles', 'ai_trial_exempt', 'UPDATE')
     or has_column_privilege('authenticated', 'public.profiles', 'feedback_bonus_granted', 'UPDATE')
     or has_column_privilege('authenticated', 'public.profiles', 'ai_credits', 'UPDATE') then
    raise exception 'Signed-in clients can change their trial settings';
  end if;
end;
$$;

-- Phiên ẩn danh (provider Anonymous lỡ bật) không đọc ghi được dữ liệu đồng bộ và không gửi được góp ý.
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.jwt.claims', '{"sub":"61000000-0000-0000-0000-000000000001","role":"authenticated","is_anonymous":true}', true);

do $$
begin
  if auth.uid() is distinct from '61000000-0000-0000-0000-000000000001' then
    raise exception 'test setup: claims not read';
  end if;
  if exists (select 1 from public.user_states) then
    raise exception 'anonymous session can read a workspace';
  end if;
  update public.user_states set data = '{"fixture":"anon"}' where user_id = auth.uid();
  if found then raise exception 'anonymous session can update a workspace'; end if;
  delete from public.user_states where user_id = auth.uid();
  if found then raise exception 'anonymous session can delete a workspace'; end if;
  if public.submit_beta_feedback('idea', null, 'Một góp ý đủ dài từ phiên ẩn danh.', null, null, 'mobile') then
    raise exception 'anonymous session can send feedback';
  end if;
end;
$$;

select set_config('request.jwt.claims', '', true);
select set_config('request.jwt.claim.sub', '61000000-0000-0000-0000-000000000001', true);

-- Góp ý: câu ngắn không có thưởng; góp ý đầu tiên từ 20 ký tự được +5 lượt, chỉ một lần.
do $$
begin
  if (select ai_credits from public.profiles where user_id = auth.uid()) <> 10
     or (select feedback_bonus_granted from public.profiles where user_id = auth.uid()) then
    raise exception 'test setup: fresh profile';
  end if;
  if not public.submit_beta_feedback('idea', null, 'Ngắn quá', null, null, 'desktop') then
    raise exception 'short feedback rejected';
  end if;
  if (select ai_credits from public.profiles where user_id = auth.uid()) <> 10 then
    raise exception 'short feedback earned the bonus';
  end if;
end;
$$;

-- Tin app dựng sẵn khi liên hệ mua gói không phải góp ý: không được tặng lượt.
reset role;
delete from public.feedback where user_id = '61000000-0000-0000-0000-000000000001';
set local role authenticated;

do $$
begin
  if not public.submit_beta_feedback('idea', null, '[Mua gói] Gói Nhẹ (29.000đ/tháng, 60 lượt). Mã tài khoản: 6100-0000', 'a@example.invalid', '/tro-ly', 'desktop') then
    raise exception 'buy-plan request rejected';
  end if;
  if (select ai_credits from public.profiles where user_id = auth.uid()) <> 10
     or (select feedback_bonus_granted from public.profiles where user_id = auth.uid()) then
    raise exception 'buy-plan request earned the feedback bonus';
  end if;
end;
$$;

reset role;
update public.feedback set created_at = created_at - interval '2 minutes' where user_id = '61000000-0000-0000-0000-000000000001';
set local role authenticated;

do $$
begin
  if not public.submit_beta_feedback('bug', 2::smallint, 'Nút xếp lịch ở Hộp việc bị che trên điện thoại.', 'a@example.invalid', '/hop-viec', 'mobile') then
    raise exception 'long feedback rejected';
  end if;
  if (select ai_credits from public.profiles where user_id = auth.uid()) <> 15
     or not (select feedback_bonus_granted from public.profiles where user_id = auth.uid()) then
    raise exception 'first long feedback did not earn the bonus';
  end if;
end;
$$;

reset role;
update public.feedback set created_at = created_at - interval '2 minutes' where user_id = '61000000-0000-0000-0000-000000000001';
set local role authenticated;

do $$
begin
  if not public.submit_beta_feedback('idea', null, 'Thêm chế độ tối cho trang Nhật ký nữa nhé.', null, null, 'desktop') then
    raise exception 'third feedback rejected';
  end if;
  if (select ai_credits from public.profiles where user_id = auth.uid()) <> 15 then
    raise exception 'feedback bonus granted twice';
  end if;
  -- Đã đủ 3 góp ý trong ngày.
  if public.submit_beta_feedback('idea', null, 'Góp ý thứ tư trong cùng một ngày.', null, null, 'desktop') then
    raise exception 'per-user daily feedback limit';
  end if;
end;
$$;

reset role;

-- Xóa tài khoản: gỡ liên hệ, ẩn danh sổ lượt nhưng giữ chi phí, rồi xóa auth user kéo theo dữ liệu.
do $$
declare
  a uuid := '61000000-0000-0000-0000-000000000001';
  v_req uuid := gen_random_uuid();
begin
  insert into public.beta_ai_turns
    (user_id, request_id, lease_id, ip_hash, day, admitted_at, expires_at, reserved_micros, used_micros, settled_at)
  values (a, v_req, gen_random_uuid(), repeat('f', 64), current_date, now(), now(), 4321, 4321, now());
  if public.prepare_account_deletion(a) is not true then raise exception 'prepare deletion failed'; end if;
  if exists (select 1 from public.feedback where user_id = a and contact is not null) then
    raise exception 'feedback contact kept';
  end if;
  if exists (select 1 from public.beta_ai_turns where user_id = a) then
    raise exception 'turn ledger still linked to the account';
  end if;
  if exists (select 1 from public.beta_ai_turns where request_id = v_req) then
    raise exception 'turn ledger kept the client request id';
  end if;
  if not exists (
    select 1 from public.beta_ai_turns
    where user_id = '00000000-0000-0000-0000-000000000000' and used_micros = 4321 and ip_hash = ''
  ) then raise exception 'anonymized spend lost'; end if;

  delete from auth.users where id = a;
  if exists (select 1 from public.user_states where user_id = a) or exists (select 1 from public.profiles where user_id = a) then
    raise exception 'account data kept after deletion';
  end if;
  if exists (select 1 from public.feedback where user_id = a) then
    raise exception 'feedback still linked after deletion';
  end if;
  if exists (
    select 1 from pg_constraint
    where conrelid = 'public.ai_device_claims'::regclass and contype = 'f'
  ) then raise exception 'device claims still cascade with the account'; end if;
end;
$$;

rollback;
