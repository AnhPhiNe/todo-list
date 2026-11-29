-- Hai tài khoản thử trong cùng một giao dịch. Dữ liệu mẫu bị hoàn tác ở cuối.
begin;

insert into auth.users (id, email) values
  ('61000000-0000-0000-0000-000000000001', 'preview-a@example.invalid'),
  ('61000000-0000-0000-0000-000000000002', 'preview-b@example.invalid');
insert into public.user_states (user_id, data) values
  ('61000000-0000-0000-0000-000000000001', '{"fixture":"a"}'),
  ('61000000-0000-0000-0000-000000000002', '{"fixture":"b"}');

set local role authenticated;
select set_config('request.jwt.claim.sub', '61000000-0000-0000-0000-000000000001', true);

do $$
begin
  if (select data->>'fixture' from public.user_states where user_id = auth.uid()) is distinct from 'a' then
    raise exception 'A cannot read its workspace';
  end if;
  if exists (select 1 from public.user_states where user_id = '61000000-0000-0000-0000-000000000002') then
    raise exception 'A can read the workspace belonging to B';
  end if;
  update public.user_states set data = '{"fixture":"a-updated"}', version = 2
    where user_id = auth.uid() and version = 1;
  if not found then raise exception 'A cannot update its workspace'; end if;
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
  if has_column_privilege('authenticated', 'public.profiles', 'ai_trial_exempt', 'UPDATE') then
    raise exception 'Signed-in clients can change their trial exemption';
  end if;
end;
$$;

rollback;
