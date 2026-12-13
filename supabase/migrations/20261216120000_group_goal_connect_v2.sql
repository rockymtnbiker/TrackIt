-- Slice 14e: connect and disconnect a member's own goal to a group goal.
--
-- Connecting never changes the member's plan: a connected goal counts its runs from the day it
-- connected against the group goal's own per-person target. Disconnecting (also on Achieved,
-- Closed or Deleted) records what the goal counted, so those runs stay in the group totals, and
-- gives the member their copy back while the group goal is open and they are in the group.
--
-- Creates: tables group_goal_targets and group_goal_counted (RLS on, no policies; only these
-- functions read or write them); functions group_goal_days, group_span_week,
-- group_record_counted.
-- Replaces (same arguments): group_member_week, group_goal_week_totals, group_goal_once_totals,
-- connect_goal_to_group_goal (3 arguments; the 2-argument version still calls it),
-- disconnect_goal, update_group_goal, archive_group_goal.
-- Existing rows: none are changed or deleted when this runs. Connected goals that exist today keep
-- their stored plan.
-- Needs 20261214120000_group_goal_edit_close.sql and 20261215120000_group_one_time_goals.sql first.

begin;

-- 1. Tables ------------------------------------------------------------------------------------------

-- A group goal's per-person target over time. Rows are added when an admin changes the target;
-- with none, the group goal's own fields are the target.
create table if not exists public.group_goal_targets (
  group_goal_id uuid not null references public.group_goals (id) on delete cascade,
  effective_from date not null,
  target_amount numeric,
  repeat_period text,
  planned_days smallint[],
  times_per_day numeric not null default 1,
  created_at timestamptz not null default now(),
  primary key (group_goal_id, effective_from)
);
alter table public.group_goal_targets enable row level security;
revoke all on table public.group_goal_targets from anon, authenticated;

-- What a goal counted toward a group goal before it stopped counting (disconnected, replaced by a
-- connected goal, or the group goal closed). days: one item per day with runs,
-- {"date": "YYYY-MM-DD", "amount": <sum of values>, "entries": <number of runs>}.
-- done_on: a one-time goal finished while it counted.
create table if not exists public.group_goal_counted (
  id uuid primary key default gen_random_uuid(),
  group_goal_id uuid not null references public.group_goals (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  source_goal_id uuid,
  counted_from date not null,
  counted_to date not null,
  days jsonb not null default '[]'::jsonb,
  done_on date,
  recorded_at timestamptz not null default now()
);
create index if not exists group_goal_counted_goal_user
  on public.group_goal_counted (group_goal_id, user_id);
alter table public.group_goal_counted enable row level security;
revoke all on table public.group_goal_counted from anon, authenticated;

-- 2. Helpers -----------------------------------------------------------------------------------------

-- One goal's runs per day between two days, in the group_goal_counted days shape.
create or replace function public.group_goal_days(p_goal_id uuid, p_from date, p_to date)
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $$
  select coalesce(
    jsonb_agg(jsonb_build_object('date', d.entry_date, 'amount', d.amount, 'entries', d.entries)
              order by d.entry_date),
    '[]'::jsonb
  )
  from (
    select e.entry_date, coalesce(sum(e.value), 0) as amount, count(*)::int as entries
    from public.goal_entries e
    join public.goals g on g.id = e.goal_id and g.user_id = e.user_id
    where e.goal_id = p_goal_id
      and p_from is not null
      and p_to is not null
      and e.entry_date between p_from and p_to
    group by e.entry_date
  ) d;
$$;

-- One person's week on a group goal from a set of days (a connected goal's runs or a record),
-- counted from p_start against the group goal's per-person target. The same rules and result
-- shape as group_member_week: the start week's target is cut to the days from p_start.
create or replace function public.group_span_week(
  p_group_goal uuid,
  p_week_start date,
  p_start date,
  p_days jsonb
)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_t public.group_goals%rowtype;
  v_week_end date;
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
  v_found boolean := false;
  v_logged date[];
begin
  select * into v_t from public.group_goals where id = p_group_goal;
  if v_t.id is null or p_week_start is null or p_start is null then
    return jsonb_build_object('progress', 0, 'target', null, 'pct', 0, 'hit', false,
      'days', '[]'::jsonb, 'started', false);
  end if;

  v_week_end := p_week_start + 6;
  v_repeating := v_t.planned_days is not null;

  select target_amount, repeat_period, planned_days::integer[], times_per_day
  into v_amount, v_repeat, v_days, v_times
  from public.group_goal_targets
  where group_goal_id = p_group_goal
    and effective_from <= v_week_end
  order by effective_from desc
  limit 1;
  v_found := found;
  if not v_found then
    v_amount := v_t.target_amount;
    v_repeat := v_t.repeat_period;
    v_days := v_t.planned_days::integer[];
    v_times := v_t.times_per_day;
  end if;

  if v_repeating and v_days is null then
    return jsonb_build_object('progress', 0, 'target', null, 'pct', 0, 'hit', false,
      'days', '[]'::jsonb, 'started', p_start <= v_week_end);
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
    and (v_t.unit is not null or v_amount is null or v_amount = 7);

  if v_repeat = 'month' then
    if v_amount is null then
      v_full := null;
    else
      v_full := v_amount * 7.0 / extract(
        day from (date_trunc('month', p_week_start::timestamp) + interval '1 month - 1 day')
      );
    end if;
  elsif v_t.unit is not null then
    v_full := v_amount;
  elsif v_amount is not null and v_amount > 0 then
    v_full := v_amount;
  else
    v_full := greatest(coalesce(cardinality(v_days), 0), 1);
  end if;

  v_dow := extract(dow from p_week_start)::int;
  v_start_week := p_start - ((extract(dow from p_start)::int - v_dow + 7) % 7);

  if v_start_week is distinct from p_week_start then
    v_target := v_full;
  else
    select count(*)::int into v_available
    from generate_series(p_week_start, v_week_end, interval '1 day') day
    where day::date >= p_start;

    if v_t.unit is not null then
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
        where day::date >= p_start
          and extract(dow from day)::int = any (v_days::int[]);
        v_cap := least(v_available, v_planned);
      end if;
      v_target := least(v_full, v_cap);
    end if;
  end if;

  with d as (
    select (item ->> 'date')::date as day,
           coalesce((item ->> 'amount')::numeric, 0) as amount,
           coalesce((item ->> 'entries')::int, 0) as entries
    from jsonb_array_elements(coalesce(p_days, '[]'::jsonb)) item
  )
  select
    case
      when v_t.unit is not null then coalesce(sum(amount), 0)
      when v_daily then count(*) filter (where entries >= v_times)
      else coalesce(sum(entries), 0)
    end,
    array_agg(distinct day order by day) filter (where entries > 0)
  into v_progress, v_logged
  from d
  where day between p_week_start and v_week_end
    and day >= p_start;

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
    'started', p_start <= v_week_end
  );
end;
$$;

-- Records what one goal counted toward a group goal from p_from to p_to (runs dated in that
-- range), and the day it finished when it was finished while it counted. Nothing is recorded for
-- an empty range with no finish.
create or replace function public.group_record_counted(
  p_goal_id uuid,
  p_group_goal uuid,
  p_from date,
  p_to date
)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_goal public.goals%rowtype;
  v_done date;
begin
  select * into v_goal from public.goals where id = p_goal_id;
  if v_goal.id is null or p_from is null or p_to is null then
    return;
  end if;
  if v_goal.status in ('done', 'achieved') then
    v_done := least(coalesce(v_goal.actual_end_date, p_to), greatest(p_to, p_from));
  end if;
  if p_to < p_from and v_done is null then
    return;
  end if;
  insert into public.group_goal_counted (
    group_goal_id, user_id, source_goal_id, counted_from, counted_to, days, done_on
  ) values (
    p_group_goal,
    v_goal.user_id,
    v_goal.id,
    p_from,
    greatest(p_to, p_from),
    case when p_to < p_from then '[]'::jsonb else public.group_goal_days(v_goal.id, p_from, p_to) end,
    v_done
  );
end;
$$;

-- 3. One member's week on one group-linked goal --------------------------------------------------
-- Same as 14a, plus: a connected goal counts against the group goal's target (group_span_week).

create or replace function public.group_member_week(p_goal_id uuid, p_week_start date)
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

  -- Slice 14e: a connected goal counts its runs from connected_on against the group goal's own
  -- per-person target, never the member's plan.
  if v_goal.group_link = 'connected' and v_goal.group_goal_id is not null then
    v_cutoff := coalesce(
      v_goal.connected_on,
      (v_goal.connected_at at time zone v_zone)::date,
      p_week_start
    );
    return public.group_span_week(
      v_goal.group_goal_id,
      p_week_start,
      v_cutoff,
      public.group_goal_days(v_goal.id, v_cutoff, p_week_start + 6)
    );
  end if;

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

-- 4. One group goal's week -----------------------------------------------------------------------
-- Same as 14d, but one row per current member: their copy or connected goal (or a goal from a
-- closed group goal, through former_group_goal_id) plus anything recorded in group_goal_counted.
-- Done is the sum; the target is the largest of their rows (so a week that was half connected,
-- half a copy, is still one week's target); the days are joined. Each row says how the member is
-- linked now ('link': 'copy', 'connected' or null).

create or replace function public.group_goal_week_totals(p_group_goal uuid, p_week_start date)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  m record;
  r record;
  s record;
  v_score jsonb;
  v_any boolean;
  v_m_done numeric;
  v_m_target numeric;
  v_m_days date[];
  v_m_goal uuid;
  v_m_link text;
  v_m_pct int;
  v_done numeric := 0;
  v_target numeric := 0;
  v_members jsonb := '[]'::jsonb;
begin
  for m in
    select gm.user_id,
           coalesce(nullif(btrim(p.screen_name), ''), nullif(btrim(p.display_name), ''), 'Member') as name,
           p.icon_letters
    from group_goals t
    join group_members gm on gm.group_id = t.group_id
    left join profiles p on p.id = gm.user_id
    where t.id = p_group_goal
  loop
    v_any := false;
    v_m_done := 0;
    v_m_target := null;
    v_m_days := '{}'::date[];
    v_m_goal := null;
    v_m_link := null;

    for r in
      select g.id,
             g.group_goal_id = p_group_goal as live,
             coalesce(g.group_link, 'copy') as group_link
      from goals g
      where (g.group_goal_id = p_group_goal or g.former_group_goal_id = p_group_goal)
        and g.user_id = m.user_id
        and g.deleted_at is null
      order by (g.group_goal_id = p_group_goal) desc, g.created_date desc
    loop
      v_score := public.group_member_week(r.id, p_week_start);
      if not coalesce((v_score ->> 'started')::boolean, true) then
        continue;
      end if;
      v_any := true;
      v_m_done := v_m_done + coalesce((v_score ->> 'progress')::numeric, 0);
      if (v_score ->> 'target') is not null then
        v_m_target := greatest(coalesce(v_m_target, 0), (v_score ->> 'target')::numeric);
      end if;
      select v_m_days || coalesce(array_agg(value::date), '{}'::date[]) into v_m_days
      from jsonb_array_elements_text(coalesce(v_score -> 'days', '[]'::jsonb));
      if v_m_goal is null then
        v_m_goal := r.id;
        v_m_link := case when r.live then r.group_link end;
      end if;
    end loop;

    for s in
      select k.counted_from, k.days
      from group_goal_counted k
      where k.group_goal_id = p_group_goal
        and k.user_id = m.user_id
        and k.counted_from <= p_week_start + 6
        and k.counted_to >= p_week_start
    loop
      v_score := public.group_span_week(p_group_goal, p_week_start, s.counted_from, s.days);
      v_any := true;
      v_m_done := v_m_done + coalesce((v_score ->> 'progress')::numeric, 0);
      if (v_score ->> 'target') is not null then
        v_m_target := greatest(coalesce(v_m_target, 0), (v_score ->> 'target')::numeric);
      end if;
      select v_m_days || coalesce(array_agg(value::date), '{}'::date[]) into v_m_days
      from jsonb_array_elements_text(coalesce(v_score -> 'days', '[]'::jsonb));
    end loop;

    if not v_any then
      continue;
    end if;

    v_m_pct := case
      when v_m_target is null or v_m_target <= 0 then 0
      else least(100, round(v_m_done / v_m_target * 100)::int)
    end;
    v_done := v_done + v_m_done;
    v_target := v_target + coalesce(v_m_target, 0);
    v_members := v_members || jsonb_build_array(jsonb_build_object(
      'user_id', m.user_id,
      'goal_id', v_m_goal,
      'link', v_m_link,
      'screen_name', m.name,
      'letters', m.icon_letters,
      'done', v_m_done,
      'target', v_m_target,
      'pct', v_m_pct,
      'hit', v_m_target is not null and v_m_target > 0 and v_m_done >= v_m_target,
      'days', (
        select coalesce(jsonb_agg(day order by day), '[]'::jsonb)
        from (select distinct unnest(v_m_days) as day) d
      )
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

-- 5. One-time group goals: done or not done for each current member --------------------------------
-- Same as 14f, plus: a one-time goal finished while connected stays done after it disconnects, and
-- each row says how the member is linked now ('link').

create or replace function public.group_goal_once_totals(p_group_goal uuid, p_until date)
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
  v_done_on date;
  v_members jsonb := '[]'::jsonb;
begin
  for r in
    select m.user_id,
           coalesce(nullif(btrim(p.screen_name), ''), nullif(btrim(p.display_name), ''), 'Member') as name,
           p.icon_letters,
           c.id as goal_id,
           c.status,
           c.actual_end_date,
           c.progress_pct,
           c.group_link,
           (
             select min(k.done_on)
             from group_goal_counted k
             where k.group_goal_id = p_group_goal
               and k.user_id = m.user_id
               and k.done_on is not null
               and (p_until is null or k.done_on <= p_until)
           ) as counted_on
    from group_goals t
    join group_members m on m.group_id = t.group_id
    left join profiles p on p.id = m.user_id
    left join lateral (
      select g.id, g.status, g.actual_end_date, g.progress_pct,
             case when g.group_goal_id = p_group_goal then coalesce(g.group_link, 'copy') end as group_link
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
    v_done_on := case when v_hit then r.actual_end_date end;
    -- Slice 14e: finished while connected, then disconnected: the record keeps it done.
    if not v_hit and r.counted_on is not null then
      v_hit := true;
      v_done_on := r.counted_on;
    end if;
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
      'done_on', v_done_on,
      'link', r.group_link,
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

-- 6. Connect ------------------------------------------------------------------------------------------
-- Same as 14b, except: the goal must count the same way as the group goal (not the same days),
-- goals with steps can't connect, the member's plan and target date are never changed, and the
-- member's copy's counted runs are recorded before the copy is removed.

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
  v_copy public.goals%rowtype;
  v_on date := coalesce(p_connected_on, (now() at time zone public.group_user_zone(auth.uid()))::date);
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
  -- Slice 14e: it must count the same way, whatever its days: times to times, the same unit to the
  -- same unit, one time to one time. Goals with steps can't connect (their runs are on the steps).
  if exists (
    select 1 from public.goals child
    where child.parent_id = v_personal.id and child.deleted_at is null
  ) then
    raise exception 'That goal can''t be connected.';
  end if;
  if v_template.planned_days is null and v_template.unit is null then
    if not (v_personal.planned_days is null and v_personal.unit is null) then
      raise exception 'That goal can''t be connected.';
    end if;
  elsif v_template.unit is not null then
    if v_personal.unit is null
      or lower(btrim(v_personal.unit)) <> lower(btrim(v_template.unit))
    then
      raise exception 'That goal can''t be connected.';
    end if;
  elsif v_personal.planned_days is null or v_personal.unit is not null then
    raise exception 'That goal can''t be connected.';
  end if;

  select id into v_copy_id
  from public.goals
  where user_id = auth.uid()
    and group_goal_id = p_group_goal_id
    and deleted_at is null
    and id <> v_personal.id
  for update;

  perform set_config('trackit.group_goal_write', 'on', true);

  if v_copy_id is not null then
    -- Slice 14e: what the copy counted up to yesterday stays in the group totals.
    select * into v_copy from public.goals where id = v_copy_id;
    perform public.group_record_counted(
      v_copy_id,
      p_group_goal_id,
      coalesce(v_copy.connected_on, v_copy.actual_start_date, (v_copy.created_date at time zone public.group_user_zone(auth.uid()))::date),
      v_on - 1
    );
    -- Its runs move into the member's goal on days that goal has none, as before.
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
    delete from public.goals where id = v_copy_id;
    delete from public.group_goal_skips
    where group_goal_id = p_group_goal_id
      and user_id = auth.uid();
  end if;

  -- Slice 14e: the member's own plan is never changed; only the link is set.
  update public.goals
  set group_goal_id = v_template.id,
      group_link = 'connected',
      connected_at = now(),
      connected_on = v_on
  where id = v_personal.id;
end;
$$;

-- 7. Disconnect ---------------------------------------------------------------------------------------
-- Records what the goal counted (runs dated from connected_on through today, and the day it was
-- finished if it was), unlinks it, and gives the member their copy back from today while the
-- group goal is open and they are in the group. A one-time goal already counted as done gets no
-- new copy. Also used when a connected goal is Achieved, Closed or Deleted.

create or replace function public.disconnect_goal(p_goal_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_goal public.goals%rowtype;
  v_template public.group_goals%rowtype;
  v_today date;
  v_from date;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;
  select * into v_goal
  from public.goals
  where id = p_goal_id
    and user_id = auth.uid()
    and deleted_at is null
  for update;
  if v_goal.id is null or v_goal.group_goal_id is null or coalesce(v_goal.group_link, 'copy') <> 'connected' then
    return;
  end if;
  select * into v_template from public.group_goals where id = v_goal.group_goal_id;

  v_today := (now() at time zone public.group_user_zone(auth.uid()))::date;
  v_from := coalesce(
    v_goal.connected_on,
    (v_goal.connected_at at time zone public.group_user_zone(auth.uid()))::date,
    v_today
  );
  perform public.group_record_counted(v_goal.id, v_goal.group_goal_id, v_from, v_today);

  perform set_config('trackit.group_goal_write', 'on', true);
  update public.goals
  set group_goal_id = null,
      group_link = null,
      connected_at = null,
      connected_on = null
  where id = p_goal_id;

  if v_template.id is not null
    and not (
      v_template.planned_days is null
      and v_template.unit is null
      and v_goal.status in ('done', 'achieved')
    )
  then
    delete from public.group_goal_skips
    where group_goal_id = v_template.id
      and user_id = auth.uid();
    perform public.copy_group_goal_to_user(v_template.id, auth.uid(), v_today);
  end if;
end;
$$;

-- 8. Edit a group goal --------------------------------------------------------------------------------
-- Same as 14f, except: a new target is written only to copies (a connected goal keeps its own
-- plan; it still gets the "updated goal" push), and the change is kept in group_goal_targets.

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
  v_today date;
  v_next date;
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

  -- Slice 14e: the group's own target history, for connected goals and counted records. The old
  -- target is kept from the goal's first week when there is none yet; the new one starts next
  -- week (next month for a monthly goal), by the editing admin's week.
  if v_target_changed then
    v_today := (now() at time zone public.group_user_zone(auth.uid()))::date;
    if v_old.repeat_period = 'month' then
      v_next := (date_trunc('month', v_today) + interval '1 month')::date;
    else
      v_next := public.group_week_start_for(auth.uid(), v_today) + 7;
    end if;
    if not exists (
      select 1 from public.group_goal_targets
      where group_goal_id = p_group_goal_id and effective_from <= v_today
    ) then
      insert into public.group_goal_targets (
        group_goal_id, effective_from, target_amount, repeat_period, planned_days, times_per_day
      ) values (
        p_group_goal_id,
        least((v_old.created_at at time zone public.group_user_zone(auth.uid()))::date - 6, v_today),
        v_old.target_amount, v_old.repeat_period, v_old.planned_days, coalesce(v_old.times_per_day, 1)
      )
      on conflict (group_goal_id, effective_from) do nothing;
    end if;
    insert into public.group_goal_targets (
      group_goal_id, effective_from, target_amount, repeat_period, planned_days, times_per_day
    ) values (
      p_group_goal_id, v_next, p_target_amount, v_old.repeat_period, v_old.planned_days,
      coalesce(v_old.times_per_day, 1)
    )
    on conflict (group_goal_id, effective_from) do update set target_amount = excluded.target_amount;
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
    -- Slice 14e: a connected goal keeps its own plan; only copies take the new target.
    if v_target_changed and v_copy.group_link = 'copy' then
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

-- 9. Close a group goal -------------------------------------------------------------------------------
-- Same as 14d, except: a connected goal's counted runs are recorded and it is unlinked fully,
-- instead of counting on through former_group_goal_id.

create or replace function public.archive_group_goal(p_group_goal_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_group_id uuid;
  v_copy record;
  v_link record;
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

  -- Slice 14e: a connected goal's counted runs are recorded, then it goes back to being the
  -- member's own goal (it no longer counts through former_group_goal_id).
  for v_link in
    select id, user_id, connected_on, connected_at
    from public.goals
    where group_goal_id = p_group_goal_id
      and deleted_at is null
      and group_link = 'connected'
  loop
    perform public.group_record_counted(
      v_link.id,
      p_group_goal_id,
      coalesce(v_link.connected_on, (v_link.connected_at at time zone public.group_user_zone(v_link.user_id))::date),
      (now() at time zone public.group_user_zone(v_link.user_id))::date
    );
    update public.goals
    set group_goal_id = null,
        group_link = null,
        connected_at = null,
        connected_on = null
    where id = v_link.id;
  end loop;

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

-- 10. Who can call what -------------------------------------------------------------------------------

revoke all on function public.group_goal_days(uuid, date, date) from public, anon, authenticated;
revoke all on function public.group_span_week(uuid, date, date, jsonb) from public, anon, authenticated;
revoke all on function public.group_record_counted(uuid, uuid, date, date) from public, anon, authenticated;
revoke all on function public.group_member_week(uuid, date) from public, anon, authenticated;
revoke all on function public.group_goal_week_totals(uuid, date) from public, anon, authenticated;
revoke all on function public.group_goal_once_totals(uuid, date) from public, anon, authenticated;
revoke all on function public.connect_goal_to_group_goal(uuid, uuid, date) from public, anon;
grant execute on function public.connect_goal_to_group_goal(uuid, uuid, date) to authenticated;
revoke all on function public.disconnect_goal(uuid) from public, anon;
grant execute on function public.disconnect_goal(uuid) to authenticated;

commit;
