-- Slice 16b: the new "7 day streak" badge is saved in public.user_badges as badge_key 'streak_7'.
-- No migration file defines user_badges, so it is not known whether the live table limits which
-- keys are allowed. This file only acts if it does:
--   * If a check constraint on user_badges mentions badge_key, it is replaced by one that allows
--     the 8 version 1 keys plus 'streak_7'.
--   * If there is no such constraint, nothing changes.
-- No rows are changed or deleted. Safe to re-run.
--
-- Before running: open user_badges in the Table Editor (or run the query below) to see whether
-- such a constraint exists. Until this runs, the app still saves every other badge; only
-- streak_7 would be refused.
--
--   select conname, pg_get_constraintdef(oid)
--   from pg_constraint
--   where conrelid = 'public.user_badges'::regclass and contype = 'c';

begin;

do $$
declare
  found record;
  replaced boolean := false;
begin
  for found in
    select conname
    from pg_constraint
    where conrelid = 'public.user_badges'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%badge_key%'
  loop
    execute format('alter table public.user_badges drop constraint %I', found.conname);
    replaced := true;
  end loop;

  if replaced then
    alter table public.user_badges
      add constraint user_badges_badge_key_check
      check (badge_key in (
        'first_step', 'reviewer', 'steady_4', 'committed_12', 'perfect_week',
        'on_a_roll', 'finisher', 'partnered_up', 'streak_7'
      ));
  end if;
end $$;

commit;
