-- Slice 13c: kudos for finishing a step. Run the whole file in the Supabase SQL editor after
-- review. No rows change when it runs.
--
-- Replaces (create or replace, same signatures, 13a objects only):
--   recent_partner_wins()  an achieved win is now any goal or step that is Achieved ('done' or
--                          'achieved') with an end date in the last 3 days; sharing is checked on
--                          its top-level goal. A step's win has step_title set ("Sam finished X").
--   send_kudos(...)        the same rule for 'achieved:' keys.
-- New:
--   kudos_retract_on_goal_change()  trigger function: when a finished goal or step is reopened,
--                          gets a new end date, or is deleted, the kudos for its old win key are
--                          deleted. Silent: nobody is told.
--   trigger kudos_retract_on_goal_change on goals (after update of status, actual_end_date,
--                          deleted_at).
--
-- Win key for a step: 'achieved:<step id>:<YYYY-MM-DD>' (same format as a goal; no table change).
-- A step finished on the same day its top-level goal was Achieved is not a separate win (the
-- "Already achieved" choice marks every open step at once); the goal's win covers it.

begin;

-- 1 ---------------------------------------------------------------------------------------------
create or replace function public.recent_partner_wins()
returns table (
  partner_id uuid,
  partner_name text,
  partner_letters text,
  win_kind text,
  win_key text,
  goal_id uuid,
  goal_title text,
  step_title text,
  step_count numeric,
  step_target numeric,
  happened_at timestamptz
)
language sql
stable
security definer
set search_path to 'public'
as $$
  with me as (
    select auth.uid() as id
  ),
  partners as (
    select case when c.requester_id = me.id then c.addressee_id else c.requester_id end as pid
    from connections c, me
    where c.status = 'accepted'
      and c.role = 'partner'
      and me.id in (c.requester_id, c.addressee_id)
  ),
  open_partners as (
    select p.pid from partners p, me where not public.is_blocked_between(me.id, p.pid)
  ),
  achieved as (
    select g.user_id as pid,
           'achieved'::text as kind,
           'achieved:' || g.id || ':' || to_char(g.actual_end_date, 'YYYY-MM-DD') as key,
           g.id as goal_id,
           r.title as goal_title,
           case when g.parent_id is null then null::text else g.title end as step_title,
           null::numeric as step_count,
           null::numeric as step_target,
           g.actual_end_date::timestamptz as happened_at
    from goals g
    join goals r on r.id = public.kudos_goal_root(g.id)
    cross join me
    where g.user_id in (select pid from open_partners)
      and g.deleted_at is null
      and g.status in ('done', 'achieved')
      and g.actual_end_date is not null
      and g.actual_end_date >= (now() at time zone 'utc')::date - 3
      and not (
        g.parent_id is not null
        and r.status in ('done', 'achieved')
        and r.actual_end_date = g.actual_end_date
      )
      and exists (
        select 1 from goal_shares s
        where s.goal_id = r.id and s.owner_id = g.user_id and s.viewer_id = me.id
      )
  ),
  weekly as (
    select w.owner_id as pid,
           'week'::text as kind,
           'week:' || w.step_id || ':' || to_char(w.week_start, 'YYYY-MM-DD') as key,
           w.step_id as goal_id,
           r.title as goal_title,
           s.title as step_title,
           w.step_count,
           w.step_target,
           w.created_at as happened_at
    from partner_wins w
    join goals s on s.id = w.step_id and s.deleted_at is null
    join goals r on r.id = public.kudos_goal_root(w.step_id)
    cross join me
    where w.owner_id in (select pid from open_partners)
      and w.created_at >= now() - interval '3 days'
      and exists (
        select 1 from goal_shares sh
        where sh.goal_id = r.id and sh.owner_id = w.owner_id and sh.viewer_id = me.id
      )
  ),
  wins as (
    select * from achieved
    union all
    select * from weekly
  )
  select x.pid,
         coalesce(nullif(trim(p.screen_name), ''), nullif(trim(p.display_name), ''), 'Your partner'),
         p.icon_letters,
         x.kind,
         x.key,
         x.goal_id,
         x.goal_title,
         x.step_title,
         x.step_count,
         x.step_target,
         x.happened_at
  from wins x
  join profiles p on p.id = x.pid
  cross join me
  where not exists (select 1 from kudos k where k.sender_id = me.id and k.win_key = x.key)
  order by x.happened_at desc;
$$;

-- 2 ---------------------------------------------------------------------------------------------
create or replace function public.send_kudos(p_recipient uuid, p_win_key text, p_reaction text)
returns json
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_me uuid := auth.uid();
  v_kind text;
  v_id uuid;
  v_day date;
  v_owner uuid;
  v_goal uuid;
  v_root uuid;
  v_recent boolean;
  v_rows int;
begin
  if v_me is null or p_recipient is null or p_recipient = v_me
     or p_reaction is null
     or p_reaction not in ('well_done', 'on_fire', 'strong', 'perfect')
     or coalesce(p_win_key, '') !~ '^(achieved|week):[0-9a-f-]{36}:[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    return json_build_object('status', 'invalid');
  end if;

  if not exists (
    select 1 from connections c
    where c.status = 'accepted'
      and c.role = 'partner'
      and ((c.requester_id = v_me and c.addressee_id = p_recipient)
        or (c.requester_id = p_recipient and c.addressee_id = v_me))
  ) then
    return json_build_object('status', 'not_connected');
  end if;
  if public.is_blocked_between(v_me, p_recipient) then
    return json_build_object('status', 'blocked');
  end if;

  v_kind := split_part(p_win_key, ':', 1);
  begin
    v_id := split_part(p_win_key, ':', 2)::uuid;
    v_day := split_part(p_win_key, ':', 3)::date;
  exception when others then
    return json_build_object('status', 'invalid');
  end;

  if v_kind = 'achieved' then
    select g.user_id,
           g.id,
           r.id,
           g.actual_end_date >= (now() at time zone 'utc')::date - 3
      into v_owner, v_goal, v_root, v_recent
    from goals g
    join goals r on r.id = public.kudos_goal_root(g.id)
    where g.id = v_id
      and g.deleted_at is null
      and g.status in ('done', 'achieved')
      and g.actual_end_date = v_day
      and not (
        g.parent_id is not null
        and r.status in ('done', 'achieved')
        and r.actual_end_date = g.actual_end_date
      );
  else
    select w.owner_id,
           w.step_id,
           public.kudos_goal_root(w.step_id),
           w.created_at >= now() - interval '3 days'
      into v_owner, v_goal, v_root, v_recent
    from partner_wins w
    join goals s on s.id = w.step_id and s.deleted_at is null
    where w.step_id = v_id
      and w.week_start = v_day;
  end if;

  if v_owner is null
     or v_owner <> p_recipient
     or v_root is null
     or not exists (
       select 1 from goal_shares sh
       where sh.goal_id = v_root and sh.owner_id = p_recipient and sh.viewer_id = v_me
     ) then
    return json_build_object('status', 'no_win');
  end if;
  if not v_recent then
    return json_build_object('status', 'expired');
  end if;

  insert into kudos (sender_id, recipient_id, goal_id, win_kind, win_key, reaction)
  values (v_me, p_recipient, v_goal, v_kind, p_win_key, p_reaction)
  on conflict on constraint kudos_one_per_win do nothing;
  get diagnostics v_rows = row_count;
  if v_rows = 0 then
    return json_build_object('status', 'already_sent');
  end if;
  return json_build_object('status', 'ok');
end;
$$;

-- 3 ---------------------------------------------------------------------------------------------
-- A finished goal or step reopened, re-dated or deleted: its kudos go, silently.
create function public.kudos_retract_on_goal_change()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if old.status in ('done', 'achieved')
     and old.actual_end_date is not null
     and (
       new.status not in ('done', 'achieved')
       or new.actual_end_date is distinct from old.actual_end_date
       or (new.deleted_at is not null and old.deleted_at is null)
     ) then
    delete from kudos
     where recipient_id = old.user_id
       and win_key = 'achieved:' || old.id || ':' || to_char(old.actual_end_date, 'YYYY-MM-DD');
  end if;
  return new;
end;
$$;
revoke all on function public.kudos_retract_on_goal_change() from public, anon, authenticated;

create trigger kudos_retract_on_goal_change
  after update of status, actual_end_date, deleted_at on public.goals
  for each row
  execute function public.kudos_retract_on_goal_change();

commit;
