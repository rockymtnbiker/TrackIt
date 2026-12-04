-- Slice 9a: finish or close a goal.
-- Run in the Supabase SQL editor after 20261203120000_version_2_foundation.sql. Safe to re-run.
-- Additive and safe while TestFlight build 3 is live: no columns dropped or renamed, no rows changed.
-- The app still writes Achieved as 'done'. Converting 'done' rows to 'achieved' is a separate,
-- later migration, run only once no one uses build 3.

begin;

-- -----------------------------------------------------------------------------
-- 1. Check that A3 ran: goals.status must already allow 'achieved' and 'closed', and
--    closed_at and close_reason must exist.
-- -----------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.goals'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%closed%'
  ) then
    raise exception 'Run 20261203120000_version_2_foundation.sql first (status check).';
  end if;
  if not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'goals'
      and column_name = 'close_reason'
  ) or not exists (
    select 1
    from information_schema.columns
    where table_schema = 'public'
      and table_name = 'goals'
      and column_name = 'closed_at'
  ) then
    raise exception 'Run 20261203120000_version_2_foundation.sql first (closed_at, close_reason).';
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 2. New columns (journey 8).
--    progress_at_close: the goal's progress % when it was closed (Past goal detail, 25a).
--    skipped_on: the day a step was marked "No longer needed" on the Achieved screen.
--      The step's status is left as it was; the app treats a step with skipped_on as not open.
-- -----------------------------------------------------------------------------
alter table public.goals
  add column if not exists progress_at_close smallint null,
  add column if not exists skipped_on date null;

-- -----------------------------------------------------------------------------
-- 3. Allowed values. close_reason is one of the six reasons on the Close sheet (11):
--    not_important  It wasn't important enough to me
--    no_progress    I wasn't making the progress I hoped for
--    no_path        I couldn't figure out how to get there
--    life           Life got in the way
--    replaced       I replaced it with a different goal
--    other          Something else
-- -----------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.goals'::regclass and conname = 'goals_close_reason_check'
  ) then
    alter table public.goals
      add constraint goals_close_reason_check
      check (
        close_reason is null
        or close_reason in ('not_important', 'no_progress', 'no_path', 'life', 'replaced', 'other')
      );
  end if;
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.goals'::regclass and conname = 'goals_progress_at_close_range'
  ) then
    alter table public.goals
      add constraint goals_progress_at_close_range
      check (progress_at_close is null or progress_at_close between 0 and 100);
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 4. connect_goal_to_group_goal: an Achieved or Closed goal can't be connected.
--    Same as 20261120220000_groups_catchup.sql except the status line, which refused only 'done'.
--    The two-argument wrapper calls this one and is unchanged.
-- -----------------------------------------------------------------------------
create or replace function public.connect_goal_to_group_goal(
  p_personal_goal_id uuid,
  p_group_goal_id uuid,
  p_connected_on date
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_personal public.goals%rowtype;
  v_template public.group_goals%rowtype;
  v_copy_id uuid;
  v_on date := coalesce(p_connected_on, (now() at time zone 'America/Denver')::date);
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;
  select * into v_personal
  from public.goals
  where id = p_personal_goal_id
    and user_id = auth.uid()
    and deleted_at is null
  for update;
  if not found or v_personal.parent_id is not null or v_personal.status in ('done', 'achieved', 'closed') or v_personal.group_goal_id is not null then
    raise exception 'That goal can''t be connected.';
  end if;
  select * into v_template
  from public.group_goals
  where id = p_group_goal_id
    and archived_at is null
  for update;
  if not found then
    raise exception 'That group goal is no longer active.';
  end if;
  if not public.is_group_member(v_template.group_id) then
    raise exception 'You are not in this group.';
  end if;
  if not public.same_goal_shape(
    v_personal.unit,
    v_personal.repeat_period,
    v_personal.planned_days::int[],
    v_personal.target_amount,
    v_template.unit,
    v_template.repeat_period,
    v_template.planned_days::int[],
    v_template.target_amount
  ) then
    raise exception 'That goal can''t be connected.';
  end if;

  select id into v_copy_id
  from public.goals
  where user_id = auth.uid()
    and group_goal_id = p_group_goal_id
    and deleted_at is null
    and id <> v_personal.id
  for update;

  perform public.push_copy_target(
    v_personal.id,
    v_personal.user_id,
    coalesce(v_personal.actual_start_date, (v_personal.created_date at time zone 'America/Denver')::date),
    v_personal.target_amount,
    v_personal.repeat_period,
    v_personal.planned_days::smallint[],
    v_personal.times_per_day,
    v_template.target_amount,
    v_template.repeat_period,
    v_template.planned_days,
    v_template.times_per_day
  );

  perform set_config('trackit.group_goal_write', 'on', true);

  if v_copy_id is not null then
    update public.goal_entries as incoming
    set goal_id = v_personal.id
    where incoming.goal_id = v_copy_id
      and not exists (
        select 1
        from public.goal_entries kept
        where kept.goal_id = v_personal.id
          and kept.entry_date = incoming.entry_date
      );
    delete from public.goal_entries where goal_id = v_copy_id;
    delete from public.goal_targets where goal_id = v_copy_id;
    delete from public.goal_shares where goal_id = v_copy_id;
    delete from public.group_goal_shares where goal_id = v_copy_id;
    delete from public.goals where id = v_copy_id;
    delete from public.group_goal_skips
    where group_goal_id = p_group_goal_id
      and user_id = auth.uid();
  end if;

  update public.goals
  set unit = v_template.unit,
      target_amount = v_template.target_amount,
      repeat_period = v_template.repeat_period,
      planned_days = v_template.planned_days,
      times_per_day = v_template.times_per_day,
      target_end_date = v_template.target_end_date,
      group_goal_id = v_template.id,
      group_link = 'connected',
      connected_at = now(),
      connected_on = v_on
  where id = v_personal.id;
end;
$$;

revoke all on function public.connect_goal_to_group_goal(uuid, uuid, date) from public, anon;
grant execute on function public.connect_goal_to_group_goal(uuid, uuid, date) to authenticated;

commit;

-- -----------------------------------------------------------------------------
-- Rollback (run by hand only if needed).
-- -----------------------------------------------------------------------------
-- begin;
-- alter table public.goals drop constraint if exists goals_progress_at_close_range;
-- alter table public.goals drop constraint if exists goals_close_reason_check;
-- alter table public.goals
--   drop column if exists skipped_on,
--   drop column if exists progress_at_close;
-- -- To restore the old connect check, re-run section "connect_goal_to_group_goal" of
-- -- 20261120220000_groups_catchup.sql.
-- commit;
