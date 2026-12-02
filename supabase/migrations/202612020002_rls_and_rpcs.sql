-- Enable authenticated RLS policies and safe RPCs so Vercel Serverless Functions
-- can operate with caller JWT + anon/publishable key without requiring service_role.

drop policy if exists "Users can view own bookings" on public.bookings;
create policy "Users can view own bookings"
  on public.bookings
  for select
  to authenticated
  using ( (select auth.uid()) = user_id );

drop policy if exists "Users can create own bookings" on public.bookings;
create policy "Users can create own bookings"
  on public.bookings
  for insert
  to authenticated
  with check ( (select auth.uid()) = user_id );

create or replace function public.get_public_schedule(
  p_day_start timestamptz,
  p_day_end timestamptz,
  p_room_id text default null
)
returns table (
  id uuid,
  room_id text,
  title text,
  start_at timestamptz,
  end_at timestamptz,
  is_mine boolean
)
language sql
security definer
set search_path = public, pg_temp
as $$
  select
    b.id,
    b.room_id,
    b.title,
    b.start_at,
    b.end_at,
    (b.user_id = (select auth.uid())) as is_mine
  from public.bookings b
  where b.status = 'active'
    and b.start_at < p_day_end
    and b.end_at > p_day_start
    and (p_room_id is null or b.room_id = p_room_id)
  order by b.start_at asc;
$$;

revoke all on function public.get_public_schedule(timestamptz, timestamptz, text) from public;
grant execute on function public.get_public_schedule(timestamptz, timestamptz, text) to anon, authenticated;

create or replace function public.cancel_booking_for_user(
  p_booking_id uuid,
  p_now timestamptz default now()
)
returns table (
  outcome text,
  id uuid,
  room_id text,
  user_id uuid,
  title text,
  start_at timestamptz,
  end_at timestamptz,
  status text,
  created_at timestamptz,
  cancelled_at timestamptz
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := (select auth.uid());
  v_row public.bookings%rowtype;
begin
  if v_uid is null then
    outcome := 'unauthorized';
    return next;
    return;
  end if;

  select * into v_row
  from public.bookings b
  where b.id = p_booking_id
  for update;

  if not found then
    outcome := 'not_found';
    return next;
    return;
  end if;

  if v_row.user_id <> v_uid then
    outcome := 'forbidden';
    return next;
    return;
  end if;

  if v_row.status = 'cancelled' then
    outcome := 'already_cancelled';
    return next;
    return;
  end if;

  if v_row.end_at <= p_now then
    outcome := 'already_ended';
    return next;
    return;
  end if;

  update public.bookings
  set status = 'cancelled', cancelled_at = p_now
  where public.bookings.id = p_booking_id
  returning * into v_row;

  outcome := 'cancelled';
  id := v_row.id;
  room_id := v_row.room_id;
  user_id := v_row.user_id;
  title := v_row.title;
  start_at := v_row.start_at;
  end_at := v_row.end_at;
  status := v_row.status;
  created_at := v_row.created_at;
  cancelled_at := v_row.cancelled_at;
  return next;
end;
$$;

revoke all on function public.cancel_booking_for_user(uuid, timestamptz) from public;
grant execute on function public.cancel_booking_for_user(uuid, timestamptz) to authenticated;
