-- Coach booking, step 3 (docs/coach-booking.md): the function screen 23b calls on Continue.
-- Run in the Supabase SQL editor after 20261219120000_coach_bookings.sql.
--
-- Data it changes when called (not when this file runs): the caller's own earlier pending
-- coach_bookings rows, and anyone's pending rows older than one day, are deleted. A pending row is
-- one Cal.com never confirmed, so nothing booked is touched.
--
-- Refusals (the exception message is the code; the app turns each into one calm line):
--   not_signed_in, not_adult, already_booked, goal_not_found, note_too_long, snapshot_too_large,
--   bad_snapshot

begin;

drop function if exists public.create_pending_coach_booking(uuid, jsonb, text);

create function public.create_pending_coach_booking(
  goal_id uuid,
  goal_snapshot jsonb,
  note text
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_age text;
  v_goal uuid := create_pending_coach_booking.goal_id;
  v_snapshot jsonb := create_pending_coach_booking.goal_snapshot;
  v_note text := nullif(btrim(coalesce(create_pending_coach_booking.note, '')), '');
  v_id uuid;
begin
  if v_user is null then
    raise exception 'not_signed_in';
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

  insert into public.coach_bookings (user_id, coach_slug, goal_id, goal_snapshot, note, status)
  values (v_user, 'brittany', v_goal, v_snapshot, v_note, 'pending')
  returning id into v_id;

  return v_id;
end;
$$;

revoke execute on function public.create_pending_coach_booking(uuid, jsonb, text) from public, anon;
grant execute on function public.create_pending_coach_booking(uuid, jsonb, text) to authenticated;

commit;
