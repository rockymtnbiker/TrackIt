-- Slice 14f: one-time group goals. Every member gets their own copy to finish; the group sees
-- "4 of 6 done". One-time goals are left out of the group's weekly percent and streak.
--
-- A one-time group goal is the shape create_group_goal already accepts: no repeat period, no
-- planned days, no unit. No table or column changes.
--
-- What this changes (no rows are changed or deleted when it runs):
--   - New: group_goal_once_totals.
--   - Replaced in place, same arguments: group_week_pct, get_group_week, get_group_goal_weeks,
--     update_group_goal, group_copy_close_pct.
--   - Not changed: create_group_goal, the copy functions and join trigger, archive_group_goal,
--     the copy guard, the leave rules, group_goal_week_totals, the push functions.
-- Needs 20261214120000_group_goal_edit_close.sql first.

begin;

-- 1. Done or not done for each current member ------------------------------------------------------
-- Every current member counts; a member with no copy (deleted it) is not done. A copy marked
-- done or achieved counts as done even with no end date. p_until: count only copies finished on
-- or before that day (an undated finish always counts); null = now.

drop function if exists public.group_goal_once_totals(uuid, date);
create function public.group_goal_once_totals(p_group_goal uuid, p_until date)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  r record;
  v_done int := 0;
  v_count int := 0;
  v_hit boolean;
  v_members jsonb := '[]'::jsonb;
begin
  for r in
    select m.user_id,
           coalesce(nullif(btrim(p.screen_name), ''), nullif(btrim(p.display_name), ''), 'Member') as name,
           p.icon_letters,
           c.id as goal_id,
           c.status,
           c.actual_end_date,
           c.progress_pct
    from group_goals t
    join group_members m on m.group_id = t.group_id
    left join profiles p on p.id = m.user_id
    left join lateral (
      select g.id, g.status, g.actual_end_date, g.progress_pct
      from goals g
      where (g.group_goal_id = p_group_goal or g.former_group_goal_id = p_group_goal)
        and g.user_id = m.user_id
        and g.deleted_at is null
      order by (g.status in ('done', 'achieved')) desc, g.created_date desc
      limit 1
    ) c on true
    where t.id = p_group_goal
  loop
    v_hit := coalesce(
      r.status in ('done', 'achieved')
        and (p_until is null or r.actual_end_date is null or r.actual_end_date <= p_until),
      false
    );
    v_count := v_count + 1;
    if v_hit then
      v_done := v_done + 1;
    end if;
    -- The same member shape as the weekly goals, so build 3 can draw it ("1 of 1").
    v_members := v_members || jsonb_build_array(jsonb_build_object(
      'user_id', r.user_id,
      'goal_id', r.goal_id,
      'screen_name', r.name,
      'letters', r.icon_letters,
      'done', case when v_hit then 1 else 0 end,
      'target', 1,
      'pct', case when v_hit then 100 else 0 end,
      'hit', v_hit,
      'done_on', case when v_hit then r.actual_end_date end,
      'progress_pct', case when v_hit then 100 else r.progress_pct end,
      'days', '[]'::jsonb
    ));
  end loop;

  return jsonb_build_object(
    'total_done', v_done,
    'total_target', v_count,
    'pct', case when v_count > 0 then round(v_done * 100.0 / v_count)::int else 0 end,
    'members', v_members
  );
end;
$$;

-- 2. The group's weekly percent: repeating and adds-up goals only -----------------------------------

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
      and not (gg.planned_days is null and gg.unit is null)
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

-- 3. The group home and Who did what for one week -------------------------------------------------
-- Same as 14d, plus: each goal has kind ('repeats', 'adds_up' or 'once') and target_end_date; a
-- one-time goal returns its done count as of the end of the week shown, is left out of the
-- overall percent, and counts a member as active in the week they finished it.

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
  v_once boolean;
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
    v_once := t.planned_days is null and t.unit is null;
    if v_once then
      v_totals := public.group_goal_once_totals(t.id, p_week_start + 6);
      select coalesce(array_agg(distinct (m ->> 'user_id')::uuid), '{}'::uuid[]) || v_active
        into v_active
      from jsonb_array_elements(v_totals -> 'members') m
      where (m ->> 'done_on')::date between p_week_start and p_week_start + 6;
    else
      v_totals := public.group_goal_week_totals(t.id, p_week_start);
      select coalesce(array_agg(distinct (m ->> 'user_id')::uuid), '{}'::uuid[]) || v_active
        into v_active
      from jsonb_array_elements(v_totals -> 'members') m
      where jsonb_array_length(m -> 'days') > 0;
      if (v_totals ->> 'total_target')::numeric > 0 then
        v_pct_sum := v_pct_sum + (v_totals ->> 'pct')::int;
        v_pct_count := v_pct_count + 1;
      end if;
    end if;

    select coalesce(jsonb_agg(m order by (m ->> 'pct')::int desc, (m ->> 'done')::numeric desc,
                                         m ->> 'screen_name'), '[]'::jsonb)
      into v_members
    from jsonb_array_elements(v_totals -> 'members') m
    where v_show or (m ->> 'user_id')::uuid = v_me;

    v_goals := v_goals || jsonb_build_array(jsonb_build_object(
      'group_goal_id', t.id,
      'kind', case when v_once then 'once'
                   when t.planned_days is null then 'adds_up'
                   else 'repeats' end,
      'title', t.title,
      'unit', t.unit,
      'per_person_target', t.target_amount,
      'repeat_period', t.repeat_period,
      'planned_days', to_jsonb(t.planned_days),
      'target_end_date', t.target_end_date,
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

-- 4. The bar chart for one group goal ---------------------------------------------------------------
-- Same as 14d, except a one-time goal's bar is the people finished by the end of that week, out
-- of the current members.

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
  v_once boolean;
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
  v_once := v_template.planned_days is null and v_template.unit is null;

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
      if v_once then
        v_totals := public.group_goal_once_totals(p_group_goal, v_week + 6);
      else
        v_totals := public.group_goal_week_totals(p_group_goal, v_week);
      end if;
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

-- 5. Edit a group goal --------------------------------------------------------------------------------
-- Same as 14d (name and target; a new target starts next week), plus: a one-time goal changes its
-- name and target date, and the group's copies get both right away. Every other field stays
-- locked. When anything changes, each other member gets "<group> has an updated goal", at most
-- once per goal per day, 5 minutes after the edit.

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
  v_once boolean;
  v_title_changed boolean;
  v_target_changed boolean;
  v_date_changed boolean;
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
  v_once := v_old.planned_days is null and v_old.unit is null;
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
    or (not v_once and p_target_end_date is distinct from v_old.target_end_date)
    or (v_once and p_target_amount is distinct from v_old.target_amount)
  then
    if v_once then
      raise exception 'Only the name and target date can change.';
    end if;
    raise exception 'Only the name and target can change.';
  end if;
  if not v_once then
    if v_old.target_amount is not null and p_target_amount is null then
      raise exception 'Enter a target.';
    end if;
    if p_target_amount is not null and p_target_amount <= 0 then
      raise exception 'Enter a target above 0.';
    end if;
  end if;

  v_title_changed := v_title is distinct from v_old.title;
  v_target_changed := not v_once and p_target_amount is distinct from v_old.target_amount;
  v_date_changed := v_once and p_target_end_date is distinct from v_old.target_end_date;
  if not v_title_changed and not v_target_changed and not v_date_changed then
    return;
  end if;

  update public.group_goals
  set title = v_title,
      target_amount = case when v_once then target_amount else p_target_amount end,
      target_end_date = case when v_once then p_target_end_date else target_end_date end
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
    if v_date_changed and v_copy.group_link = 'copy' then
      update public.goals set target_end_date = p_target_end_date where id = v_copy.id;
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

-- 6. Progress at close for a group copy ------------------------------------------------------------
-- Same as 14d, plus: a one-time copy stores its own percent (progress_pct, 0 when unset), like a
-- normal close of a one-time goal.

create or replace function public.group_copy_close_pct(p_goal_id uuid)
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

  if v_goal.planned_days is null and v_goal.unit is null then
    -- One time: the copy's own percent, as a normal close saves it.
    return least(100, greatest(0, coalesce(v_goal.progress_pct, 0)))::smallint;
  end if;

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

-- 7. Who can call what ---------------------------------------------------------------------------------

revoke all on function public.group_goal_once_totals(uuid, date) from public, anon, authenticated;

commit;
