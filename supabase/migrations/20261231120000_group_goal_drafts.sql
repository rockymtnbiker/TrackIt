-- Group goal drafts: an admin can work on a group goal before anyone else sees it.
--
-- A draft lives in its own table (group_goal_drafts), not in group_goals. Everything that copies,
-- connects, counts, notifies or lists group goals reads group_goals only, so a draft is left out
-- of all of it, in every app build, with no change to those functions.
--
-- Publish turns the draft into a group goal through create_group_goal, exactly as adding one does
-- today: members get their copies and counting starts that day. Back to draft is the reverse, for
-- the admin who created the goal, until any member logs progress on it: members' copies are
-- deleted, connected goals go back to being the member's own (with their own names), nothing goes
-- to Past goals, and the group goal is removed.
--
-- A draft is visible only to its creator, while they are an admin of the group. It is deleted when
-- they leave or are removed, and with the group or their account.
--
-- Creates: table group_goal_drafts (RLS: the creator can read; only these functions write);
-- column goals.connected_pct and trigger goals_group_connected_pct (the percent a goal already had
-- when it connected, so only a later change counts as progress); functions save_group_goal_draft,
-- delete_group_goal_draft, publish_group_goal_draft, group_goal_has_progress,
-- can_unpublish_group_goal, unpublish_group_goal, goals_group_connected_pct.
-- Changes no existing function.
-- Existing rows: none are changed or deleted when this runs. Group goals that exist stay published.
-- Needs 20261218120000_group_goal_past.sql first.

begin;

-- 1. Drafts --------------------------------------------------------------------------------------

create table if not exists public.group_goal_drafts (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  created_by uuid not null references auth.users (id) on delete cascade,
  title text not null,
  why text,
  unit text,
  target_amount numeric,
  repeat_period text check (repeat_period is null or repeat_period in ('week', 'month')),
  planned_days smallint[],
  times_per_day numeric not null default 1 check (times_per_day >= 1 and times_per_day <= 12),
  target_end_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((repeat_period is null) = (planned_days is null)),
  -- Leaving the group, or being removed from it, deletes the creator's drafts.
  constraint group_goal_drafts_creator_is_member
    foreign key (group_id, created_by)
    references public.group_members (group_id, user_id) on delete cascade
);
create index if not exists group_goal_drafts_group_creator_idx
  on public.group_goal_drafts (group_id, created_by);

alter table public.group_goal_drafts enable row level security;
revoke all on table public.group_goal_drafts from public, anon, authenticated;
grant select on table public.group_goal_drafts to authenticated;

drop policy if exists group_goal_drafts_select_creator on public.group_goal_drafts;
create policy group_goal_drafts_select_creator
  on public.group_goal_drafts
  for select
  to authenticated
  using (created_by = auth.uid() and public.is_group_admin(group_id));

-- 2. Save and delete a draft -----------------------------------------------------------------------
-- p_draft_id null starts a new draft. Every field can change, the kind of goal included. The same
-- checks as create_group_goal, so a saved draft can always be published.

create or replace function public.save_group_goal_draft(
  p_draft_id uuid,
  p_group_id uuid,
  p_title text,
  p_why text,
  p_unit text,
  p_target_amount numeric,
  p_repeat_period text,
  p_planned_days smallint[],
  p_times_per_day numeric,
  p_target_end_date date
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_title text := btrim(coalesce(p_title, ''));
  v_why text := nullif(btrim(coalesce(p_why, '')), '');
  v_unit text := nullif(btrim(coalesce(p_unit, '')), '');
  v_period text := nullif(lower(btrim(coalesce(p_repeat_period, ''))), '');
  v_days smallint[];
  v_times numeric := least(12, greatest(1, round(coalesce(p_times_per_day, 1))));
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;
  if not public.is_group_admin(p_group_id) then
    raise exception 'Only an admin can do that.';
  end if;
  if v_title = '' then
    raise exception 'Enter a title.';
  end if;
  if (v_period is not null and v_period not in ('week', 'month'))
    or (v_period is null) <> (p_planned_days is null)
  then
    raise exception 'A repeating step needs a repeat period of week or month.';
  end if;
  if p_planned_days is not null then
    select coalesce(array_agg(distinct day order by day), '{}')
    into v_days
    from unnest(p_planned_days) as day
    where day between 0 and 6;
  end if;

  if p_draft_id is null then
    insert into public.group_goal_drafts (
      group_id, created_by, title, why, unit, target_amount, repeat_period, planned_days,
      times_per_day, target_end_date
    ) values (
      p_group_id, auth.uid(), v_title, v_why, v_unit, p_target_amount, v_period, v_days,
      v_times, p_target_end_date
    )
    returning id into v_id;
    return v_id;
  end if;

  update public.group_goal_drafts
  set title = v_title,
      why = v_why,
      unit = v_unit,
      target_amount = p_target_amount,
      repeat_period = v_period,
      planned_days = v_days,
      times_per_day = v_times,
      target_end_date = p_target_end_date,
      updated_at = now()
  where id = p_draft_id
    and group_id = p_group_id
    and created_by = auth.uid()
  returning id into v_id;
  if v_id is null then
    raise exception 'This draft is no longer here.';
  end if;
  return v_id;
end;
$$;

create or replace function public.delete_group_goal_draft(p_draft_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;
  delete from public.group_goal_drafts
  where id = p_draft_id
    and created_by = auth.uid();
end;
$$;

-- 3. Publish ---------------------------------------------------------------------------------------
-- Removing the draft first means a double tap can't publish it twice. create_group_goal checks the
-- caller is still an admin; if it refuses, the draft stays. Returns the new group goal's id.

create or replace function public.publish_group_goal_draft(p_draft_id uuid, p_connected_on date)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_draft public.group_goal_drafts%rowtype;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;
  delete from public.group_goal_drafts
  where id = p_draft_id
    and created_by = auth.uid()
  returning * into v_draft;
  if v_draft.id is null then
    raise exception 'This draft is no longer here.';
  end if;
  return public.create_group_goal(
    v_draft.group_id,
    v_draft.title,
    v_draft.why,
    v_draft.unit,
    v_draft.target_amount,
    v_draft.repeat_period,
    v_draft.planned_days,
    v_draft.times_per_day,
    v_draft.target_end_date,
    p_connected_on
  );
end;
$$;

-- 4. Has anyone logged progress? -------------------------------------------------------------------
-- A one-time goal can carry its own percent. A connected goal may have had one before it connected,
-- so the percent at that moment is kept and only a later change counts.

alter table public.goals add column if not exists connected_pct numeric;

create or replace function public.goals_group_connected_pct()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.group_goal_id is null or new.group_link is distinct from 'connected' then
    new.connected_pct := null;
  elsif old.group_goal_id is distinct from new.group_goal_id
    or old.group_link is distinct from 'connected'
  then
    new.connected_pct := coalesce(new.progress_pct, 0);
  else
    new.connected_pct := old.connected_pct;
  end if;
  return new;
end;
$$;

drop trigger if exists goals_group_connected_pct on public.goals;
create trigger goals_group_connected_pct
  before update on public.goals
  for each row
  execute function public.goals_group_connected_pct();

-- True once anything counts toward the group goal: a run on a copy, a run on a connected goal from
-- the day it connected, a one-time goal finished or its percent moved, or a record left by a goal
-- that no longer counts (disconnected, deleted, or its member left).
create or replace function public.group_goal_has_progress(p_group_goal uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.group_goal_counted k
    where k.group_goal_id = p_group_goal
      and (k.done_on is not null or jsonb_array_length(k.days) > 0)
  )
  or exists (
    select 1
    from public.goals g
    where g.group_goal_id = p_group_goal
      and (
        g.status in ('done', 'achieved')
        or coalesce(g.progress_pct, 0) <>
          case when g.group_link = 'connected' then coalesce(g.connected_pct, 0) else 0 end
        or exists (
          select 1
          from public.goal_entries e
          where e.goal_id = g.id
            and (
              g.group_link is distinct from 'connected'
              or e.entry_date >= coalesce(
                g.connected_on,
                (g.connected_at at time zone public.group_user_zone(g.user_id))::date,
                e.entry_date
              )
            )
        )
      )
  );
$$;

-- 5. Back to draft ---------------------------------------------------------------------------------
-- Only the admin who created the goal, because the draft is theirs alone.

create or replace function public.can_unpublish_group_goal(p_group_goal_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.group_goals t
    where t.id = p_group_goal_id
      and t.archived_at is null
      and t.created_by = auth.uid()
      and public.is_group_admin(t.group_id)
      and not public.group_goal_has_progress(t.id)
  );
$$;

-- Returns the new draft's id.
create or replace function public.unpublish_group_goal(p_group_goal_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_t public.group_goals%rowtype;
  v_draft uuid;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;
  -- Locking the group goal, then every goal linked to it, makes a run being logged right now either
  -- land first (and stop this) or fail; it can't be lost.
  select * into v_t
  from public.group_goals
  where id = p_group_goal_id
    and archived_at is null
  for update;
  if v_t.id is null or not public.is_group_admin(v_t.group_id) then
    raise exception 'Only an admin can do that.';
  end if;
  if v_t.created_by <> auth.uid() then
    raise exception 'Only the admin who created this goal can move it back to draft.';
  end if;
  perform 1 from public.goals where group_goal_id = v_t.id order by id for update;
  if public.group_goal_has_progress(v_t.id) then
    raise exception 'Someone has logged progress, so this goal can''t go back to draft.';
  end if;

  insert into public.group_goal_drafts (
    group_id, created_by, title, why, unit, target_amount, repeat_period, planned_days,
    times_per_day, target_end_date
  ) values (
    v_t.group_id, v_t.created_by, v_t.title, v_t.why, v_t.unit, v_t.target_amount, v_t.repeat_period,
    v_t.planned_days, v_t.times_per_day, v_t.target_end_date
  )
  returning id into v_draft;

  -- With this on, no Past goals entry is written for the goals below.
  perform set_config('trackit.group_goal_write', 'on', true);

  -- Connected goals: unlinked; goals_group_name_sync gives them their own names back.
  update public.goals
  set group_goal_id = null,
      group_link = null,
      connected_at = null,
      connected_on = null
  where group_goal_id = v_t.id
    and group_link = 'connected';

  -- Members' copies. None has any progress.
  delete from public.goal_targets
  where goal_id in (select id from public.goals where group_goal_id = v_t.id);
  delete from public.goal_shares
  where goal_id in (select id from public.goals where group_goal_id = v_t.id);
  delete from public.goals where group_goal_id = v_t.id;

  -- Entries from members who removed their copy or disconnected before any progress: all empty.
  delete from public.group_goal_past where group_goal_id = v_t.id;

  -- Its skips, target history and records go with it. An "updated goal" push still waiting is
  -- dropped by claim_due_pushes, which skips a group goal that is gone.
  delete from public.group_goals where id = v_t.id;

  perform set_config('trackit.group_goal_write', '', true);
  return v_draft;
end;
$$;

-- 6. Who can call what -----------------------------------------------------------------------------

revoke all on function public.save_group_goal_draft(uuid, uuid, text, text, text, numeric, text, smallint[], numeric, date)
  from public, anon;
grant execute on function public.save_group_goal_draft(uuid, uuid, text, text, text, numeric, text, smallint[], numeric, date)
  to authenticated;
revoke all on function public.delete_group_goal_draft(uuid) from public, anon;
grant execute on function public.delete_group_goal_draft(uuid) to authenticated;
revoke all on function public.publish_group_goal_draft(uuid, date) from public, anon;
grant execute on function public.publish_group_goal_draft(uuid, date) to authenticated;
revoke all on function public.can_unpublish_group_goal(uuid) from public, anon;
grant execute on function public.can_unpublish_group_goal(uuid) to authenticated;
revoke all on function public.unpublish_group_goal(uuid) from public, anon;
grant execute on function public.unpublish_group_goal(uuid) to authenticated;
revoke all on function public.group_goal_has_progress(uuid) from public, anon, authenticated;
revoke all on function public.goals_group_connected_pct() from public, anon, authenticated;

notify pgrst, 'reload schema';

commit;
