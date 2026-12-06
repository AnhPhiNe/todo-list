-- Góp ý của khách (migration 20261206090000_guest_feedback.sql): chỉ ghi qua hàm, không đọc lại, có chặn spam.
-- Chạy sau khi áp các migration lên DB kiểm thử. Hoàn tác toàn bộ dữ liệu mẫu ở cuối.
-- Các ca đặt sổ đếm về trạng thái biết trước (xóa sổ trong giao dịch) nên không phụ thuộc dữ liệu cũ.
-- Gần nửa đêm giờ Việt Nam, các bước lùi giờ 2 phút có thể rơi sang ngày trước; chạy lại nếu ca trần ngày báo lỗi.
begin;

-- 1. Quyền và thuộc tính.
do $$
begin
  if not has_function_privilege('anon', 'public.submit_guest_feedback(text,smallint,text,text,text,text,text)', 'execute') then
    raise exception 'anon must execute submit_guest_feedback';
  end if;
  if has_function_privilege('authenticated', 'public.submit_guest_feedback(text,smallint,text,text,text,text,text)', 'execute')
     or has_function_privilege('anon', 'public.submit_beta_feedback(text,smallint,text,text,text,text)', 'execute')
     or has_table_privilege('anon', 'public.feedback', 'insert')
     or has_table_privilege('anon', 'public.feedback', 'select')
     or has_table_privilege('authenticated', 'public.feedback', 'insert')
     or has_table_privilege('authenticated', 'public.feedback', 'select')
     or has_table_privilege('anon', 'public.feedback_guest_log', 'select')
     or has_table_privilege('anon', 'public.feedback_guest_log', 'insert')
     or has_table_privilege('authenticated', 'public.feedback_guest_log', 'select')
     or has_table_privilege('authenticated', 'public.feedback_guest_log', 'insert') then
    raise exception 'unexpected grant';
  end if;
  if exists (
    select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'submit_guest_feedback'
      and (not p.prosecdef or not coalesce('search_path=""' = any(p.proconfig), false))
  ) then raise exception 'function must be security definer with empty search_path'; end if;
  if not (select relrowsecurity from pg_class where oid = 'public.feedback_guest_log'::regclass) then
    raise exception 'rls off';
  end if;
  if not exists (select 1 from vault.decrypted_secrets where name = 'feedback_guest_salt' and coalesce(decrypted_secret, '') <> '') then
    raise exception 'feedback_guest_salt missing from Vault';
  end if;
  -- Sổ đếm và góp ý của khách hôm nay về 0 để các ca bên dưới xác định.
  delete from public.feedback_guest_log;
  delete from public.feedback where guest;
end;
$$;

-- 2. Khách gửi được; không đọc lại được; dữ liệu hỏng bị từ chối.
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select set_config('request.jwt.claim.sub', '', true);
select set_config('request.headers', '{"x-forwarded-for":"203.0.113.7, 10.0.0.1"}', true);
do $$
declare
  v text;
begin
  v := public.submit_guest_feedback('idea', 2::smallint, '  Ứng dụng gọn, mong có thêm chế độ tối.  ', ' @nhip_guest ', '/hom-nay', 'mobile', 'device-guest-1');
  if v <> 'ok' then raise exception 'first guest feedback: %', v; end if;

  -- Không đọc lại: anon không có quyền SELECT trên feedback và sổ đếm.
  begin
    perform 1 from public.feedback limit 1;
    raise exception 'anon can read feedback';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.feedback_guest_log limit 1;
    raise exception 'anon can read guest log';
  exception when insufficient_privilege then null;
  end;
  -- Không chèn thẳng được.
  begin
    insert into public.feedback (kind, message) values ('idea', 'chèn thẳng');
    raise exception 'anon can insert feedback directly';
  exception when insufficient_privilege then null;
  end;

  -- Kiểm dữ liệu trước giới hạn tần suất: các ca hỏng đều trả 'invalid'.
  if public.submit_guest_feedback('spam', null, 'Nội dung hợp lệ', null, '/', 'mobile', null) <> 'invalid' then raise exception 'kind'; end if;
  if public.submit_guest_feedback('idea', 7::smallint, 'Nội dung hợp lệ', null, '/', 'mobile', null) <> 'invalid' then raise exception 'mood'; end if;
  if public.submit_guest_feedback('idea', null, '  a ', null, '/', 'mobile', null) <> 'invalid' then raise exception 'too short'; end if;
  if public.submit_guest_feedback('idea', null, repeat('x', 1501), null, '/', 'mobile', null) <> 'invalid' then raise exception 'too long'; end if;
  if public.submit_guest_feedback('idea', null, 'xem https://a.example http://b.example www.c.example', null, '/', 'mobile', null) <> 'invalid' then
    raise exception 'too many links';
  end if;
  if public.submit_guest_feedback('idea', null, 'Nội dung hợp lệ', repeat('c', 161), '/', 'mobile', null) <> 'invalid' then raise exception 'contact'; end if;
  if public.submit_guest_feedback('idea', null, 'Nội dung hợp lệ', null, 'https://evil.example', 'mobile', null) <> 'invalid' then raise exception 'page'; end if;
  if public.submit_guest_feedback('idea', null, 'Nội dung hợp lệ', null, '/', 'tablet', null) <> 'invalid' then raise exception 'viewport'; end if;
  if public.submit_guest_feedback('idea', null, 'Nội dung hợp lệ', null, '/', 'mobile', repeat('d', 129)) <> 'invalid' then raise exception 'device'; end if;

  -- Cùng IP, thiết bị khác, ngay sau đó: chặn theo phút.
  v := public.submit_guest_feedback('bug', null, 'Gửi lại ngay từ máy khác.', null, '/', 'desktop', 'device-guest-2');
  if v <> 'slow_down' then raise exception 'ip per-minute: %', v; end if;
end;
$$;

-- Cùng thiết bị, IP khác, ngay sau đó: chặn theo phút.
select set_config('request.headers', '{"cf-connecting-ip":"198.51.100.20"}', true);
do $$
begin
  if public.submit_guest_feedback('bug', null, 'Đổi mạng rồi gửi tiếp.', null, '/', 'mobile', 'device-guest-1') <> 'slow_down' then
    raise exception 'device per-minute';
  end if;
end;
$$;

-- 3. Hàng đã lưu: user_id null, guest = true, đã cắt khoảng trắng; sổ chỉ giữ băm.
reset role;
do $$
begin
  if (select count(*) from public.feedback where guest) <> 1 then raise exception 'guest row count'; end if;
  if not exists (
    select 1 from public.feedback
    where guest and user_id is null and kind = 'idea' and mood = 2 and contact = '@nhip_guest' and page = '/hom-nay'
      and viewport = 'mobile' and message = 'Ứng dụng gọn, mong có thêm chế độ tối.'
  ) then raise exception 'guest row content'; end if;
  if (select count(*) from public.feedback_guest_log) <> 1 then raise exception 'log count'; end if;
  if exists (
    select 1 from public.feedback_guest_log
    where ip_hash is null or device_hash is null or feedback_id is null
       or ip_hash like '%203.0.113.7%' or device_hash like '%device-guest%'
  ) then raise exception 'log must hold hashes only'; end if;
  -- IP lấy phần tử đầu của x-forwarded-for: băm khác nhau giữa hai IP.
  update public.feedback_guest_log set created_at = created_at - interval '2 minutes';
end;
$$;

-- 4. Trần ngày theo IP: 3 lượt/ngày dù đổi thiết bị.
set local role anon;
select set_config('request.headers', '{"x-forwarded-for":"203.0.113.7"}', true);
do $$
begin
  if public.submit_guest_feedback('idea', null, 'Lượt thứ hai trong ngày.', null, '/', 'mobile', 'device-guest-3') <> 'ok' then
    raise exception 'second ok';
  end if;
end;
$$;
reset role;
update public.feedback_guest_log set created_at = created_at - interval '2 minutes';
set local role anon;
select set_config('request.headers', '{"x-forwarded-for":"203.0.113.7"}', true);
do $$
begin
  if public.submit_guest_feedback('idea', null, 'Lượt thứ ba trong ngày.', null, '/', 'mobile', 'device-guest-4') <> 'ok' then
    raise exception 'third ok';
  end if;
end;
$$;
reset role;
update public.feedback_guest_log set created_at = created_at - interval '2 minutes';
set local role anon;
select set_config('request.headers', '{"x-forwarded-for":"203.0.113.7"}', true);
do $$
declare
  v text;
begin
  v := public.submit_guest_feedback('idea', null, 'Lượt thứ tư trong ngày.', null, '/', 'mobile', 'device-guest-5');
  if v <> 'slow_down' then raise exception 'ip daily cap: %', v; end if;
end;
$$;

-- 5. Tài khoản đăng nhập (kể cả phiên ẩn danh) không gọi được hàm của khách.
reset role;
set local role authenticated;
select set_config('request.jwt.claim.sub', '65000000-0000-0000-0000-000000000001', true);
do $$
begin
  perform public.submit_guest_feedback('idea', null, 'Tài khoản đi đường của khách.', null, '/', 'mobile', null);
  raise exception 'authenticated can call guest feedback';
exception when insufficient_privilege then null;
end;
$$;
-- Có sub trong JWT thì hàm từ chối dù role là anon.
reset role;
set local role anon;
do $$
begin
  if public.submit_guest_feedback('idea', null, 'Có sub nhưng role anon.', null, '/', 'mobile', null) <> 'signed_in' then
    raise exception 'sub must use submit_beta_feedback';
  end if;
end;
$$;
select set_config('request.jwt.claim.sub', '', true);

-- 6. Trần cứng toàn bộ khách: 10 lượt/10 phút và 100 lượt/ngày. Ghi sổ giả bằng chủ DB.
reset role;
savepoint burst;
insert into public.feedback_guest_log (created_at) select clock_timestamp() - interval '1 minute' from generate_series(1, 10);
set local role anon;
select set_config('request.headers', '{"x-forwarded-for":"192.0.2.10"}', true);
do $$
declare
  v text;
begin
  v := public.submit_guest_feedback('idea', null, 'Đợt tràn trong 10 phút.', null, '/', 'mobile', 'device-burst');
  if v <> 'busy' then raise exception 'burst cap: %', v; end if;
end;
$$;
reset role;
rollback to savepoint burst;

savepoint daily;
insert into public.feedback_guest_log (created_at)
select greatest(
  date_trunc('day', clock_timestamp() at time zone 'Asia/Ho_Chi_Minh') at time zone 'Asia/Ho_Chi_Minh',
  clock_timestamp() - interval '30 minutes'
)
from generate_series(1, 100);
set local role anon;
select set_config('request.headers', '{"x-forwarded-for":"192.0.2.11"}', true);
do $$
declare
  v text;
begin
  v := public.submit_guest_feedback('idea', null, 'Đã đủ 100 góp ý của khách hôm nay.', null, '/', 'mobile', 'device-daily');
  if v <> 'busy' then raise exception 'daily guest cap: %', v; end if;
end;
$$;
reset role;
rollback to savepoint daily;

-- 7. Sổ tự dọn hàng cũ hơn 2 ngày.
insert into public.feedback_guest_log (created_at) values (clock_timestamp() - interval '3 days');
set local role anon;
select set_config('request.headers', '{"x-forwarded-for":"192.0.2.12"}', true);
do $$
begin
  if public.submit_guest_feedback('feeling', null, 'Một người khách mới.', null, '/', 'desktop', 'device-new') <> 'ok' then
    raise exception 'new guest ok';
  end if;
end;
$$;
reset role;
do $$
begin
  if exists (select 1 from public.feedback_guest_log where created_at < clock_timestamp() - interval '2 days') then
    raise exception 'old log rows not purged';
  end if;
end;
$$;

rollback;
