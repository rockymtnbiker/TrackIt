-- Group goals: an Adds up goal is one total per person, and admins can edit Why.
--
-- Adds up ("Save $500"): each person's total counts from the day their copy started or their own
-- goal connected, through the target end, instead of starting over every week. The group total is
-- the sum, out of the per-person total x the members who have the goal (a copy or a connected
-- goal) or have counted progress on it. Progress kept after a disconnect still counts. Adds up is
-- left out of the group's weekly percent and streak, like One time.
--
-- Admins can change Why on any group goal, and the target end on an Adds up goal as on a One time
-- goal. Members' copies follow; connected goals keep their own. A Why-only change sends no push. A
-- new Adds up target applies right away.
--
-- Creates: function group_goal_sum_totals.
-- Replaces (same arguments): group_week_pct, get_group_week, get_group_goal_weeks,
-- update_group_goal.
-- Existing rows: none are changed or deleted when this runs. Adds up totals, the weekly percent and
-- the streak read differently as soon as it does, past weeks included.
-- Needs 20261231130000_group_goal_new_push.sql first.

begin;

-- 1. Adds up: everyone's total so far -------------------------------------------------------------
-- Through the end of the week that starts on p_week_start. The same member shape as
-- group_goal_week_totals; days are the days logged in that week only.

create or replace function public.group_goal_sum_totals(p_group_goal uuid, p_week_start date)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_t public.group_goals%rowtype;
  m record;
  v_until date;
  v_has boolean;
  v_goal uuid;
  v_link text;
  v_m_done numeric;
  v_m_days date[];
  v_done numeric := 0;
  v_target numeric := 0;
  v_members jsonb := '[]'::jsonb;
begin
  select * into v_t from public.group_goals where id = p_group_goal;

  for m in
    select gm.user_id,
           coalesce(nullif(btrim(p.screen_name), ''), nullif(btrim(p.display_name), ''), 'Member') as name,
           p.icon_letters,
           public.group_user_zone(gm.user_id) as zone
    from public.group_members gm
    left join public.profiles p on p.id = gm.user_id
    where gm.group_id = v_t.group_id
  loop
    -- Through the week's end, never past the target end or the day the goal was closed.
    v_until := least(
      p_week_start + 6,
      v_t.target_end_date,
      (v_t.archived_at at time zone m.zone)::date
    );

    with mine as (
      select g.id,
             g.group_goal_id is not distinct from p_group_goal as live,
             coalesce(g.group_link, 'copy') as link,
             g.created_date,
             coalesce(
               g.connected_on,
               (g.connected_at at time zone m.zone)::date,
               g.actual_start_date,
               (g.created_date at time zone m.zone)::date
             ) as counts_from
      from public.goals g
      where (g.group_goal_id = p_group_goal or g.former_group_goal_id = p_group_goal)
        and g.user_id = m.user_id
        and g.deleted_at is null
    ),
    started as (
      select * from mine where counts_from is null or counts_from <= p_week_start + 6
    ),
    logged as (
      select e.entry_date as day, coalesce(e.value, 0) as amount
      from started s
      join public.goal_entries e on e.goal_id = s.id and e.user_id = m.user_id
      where (s.counts_from is null or e.entry_date >= s.counts_from)
        and e.entry_date <= v_until
      union all
      -- Kept from goals that no longer count; one count per goal and day, as in group_past_record.
      select r.day, r.amount
      from (
        select distinct on (coalesce(k.source_goal_id, k.id), item ->> 'date')
               (item ->> 'date')::date as day,
               coalesce((item ->> 'amount')::numeric, 0) as amount
        from public.group_goal_counted k
        cross join lateral jsonb_array_elements(k.days) item
        where k.group_goal_id = p_group_goal
          and k.user_id = m.user_id
        order by coalesce(k.source_goal_id, k.id), item ->> 'date', k.recorded_at desc
      ) r
      where r.day <= v_until
    )
    select exists (select 1 from started) or exists (select 1 from logged),
           (select s.id from started s order by s.live desc, s.created_date desc limit 1),
           (select case when s.live then s.link end
            from started s order by s.live desc, s.created_date desc limit 1),
           coalesce((select sum(l.amount) from logged l), 0),
           (select array_agg(distinct l.day order by l.day) from logged l where l.day >= p_week_start)
    into v_has, v_goal, v_link, v_m_done, v_m_days;

    -- No copy, nothing connected and nothing logged: not part of the total.
    if not v_has then
      continue;
    end if;

    v_done := v_done + v_m_done;
    v_target := v_target + coalesce(v_t.target_amount, 0);
    v_members := v_members || jsonb_build_array(jsonb_build_object(
      'user_id', m.user_id,
      'goal_id', v_goal,
      'link', v_link,
      'screen_name', m.name,
      'letters', m.icon_letters,
      'done', v_m_done,
      'target', v_t.target_amount,
      'pct', case when coalesce(v_t.target_amount, 0) > 0
                  then greatest(0, least(100, round(v_m_done / v_t.target_amount * 100)))::int
                  else 0 end,
      'hit', coalesce(v_t.target_amount, 0) > 0 and v_m_done >= v_t.target_amount,
      'days', to_jsonb(coalesce(v_m_days, '{}'::date[]))
    ));
  end loop;

  return jsonb_build_object(
    'total_done', v_done,
    'total_target', v_target,
    'pct', case when v_target > 0
                then greatest(0, least(100, round(v_done / v_target * 100)))::int else 0 end,
    'members', v_members
  );
end;
$$;

-- 2. The weekly percent: repeating goals only -----------------------------------------------------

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
      and gg.planned_days is not null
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

-- 3. The group home and Who did what --------------------------------------------------------------
-- Same as 20261215120000, except an Adds up goal returns its total so far and is left out of the
-- overall percent. Logging on it still makes a member active that week.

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
      if t.planned_days is null then
        v_totals := public.group_goal_sum_totals(t.id, p_week_start);
      else
        v_totals := public.group_goal_week_totals(t.id, p_week_start);
      end if;
      select coalesce(array_agg(distinct (m ->> 'user_id')::uuid), '{}'::uuid[]) || v_active
        into v_active
      from jsonb_array_elements(v_totals -> 'members') m
      where jsonb_array_length(m -> 'days') > 0;
      if t.planned_days is not null and (v_totals ->> 'total_target')::numeric > 0 then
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

-- 4. The bar chart --------------------------------------------------------------------------------
-- Same as 20261215120000, except an Adds up goal's bar is the total by the end of that week.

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
      elsif v_template.planned_days is null then
        v_totals := public.group_goal_sum_totals(p_group_goal, v_week);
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

-- 5. Edit a group goal ----------------------------------------------------------------------------
-- Same as 20261216120000, plus: Why can change on every kind, the target end also on Adds up, and a
-- new Adds up target applies right away.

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
  v_adds_up boolean;
  v_why_changed boolean;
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
  v_adds_up := v_old.planned_days is null and v_old.unit is not null;
  if p_planned_days is not null then
    select coalesce(array_agg(distinct day order by day), '{}')
    into v_days
    from unnest(p_planned_days) as day
    where day between 0 and 6;
  end if;
  if v_times < 1 or v_times > 12 then
    v_times := least(12, greatest(1, round(v_times)));
  end if;
  if v_unit is distinct from v_old.unit
    or v_period is distinct from v_old.repeat_period
    or v_days is distinct from v_old.planned_days
    or v_times is distinct from v_old.times_per_day
    or (v_old.planned_days is not null and p_target_end_date is distinct from v_old.target_end_date)
    or (v_once and p_target_amount is distinct from v_old.target_amount)
  then
    if v_once then
      raise exception 'Only the name, why and target end can change.';
    end if;
    if v_adds_up then
      raise exception 'Only the name, why, target and target end can change.';
    end if;
    raise exception 'Only the name, why and target can change.';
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
  v_why_changed := v_why is distinct from v_old.why;
  v_date_changed := v_old.planned_days is null and p_target_end_date is distinct from v_old.target_end_date;
  if not v_title_changed and not v_target_changed and not v_date_changed and not v_why_changed then
    return;
  end if;

  -- Slice 14e: the group's own target history, for connected goals and counted records. The old
  -- target is kept from the goal's first week when there is none yet; the new one starts next
  -- week (next month for a monthly goal), by the editing admin's week. An Adds up total has no
  -- history: the new one applies right away.
  if v_target_changed and not v_adds_up then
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
      why = v_why,
      target_amount = case when v_once then target_amount else p_target_amount end,
      target_end_date = case when v_old.planned_days is null then p_target_end_date else target_end_date end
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
    if v_why_changed and v_copy.group_link = 'copy' then
      update public.goals set why = v_why where id = v_copy.id;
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

  -- A new Why alone is quiet.
  if not v_title_changed and not v_target_changed and not v_date_changed then
    return;
  end if;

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

-- 6. Who can call what ----------------------------------------------------------------------------

revoke all on function public.group_goal_sum_totals(uuid, date) from public, anon, authenticated;

notify pgrst, 'reload schema';

commit;
