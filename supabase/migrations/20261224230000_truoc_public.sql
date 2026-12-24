-- Trước khi public: chặn dò mã phòng, giới hạn ảnh góp ý, không giới hạn số tài khoản mới dùng Trợ lý (24/12/2026).
-- Áp SAU 20261224210000_study_room_pin.sql, rồi đưa web mới lên ngay: web cũ gọi study_room_by_pin nên ô nhập mã phòng
-- tạm không dùng được cho tới khi tải bản mới. Link mời không ảnh hưởng.
begin;

-- 1. Mã phòng. Trước đây một lần gọi vừa đếm vừa trả kết quả: người gọi làm câu lệnh lỗi ở bước cuối thì lần đếm bị hoàn
-- tác mà câu báo lỗi vẫn nói đúng hay sai. Nay tách hai lần gọi: study_room_pin_try chỉ ghi lại và đếm, không nói gì;
-- study_room_pin_found chỉ đọc mã đã ghi. Làm hỏng lần gọi nào cũng không biết kết quả mà chưa bị đếm.
-- Hàm và bảng cũ để lại (migration chỉ thêm), nhưng không ai gọi được nữa.
revoke all on function public.study_room_by_pin(text) from public, anon, authenticated;

create table public.study_room_pin_asks (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- mã vừa nhập; null khi đã quá số lần, phải đợi
  pin text,
  since timestamptz not null default now(),
  tries integer not null default 0,
  day date not null,
  day_tries integer not null default 0
);
-- cả app cộng lại, không gắn với ai: nhiều tài khoản cùng dò, hay xóa rồi tạo lại tài khoản, vẫn bị đếm
create table public.study_room_pin_days (
  day date primary key,
  tries integer not null default 0
);
alter table public.study_room_pin_asks enable row level security;
alter table public.study_room_pin_days enable row level security;
revoke all on public.study_room_pin_asks, public.study_room_pin_days from public, anon, authenticated;

-- Mỗi tài khoản 10 lần trong 10 phút và 30 lần một ngày; cả app 3000 lần một ngày.
create function public.study_room_pin_try(p_pin text) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_user uuid := public.study_room_caller();
  v_today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  v_try public.study_room_pin_asks;
  v_all integer;
begin
  insert into public.study_room_pin_asks as t (user_id, day) values (v_user, v_today)
  on conflict (user_id) do update set
    since = case when t.since < now() - interval '10 minutes' then now() else t.since end,
    tries = case when t.since < now() - interval '10 minutes' then 0 else t.tries end,
    day = v_today,
    day_tries = case when t.day = v_today then t.day_tries else 0 end
  returning t.* into v_try;
  if v_try.tries < 10 and v_try.day_tries < 30 then
    insert into public.study_room_pin_days as d (day, tries) values (v_today, 1)
    on conflict (day) do update set tries = d.tries + 1 where d.tries < 3000
    returning d.tries into v_all;
  end if;
  if v_all is null then
    update public.study_room_pin_asks set pin = null where user_id = v_user;
  else
    update public.study_room_pin_asks set pin = left(coalesce(p_pin, ''), 6), tries = tries + 1, day_tries = day_tries + 1
     where user_id = v_user;
  end if;
end;
$$;

-- Kết quả của mã vừa nhập: {status: ok | broken | wait, code}. code là mã trong link, app đi tiếp bằng link như cũ.
create function public.study_room_pin_found() returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_pin text;
  v_code text;
begin
  select t.pin into v_pin from public.study_room_pin_asks t where t.user_id = public.study_room_caller();
  if not found then
    return jsonb_build_object('status', 'broken');
  end if;
  if v_pin is null then
    return jsonb_build_object('status', 'wait');
  end if;
  select r.code into v_code from public.study_rooms r where r.pin = v_pin;
  if not found then
    return jsonb_build_object('status', 'broken');
  end if;
  return jsonb_build_object('status', 'ok', 'code', v_code);
end;
$$;

revoke all on function public.study_room_pin_try(text), public.study_room_pin_found() from public, anon, authenticated;
grant execute on function public.study_room_pin_try(text), public.study_room_pin_found() to authenticated;

-- 2. Ảnh góp ý: mỗi người giữ tối đa 20 ảnh trên kho. Quá thì ảnh không tải lên, góp ý vẫn gửi được.
create function public.feedback_shots_left() returns boolean
language sql volatile security definer set search_path = ''
as $$
  select count(*) < 20 from storage.objects
   where bucket_id = 'feedback-shots' and name like (select auth.uid())::text || '/%'
$$;
revoke all on function public.feedback_shots_left() from public, anon, authenticated;
grant execute on function public.feedback_shots_left() to authenticated;

drop policy if exists feedback_shots_insert_own on storage.objects;
create policy feedback_shots_insert_own
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'feedback-shots'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and not coalesce(((select auth.jwt()) ->> 'is_anonymous')::boolean, false)
    and public.feedback_shots_left()
  );

-- 3. Không giới hạn số tài khoản mới dùng Trợ lý mỗi ngày (chủ dự án chốt 24/12). Cột là số nguyên nên đặt thật lớn.
-- Trần tiền giữ nguyên ở khóa OpenAI và beta_ai_switch.
alter table public.beta_ai_switch alter column new_trial_accounts_per_day set default 1000000;
update public.beta_ai_switch set new_trial_accounts_per_day = 1000000 where singleton;

-- 4. Bảng xếp hạng: chỉ nhận phiên học kết thúc trong 3 ngày qua (trước là 29 ngày), nên không thể gửi một lần cả tháng phiên
-- bịa để lên đầu bảng đều đặn. Máy mất mạng quá 3 ngày thì các phiên cũ hơn không vào bảng; giờ học trong app vẫn đủ.
create or replace function public.record_focus_session(
  p_client_id text,
  p_started_at timestamptz,
  p_ended_at timestamptz,
  p_minutes integer
) returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_old integer;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if p_client_id is null or p_client_id !~ '^f[a-z0-9]{6,40}$'
     or p_started_at is null or p_ended_at is null or p_minutes is null
     or p_minutes not between 1 and 600
     or p_ended_at <= p_started_at
     or p_ended_at > now() + interval '2 minutes'
     or p_ended_at - p_started_at > interval '24 hours'
     or extract(epoch from p_ended_at - p_started_at) < p_minutes * 60 - 60 then
    return 'invalid';
  end if;

  -- hai máy cùng gửi một lúc thì lần lượt từng phiên
  perform pg_advisory_xact_lock(hashtextextended('focus:' || v_user::text, 0));

  select minutes into v_old from public.focus_sessions
   where user_id = v_user and client_id = p_client_id;
  if found then
    -- chỉ bớt, không thêm
    if p_minutes < v_old then
      update public.focus_sessions set minutes = p_minutes
       where user_id = v_user and client_id = p_client_id;
    end if;
    return 'saved';
  end if;

  if p_ended_at < now() - interval '3 days' then
    return 'too_late';
  end if;
  -- cho lệch 1 phút vì hai phiên liền nhau có thể sát giây
  if exists (
    select 1 from public.focus_sessions
     where user_id = v_user
       and started_at < p_ended_at - interval '1 minute'
       and ended_at > p_started_at + interval '1 minute'
  ) then
    return 'overlap';
  end if;

  insert into public.focus_sessions (user_id, client_id, started_at, ended_at, minutes, day)
  values (v_user, p_client_id, p_started_at, p_ended_at, p_minutes,
          (p_started_at at time zone 'Asia/Ho_Chi_Minh')::date);
  return 'saved';
end;
$$;

-- 5. Xóa rồi tạo lại tài khoản trong ngày không làm mới 2 lần hoàn lượt: lúc xóa, số lần đã hoàn được giữ theo danh tính đã băm.
alter table public.trial_identity_claims
  add column if not exists refund_day date,
  add column if not exists refunds integer check (refunds >= 0);

create function public.beta_ai_refunds(p_user_id uuid, p_day date) returns integer
language sql stable security definer set search_path = ''
as $$
  select (select count(*) from public.beta_ai_turns
           where user_id = p_user_id and day = p_day and refunded and coalesce(model_calls, 1) > 0)::integer
       + coalesce((select max(refunds) from public.trial_identity_claims where user_id = p_user_id and refund_day = p_day), 0)
$$;
revoke all on function public.beta_ai_refunds(uuid, date) from public, anon, authenticated, service_role;

-- như 20261221090000, chỉ đổi cách đếm số lần hoàn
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
set search_path to ''
as $function$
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
    v_refund := p_refund and v_turn.trial_charged;
    -- Lượt đã gọi model (tốn tiền thật): mỗi ngày tối đa 2 lần hoàn cho một tài khoản.
    if v_refund and coalesce(p_model_calls, 1) > 0 and public.beta_ai_refunds(p_user_id, v_turn.day) >= 2 then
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
    if v_refund and v_turn.charged_daily then
      update public.profiles
      set ai_daily_used = greatest(0, ai_daily_used - v_turn.credits_charged), updated_at = clock_timestamp()
      where user_id = p_user_id and ai_daily_day = v_turn.day;
    elsif v_refund then
      update public.profiles set ai_used = greatest(0, ai_used - v_turn.credits_charged), updated_at = clock_timestamp()
      where user_id = p_user_id;
    end if;
  end if;
  select * into v_profile from public.profiles where user_id = p_user_id;
  if not found then return null; end if;
  return public.beta_ai_quota(v_profile);
end;
$function$;

-- như 20261224150000, chỉ đổi cách đếm số lần hoàn
create or replace function public.beta_ai_refund_stale(p_user_id uuid) returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_turn public.beta_ai_turns%rowtype;
  v_refund boolean;
begin
  for v_turn in
    select * from public.beta_ai_turns
     where user_id = p_user_id and settled_at is null and expires_at <= clock_timestamp()
     order by admitted_at for update
  loop
    v_refund := v_turn.trial_charged and public.beta_ai_refunds(p_user_id, v_turn.day) < 2;
    -- settled_at lấy mốc hết hạn để chi phí nằm đúng ngày của lượt
    update public.beta_ai_turns
       set used_micros = reserved_micros, settled_at = expires_at, refunded = v_refund
     where user_id = p_user_id and request_id = v_turn.request_id;
    if v_refund and v_turn.charged_daily then
      update public.profiles
         set ai_daily_used = greatest(0, ai_daily_used - v_turn.credits_charged), updated_at = clock_timestamp()
       where user_id = p_user_id and ai_daily_day = v_turn.day;
    elsif v_refund then
      update public.profiles set ai_used = greatest(0, ai_used - v_turn.credits_charged), updated_at = clock_timestamp()
       where user_id = p_user_id;
    end if;
  end loop;
end;
$$;

-- 6. Xóa tài khoản: như 20261201090000, thêm giữ số lần hoàn, bỏ đường dẫn ảnh góp ý và tin báo đồng bộ còn mang mã tài khoản.
create or replace function public.prepare_account_deletion(p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claimed date;
  v_today date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  v_refunds integer;
begin
  if p_user_id is null then
    return false;
  end if;
  perform 1 from public.beta_ai_switch where singleton for update;

  begin
    select trial_claimed_on into v_claimed
    from public.profiles
    where user_id = p_user_id
    for update;
    if found then
      perform public.trial_identity_apply(p_user_id, false);
      select trial_claimed_on into v_claimed
      from public.profiles
      where user_id = p_user_id;
      -- đọc trước khi ẩn danh sổ lượt ở dưới; gọi lại lần nữa (lần xóa trước hỏng) vẫn giữ số cũ
      v_refunds := public.beta_ai_refunds(p_user_id, v_today);
      perform public.trial_identity_register(p_user_id, v_claimed);
      update public.trial_identity_claims set refund_day = v_today, refunds = v_refunds where user_id = p_user_id;
    end if;
  exception when others then
    raise warning 'trial identity at account deletion failed: %', sqlstate;
  end;

  update public.feedback set contact = null, image_path = null where user_id = p_user_id;
  update public.beta_ai_turns
  set user_id = '00000000-0000-0000-0000-000000000000',
      request_id = gen_random_uuid(),
      lease_id = gen_random_uuid(),
      ip_hash = ''
  where user_id = p_user_id;
  -- tin báo đồng bộ mang mã tài khoản trong tên kênh; không có quyền xóa thì thôi, Supabase tự dọn sau vài ngày
  begin
    delete from realtime.messages where topic = 'nhip-state:' || p_user_id::text;
  exception when others then
    raise warning 'realtime cleanup at account deletion failed: %', sqlstate;
  end;
  return true;
end;
$$;

commit;
