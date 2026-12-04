-- Slice 16a-1: one screen-name change every 30 days (boards 65, 65b), enforced on the server.
-- Run in the Supabase SQL editor after 20261203130000_screen_name_and_birthdate.sql. Safe to re-run.
-- No columns added or dropped, and no rows changed. Replaces protect_profile_identity only.
--
-- Same function as in 20261203130000 (as it ran in Supabase), with one new rule:
--   - A signed-in user who changes an existing screen_name within 30 days of the last change
--     (screen_name_changed_at) is refused with the message 'screen_name_locked'. The app shows
--     the locked state and its date; the server is the real guarantee.
--   - The first choice (old screen_name null) is always allowed and does not start the clock.
--   - A profile with no screen_name_changed_at (never changed since the first choice) is free.
--   - The SQL editor and the service role have no auth.uid(), so support can still fix a name.

begin;

create or replace function public.protect_profile_identity()
returns trigger
language plpgsql
as $$
begin
  if auth.uid() is null then
    return new;
  end if;

  if old.birthdate is not null then
    new.birthdate := old.birthdate;
    new.age_range := old.age_range;
  end if;

  if old.screen_name is not null and new.screen_name is distinct from old.screen_name then
    if old.screen_name_changed_at is not null
      and old.screen_name_changed_at > now() - interval '30 days' then
      raise exception 'screen_name_locked'
        using errcode = 'P0001',
              detail = 'Next change allowed after '
                || to_char(old.screen_name_changed_at + interval '30 days', 'YYYY-MM-DD"T"HH24:MI:SSOF');
    end if;
    new.screen_name_changed_at := now();
  else
    new.screen_name_changed_at := old.screen_name_changed_at;
  end if;

  return new;
end;
$$;

-- The trigger itself is unchanged; recreated so this file stands on its own.
drop trigger if exists profiles_protect_identity on public.profiles;
create trigger profiles_protect_identity
  before update on public.profiles
  for each row
  execute function public.protect_profile_identity();

commit;

-- Rollback: rerun section 1 of 20261203130000_screen_name_and_birthdate.sql (the version without
-- the 30-day check).
