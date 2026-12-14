-- Slice B: a connected goal shows its group goal's name.
--
-- While a member's own goal is connected to a group goal, its name is the group goal's name. The
-- member's own name is kept in goals.own_title and comes back whenever the link ends (Disconnect,
-- Achieved / Closed / Deleted, the admin closing the group goal, leaving or being removed). An
-- admin renaming the group goal renames connected goals too. While connected the name can't be
-- edited ("Disconnect to rename."). The plan, runs and history are never touched.
--
-- Partners who can see the goal get a one-time on-screen notice (no push) when its name changes
-- this way: on connect, when the name goes back, and when an admin renames the group goal.
--
-- Creates: column goals.own_title; table goal_name_notices (RLS on, no policies; only these
-- functions read or write it); functions goal_name_notify, goals_group_name_sync,
-- group_goals_rename_connected, get_goal_name_notices, mark_goal_name_notices_seen; triggers
-- goals_group_name_sync (goals) and group_goals_rename_connected (group_goals).
-- Changes no existing function.
-- Existing rows: goals connected today get their name saved in own_title and take their group
-- goal's name (reversible: the saved name comes back on disconnect). No notices are sent for them.
-- Nothing is deleted.
-- Needs 20261216120000_group_goal_connect_v2.sql first.

begin;

-- 1. The member's own name while connected ------------------------------------------------------

alter table public.goals add column if not exists own_title text;

-- 2. One-time notices for partners --------------------------------------------------------------

create table if not exists public.goal_name_notices (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  goal_id uuid not null references public.goals (id) on delete cascade,
  kind text not null check (kind in ('connected', 'disconnected', 'group_renamed')),
  old_title text not null,
  new_title text not null,
  created_at timestamptz not null default now(),
  seen_at timestamptz
);
create index if not exists goal_name_notices_unseen
  on public.goal_name_notices (recipient_id)
  where seen_at is null;
alter table public.goal_name_notices enable row level security;
revoke all on table public.goal_name_notices from anon, authenticated;

-- A notice for every partner the goal is shared with. Nothing when the name doesn't change, for a
-- step, or for a goal partners can't see (Closed or deleted).
create or replace function public.goal_name_notify(
  p_goal_id uuid,
  p_owner uuid,
  p_parent uuid,
  p_status text,
  p_deleted_at timestamptz,
  p_old text,
  p_new text,
  p_kind text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if btrim(coalesce(p_old, '')) = btrim(coalesce(p_new, ''))
    or p_parent is not null
    or p_status = 'closed'
    or p_deleted_at is not null
  then
    return;
  end if;
  insert into public.goal_name_notices (recipient_id, owner_id, goal_id, kind, old_title, new_title)
  select distinct s.viewer_id, p_owner, p_goal_id, p_kind, btrim(coalesce(p_old, '')), btrim(coalesce(p_new, ''))
  from public.goal_shares s
  where s.goal_id = p_goal_id
    and s.owner_id = p_owner
    and s.viewer_id <> p_owner
    and not public.is_blocked_between(s.viewer_id, p_owner);
end;
$$;

-- 3. The name follows the group link -------------------------------------------------------------
-- Runs before every update of a goal. Link starts: the own name is saved and the group goal's name
-- shown. Link ends: the own name comes back. While connected, only the group functions (which set
-- trackit.group_goal_write) can change the name. own_title is only ever set here.

create or replace function public.goals_group_name_sync()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_was boolean := old.group_goal_id is not null and old.group_link = 'connected';
  v_now boolean := new.group_goal_id is not null and new.group_link = 'connected';
  v_group text;
  v_write boolean := current_setting('trackit.group_goal_write', true) = 'on';
begin
  if not v_was and v_now then
    select nullif(btrim(title), '') into v_group from public.group_goals where id = new.group_goal_id;
    new.own_title := new.title;
    if v_group is not null then
      new.title := v_group;
    end if;
    perform public.goal_name_notify(
      new.id, new.user_id, new.parent_id, new.status::text, new.deleted_at, old.title, new.title, 'connected'
    );
    return new;
  end if;

  if v_was and not v_now then
    if old.own_title is not null then
      new.title := old.own_title;
    end if;
    new.own_title := null;
    perform public.goal_name_notify(
      new.id, new.user_id, new.parent_id, new.status::text, new.deleted_at, old.title, new.title, 'disconnected'
    );
    return new;
  end if;

  if v_was and v_now and not v_write and new.title is distinct from old.title then
    raise exception 'Disconnect to rename.';
  end if;

  if not v_write and new.own_title is distinct from old.own_title then
    new.own_title := old.own_title;
  end if;
  return new;
end;
$$;

drop trigger if exists goals_group_name_sync on public.goals;
create trigger goals_group_name_sync
  before update on public.goals
  for each row
  execute function public.goals_group_name_sync();

-- 4. An admin renames the group goal: connected goals take the new name ---------------------------
-- The member's saved own name is not touched. Partners get "<name>'s group goal was renamed".

create or replace function public.group_goals_rename_connected()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prev text := current_setting('trackit.group_goal_write', true);
  v_title text := nullif(btrim(new.title), '');
  g record;
begin
  if v_title is null or new.title is not distinct from old.title then
    return new;
  end if;
  perform set_config('trackit.group_goal_write', 'on', true);
  for g in
    select id, user_id, parent_id, status, deleted_at, title
    from public.goals
    where group_goal_id = new.id
      and group_link = 'connected'
      and deleted_at is null
  loop
    perform public.goal_name_notify(
      g.id, g.user_id, g.parent_id, g.status::text, g.deleted_at, g.title, v_title, 'group_renamed'
    );
    update public.goals set title = v_title where id = g.id;
  end loop;
  perform set_config('trackit.group_goal_write', coalesce(v_prev, ''), true);
  return new;
end;
$$;

drop trigger if exists group_goals_rename_connected on public.group_goals;
create trigger group_goals_rename_connected
  after update of title on public.group_goals
  for each row
  execute function public.group_goals_rename_connected();

-- 5. Reading the notices -------------------------------------------------------------------------
-- The caller's unseen notices for goals they can still see, oldest first, with the owner's name.
-- Notices for a goal they can no longer see (unshared, closed, deleted, blocked) are marked seen.
-- Never says which group.

create or replace function public.get_goal_name_notices()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_rows jsonb;
begin
  if v_me is null then
    raise exception 'You must be signed in.';
  end if;

  update public.goal_name_notices n
  set seen_at = now()
  where n.recipient_id = v_me
    and n.seen_at is null
    and not exists (
      select 1
      from public.goals g
      join public.goal_shares s on s.goal_id = g.id and s.owner_id = g.user_id and s.viewer_id = v_me
      where g.id = n.goal_id
        and g.deleted_at is null
        and g.status <> 'closed'
        and not public.is_blocked_between(v_me, g.user_id)
    );

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', n.id,
           'kind', n.kind,
           'goal_id', n.goal_id,
           'owner_id', n.owner_id,
           'owner_name', coalesce(nullif(btrim(p.screen_name), ''), nullif(btrim(p.display_name), ''), 'Your partner'),
           'old_title', n.old_title,
           'new_title', n.new_title
         ) order by n.created_at), '[]'::jsonb)
  into v_rows
  from public.goal_name_notices n
  left join public.profiles p on p.id = n.owner_id
  where n.recipient_id = v_me
    and n.seen_at is null;

  return v_rows;
end;
$$;

create or replace function public.mark_goal_name_notices_seen(p_ids uuid[])
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;
  update public.goal_name_notices
  set seen_at = now()
  where recipient_id = auth.uid()
    and seen_at is null
    and id = any (coalesce(p_ids, '{}'::uuid[]));
end;
$$;

-- 6. Goals connected today -----------------------------------------------------------------------

select set_config('trackit.group_goal_write', 'on', true);

update public.goals g
set own_title = g.title,
    title = btrim(gg.title)
from public.group_goals gg
where g.group_goal_id = gg.id
  and g.group_link = 'connected'
  and g.own_title is null
  and nullif(btrim(gg.title), '') is not null;

select set_config('trackit.group_goal_write', '', true);

-- 7. Who can call what ---------------------------------------------------------------------------

revoke all on function public.goal_name_notify(uuid, uuid, uuid, text, timestamptz, text, text, text)
  from public, anon, authenticated;
revoke all on function public.goals_group_name_sync() from public, anon, authenticated;
revoke all on function public.group_goals_rename_connected() from public, anon, authenticated;
revoke all on function public.get_goal_name_notices() from public, anon;
grant execute on function public.get_goal_name_notices() to authenticated;
revoke all on function public.mark_goal_name_notices_seen(uuid[]) from public, anon;
grant execute on function public.mark_goal_name_notices_seen(uuid[]) to authenticated;

commit;
