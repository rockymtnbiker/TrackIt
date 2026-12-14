-- Slice C: a group goal goes to Past goals when a member's tie to it ends.
--
-- Whenever a member's tie to a group goal ends (Disconnect; their connected goal Achieved, Closed
-- or Deleted; the admin closing the group goal while they are connected; leaving the group or
-- being removed, for a connected goal or a copy, kept or deleted), one Past goals entry records
-- it: the group goal's name, the group's name, how it ended, the dates and the member's own runs.
-- One entry per member per group goal: connecting and disconnecting again updates the same entry.
-- An entry is hidden while the member has a live link to that group goal again (connected or a
-- copy). A copy closed by the admin stays as it was (it is its own Past goal; no entry is added).
-- Disconnecting no longer gives the member a new copy on Home; the group goal is skipped for
-- them until they tap Add to my goals.
--
-- Creates: table group_goal_past (RLS on, no policies; only these functions read or write it);
-- functions group_past_record, list_my_past_group_goals.
-- Replaces: disconnect_goal (now (uuid, text), the reason defaults to null, so one-argument calls
-- still work), archive_group_goal (same arguments), release_member_group_goals (now
-- (uuid, uuid, boolean, text), the reason defaults to 'left'), remove_member (same arguments).
-- Existing rows: none are changed or deleted when this runs. No entries are written for ties that
-- ended before it runs.
-- Needs 20261217120000_group_goal_names.sql first.

begin;

-- 1. The entries ---------------------------------------------------------------------------------

create table if not exists public.group_goal_past (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  group_goal_id uuid references public.group_goals (id) on delete set null,
  title text not null,
  group_name text,
  unit text,
  once boolean not null default false,
  source_goal_id uuid,
  first_from date,
  last_to date,
  ended text not null check (ended in
    ('disconnected', 'achieved', 'closed', 'deleted', 'group_closed', 'left', 'removed')),
  done_on date,
  runs integer not null default 0,
  amount numeric not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, group_goal_id)
);
alter table public.group_goal_past enable row level security;
revoke all on table public.group_goal_past from anon, authenticated;

-- Writes or updates the member's entry for one group goal: the runs one goal logged from p_from to
-- p_to are added, the dates widen, and how it ended is the latest.
create or replace function public.group_past_record(
  p_user uuid,
  p_group_goal uuid,
  p_goal_id uuid,
  p_from date,
  p_to date,
  p_ended text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_t public.group_goals%rowtype;
  v_group text;
  v_goal public.goals%rowtype;
  v_once boolean;
  v_runs int := 0;
  v_amount numeric := 0;
  v_done date;
begin
  select * into v_t from public.group_goals where id = p_group_goal;
  if v_t.id is null or p_user is null then
    return;
  end if;
  select name into v_group from public.groups where id = v_t.group_id;
  v_once := v_t.planned_days is null and v_t.unit is null;

  if p_goal_id is not null then
    select * into v_goal from public.goals where id = p_goal_id;
  end if;
  if v_goal.id is not null and p_from is not null and p_to is not null and p_to >= p_from then
    select count(*)::int, coalesce(sum(value), 0)
    into v_runs, v_amount
    from public.goal_entries
    where goal_id = v_goal.id
      and user_id = p_user
      and entry_date between p_from and p_to;
  end if;
  if v_once and v_goal.status in ('done', 'achieved') then
    v_done := coalesce(v_goal.actual_end_date, p_to);
  end if;

  insert into public.group_goal_past (
    user_id, group_goal_id, title, group_name, unit, once, source_goal_id,
    first_from, last_to, ended, done_on, runs, amount
  ) values (
    p_user, v_t.id, v_t.title, v_group, v_t.unit, v_once, p_goal_id,
    p_from, coalesce(p_to, p_from), p_ended, v_done, coalesce(v_runs, 0), coalesce(v_amount, 0)
  )
  on conflict (user_id, group_goal_id) do update
  set title = excluded.title,
      group_name = coalesce(excluded.group_name, group_goal_past.group_name),
      unit = excluded.unit,
      once = excluded.once,
      source_goal_id = coalesce(excluded.source_goal_id, group_goal_past.source_goal_id),
      first_from = least(group_goal_past.first_from, excluded.first_from),
      last_to = greatest(group_goal_past.last_to, excluded.last_to),
      ended = excluded.ended,
      done_on = coalesce(group_goal_past.done_on, excluded.done_on),
      runs = group_goal_past.runs + excluded.runs,
      amount = group_goal_past.amount + excluded.amount,
      updated_at = now();
end;
$$;

-- 2. Disconnect -----------------------------------------------------------------------------------
-- Same as 14e, except: the member's Past goals entry is written, and no new copy is made (the
-- group goal is skipped for them until Add to my goals). p_reason 'deleted' when the goal is
-- being deleted; otherwise the goal's status says whether it was Achieved, Closed or disconnected.

drop function if exists public.disconnect_goal(uuid);
create or replace function public.disconnect_goal(p_goal_id uuid, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_goal public.goals%rowtype;
  v_today date;
  v_from date;
  v_ended text;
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

  v_today := (now() at time zone public.group_user_zone(auth.uid()))::date;
  v_from := coalesce(
    v_goal.connected_on,
    (v_goal.connected_at at time zone public.group_user_zone(auth.uid()))::date,
    v_today
  );
  perform public.group_record_counted(v_goal.id, v_goal.group_goal_id, v_from, v_today);

  v_ended := case
    when p_reason = 'deleted' then 'deleted'
    when v_goal.status in ('done', 'achieved') then 'achieved'
    when v_goal.status = 'closed' then 'closed'
    else 'disconnected'
  end;
  perform public.group_past_record(auth.uid(), v_goal.group_goal_id, v_goal.id, v_from, v_today, v_ended);

  perform set_config('trackit.group_goal_write', 'on', true);
  update public.goals
  set group_goal_id = null,
      group_link = null,
      connected_at = null,
      connected_on = null
  where id = p_goal_id;

  insert into public.group_goal_skips (group_goal_id, user_id)
  select v_goal.group_goal_id, auth.uid()
  where exists (select 1 from public.group_goals where id = v_goal.group_goal_id)
  on conflict do nothing;
end;
$$;

-- 3. Close a group goal ---------------------------------------------------------------------------
-- Same as 14e, plus: a connected member's Past goals entry ('group_closed'). Copies close as before.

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
  v_from date;
  v_today date;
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

  for v_link in
    select id, user_id, connected_on, connected_at
    from public.goals
    where group_goal_id = p_group_goal_id
      and deleted_at is null
      and group_link = 'connected'
  loop
    v_from := coalesce(v_link.connected_on, (v_link.connected_at at time zone public.group_user_zone(v_link.user_id))::date);
    v_today := (now() at time zone public.group_user_zone(v_link.user_id))::date;
    perform public.group_record_counted(v_link.id, p_group_goal_id, v_from, v_today);
    perform public.group_past_record(v_link.user_id, p_group_goal_id, v_link.id, v_from, v_today, 'group_closed');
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

-- 4. Leaving or being removed ----------------------------------------------------------------------
-- Same as before, plus: a Past goals entry for each connected goal and each copy ('left' or
-- 'removed'), written before copies are deleted. A copy the admin already closed gets none.

drop function if exists public.release_member_group_goals(uuid, uuid, boolean);
create or replace function public.release_member_group_goals(
  p_group_id uuid,
  p_user_id uuid,
  p_remove_copies boolean,
  p_reason text default 'left'
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  g record;
  v_today date := (now() at time zone public.group_user_zone(p_user_id))::date;
  v_zone text := public.group_user_zone(p_user_id);
  v_reason text := case when p_reason = 'removed' then 'removed' else 'left' end;
begin
  perform set_config('trackit.group_goal_write', 'on', true);

  for g in
    select goal.id,
           goal.group_goal_id,
           coalesce(goal.group_link, 'copy') as link,
           goal.status,
           goal.connected_on,
           goal.connected_at,
           goal.actual_start_date,
           goal.created_date,
           template.archived_at
    from public.goals as goal
    join public.group_goals template on template.id = goal.group_goal_id
    where template.group_id = p_group_id
      and goal.user_id = p_user_id
      and goal.deleted_at is null
  loop
    if g.link = 'connected' then
      perform public.group_past_record(
        p_user_id, g.group_goal_id, g.id,
        coalesce(g.connected_on, (g.connected_at at time zone v_zone)::date, v_today),
        v_today, v_reason
      );
    elsif not (g.status = 'closed' and g.archived_at is not null) then
      perform public.group_past_record(
        p_user_id, g.group_goal_id, g.id,
        coalesce(g.actual_start_date, (g.created_date at time zone v_zone)::date, v_today),
        v_today, v_reason
      );
    end if;
  end loop;

  update public.goals as goal
  set group_goal_id = null,
      group_link = null,
      connected_at = null,
      connected_on = null
  from public.group_goals template
  where goal.group_goal_id = template.id
    and template.group_id = p_group_id
    and goal.user_id = p_user_id
    and goal.deleted_at is null
    and goal.group_link = 'connected';

  if p_remove_copies then
    delete from public.goals as goal
    using public.group_goals template
    where goal.group_goal_id = template.id
      and template.group_id = p_group_id
      and goal.user_id = p_user_id
      and coalesce(goal.group_link, 'copy') = 'copy';
  else
    update public.goals as goal
    set group_goal_id = null,
        group_link = null,
        connected_at = null,
        connected_on = null
    from public.group_goals template
    where goal.group_goal_id = template.id
      and template.group_id = p_group_id
      and goal.user_id = p_user_id
      and goal.deleted_at is null
      and coalesce(goal.group_link, 'copy') = 'copy';
  end if;

  delete from public.group_goal_skips as skip
  using public.group_goals template
  where skip.group_goal_id = template.id
    and template.group_id = p_group_id
    and skip.user_id = p_user_id;
end;
$$;

-- Same as 20261120220000_groups_catchup.sql, except the entries say 'removed'.
create or replace function public.remove_member(p_group_id uuid, p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;
  if not public.is_group_admin(p_group_id) then
    raise exception 'Only an admin can do that.';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'Use Leave group to leave.';
  end if;
  if not exists (
    select 1 from public.group_members
    where group_id = p_group_id and user_id = p_user_id
  ) then
    raise exception 'That person is not in this group.';
  end if;
  perform public.release_member_group_goals(p_group_id, p_user_id, false, 'removed');
  delete from public.group_members
  where group_id = p_group_id and user_id = p_user_id;
end;
$$;

-- 5. Reading the entries ---------------------------------------------------------------------------
-- The caller's entries, newest first, hiding any whose group goal they are linked to again. Each
-- carries the goal it came from while that goal still exists (its name and status), for the
-- "Your goal" row. Only the caller's own runs.

create or replace function public.list_my_past_group_goals()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null then
    raise exception 'You must be signed in.';
  end if;
  return (
    select coalesce(jsonb_agg(jsonb_build_object(
             'id', e.id,
             'group_goal_id', e.group_goal_id,
             'title', e.title,
             'group_name', e.group_name,
             'unit', e.unit,
             'once', e.once,
             'first_from', e.first_from,
             'last_to', e.last_to,
             'ended', e.ended,
             'done_on', e.done_on,
             'runs', e.runs,
             'amount', e.amount,
             'source_goal_id', s.id,
             'source_title', s.title,
             'source_status', s.status::text
           ) order by e.last_to desc nulls last, e.updated_at desc), '[]'::jsonb)
    from public.group_goal_past e
    left join public.goals s
      on s.id = e.source_goal_id
     and s.user_id = v_me
     and s.deleted_at is null
    where e.user_id = v_me
      and not exists (
        select 1 from public.goals g
        where g.user_id = v_me
          and e.group_goal_id is not null
          and g.group_goal_id = e.group_goal_id
          and g.deleted_at is null
      )
  );
end;
$$;

-- 6. Who can call what -----------------------------------------------------------------------------

revoke all on function public.group_past_record(uuid, uuid, uuid, date, date, text) from public, anon, authenticated;
revoke all on function public.release_member_group_goals(uuid, uuid, boolean, text) from public, anon, authenticated;
revoke all on function public.disconnect_goal(uuid, text) from public, anon;
grant execute on function public.disconnect_goal(uuid, text) to authenticated;
revoke all on function public.remove_member(uuid, uuid) from public, anon;
grant execute on function public.remove_member(uuid, uuid) to authenticated;
revoke all on function public.list_my_past_group_goals() from public, anon;
grant execute on function public.list_my_past_group_goals() to authenticated;

notify pgrst, 'reload schema';

commit;
