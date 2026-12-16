-- Coach booking, step 6 (docs/coach-booking.md): is this coach's week full? Screen 23c.
-- Run in the Supabase SQL editor after 20261220120000_create_pending_coach_booking.sql.
-- Adds one read-only function; changes no data. It returns only true or false, never rows.

begin;

drop function if exists public.coach_week_full(text);

create function public.coach_week_full(coach_slug text)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  -- The weekly limit MUST match the Level up event's weekly booking limit in Cal.com
  -- (and COACH_WEEKLY_LIMIT in src/constants/coach.ts).
  c_weekly_limit constant integer := 10;
  -- Weeks run Monday 00:00 to the next Monday 00:00 in this time zone.
  c_time_zone constant text := 'America/Denver';
  v_week_start timestamptz;
  v_week_end timestamptz;
  v_count integer;
begin
  if auth.uid() is null then
    raise exception 'not_signed_in';
  end if;

  -- date_trunc('week', ...) is Monday 00:00 of the local week; turn it back into an instant.
  -- The end is worked out in local time too, so a daylight saving week is still Monday to Monday.
  v_week_start := date_trunc('week', now() at time zone c_time_zone) at time zone c_time_zone;
  v_week_end :=
    (date_trunc('week', now() at time zone c_time_zone) + interval '7 days') at time zone c_time_zone;

  select count(*) into v_count
  from public.coach_bookings b
  where b.coach_slug = coach_week_full.coach_slug
    and b.status = 'booked'
    and b.starts_at >= v_week_start
    and b.starts_at < v_week_end;

  return v_count >= c_weekly_limit;
end;
$$;

revoke execute on function public.coach_week_full(text) from public, anon;
grant execute on function public.coach_week_full(text) to authenticated;

commit;
