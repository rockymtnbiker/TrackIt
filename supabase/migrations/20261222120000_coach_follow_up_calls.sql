-- Coach booking: follow-up calls (docs/coach-booking.md). Run in the Supabase SQL editor after
-- 20261221120000_coach_week_full.sql.
--
-- Data it changes when this file runs: adds coach_bookings.kind; every existing row gets 'first'
-- (all bookings so far are Level up calls). Nothing is deleted or overwritten.
-- When create_pending_coach_booking is called (as before): the caller's earlier pending rows, and
-- anyone's pending rows older than one day, are deleted. Booked rows are never touched.
--
-- 1. coach_bookings.kind: 'first' (Level up) or 'follow_up' (the next-call event).
-- 2. create_pending_coach_booking gains a fourth parameter kind (default 'first'), so the current
--    app's three-argument call still works. New refusals:
--      no_first_call          follow_up without an earlier Level up call that has ended
--      already_had_first_call first when a Level up call was already booked
--    A follow-up goes to the coach of the caller's most recent booked call; a first call to
--    'brittany' (the test launch coach).
-- 3. coach_week_full counts only Level up calls: Cal.com's weekly limit of 10 is on the Level up
--    event, and follow-ups are a separate event with their own limits.

begin;

-- 1. kind ---------------------------------------------------------------------------------------

alter table public.coach_bookings
  add column if not exists kind text not null default 'first';

alter table public.coach_bookings
  drop constraint if exists coach_bookings_kind_check;
alter table public.coach_bookings
  add constraint coach_bookings_kind_check check (kind in ('first', 'follow_up'));

-- 2. create_pending_coach_booking ---------------------------------------------------------------

drop function if exists public.create_pending_coach_booking(uuid, jsonb, text);
drop function if exists public.create_pending_coach_booking(uuid, jsonb, text, text);

create function public.create_pending_coach_booking(
  goal_id uuid,
  goal_snapshot jsonb,
  note text,
  kind text default 'first'
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  -- The test launch coach for Level up calls.
  c_first_coach constant text := 'brittany';
  -- A call with no end time counts as ended this long after its start.
  c_call_length constant interval := interval '20 minutes';
  v_user uuid := auth.uid();
  v_age text;
  v_kind text := coalesce(nullif(btrim(create_pending_coach_booking.kind), ''), 'first');
  v_goal uuid := create_pending_coach_booking.goal_id;
  v_snapshot jsonb := create_pending_coach_booking.goal_snapshot;
  v_note text := nullif(btrim(coalesce(create_pending_coach_booking.note, '')), '');
  v_coach text;
  v_id uuid;
begin
  if v_user is null then
    raise exception 'not_signed_in';
  end if;

  if v_kind not in ('first', 'follow_up') then
    raise exception 'bad_kind';
  end if;

  select p.age_range into v_age from public.profiles p where p.id = v_user;
  if v_age is null or btrim(v_age) not in ('18_24', '25_34', '35_49', '50_plus') then
    raise exception 'not_adult';
  end if;

  if exists (
    select 1
    from public.coach_bookings b
    where b.user_id = v_user
      and b.status = 'booked'
      and (b.ends_at is null or b.ends_at > now())
  ) then
    raise exception 'already_booked';
  end if;

  if v_kind = 'first' then
    if exists (
      select 1
      from public.coach_bookings b
      where b.user_id = v_user
        and b.status = 'booked'
        and b.kind = 'first'
    ) then
      raise exception 'already_had_first_call';
    end if;
    v_coach := c_first_coach;
  else
    if not exists (
      select 1
      from public.coach_bookings b
      where b.user_id = v_user
        and b.status = 'booked'
        and b.kind = 'first'
        and coalesce(b.ends_at, b.starts_at + c_call_length) < now()
    ) then
      raise exception 'no_first_call';
    end if;
    -- The same coach as the most recent booked call.
    select b.coach_slug into v_coach
    from public.coach_bookings b
    where b.user_id = v_user
      and b.status = 'booked'
    order by b.starts_at desc nulls last
    limit 1;
  end if;

  if v_goal is not null then
    if not exists (
      select 1
      from public.goals g
      where g.id = v_goal
        and g.user_id = v_user
        and g.deleted_at is null
    ) then
      raise exception 'goal_not_found';
    end if;
    if v_snapshot is null or jsonb_typeof(v_snapshot) <> 'object' then
      raise exception 'bad_snapshot';
    end if;
    if octet_length(v_snapshot::text) > 20000 then
      raise exception 'snapshot_too_large';
    end if;
  else
    -- "Not sure yet": only the note is sent.
    v_snapshot := null;
  end if;

  if v_note is not null and char_length(v_note) > 500 then
    raise exception 'note_too_long';
  end if;

  delete from public.coach_bookings b
  where b.status = 'pending'
    and (b.user_id = v_user or b.created_at < now() - interval '1 day');

  insert into public.coach_bookings (user_id, coach_slug, kind, goal_id, goal_snapshot, note, status)
  values (v_user, v_coach, v_kind, v_goal, v_snapshot, v_note, 'pending')
  returning id into v_id;

  return v_id;
end;
$$;

revoke execute on function public.create_pending_coach_booking(uuid, jsonb, text, text) from public, anon;
grant execute on function public.create_pending_coach_booking(uuid, jsonb, text, text) to authenticated;

-- 3. coach_week_full: Level up calls only ------------------------------------------------------

create or replace function public.coach_week_full(coach_slug text)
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

  -- Only Level up calls: follow-ups are a separate Cal.com event with their own limits.
  select count(*) into v_count
  from public.coach_bookings b
  where b.coach_slug = coach_week_full.coach_slug
    and b.kind = 'first'
    and b.status = 'booked'
    and b.starts_at >= v_week_start
    and b.starts_at < v_week_end;

  return v_count >= c_weekly_limit;
end;
$$;

-- create or replace keeps the grants from 20261221120000; restated here so a fresh run matches.
revoke execute on function public.coach_week_full(text) from public, anon;
grant execute on function public.coach_week_full(text) to authenticated;

commit;
