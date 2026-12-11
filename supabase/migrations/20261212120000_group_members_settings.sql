-- Slice 14b: members, roles and group settings. Run this in Supabase before the 14b app update.
--
-- Deletes: every row in group_goal_shares (personal goals shared with a group), then the table,
-- its three policies, its delete trigger and that trigger's function.
-- Changes: chat_admins_only is set to false in every group, and Share individual progress
-- (show_member_progress) is turned on in every group and defaults to on for new groups.
-- Not touched: goals, goal entries, members, chat, group goals.
--
-- Replaced: can_view_goal, can_read_group_goal_row, connect_goal_to_group_goal (each without its
-- group_goal_shares line), set_chat_admins_only (now always leaves posting open; kept because build 3
-- still shows the switch), list_group_members (screen names), leave_group (never blocks).
-- Kept for build 3 (no longer used by the app): reset_invite_code, groups.description.
-- Reads (not changed): goals, goal_shares, goal_entries, goal_targets, group_goals, group_goal_skips,
-- group_members, groups, profiles, is_blocked_between, is_group_member, is_group_admin,
-- same_goal_shape, push_copy_target, release_member_group_goals.

begin;

-- 1. Personal goals are no longer shared with groups --------------------------------------------
-- The functions change first, so nothing still points at the table when it goes.

-- Same as 20261206160000_people_blocks_and_reports.sql minus the group_goal_shares branch.
-- The argument stays named gid.
create or replace function public.can_view_goal(gid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  with recursive chain as (
    select id, parent_id, user_id
    from public.goals
    where id = gid
      and deleted_at is null
    union all
    select g.id, g.parent_id, g.user_id
    from public.goals g
    join chain c on g.id = c.parent_id
    where g.deleted_at is null
  )
  select
    auth.uid() is not null
    and exists (
      select 1
      from chain c
      where c.user_id = auth.uid()
        or (
          c.parent_id is null
          and exists (
            select 1
            from public.goal_shares s
            where s.goal_id = c.id
              and s.viewer_id = auth.uid()
          )
          -- 12e: a block in either direction pauses partner-shared goals.
          and not public.is_blocked_between(c.user_id, auth.uid())
        )
    );
$$;

-- Same as 20261120220000_groups_catchup.sql minus the group_goal_shares branch. Another member's
-- group-linked goal rows and entries stay hidden whatever Share individual progress says (a partner
-- share still shows them to that partner). The group screens read progress only through
-- get_group_week, which already returns just the caller's own row when individual progress is off.
create or replace function public.can_read_group_goal_row(p_goal_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_root_id uuid;
  v_owner uuid;
  v_linked uuid;
begin
  if p_goal_id is null then
    return true;
  end if;

  with recursive chain as (
    select id, parent_id, user_id, group_goal_id, 1 as depth
    from public.goals
    where id = p_goal_id
    union all
    select g.id, g.parent_id, g.user_id, g.group_goal_id, c.depth + 1
    from public.goals g
    join chain c on g.id = c.parent_id
    where c.parent_id is not null
      and c.depth < 20
  )
  select
    root.id,
    root.user_id,
    (
      select linked.group_goal_id
      from chain linked
      where linked.group_goal_id is not null
      limit 1
    )
  into v_root_id, v_owner, v_linked
  from chain root
  where root.parent_id is null
  limit 1;

  if v_root_id is null or v_linked is null then
    return true;
  end if;
  if auth.uid() is not null and v_owner = auth.uid() then
    return true;
  end if;
  if auth.uid() is not null and exists (
    select 1
    from public.goal_shares share
    where share.goal_id = v_root_id
      and share.viewer_id = auth.uid()
  ) then
    return true;
  end if;
  return false;
end;
$$;

-- Same as 20261204120000_finish_or_close.sql minus its group_goal_shares delete.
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

drop trigger if exists group_members_delete_shares on public.group_members;
drop function if exists public.delete_member_group_shares();
drop table if exists public.group_goal_shares;

-- 2. Share individual progress: on in every group, and by default ------------------------------
alter table public.groups alter column show_member_progress set default true;
update public.groups set show_member_progress = true where not show_member_progress;

-- 3. "Only admins can post" is gone --------------------------------------------------------------
update public.groups set chat_admins_only = false where chat_admins_only;

create or replace function public.set_chat_admins_only(p_group_id uuid, p_on boolean)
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
  -- 14b: posting is always open. Build 3 still shows the switch, so it stays callable.
  update public.groups set chat_admins_only = false where id = p_group_id;
end;
$$;

-- 4. Members: screen names ----------------------------------------------------------------------
-- The old keys plus screen_name and icon_letters. display_name now carries the screen name too,
-- so build 3's Members list shows screen names as well.
drop function if exists public.list_group_members(uuid);

create function public.list_group_members(p_group_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;
  if not public.is_group_member(p_group_id) then
    raise exception 'You are not in this group.';
  end if;
  return coalesce(
    (
      select jsonb_agg(
        jsonb_build_object(
          'user_id', m.user_id,
          'display_name', n.name,
          'screen_name', n.name,
          'icon_letters', p.icon_letters,
          'role', m.role,
          'joined_at', m.joined_at
        )
        order by case when m.role = 'admin' then 0 else 1 end, lower(n.name)
      )
      from public.group_members m
      left join public.profiles p on p.id = m.user_id
      cross join lateral (
        select coalesce(nullif(btrim(p.screen_name), ''), nullif(btrim(p.display_name), ''), 'Member') as name
      ) n
      where m.group_id = p_group_id
    ),
    '[]'::jsonb
  );
end;
$$;

revoke all on function public.list_group_members(uuid) from public, anon;
grant execute on function public.list_group_members(uuid) to authenticated;

-- 5. Leaving ------------------------------------------------------------------------------------
-- Never blocks. When the only admin leaves and others remain, p_new_admin becomes admin; without
-- one (or if that person is not in the group) the longest-standing remaining member does. The last
-- member out deletes the group, and its chat, reactions, reads, group goals, skips and notify prefs
-- cascade with it. The leaver's own copies follow p_keep_copies, as before. Build 3 calls this
-- with two named arguments, which still works.
drop function if exists public.leave_group(uuid, boolean);
drop function if exists public.leave_group(uuid, boolean, uuid);

create function public.leave_group(
  p_group_id uuid,
  p_keep_copies boolean default true,
  p_new_admin uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_role text;
  v_count int;
  v_other_admins int;
  v_heir uuid;
begin
  if v_me is null then
    raise exception 'You must be signed in.';
  end if;
  perform 1 from public.groups where id = p_group_id for update;
  select role into v_role
  from public.group_members
  where group_id = p_group_id and user_id = v_me;
  if v_role is null then
    raise exception 'You are not in this group.';
  end if;
  select count(*)::int into v_count
  from public.group_members
  where group_id = p_group_id;

  perform public.release_member_group_goals(p_group_id, v_me, not coalesce(p_keep_copies, true));

  if v_count <= 1 then
    delete from public.groups where id = p_group_id;
    return jsonb_build_object('deleted', true);
  end if;

  if v_role = 'admin' then
    select count(*)::int into v_other_admins
    from public.group_members
    where group_id = p_group_id and role = 'admin' and user_id <> v_me;
    if v_other_admins = 0 then
      if p_new_admin is not null and p_new_admin <> v_me then
        select user_id into v_heir
        from public.group_members
        where group_id = p_group_id and user_id = p_new_admin;
      end if;
      if v_heir is null then
        select user_id into v_heir
        from public.group_members
        where group_id = p_group_id and user_id <> v_me
        order by joined_at, user_id
        limit 1;
      end if;
      update public.group_members
      set role = 'admin'
      where group_id = p_group_id and user_id = v_heir;
    end if;
  end if;

  delete from public.group_members
  where group_id = p_group_id and user_id = v_me;
  return jsonb_build_object('deleted', false, 'new_admin', v_heir);
end;
$$;

revoke all on function public.leave_group(uuid, boolean, uuid) from public, anon;
grant execute on function public.leave_group(uuid, boolean, uuid) to authenticated;

commit;
