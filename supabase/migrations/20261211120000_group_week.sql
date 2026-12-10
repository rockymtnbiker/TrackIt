-- Slice 14a: the group home, group goal and Who did what screens. New functions only; no existing
-- function or table is changed. Reads (not changed): groups, group_members, group_goals, goals,
-- goal_targets, goal_entries, profiles, user_settings, push_tokens, is_group_member.
--
-- Counting follows member_week_score (the version 1 group score), copied into
-- group_member_week so it can also return the days logged and use each person's time zone
-- instead of America/Denver. member_week_score itself is left as it is.
--
-- Totals are sums: a goal's done is what every member logged against it that week, and its
-- target is the sum of the members' targets. With several goals the group percent is the
-- average of the goals' percents.

-- 1. Helpers (not callable from the app) ------------------------------------------------------------

-- A person's time zone: their most recently registered phone (push_tokens), else UTC.
create function public.group_user_zone(p_user uuid)
returns text
language sql
stable
security definer
set search_path to 'public'
as $$
  select coalesce(
    (
      select t.time_zone
      from push_tokens t
      where t.user_id = p_user and t.time_zone is not null
      order by t.updated_at desc
      limit 1
    ),
    'UTC'
  );
$$;
revoke all on function public.group_user_zone(uuid) from public, anon, authenticated;

-- The first day of the week that holds p_day, by that person's week start (Sunday or Monday).
create function public.group_week_start_for(p_user uuid, p_day date)
returns date
language sql
stable
security definer
set search_path to 'public'
as $$
  select p_day - (
    (extract(dow from p_day)::int
      - coalesce((select s.week_start::int from user_settings s where s.user_id = p_user), 0)
      + 7) % 7
  );
$$;
revoke all on function public.group_week_start_for(uuid, date) from public, anon, authenticated;

-- One member's week on one group-linked goal: the member_week_score rules, plus the days
-- logged and whether the goal had started by the end of that week.
create function public.group_member_week(p_goal_id uuid, p_week_start date)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_goal public.goals%rowtype;
  v_zone text;
  v_week_end date;
  v_cutoff date;
  v_start date;
  v_start_week date;
  v_dow int;
  v_repeating boolean;
  v_amount numeric;
  v_repeat text;
  v_days integer[];
  v_times int;
  v_full numeric;
  v_target numeric;
  v_progress numeric;
  v_available int;
  v_cap int;
  v_planned int;
  v_daily boolean;
  v_pct int;
  v_hit boolean;
  v_found boolean;
  v_logged date[];
begin
  select * into v_goal from public.goals where id = p_goal_id;
  if v_goal.id is null or p_week_start is null then
    return jsonb_build_object('progress', 0, 'target', null, 'pct', 0, 'hit', false,
      'days', '[]'::jsonb, 'started', false);
  end if;

  v_zone := public.group_user_zone(v_goal.user_id);
  v_week_end := p_week_start + 6;
  v_cutoff := coalesce(
    v_goal.connected_on,
    (v_goal.connected_at at time zone v_zone)::date,
    p_week_start
  );
  v_repeating := v_goal.planned_days is not null;
  v_found := false;

  if v_repeating then
    select target_amount, repeat_period, planned_days::integer[], times_per_day
    into v_amount, v_repeat, v_days, v_times
    from public.goal_targets
    where goal_id = p_goal_id
      and effective_from <= v_week_end
    order by effective_from desc
    limit 1;
    v_found := found;
  end if;

  if not v_repeating or not v_found then
    v_amount := v_goal.target_amount;
    v_repeat := v_goal.repeat_period;
    v_days := v_goal.planned_days::integer[];
    v_times := v_goal.times_per_day;
  end if;

  v_start := coalesce(v_goal.actual_start_date, (v_goal.created_date at time zone v_zone)::date);

  if v_repeating and v_days is null then
    return jsonb_build_object('progress', 0, 'target', null, 'pct', 0, 'hit', false,
      'days', '[]'::jsonb, 'started', v_start is null or v_start <= v_week_end);
  end if;

  v_times := coalesce(v_times, 1);
  if v_times < 1 then
    v_times := 1;
  elsif v_times > 12 then
    v_times := 12;
  end if;

  v_daily :=
    v_repeat = 'week'
    and v_days is not null
    and cardinality(v_days) = 7
    and v_days @> array[0, 1, 2, 3, 4, 5, 6]::integer[]
    and (v_goal.unit is not null or v_amount is null or v_amount = 7);

  if v_repeat = 'month' then
    if v_amount is null then
      v_full := null;
    else
      v_full := v_amount * 7.0 / extract(
        day from (date_trunc('month', p_week_start::timestamp) + interval '1 month - 1 day')
      );
    end if;
  elsif v_goal.unit is not null then
    v_full := v_amount;
  elsif v_amount is not null and v_amount > 0 then
    v_full := v_amount;
  else
    v_full := greatest(coalesce(cardinality(v_days), 0), 1);
  end if;

  v_dow := extract(dow from p_week_start)::int;
  if v_start is null then
    v_start_week := null;
  else
    v_start_week := v_start - ((extract(dow from v_start)::int - v_dow + 7) % 7);
  end if;

  if v_start is null or v_start_week is distinct from p_week_start then
    v_target := v_full;
  else
    select count(*)::int into v_available
    from generate_series(p_week_start, v_week_end, interval '1 day') day
    where day::date >= v_start;

    if v_goal.unit is not null then
      if v_full is null then
        v_target := null;
      else
        v_target := round(v_full * v_available / 7.0);
      end if;
    elsif v_daily then
      v_target := v_available;
    elsif v_full is null then
      v_target := null;
    else
      v_cap := v_available;
      if v_days is not null and cardinality(v_days) > 0 then
        select count(*)::int into v_planned
        from generate_series(p_week_start, v_week_end, interval '1 day') day
        where day::date >= v_start
          and extract(dow from day)::int = any (v_days::int[]);
        v_cap := least(v_available, v_planned);
      end if;
      v_target := least(v_full, v_cap);
    end if;
  end if;

  if v_goal.unit is not null then
    select coalesce(sum(value), 0) into v_progress
    from public.goal_entries
    where goal_id = p_goal_id
      and user_id = v_goal.user_id
      and entry_date between p_week_start and v_week_end
      and entry_date >= v_cutoff;
  elsif v_daily then
    select count(*)::numeric into v_progress
    from (
      select entry_date
      from public.goal_entries
      where goal_id = p_goal_id
        and user_id = v_goal.user_id
        and entry_date between p_week_start and v_week_end
        and entry_date >= v_cutoff
      group by entry_date
      having count(*) >= v_times
    ) complete_days;
  else
    select count(*)::numeric into v_progress
    from public.goal_entries
    where goal_id = p_goal_id
      and user_id = v_goal.user_id
      and entry_date between p_week_start and v_week_end
      and entry_date >= v_cutoff;
  end if;

  select array_agg(distinct entry_date order by entry_date) into v_logged
  from public.goal_entries
  where goal_id = p_goal_id
    and user_id = v_goal.user_id
    and entry_date between p_week_start and v_week_end
    and entry_date >= v_cutoff;

  v_progress := coalesce(v_progress, 0);
  if v_target is null or v_target <= 0 then
    v_pct := 0;
    v_hit := false;
  else
    v_pct := least(100, round(v_progress / v_target * 100)::int);
    v_hit := v_progress >= v_target;
  end if;

  return jsonb_build_object(
    'progress', v_progress,
    'target', v_target,
    'pct', v_pct,
    'hit', v_hit,
    'days', to_jsonb(coalesce(v_logged, '{}'::date[])),
    'started', v_start is null or v_start <= v_week_end
  );
end;
$$;
revoke all on function public.group_member_week(uuid, date) from public, anon, authenticated;

-- One group goal's week: the sum over current members whose copy had started by then, and
-- every member row (unranked, unfiltered; the callers below rank and filter).
create function public.group_goal_week_totals(p_group_goal uuid, p_week_start date)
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
    join group_goals t on t.id = g.group_goal_id
    join group_members m on m.group_id = t.group_id and m.user_id = g.user_id
    left join profiles p on p.id = g.user_id
    where g.group_goal_id = p_group_goal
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
revoke all on function public.group_goal_week_totals(uuid, date) from public, anon, authenticated;

-- The group's percent for one week: the average of the goals' percents, counting only goals
-- created by the end of that week that have a target. Null when there is no such goal.
create function public.group_week_pct(p_group uuid, p_week_start date)
returns integer
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  t record;
  v_totals jsonb;
  v_sum int := 0;
  v_count int := 0;
begin
  for t in
    select gg.id
    from group_goals gg
    where gg.group_id = p_group
      and gg.archived_at is null
      and (gg.created_at at time zone public.group_user_zone(auth.uid()))::date <= p_week_start + 6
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
revoke all on function public.group_week_pct(uuid, date) from public, anon, authenticated;

-- 2. For the app -------------------------------------------------------------------------------------

-- The group home and Who did what for the week starting p_week_start (the app's week).
-- With individual progress off, each goal's members list holds only the caller's own row.
create function public.get_group_week(p_group uuid, p_week_start date)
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
      and gg.archived_at is null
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
revoke all on function public.get_group_week(uuid, date) from public, anon;
grant execute on function public.get_group_week(uuid, date) to authenticated;

-- The bar chart: the group's total done and target for the last p_weeks weeks (1 to 12),
-- oldest first, ending with the caller's current week. Weeks before the goal was created
-- come back with before_start true and zeros.
create function public.get_group_goal_weeks(p_group_goal uuid, p_weeks integer)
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

  for i in reverse (v_count - 1)..0 loop
    v_week := v_current - 7 * i;
    if v_week < v_first then
      v_rows := v_rows || jsonb_build_array(jsonb_build_object(
        'week_start', v_week, 'total_done', 0, 'total_target', 0, 'before_start', true));
    else
      v_totals := public.group_goal_week_totals(p_group_goal, v_week);
      v_rows := v_rows || jsonb_build_array(jsonb_build_object(
        'week_start', v_week,
        'total_done', v_totals -> 'total_done',
        'total_target', v_totals -> 'total_target',
        'before_start', false));
    end if;
  end loop;

  return jsonb_build_object('current_week_start', v_current, 'weeks', v_rows);
end;
$$;
revoke all on function public.get_group_goal_weeks(uuid, integer) from public, anon;
grant execute on function public.get_group_goal_weeks(uuid, integer) to authenticated;
