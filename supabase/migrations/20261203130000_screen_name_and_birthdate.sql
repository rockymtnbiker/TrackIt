-- Slice B4a: screen name and birthdate at sign-up.
-- Run in the Supabase SQL editor after 20261203120000_version_2_foundation.sql. Safe to re-run.
-- No columns added or dropped, and no existing rows changed.

begin;

-- -----------------------------------------------------------------------------
-- 1. Protect age and screen-name fields from the user's own edits.
--    Works like profiles_keep_chat_banned_at: a signed-in user (auth.uid() is set) can update
--    their own profile, but these rules win. The SQL editor and the service role have no
--    auth.uid(), so support can still correct a birthdate by hand.
--
--    - birthdate: once set, it cannot be changed or cleared by the user.
--    - age_range: once a birthdate exists, age_range cannot be changed either. The app derives it
--      from the birthdate at sign-up, and the chat safety checks read it, so a teen must not be
--      able to switch it to an adult range on the Profile screen.
--    - screen_name_changed_at: stamped by the server only when an existing screen_name changes,
--      and never taken from the client. The first choice (old screen_name null) does not start
--      the 30-day clock. The 30-day rule will read this.
-- -----------------------------------------------------------------------------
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
    new.screen_name_changed_at := now();
  else
    new.screen_name_changed_at := old.screen_name_changed_at;
  end if;

  return new;
end;
$$;

drop trigger if exists profiles_protect_identity on public.profiles;
create trigger profiles_protect_identity
  before update on public.profiles
  for each row
  execute function public.protect_profile_identity();

-- -----------------------------------------------------------------------------
-- 2. Screen-name availability, without letting the app read other people's profiles.
--    security definer runs as the function owner, so it can see every profile, but it only
--    ever returns true or false. Your own current name counts as available to you.
--    Returns false for anything that fails the format rule (3 to 20 letters, numbers or
--    underscores), matching profiles_screen_name_format. Case is ignored, matching the
--    profiles_screen_name_lower_key unique index.
--    The unique index is still the real guarantee: two people checking the same free name at
--    the same moment both see true, and the second save fails with a unique violation, which
--    the app shows as "That name is taken."
--    The word filter runs in the app (src/lib/wordFilter.ts), not here.
-- -----------------------------------------------------------------------------
create or replace function public.is_screen_name_available(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null then
    return false;
  end if;
  if p_name is null or p_name !~ '^[A-Za-z0-9_]{3,20}$' then
    return false;
  end if;
  return not exists (
    select 1
    from public.profiles
    where lower(screen_name) = lower(p_name)
      and id <> v_user
  );
end;
$$;

-- Only signed-in users may call it.
revoke all on function public.is_screen_name_available(text) from public;
revoke all on function public.is_screen_name_available(text) from anon;
grant execute on function public.is_screen_name_available(text) to authenticated;

commit;

-- -----------------------------------------------------------------------------
-- Rollback (run by hand only if needed).
-- -----------------------------------------------------------------------------
-- begin;
-- drop function if exists public.is_screen_name_available(text);
-- drop trigger if exists profiles_protect_identity on public.profiles;
-- drop function if exists public.protect_profile_identity();
-- commit;
