-- Hai tài khoản thử trong cùng một giao dịch. Dữ liệu mẫu bị hoàn tác ở cuối. Nên chạy ở cơ sở dữ liệu thử, không chạy trên bản thật.
begin;
insert into auth.users (id, email, created_at) values
  ('65000000-0000-0000-0000-000000000001', 'dung-a@example.invalid', now() - interval '8 days'),
  ('65000000-0000-0000-0000-000000000002', 'dung-b@example.invalid', now() - interval '8 days');
do $$
begin
  if exists (select 1 from unnest(array['usage_days', 'usage_report', 'usage_retention']) t, unnest(array['anon', 'authenticated']) r,
             unnest(array['select', 'insert', 'update', 'delete']) p where has_table_privilege(r, 'public.' || t, p)) then raise exception 'direct access'; end if;
  if has_function_privilege('anon', 'public.track_usage(text,boolean,integer,integer,integer,text[])', 'execute') then raise exception 'anon can call'; end if;
end;
$$;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"65000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select public.track_usage('web', true, 2, 25, 1, array['lich', 'hom-nay', 'phong/ab12', 'Khám bệnh', null]);
select public.track_usage('web', false, 1, 50, -4, array['muc-tieu', 'lich']);
select public.track_usage('android', true, 1, 50, 0, null);
select public.track_usage('khac', true, 1, 1, 1, null);
reset role;
do $$
declare u public.usage_days; r record;
begin
  if (select count(*) from public.usage_days) <> 2 then raise exception 'rows'; end if;
  select * into u from public.usage_days where app = 'web';
  if u.opens <> 1 or u.tasks_done <> 1 or u.focus_minutes <> 50 or u.habits_done <> 0 or u.pages <> array['hom-nay', 'lich', 'muc-tieu'] then raise exception 'row %', u; end if;
  select * into r from public.usage_report limit 1;
  if r.nguoi_dung <> 1 or r.dung_web <> 1 or r.dung_android <> 1 or r.nguoi_tap_trung <> 1 or r.nguoi_giu_thoi_quen <> 0 then raise exception 'report %', r; end if;
  select sum(so_nguoi) as n, sum(con_dung_tuan_2) as t2, sum(quay_lai_trong_tuan_dau) as t1 into r from public.usage_retention;
  if r.n <> 2 or r.t2 <> 1 or r.t1 <> 0 then raise exception 'retention %', r; end if;
  delete from auth.users where id = '65000000-0000-0000-0000-000000000001';
  if exists (select 1 from public.usage_days) then raise exception 'kept after account deletion'; end if;
end;
$$;
rollback;
