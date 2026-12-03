-- Version 2 foundation (slice A3): goal statuses, closed goals, screen names, birthdate, icon letters.
-- Run in the Supabase SQL editor. Additive and safe to re-run while the version 1 TestFlight build is live:
-- no columns dropped or renamed, and no rows rewritten except the icon_letters backfill.

begin;

-- -----------------------------------------------------------------------------
-- 1. goals.status: allow 'achieved' and 'closed' alongside pending, active, done.
--    The check was created inline on goals_v2 before the rename, so its name is not fixed.
--    Find whichever check on goals mentions status and replace it.
-- -----------------------------------------------------------------------------
do $$
declare
  rec record;
begin
  for rec in
    select con.conname
    from pg_constraint con
    join pg_class c on c.oid = con.conrelid
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relname = 'goals'
      and con.contype = 'c'
      and pg_get_constraintdef(con.oid) ilike '%status%'
  loop
    execute format('alter table public.goals drop constraint %I', rec.conname);
  end loop;
end $$;

alter table public.goals
  add constraint goals_status_check
  check (status in ('pending', 'active', 'done', 'achieved', 'closed'));

-- TODO slice 9: convert done to achieved when app code switches.

-- -----------------------------------------------------------------------------
-- 2. Closed goals.
-- -----------------------------------------------------------------------------
alter table public.goals
  add column if not exists closed_at timestamptz null,
  add column if not exists close_reason text null;

-- -----------------------------------------------------------------------------
-- 3. Daily amounts: repeat_period = 'day' with target_amount meaning "per day".
--    No new goal-type columns. Adds up = repeat_period null with a unit and target_amount;
--    planned_days and times_per_day already exist.
--    Make sure the repeat_period checks allow 'day'. Only a check that leaves 'day' out is replaced.
-- -----------------------------------------------------------------------------
do $$
declare
  rec record;
  tbl text;
  replaced boolean;
begin
  foreach tbl in array array['goals', 'goal_targets'] loop
    if to_regclass('public.' || tbl) is null then
      continue;
    end if;
    replaced := false;
    for rec in
      select con.conname
      from pg_constraint con
      join pg_class c on c.oid = con.conrelid
      join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public'
        and c.relname = tbl
        and con.contype = 'c'
        and pg_get_constraintdef(con.oid) ilike '%repeat_period%'
        and pg_get_constraintdef(con.oid) not ilike '%''day''%'
    loop
      execute format('alter table public.%I drop constraint %I', tbl, rec.conname);
      replaced := true;
    end loop;
    if replaced then
      execute format(
        'alter table public.%I add constraint %I check (repeat_period is null or repeat_period in (''day'', ''week'', ''month''))',
        tbl,
        tbl || '_repeat_period_check'
      );
    end if;
  end loop;
end $$;

-- slice 7: allow 'day' on group_goals if needed.

-- goal_targets history is left untouched.

-- -----------------------------------------------------------------------------
-- 4. Profiles: screen name, birthdate, icon letters.
-- -----------------------------------------------------------------------------
alter table public.profiles
  add column if not exists screen_name text null,
  add column if not exists screen_name_changed_at timestamptz null,
  add column if not exists birthdate date null,
  add column if not exists icon_letters text null;

-- Screen names: 3 to 20 letters, numbers or underscores. Null allowed until sign-up asks for one.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.profiles'::regclass and conname = 'profiles_screen_name_format'
  ) then
    alter table public.profiles
      add constraint profiles_screen_name_format
      check (screen_name is null or screen_name ~ '^[A-Za-z0-9_]{3,20}$');
  end if;
end $$;

-- Unique regardless of case. Rows with no screen name are not affected.
create unique index if not exists profiles_screen_name_lower_key
  on public.profiles (lower(screen_name));

-- Icon letters: any one or two characters, no filter (journey 9).
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.profiles'::regclass and conname = 'profiles_icon_letters_length'
  ) then
    alter table public.profiles
      add constraint profiles_icon_letters_length
      check (icon_letters is null or char_length(icon_letters) between 1 and 2);
  end if;
end $$;

-- The word filter on screen names and the one-change-per-30-days rule are enforced
-- in app code or an Edge Function later, not here.
-- Slice B4 adds: a trigger like profiles_keep_chat_banned_at that locks birthdate after sign-up,
-- and an RPC or Edge Function for the screen-name availability check (RLS may hide other profiles).
-- No triggers or policies change in this migration.

-- Backfill icon letters from the first letter of the display name, only where none is set.
update public.profiles
set icon_letters = upper(left(btrim(display_name), 1))
where icon_letters is null
  and display_name is not null
  and btrim(display_name) <> '';

commit;

-- -----------------------------------------------------------------------------
-- Rollback (run by hand only if needed). Put back the old status check only after
-- making sure no goal uses 'achieved' or 'closed'.
-- -----------------------------------------------------------------------------
-- begin;
-- alter table public.profiles drop constraint if exists profiles_icon_letters_length;
-- alter table public.profiles drop constraint if exists profiles_screen_name_format;
-- drop index if exists public.profiles_screen_name_lower_key;
-- alter table public.profiles
--   drop column if exists icon_letters,
--   drop column if exists birthdate,
--   drop column if exists screen_name_changed_at,
--   drop column if exists screen_name;
-- alter table public.goals
--   drop column if exists close_reason,
--   drop column if exists closed_at;
-- alter table public.goals drop constraint if exists goals_status_check;
-- alter table public.goals
--   add constraint goals_status_check check (status in ('pending', 'active', 'done'));
-- -- The repeat_period checks are left allowing 'day', as goals already did before this migration.
-- commit;
