-- Slice 14d: start a group, edit and close group goals.
--
-- What this changes (no rows are changed or deleted when it runs):
--   - goals: new nullable column former_group_goal_id (the group goal a goal used to count
--     toward), so a group's past totals keep a goal that left the group goal when it closed.
--   - push_outbox: the kind check gains 'group_goal_updated'.
--   - New: start_group, group_copy_target_from_next, group_copy_close_pct.
--   - Replaced in place, same arguments: guard_group_goal_copy, update_group_goal,
--     archive_group_goal, group_goal_week_totals, group_week_pct, get_group_week,
--     get_group_goal_weeks, claim_due_pushes.
--   - Not changed: create_group (build 3's Start a group still uses it), push_copy_target,
--     copy_group_goal_to_user, copy_group_goals_on_join, create_group_goal.
-- After it runs, an admin who closes a group goal closes every member's copy (by design).

begin;

-- 1. Where a goal used to count ----------------------------------------------------------------

alter table public.goals
  add column if not exists former_group_goal_id uuid
    references public.group_goals (id) on delete set null;
create index if not exists goals_former_group_goal_id_idx
  on public.goals (former_group_goal_id)
  where former_group_goal_id is not null;

-- 2. Start a group (board 22): a name only, no description, no invite code ----------------------

drop function if exists public.start_group(text);
create function public.start_group(p_name text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;
  perform public.assert_group_age();
  if v_name = '' then
    raise exception 'Enter a group name.';
  end if;
  if char_length(v_name) > 40 then
    raise exception 'Group name must be 40 characters or less.';
  end if;
  insert into public.groups (name, created_by)
  values (v_name, auth.uid())
  returning id into v_id;
  insert into public.group_members (group_id, user_id, role)
  values (v_id, auth.uid(), 'admin');
  return jsonb_build_object('id', v_id, 'name', v_name);
end;
$$;

-- 3. The copy guard -------------------------------------------------------------------------------
-- Same as 20261120220000_groups_catchup.sql, plus:
--   - former_group_goal_id is set only by the group functions;
--   - reopening a Closed copy of a closed group goal brings it back as the member's own goal
--     (no group link; it still counts toward that goal's past weeks).

create or replace function public.guard_group_goal_copy()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
  v_copy boolean;
begin
  if current_setting('trackit.group_goal_write', true) = 'on' then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.group_goal_id is not null or new.former_group_goal_id is not null then
      raise exception 'Only an admin can do that.';
    end if;
    if new.parent_id is not null and exists (
      select 1
      from public.goals parent
      where parent.id = new.parent_id
        and parent.group_goal_id is not null
        and coalesce(parent.group_link, 'copy') = 'copy'
    ) then
      raise exception 'Group goals can''t have steps.';
    end if;
    return new;
  end if;

  if tg_op = 'UPDATE'
    and old.group_goal_id is not null
    and coalesce(old.group_link, 'copy') = 'copy'
    and old.status = 'closed'
    and new.status is distinct from 'closed'
    and new.group_goal_id is not distinct from old.group_goal_id
    and exists (
      select 1 from public.group_goals gg
      where gg.id = old.group_goal_id and gg.archived_at is not null
    )
  then
    new.former_group_goal_id := old.group_goal_id;
    new.group_goal_id := null;
    new.group_link := null;
    return new;
  end if;

  if tg_op = 'UPDATE'
    and (new.group_goal_id is distinct from old.group_goal_id
      or new.former_group_goal_id is distinct from old.former_group_goal_id)
  then
    raise exception 'Only an admin can do that.';
  end if;

  v_copy := old.group_goal_id is not null and coalesce(old.group_link, 'copy') = 'copy';

  if tg_op = 'UPDATE' and v_copy then
    if new.parent_id is not null then
      raise exception 'Group goals can''t have steps.';
    end if;
    if new.title is distinct from old.title
      or new.why is distinct from old.why
      or new.category is distinct from old.category
      or new.unit is distinct from old.unit
      or new.target_amount is distinct from old.target_amount
      or new.repeat_period is distinct from old.repeat_period
      or new.planned_days is distinct from old.planned_days
      or new.times_per_day is distinct from old.times_per_day
      or new.target_end_date is distinct from old.target_end_date
    then
      select groups.name into v_name
      from public.group_goals
      join public.groups on groups.id = group_goals.group_id
      where group_goals.id = old.group_goal_id;
      raise exception 'Set by %. Only admins can change it.', coalesce(v_name, 'the group');
    end if;
  end if;

  if tg_op = 'UPDATE'
    and new.parent_id is not null
    and new.parent_id is distinct from old.parent_id
    and exists (
      select 1
      from public.goals parent
      where parent.id = new.parent_id
        and parent.group_goal_id is not null
        and coalesce(parent.group_link, 'copy') = 'copy'
    )
  then
    raise exception 'Group goals can''t have steps.';
  end if;

  return new;
end;
$$;

-- 4. A new target from next week ----------------------------------------------------------------
-- For one member's copy: the target in effect now stays until the member's next week starts
-- (their own week start and time zone), or next month for a monthly goal. The goals row
-- already holds the new amount when this runs.

drop function if exists public.group_copy_target_from_next(uuid, uuid, date, numeric, numeric);
create function public.group_copy_target_from_next(
  p_goal_id uuid,
  p_user_id uuid,
  p_started date,
  p_old_amount numeric,
  p_new_amount numeric
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_goal public.goals%rowtype;
  v_today date;
  v_next date;
begin
  select * into v_goal from public.goals where id = p_goal_id;
  if v_goal.id is null or v_goal.planned_days is null then
    return;
  end if;
  v_today := (now() at time zone public.group_user_zone(p_user_id))::date;
  if v_goal.repeat_period = 'month' then
    v_next := (date_trunc('month', v_today) + interval '1 month')::date;
  else
    v_next := public.group_week_start_for(p_user_id, v_today) + 7;
  end if;

  -- Keep the current target: with no version starting on or before today, the old one is
  -- written from the copy's start.
  if not exists (
    select 1 from public.goal_targets
    where goal_id = p_goal_id and effective_from <= v_today
  ) then
    begin
      insert into public.goal_targets (
        goal_id, user_id, effective_from, target_amount, repeat_period, planned_days, times_per_day
      ) values (
        p_goal_id, p_user_id, least(coalesce(p_started, v_today), v_today), p_old_amount,
        v_goal.repeat_period, v_goal.planned_days, coalesce(v_goal.times_per_day, 1)
      );
    exception
      when unique_violation then
        null;
    end;
  end if;

  begin
    insert into public.goal_targets (
      goal_id, user_id, effective_from, target_amount, repeat_period, planned_days, times_per_day
    ) values (
      p_goal_id, p_user_id, v_next, p_new_amount,
      v_goal.repeat_period, v_goal.planned_days, coalesce(v_goal.times_per_day, 1)
    );
  exception
    when unique_violation then
      update public.goal_targets
      set target_amount = p_new_amount
      where goal_id = p_goal_id and effective_from = v_next;
  end;

  update public.goal_targets
  set target_amount = p_new_amount
  where goal_id = p_goal_id and effective_from > v_next;
end;
$$;

-- 5. Edit a group goal: name and target only ---------------------------------------------------
-- A name change shows right away. A new target starts next week (next month for monthly).
-- Every other field is locked. When the name or target changes, each other member gets
-- "<group> has an updated goal", at most once per goal per day, 5 minutes after the edit.

create or replace function public.update_group_goal(
  p_group_goal_id uuid,
  p_title text,
  p_why text,
  p_unit text,
  p_target_amount numeric,
  p_repeat_period text,
  p_planned_days smallint[],
  p_times_per_day numeric,
  p_target_end_date date
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old public.group_goals%rowtype;
  v_title text := btrim(coalesce(p_title, ''));
  v_why text := nullif(btrim(coalesce(p_why, '')), '');
  v_unit text := nullif(btrim(coalesce(p_unit, '')), '');
  v_period text := nullif(lower(btrim(coalesce(p_repeat_period, ''))), '');
  v_days smallint[];
  v_times numeric := coalesce(p_times_per_day, 1);
  v_title_changed boolean;
  v_target_changed boolean;
  v_copy record;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;
  select * into v_old
  from public.group_goals
  where id = p_group_goal_id
    and archived_at is null
  for update;
  if not found or not public.is_group_admin(v_old.group_id) then
    raise exception 'Only an admin can do that.';
  end if;
  if v_title = '' then
    raise exception 'Enter a title.';
  end if;
  if p_planned_days is not null then
    select coalesce(array_agg(distinct day order by day), '{}')
    into v_days
    from unnest(p_planned_days) as day
    where day between 0 and 6;
  end if;
  if v_times < 1 or v_times > 12 then
    v_times := least(12, greatest(1, round(v_times)));
  end if;
  if v_why is distinct from v_old.why
    or v_unit is distinct from v_old.unit
    or v_period is distinct from v_old.repeat_period
    or v_days is distinct from v_old.planned_days
    or v_times is distinct from v_old.times_per_day
    or p_target_end_date is distinct from v_old.target_end_date
  then
    raise exception 'Only the name and target can change.';
  end if;
  if v_old.target_amount is not null and p_target_amount is null then
    raise exception 'Enter a target.';
  end if;
  if p_target_amount is not null and p_target_amount <= 0 then
    raise exception 'Enter a target above 0.';
  end if;

  v_title_changed := v_title is distinct from v_old.title;
  v_target_changed := p_target_amount is distinct from v_old.target_amount;
  if not v_title_changed and not v_target_changed then
    return;
  end if;

  update public.group_goals
  set title = v_title,
      target_amount = p_target_amount
  where id = p_group_goal_id;

  perform set_config('trackit.group_goal_write', 'on', true);

  for v_copy in
    select
      id,
      user_id,
      target_amount,
      coalesce(group_link, 'copy') as group_link,
      coalesce(actual_start_date, created_date::date) as started
    from public.goals
    where group_goal_id = p_group_goal_id
      and deleted_at is null
  loop
    if v_title_changed and v_copy.group_link = 'copy' then
      update public.goals set title = v_title where id = v_copy.id;
    end if;
    if v_target_changed then
      update public.goals set target_amount = p_target_amount where id = v_copy.id;
      perform public.group_copy_target_from_next(
        v_copy.id, v_copy.user_id, v_copy.started, v_copy.target_amount, p_target_amount
      );
    end if;
  end loop;

  insert into public.push_outbox (recipient_id, actor_id, kind, ref_key, group_id, goal_id, send_after)
  select m.user_id,
         auth.uid(),
         'group_goal_updated',
         p_group_goal_id::text || ':'
           || to_char((now() at time zone public.group_user_zone(m.user_id))::date, 'YYYY-MM-DD'),
         v_old.group_id,
         p_group_goal_id,
         now() + interval '5 minutes'
  from public.group_members m
  where m.group_id = v_old.group_id
    and m.user_id <> auth.uid()
    and not public.is_blocked_between(m.user_id, auth.uid())
  on conflict do nothing;
end;
$$;

-- 6. Progress at close for a group copy -----------------------------------------------------------
-- Like a normal close (finishGoal.ts progressAtClose): repeating = periods on target out of
-- periods counted (the current one counts only once it is met); adds up = total against the
-- target. Weeks use group_member_week, so they match the group's totals.

drop function if exists public.group_copy_close_pct(uuid);
create function public.group_copy_close_pct(p_goal_id uuid)
returns smallint
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_goal public.goals%rowtype;
  v_today date;
  v_start date;
  v_day date;
  v_end date;
  v_target numeric;
  v_done numeric;
  v_hit boolean;
  v_met int := 0;
  v_total int := 0;
begin
  select * into v_goal from public.goals where id = p_goal_id;
  if v_goal.id is null then
    return null;
  end if;
  v_today := (now() at time zone public.group_user_zone(v_goal.user_id))::date;
  v_start := least(
    coalesce(v_goal.actual_start_date, (v_goal.created_date at time zone public.group_user_zone(v_goal.user_id))::date, v_today),
    v_today
  );

  if v_goal.planned_days is null then
    if v_goal.unit is not null and coalesce(v_goal.target_amount, 0) > 0 then
      select coalesce(sum(value), 0) into v_done
      from public.goal_entries
      where goal_id = p_goal_id and user_id = v_goal.user_id;
      return least(100, round(v_done / v_goal.target_amount * 100))::smallint;
    end if;
    return null;
  end if;

  if v_goal.repeat_period = 'month' then
    v_day := date_trunc('month', v_start)::date;
    for i in 1..300 loop
      exit when v_day > v_today;
      v_end := (v_day + interval '1 month' - interval '1 day')::date;
      select target_amount into v_target
      from public.goal_targets
      where goal_id = p_goal_id and effective_from <= v_end
      order by effective_from desc
      limit 1;
      if not found then
        v_target := v_goal.target_amount;
      end if;
      if v_goal.unit is not null then
        select coalesce(sum(value), 0) into v_done
        from public.goal_entries
        where goal_id = p_goal_id and user_id = v_goal.user_id
          and entry_date between v_day and v_end;
      else
        select count(*)::numeric into v_done
        from public.goal_entries
        where goal_id = p_goal_id and user_id = v_goal.user_id
          and entry_date between v_day and v_end;
      end if;
      v_hit := coalesce(v_target, 0) > 0 and v_done >= v_target;
      if v_end < v_today or v_hit then
        v_total := v_total + 1;
      end if;
      if v_hit then
        v_met := v_met + 1;
      end if;
      v_day := (v_day + interval '1 month')::date;
    end loop;
  else
    v_day := public.group_week_start_for(v_goal.user_id, v_start);
    for i in 1..1100 loop
      exit when v_day > v_today;
      v_hit := coalesce((public.group_member_week(p_goal_id, v_day) ->> 'hit')::boolean, false);
      if v_day + 6 < v_today or v_hit then
        v_total := v_total + 1;
      end if;
      if v_hit then
        v_met := v_met + 1;
      end if;
      v_day := v_day + 7;
    end loop;
  end if;

  if v_total = 0 then
    return null;
  end if;
  return round(v_met * 100.0 / v_total)::smallint;
end;
$$;

-- 7. Close a group goal ----------------------------------------------------------------------------
-- The group goal is archived. The group's copies close (Past goals, with the group tag; reason
-- empty, progress stored). A member's own goal that was connected loses the link and keeps
-- going. Both still count toward the weeks before the close.

create or replace function public.archive_group_goal(p_group_goal_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_group_id uuid;
  v_copy record;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;
  select group_id into v_group_id
  from public.group_goals
  where id = p_group_goal_id
    and archived_at is null
  for update;
  if v_group_id is null or not public.is_group_admin(v_group_id) then
    raise exception 'Only an admin can do that.';
  end if;

  update public.group_goals
  set archived_at = now()
  where id = p_group_goal_id;

  perform set_config('trackit.group_goal_write', 'on', true);

  update public.goals
  set former_group_goal_id = group_goal_id,
      group_goal_id = null,
      group_link = null
  where group_goal_id = p_group_goal_id
    and deleted_at is null
    and group_link = 'connected';

  for v_copy in
    select id, user_id
    from public.goals
    where group_goal_id = p_group_goal_id
      and deleted_at is null
      and coalesce(group_link, 'copy') = 'copy'
      and status not in ('closed', 'achieved', 'done')
  loop
    update public.goals
    set status = 'closed',
        closed_at = now(),
        close_reason = null,
        actual_end_date = (now() at time zone public.group_user_zone(v_copy.user_id))::date,
        progress_at_close = public.group_copy_close_pct(v_copy.id)
    where id = v_copy.id;
  end loop;
end;
$$;

-- 8. Group totals keep closed goals for the weeks before the close -------------------------------
-- A closed group goal counts in a week only if that week ended before the day it was closed
-- (in the viewer's time zone), so a part-week never pulls the group's percent down.

-- Same as 20261211120000_group_week.sql, plus goals that left this group goal when it closed.
create or replace function public.group_goal_week_totals(p_group_goal uuid, p_week_start date)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  r record;
  v_score jsonb;
  v_done numeric := 0;
  v_target numeric := 0;
  v_members jsonb := '[]'::jsonb;
begin
  for r in
    select g.id,
           g.user_id,
           coalesce(nullif(btrim(p.screen_name), ''), nullif(btrim(p.display_name), ''), 'Member') as name,
           p.icon_letters
    from goals g
    join group_goals t on t.id = p_group_goal
    join group_members m on m.group_id = t.group_id and m.user_id = g.user_id
    left join profiles p on p.id = g.user_id
    where (g.group_goal_id = p_group_goal or g.former_group_goal_id = p_group_goal)
      and g.deleted_at is null
  loop
    v_score := public.group_member_week(r.id, p_week_start);
    if not coalesce((v_score ->> 'started')::boolean, true) then
      continue;
    end if;
    v_done := v_done + coalesce((v_score ->> 'progress')::numeric, 0);
    v_target := v_target + coalesce((v_score ->> 'target')::numeric, 0);
    v_members := v_members || jsonb_build_array(jsonb_build_object(
      'user_id', r.user_id,
      'goal_id', r.id,
      'screen_name', r.name,
      'letters', r.icon_letters,
      'done', coalesce((v_score ->> 'progress')::numeric, 0),
      'target', v_score -> 'target',
      'pct', coalesce((v_score ->> 'pct')::int, 0),
      'hit', coalesce((v_score ->> 'hit')::boolean, false),
      'days', coalesce(v_score -> 'days', '[]'::jsonb)
    ));
  end loop;

  return jsonb_build_object(
    'total_done', v_done,
    'total_target', v_target,
    'pct', case when v_target > 0 then least(100, round(v_done / v_target * 100)::int) else 0 end,
    'members', v_members
  );
end;
$$;

-- The group's percent for one week: the average of the goals' percents, counting goals created
-- by the end of that week that have a target, and not closed before that week ended.
create or replace function public.group_week_pct(p_group uuid, p_week_start date)
returns integer
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  t record;
  v_zone text := public.group_user_zone(auth.uid());
  v_totals jsonb;
  v_sum int := 0;
  v_count int := 0;
begin
  for t in
    select gg.id
    from group_goals gg
    where gg.group_id = p_group
      and (gg.created_at at time zone v_zone)::date <= p_week_start + 6
      and (gg.archived_at is null
        or (gg.archived_at at time zone v_zone)::date > p_week_start + 6)
  loop
    v_totals := public.group_goal_week_totals(t.id, p_week_start);
    if coalesce((v_totals ->> 'total_target')::numeric, 0) > 0 then
      v_sum := v_sum + (v_totals ->> 'pct')::int;
      v_count := v_count + 1;
    end if;
  end loop;
  if v_count = 0 then
    return null;
  end if;
  return round(v_sum::numeric / v_count)::int;
end;
$$;

-- The group home and Who did what for one week. A closed goal is listed only for weeks that
-- ended before it closed, with closed_on set; open goals have closed_on null.
create or replace function public.get_group_week(p_group uuid, p_week_start date)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_me uuid := auth.uid();
  v_zone text;
  v_show boolean;
  v_current date;
  v_goals jsonb := '[]'::jsonb;
  t record;
  v_totals jsonb;
  v_members jsonb;
  v_active uuid[] := '{}'::uuid[];
  v_pct_sum int := 0;
  v_pct_count int := 0;
  v_streak int := 0;
  v_week date;
  v_week_pct int;
  v_member_count int;
begin
  if v_me is null then
    raise exception 'You must be signed in.';
  end if;
  if not public.is_group_member(p_group) then
    raise exception 'You are not in this group.';
  end if;
  if p_week_start is null then
    raise exception 'Choose a week.';
  end if;

  v_zone := public.group_user_zone(v_me);
  select coalesce(g.show_member_progress, false) into v_show from groups g where g.id = p_group;
  v_current := public.group_week_start_for(v_me, (now() at time zone v_zone)::date);

  for t in
    select gg.*
    from group_goals gg
    where gg.group_id = p_group
      and (gg.archived_at is null
        or (gg.archived_at at time zone v_zone)::date > p_week_start + 6)
    order by gg.created_at
  loop
    v_totals := public.group_goal_week_totals(t.id, p_week_start);

    select coalesce(array_agg(distinct (m ->> 'user_id')::uuid), '{}'::uuid[]) || v_active
      into v_active
    from jsonb_array_elements(v_totals -> 'members') m
    where jsonb_array_length(m -> 'days') > 0;

    select coalesce(jsonb_agg(m order by (m ->> 'pct')::int desc, (m ->> 'done')::numeric desc,
                                         m ->> 'screen_name'), '[]'::jsonb)
      into v_members
    from jsonb_array_elements(v_totals -> 'members') m
    where v_show or (m ->> 'user_id')::uuid = v_me;

    if (v_totals ->> 'total_target')::numeric > 0 then
      v_pct_sum := v_pct_sum + (v_totals ->> 'pct')::int;
      v_pct_count := v_pct_count + 1;
    end if;

    v_goals := v_goals || jsonb_build_array(jsonb_build_object(
      'group_goal_id', t.id,
      'title', t.title,
      'unit', t.unit,
      'per_person_target', t.target_amount,
      'repeat_period', t.repeat_period,
      'planned_days', to_jsonb(t.planned_days),
      'total_done', v_totals -> 'total_done',
      'total_target', v_totals -> 'total_target',
      'pct', v_totals -> 'pct',
      'first_week', public.group_week_start_for(v_me, (t.created_at at time zone v_zone)::date),
      'closed_on', case when t.archived_at is null then null
                        else (t.archived_at at time zone v_zone)::date end,
      'members', v_members
    ));
  end loop;

  -- Streak: finished weeks in a row at 90% or more, ending with the last finished week, plus
  -- this week if it already reaches 90%. Weeks before the group's first goal never count.
  v_week := v_current - 7;
  for i in 1..104 loop
    v_week_pct := public.group_week_pct(p_group, v_week);
    exit when v_week_pct is null or v_week_pct < 90;
    v_streak := v_streak + 1;
    v_week := v_week - 7;
  end loop;
  v_week_pct := public.group_week_pct(p_group, v_current);
  if v_week_pct is not null and v_week_pct >= 90 then
    v_streak := v_streak + 1;
  end if;

  select count(*)::int into v_member_count from group_members m where m.group_id = p_group;

  return jsonb_build_object(
    'group_id', p_group,
    'week_start', p_week_start,
    'current_week_start', v_current,
    'time_zone', v_zone,
    'show_member_progress', v_show,
    'overall_pct', case when v_pct_count = 0 then 0 else round(v_pct_sum::numeric / v_pct_count)::int end,
    'members_active', (select count(distinct x) from unnest(v_active) x),
    'member_count', v_member_count,
    'streak_weeks', v_streak,
    'goals', v_goals
  );
end;
$$;

-- The bar chart for one group goal. Weeks before it started come back with before_start true;
-- weeks from the one it closed in onward come back empty with after_close true (and
-- before_start true, so build 3 draws them as empty bars).
create or replace function public.get_group_goal_weeks(p_group_goal uuid, p_weeks integer)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_me uuid := auth.uid();
  v_template group_goals%rowtype;
  v_zone text;
  v_current date;
  v_first date;
  v_closed date;
  v_count int := least(greatest(coalesce(p_weeks, 4), 1), 12);
  v_week date;
  v_totals jsonb;
  v_rows jsonb := '[]'::jsonb;
begin
  if v_me is null then
    raise exception 'You must be signed in.';
  end if;
  select * into v_template from group_goals where id = p_group_goal;
  if not found or not public.is_group_member(v_template.group_id) then
    raise exception 'You are not in this group.';
  end if;

  v_zone := public.group_user_zone(v_me);
  v_current := public.group_week_start_for(v_me, (now() at time zone v_zone)::date);
  v_first := public.group_week_start_for(v_me, (v_template.created_at at time zone v_zone)::date);
  if v_template.archived_at is not null then
    v_closed := (v_template.archived_at at time zone v_zone)::date;
  end if;

  for i in reverse (v_count - 1)..0 loop
    v_week := v_current - 7 * i;
    if v_week < v_first then
      v_rows := v_rows || jsonb_build_array(jsonb_build_object(
        'week_start', v_week, 'total_done', 0, 'total_target', 0, 'before_start', true,
        'after_close', false));
    elsif v_closed is not null and v_closed <= v_week + 6 then
      v_rows := v_rows || jsonb_build_array(jsonb_build_object(
        'week_start', v_week, 'total_done', 0, 'total_target', 0, 'before_start', true,
        'after_close', true));
    else
      v_totals := public.group_goal_week_totals(p_group_goal, v_week);
      v_rows := v_rows || jsonb_build_array(jsonb_build_object(
        'week_start', v_week,
        'total_done', v_totals -> 'total_done',
        'total_target', v_totals -> 'total_target',
        'before_start', false,
        'after_close', false));
    end if;
  end loop;

  return jsonb_build_object('current_week_start', v_current, 'weeks', v_rows);
end;
$$;

-- 9. The new push kind -----------------------------------------------------------------------------

do $$
declare
  v_name text;
begin
  for v_name in
    select conname from pg_constraint
    where conrelid = 'public.push_outbox'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%kind%'
  loop
    execute format('alter table public.push_outbox drop constraint %I', v_name);
  end loop;
end $$;
alter table public.push_outbox
  add constraint push_outbox_kind_check check (kind in
    ('message', 'group_message', 'win', 'kudos', 'invite_accepted', 'group_summary',
     'group_goal_updated'));

-- Same as 20261210120000_server_push.sql, plus the group_goal_updated kind: it follows Partner
-- and group activity, is skipped if the person left the group or the goal closed, reads
-- "<group> has an updated goal", and opens the group (show: home for the new app).
create or replace function public.claim_due_pushes(
  p_limit integer default 200,
  p_kind text default null,
  p_ref text default null
)
returns table (outbox_id uuid, token text, body text, data jsonb)
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  r record;
  v_skip text;
  v_name text;
  v_group text;
  v_conn uuid;
  v_body text;
  v_data jsonb;
begin
  for r in
    select o.*
    from push_outbox o
    where o.sent_at is null
      and o.skipped is null
      and (o.claimed_at is null or o.claimed_at < now() - interval '2 minutes')
      and o.send_after <= now()
      and (p_kind is null or o.kind = p_kind)
      and (p_ref is null or o.ref_key = p_ref)
    order by o.send_after
    limit p_limit
    for update skip locked
  loop
    v_skip := null;

    -- The 2-minute group limit: one claim at a time per person and group.
    if r.kind = 'group_message' then
      perform pg_advisory_xact_lock(hashtextextended(r.recipient_id::text || r.group_id::text, 0));
    end if;

    if r.attempts >= 5 then
      v_skip := 'failed';
    elsif r.actor_id is not null and public.is_blocked_between(r.recipient_id, r.actor_id) then
      v_skip := 'blocked';
    elsif exists (
      select 1 from notification_prefs p
      where p.user_id = r.recipient_id
        and ((r.kind in ('message', 'group_message', 'invite_accepted', 'group_summary')
              and not p.people_messages_on)
          or (r.kind in ('win', 'kudos', 'group_goal_updated') and not p.people_activity_on))
    ) then
      v_skip := 'off';
    elsif r.kind = 'message' and (
      not exists (select 1 from messages m where m.id = r.ref_key::uuid)
      or exists (
        select 1 from connection_reads cr
        join messages m on m.id = r.ref_key::uuid
        where cr.connection_id = r.connection_id
          and cr.user_id = r.recipient_id
          and cr.last_read_at >= m.created_at
      )
    ) then
      v_skip := 'seen';
    elsif r.kind = 'group_message' and (
      not exists (select 1 from group_messages gm where gm.id = r.ref_key::uuid and gm.deleted_at is null)
      or not exists (select 1 from group_members m where m.group_id = r.group_id and m.user_id = r.recipient_id)
      or exists (
        select 1 from group_notify_prefs p
        where p.user_id = r.recipient_id and p.group_id = r.group_id and p.mode = 'summary'
      )
    ) then
      v_skip := 'gone';
    elsif r.kind = 'group_message' and exists (
      select 1 from push_outbox o
      where o.kind = 'group_message'
        and o.recipient_id = r.recipient_id
        and o.group_id = r.group_id
        and o.id <> r.id
        and o.claimed_at > now() - interval '2 minutes'
        and o.skipped is null
    ) then
      v_skip := 'limited';
    elsif r.kind = 'kudos'
      and not exists (select 1 from kudos k where k.id = r.ref_key::uuid and k.seen_at is null) then
      v_skip := 'seen';
    elsif r.kind = 'win' and not public.push_win_stands(r.actor_id, r.recipient_id, r.ref_key) then
      v_skip := 'gone';
    elsif r.kind = 'group_goal_updated' and (
      not exists (select 1 from group_members m where m.group_id = r.group_id and m.user_id = r.recipient_id)
      or not exists (select 1 from group_goals gg where gg.id = r.goal_id and gg.archived_at is null)
    ) then
      v_skip := 'gone';
    elsif r.kind = 'group_summary' and (
      coalesce(r.item_count, 0) < 1
      or not exists (select 1 from group_members m where m.group_id = r.group_id and m.user_id = r.recipient_id)
    ) then
      v_skip := 'empty';
    elsif not exists (select 1 from push_tokens t where t.user_id = r.recipient_id) then
      v_skip := 'no_device';
    end if;

    if v_skip is not null then
      update push_outbox set skipped = v_skip where id = r.id;
      continue;
    end if;

    v_name := null;
    if r.actor_id is not null then
      select coalesce(nullif(trim(p.screen_name), ''), nullif(trim(p.display_name), ''), 'Someone')
        into v_name
      from profiles p where p.id = r.actor_id;
      v_name := coalesce(v_name, 'Someone');
    end if;
    if r.group_id is not null then
      select coalesce(nullif(trim(g.name), ''), 'your group') into v_group from groups g where g.id = r.group_id;
      v_group := coalesce(v_group, 'your group');
    end if;

    v_conn := r.connection_id;
    if v_conn is null and r.actor_id is not null then
      select c.id into v_conn
      from connections c
      where c.status = 'accepted' and c.role = 'partner'
        and ((c.requester_id = r.actor_id and c.addressee_id = r.recipient_id)
          or (c.requester_id = r.recipient_id and c.addressee_id = r.actor_id))
      limit 1;
    end if;

    v_body := case r.kind
      when 'message' then v_name || ' sent you a message'
      when 'group_message' then v_name || ' sent a message in ' || v_group
      when 'win' then v_name || ' has a new win. Send kudos?'
      when 'kudos' then v_name || ' sent you kudos'
      when 'invite_accepted' then v_name || ' accepted your invite.'
      when 'group_goal_updated' then v_group || ' has an updated goal'
      else case when r.item_count = 1
        then '1 new message in ' || v_group || ' today'
        else r.item_count || ' new messages in ' || v_group || ' today' end
    end;

    v_data := case
      when r.kind in ('message', 'kudos') then jsonb_build_object(
        'open', 'chat', 'connectionId', v_conn, 'otherId', r.actor_id, 'otherName', v_name)
      when r.kind in ('win', 'invite_accepted') then jsonb_build_object(
        'open', 'partner', 'connectionId', v_conn, 'otherId', r.actor_id, 'otherName', v_name)
      when r.kind = 'group_goal_updated' then jsonb_build_object(
        'open', 'group', 'groupId', r.group_id, 'show', 'home')
      else jsonb_build_object('open', 'group', 'groupId', r.group_id)
    end;

    update push_outbox set claimed_at = now(), attempts = attempts + 1 where id = r.id;

    return query
      select r.id, t.token, v_body, v_data
      from push_tokens t
      where t.user_id = r.recipient_id;
  end loop;
end;
$$;

-- 10. Who can call what -----------------------------------------------------------------------------

revoke all on function public.start_group(text) from public, anon;
grant execute on function public.start_group(text) to authenticated;
revoke all on function public.group_copy_target_from_next(uuid, uuid, date, numeric, numeric) from public, anon, authenticated;
revoke all on function public.group_copy_close_pct(uuid) from public, anon, authenticated;

commit;
