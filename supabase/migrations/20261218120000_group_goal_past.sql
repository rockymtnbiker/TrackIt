-- Slice C: a group goal goes to Past goals when a member's tie to it ends.
--
-- Whenever a member's tie to a group goal ends, one Past goals entry records it: the group goal's
-- name, the group's name, how it ended, the dates and the member's own runs. That is: Disconnect;
-- their connected goal Achieved, Closed or Deleted; deleting or removing their copy; the admin
-- closing the group goal while they are connected; leaving the group or being removed (connected
-- goal or copy, kept or deleted); an admin deleting the group.
-- One entry per member per group goal. Its runs are everything the member counted toward that group
-- goal (group_goal_counted), so a copy they had before connecting their own goal is included, and
-- connecting and disconnecting again updates the same entry. An entry is hidden while the member
-- has a live link to that group goal again (connected or a copy). A copy closed by the admin stays
-- as it was (it is its own Past goal; no entry is added).
-- Disconnecting no longer gives the member a new copy on Home; the group goal is skipped for them
-- until they tap Add to my goals.
-- Reconnecting on the day you disconnected no longer counts that day twice (in the group totals
-- or the entry): the earlier record stops the day before.
-- Deleting a group with members' goals linked to it works again (before this, the copy guard
-- refused it); copies become the members' own goals, as when leaving.
-- A deleted or removed copy's runs now stay in the group's totals, like a disconnected goal's.
--
-- Creates: table group_goal_past (RLS on, no policies; only these functions read or write it);
-- functions group_past_record, group_past_on_delete, list_my_past_group_goals; trigger
-- goals_group_past_on_delete (before delete on goals).
-- Replaces: connect_goal_to_group_goal (same 3 arguments), disconnect_goal (now (uuid, text), the
-- reason defaults to null, so one-argument calls still work), archive_group_goal (same arguments),
-- release_member_group_goals (now (uuid, uuid, boolean, text), the reason defaults to 'left'),
-- remove_member and delete_group (same arguments).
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
    ('disconnected', 'achieved', 'closed', 'deleted', 'group_closed', 'group_deleted', 'left',
     'removed')),
  done_on date,
  runs integer not null default 0,
  amount numeric not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, group_goal_id)
);
alter table public.group_goal_past enable row level security;
revoke all on table public.group_goal_past from anon, authenticated;

-- Writes or updates the member's entry for one group goal. The runs, the first day and the done
-- day come from everything the member counted toward it (group_goal_counted, one count per goal
-- and day), so the caller records what counted first. p_end is the day the tie ended.
create or replace function public.group_past_record(
  p_user uuid,
  p_group_goal uuid,
  p_goal_id uuid,
  p_end date,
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
  v_once boolean;
  v_first date;
  v_last date;
  v_done date;
  v_runs int;
  v_amount numeric;
begin
  select * into v_t from public.group_goals where id = p_group_goal;
  if v_t.id is null or p_user is null then
    return;
  end if;
  select name into v_group from public.groups where id = v_t.group_id;
  v_once := v_t.planned_days is null and v_t.unit is null;

  select min(counted_from), max(counted_to), min(done_on)
  into v_first, v_last, v_done
  from public.group_goal_counted
  where group_goal_id = p_group_goal
    and user_id = p_user;

  with d as (
    select distinct on (coalesce(k.source_goal_id, k.id), item ->> 'date')
           coalesce((item ->> 'entries')::int, 0) as entries,
           coalesce((item ->> 'amount')::numeric, 0) as amount
    from public.group_goal_counted k
    cross join lateral jsonb_array_elements(k.days) item
    where k.group_goal_id = p_group_goal
      and k.user_id = p_user
    order by coalesce(k.source_goal_id, k.id), item ->> 'date', k.recorded_at desc
  )
  select coalesce(sum(entries), 0)::int, coalesce(sum(amount), 0)
  into v_runs, v_amount
  from d;

  insert into public.group_goal_past (
    user_id, group_goal_id, title, group_name, unit, once, source_goal_id,
    first_from, last_to, ended, done_on, runs, amount
  ) values (
    p_user, v_t.id, v_t.title, v_group, v_t.unit, v_once, p_goal_id,
    coalesce(v_first, p_end), coalesce(p_end, v_last), p_ended,
    case when v_once then v_done end, v_runs, v_amount
  )
  on conflict (user_id, group_goal_id) do update
  set title = excluded.title,
      group_name = coalesce(excluded.group_name, group_goal_past.group_name),
      unit = excluded.unit,
      once = excluded.once,
      source_goal_id = coalesce(excluded.source_goal_id, group_goal_past.source_goal_id),
      first_from = excluded.first_from,
      last_to = excluded.last_to,
      ended = excluded.ended,
      done_on = excluded.done_on,
      runs = excluded.runs,
      amount = excluded.amount,
      updated_at = now();
end;
$$;

-- The day a member's link started counting: a connected goal's connected day, a copy's start.
-- (Inline in each function below; kept the same everywhere.)

-- 2. Connect ----------------------------------------------------------------------------------------
-- Same as 14e, plus: when the goal is reconnected on or before the last day an earlier record of
-- it covers, that record stops the day before, so no day counts twice.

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
    select * into v_copy from public.goals where id = v_copy_id;
    perform public.group_record_counted(
      v_copy_id,
      p_group_goal_id,
      coalesce(v_copy.connected_on, v_copy.actual_start_date, (v_copy.created_date at time zone public.group_user_zone(auth.uid()))::date),
      v_on - 1
    );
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

  -- Slice C: this goal counted before (disconnected earlier): from today it counts live again, so
  -- an earlier record of it stops the day before.
  delete from public.group_goal_counted
  where group_goal_id = p_group_goal_id
    and user_id = auth.uid()
    and source_goal_id = v_personal.id
    and counted_from >= v_on
    and done_on is null;
  update public.group_goal_counted k
  set days = coalesce((
        select jsonb_agg(item order by item ->> 'date')
        from jsonb_array_elements(k.days) item
        where (item ->> 'date')::date < v_on
      ), '[]'::jsonb),
      counted_to = greatest(v_on - 1, k.counted_from)
  where k.group_goal_id = p_group_goal_id
    and k.user_id = auth.uid()
    and k.source_goal_id = v_personal.id
    and k.counted_to >= v_on;

  update public.goals
  set group_goal_id = v_template.id,
      group_link = 'connected',
      connected_at = now(),
      connected_on = v_on
  where id = v_personal.id;
end;
$$;

-- 3. Disconnect -----------------------------------------------------------------------------------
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
  perform public.group_past_record(auth.uid(), v_goal.group_goal_id, v_goal.id, v_today, v_ended);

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

-- 4. Deleting a linked goal directly ---------------------------------------------------------------
-- A member deleting (or removing) their copy, or deleting a connected goal without disconnecting
-- first: what it counted is recorded and the Past goals entry says 'deleted'. Skipped inside the
-- group functions (they write their own entries), for a copy the admin already closed, and when
-- the person's account is being deleted.

create or replace function public.group_past_on_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_archived timestamptz;
  v_zone text;
  v_today date;
  v_from date;
begin
  if current_setting('trackit.group_goal_write', true) = 'on'
    or old.group_goal_id is null
    or old.deleted_at is not null
  then
    return old;
  end if;
  if not exists (select 1 from auth.users where id = old.user_id) then
    return old;
  end if;
  select archived_at into v_archived from public.group_goals where id = old.group_goal_id;
  if not found then
    return old;
  end if;

  v_zone := public.group_user_zone(old.user_id);
  v_today := (now() at time zone v_zone)::date;
  if coalesce(old.group_link, 'copy') = 'connected' then
    v_from := coalesce(old.connected_on, (old.connected_at at time zone v_zone)::date, v_today);
  else
    if old.status = 'closed' and v_archived is not null then
      return old;
    end if;
    v_from := coalesce(old.connected_on, old.actual_start_date, (old.created_date at time zone v_zone)::date, v_today);
  end if;

  perform public.group_record_counted(old.id, old.group_goal_id, v_from, v_today);
  perform public.group_past_record(old.user_id, old.group_goal_id, old.id, v_today, 'deleted');
  return old;
end;
$$;

drop trigger if exists goals_group_past_on_delete on public.goals;
create trigger goals_group_past_on_delete
  before delete on public.goals
  for each row
  execute function public.group_past_on_delete();

-- 5. Close a group goal ---------------------------------------------------------------------------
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
    v_today := (now() at time zone public.group_user_zone(v_link.user_id))::date;
    v_from := coalesce(v_link.connected_on, (v_link.connected_at at time zone public.group_user_zone(v_link.user_id))::date, v_today);
    perform public.group_record_counted(v_link.id, p_group_goal_id, v_from, v_today);
    perform public.group_past_record(v_link.user_id, p_group_goal_id, v_link.id, v_today, 'group_closed');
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

-- 6. Leaving, being removed, the group deleted -----------------------------------------------------
-- Records what each of the member's linked goals counted and writes their Past goals entries
-- (p_reason 'left', 'removed' or 'group_deleted'), before copies are deleted. A copy the admin
-- already closed gets none. Then unlinks or deletes as before.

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
  v_zone text := public.group_user_zone(p_user_id);
  v_today date := (now() at time zone public.group_user_zone(p_user_id))::date;
  v_reason text := case when p_reason in ('removed', 'group_deleted') then p_reason else 'left' end;
  v_from date;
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
      v_from := coalesce(g.connected_on, (g.connected_at at time zone v_zone)::date, v_today);
    elsif g.status = 'closed' and g.archived_at is not null then
      continue;
    else
      v_from := coalesce(g.connected_on, g.actual_start_date, (g.created_date at time zone v_zone)::date, v_today);
    end if;
    perform public.group_record_counted(g.id, g.group_goal_id, v_from, v_today);
    perform public.group_past_record(p_user_id, g.group_goal_id, g.id, v_today, v_reason);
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

-- Same as 20261120150000_groups.sql, plus: every member's linked goals are released first
-- ('group_deleted' entries; copies become their own goals), and goals that used to count toward
-- the group's closed goals let go of them. Before this, the delete failed whenever a member had a
-- goal linked to the group (the copy guard refused the link being cleared).
create or replace function public.delete_group(p_group_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  m record;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;
  if not public.is_group_admin(p_group_id) then
    raise exception 'Only an admin can do that.';
  end if;

  perform set_config('trackit.group_goal_write', 'on', true);

  for m in
    select distinct goal.user_id
    from public.goals as goal
    join public.group_goals template on template.id = goal.group_goal_id
    where template.group_id = p_group_id
  loop
    perform public.release_member_group_goals(p_group_id, m.user_id, false, 'group_deleted');
  end loop;

  -- Linked goals already deleted, and goals that left a closed goal of this group.
  update public.goals as goal
  set group_goal_id = null,
      group_link = null,
      connected_at = null,
      connected_on = null
  from public.group_goals template
  where goal.group_goal_id = template.id
    and template.group_id = p_group_id;
  update public.goals as goal
  set former_group_goal_id = null
  from public.group_goals template
  where goal.former_group_goal_id = template.id
    and template.group_id = p_group_id;

  delete from public.groups where id = p_group_id;
end;
$$;

-- 7. Reading the entries ---------------------------------------------------------------------------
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

-- 8. Who can call what -----------------------------------------------------------------------------

revoke all on function public.group_past_record(uuid, uuid, uuid, date, text) from public, anon, authenticated;
revoke all on function public.group_past_on_delete() from public, anon, authenticated;
revoke all on function public.release_member_group_goals(uuid, uuid, boolean, text) from public, anon, authenticated;
revoke all on function public.disconnect_goal(uuid, text) from public, anon;
grant execute on function public.disconnect_goal(uuid, text) to authenticated;
revoke all on function public.remove_member(uuid, uuid) from public, anon;
grant execute on function public.remove_member(uuid, uuid) to authenticated;
revoke all on function public.delete_group(uuid) from public, anon;
grant execute on function public.delete_group(uuid) to authenticated;
revoke all on function public.connect_goal_to_group_goal(uuid, uuid, date) from public, anon;
grant execute on function public.connect_goal_to_group_goal(uuid, uuid, date) to authenticated;
revoke all on function public.list_my_past_group_goals() from public, anon;
grant execute on function public.list_my_past_group_goals() to authenticated;

notify pgrst, 'reload schema';

commit;
