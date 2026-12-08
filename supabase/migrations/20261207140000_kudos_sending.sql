-- Slice 13a: kudos, sending side. New objects only; nothing existing is renamed, dropped or
-- redefined. Run the whole file in the Supabase SQL editor after review.
--
-- partner_wins      weekly target hits, written by the owner's app (record_week_win) and taken
--                   back when a log change drops the step below its target (retract_week_win).
-- kudos             one row per kudos; one kudos per sender per win. Read by sender or recipient,
--                   hidden for a blocked pair; written only by send_kudos.
-- recent_partner_wins()  my partners' wins from the last 3 days that I can see and haven't sent
--                   kudos for, newest first.
-- send_kudos(...)   sends one kudos after checking every rule.
--
-- Win keys: 'achieved:<goal id>:<actual_end_date>' and 'week:<step id>:<week start>', dates as
-- YYYY-MM-DD. An achieved win needs actual_end_date (set on Achieved, cleared on reopen).
-- A weekly step is the app's weekly repeating step: planned_days is an array (an empty array is
-- "N times a week, no chosen days") and repeat_period is 'week' (or the legacy 'day'), with no
-- sub-steps. A one-time step has repeat_period null and planned_days null; monthly steps are out.
-- user_settings.week_start: 0 = Sunday, 1 = Monday, the same numbers as extract(dow ...).

begin;

-- 1 ---------------------------------------------------------------------------------------------
create table public.partner_wins (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  step_id uuid not null references public.goals (id) on delete cascade,
  week_start date not null,
  step_count numeric not null check (step_count >= 0),
  step_target numeric not null check (step_target > 0),
  created_at timestamptz not null default now(),
  unique (step_id, week_start)
);
create index partner_wins_owner_created_idx on public.partner_wins (owner_id, created_at desc);
alter table public.partner_wins enable row level security;
revoke all on public.partner_wins from public, anon, authenticated;
-- No policies: read and written only through the functions below.

-- 2 ---------------------------------------------------------------------------------------------
create table public.kudos (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users (id) on delete cascade,
  recipient_id uuid not null references auth.users (id) on delete cascade,
  goal_id uuid not null references public.goals (id) on delete cascade,
  win_kind text not null check (win_kind in ('achieved', 'week')),
  win_key text not null,
  reaction text not null check (reaction in ('well_done', 'on_fire', 'strong', 'perfect')),
  created_at timestamptz not null default now(),
  seen_at timestamptz,
  constraint kudos_not_self check (sender_id <> recipient_id),
  constraint kudos_one_per_win unique (sender_id, recipient_id, win_key)
);
create index kudos_recipient_created_idx on public.kudos (recipient_id, created_at desc);
alter table public.kudos enable row level security;
revoke all on public.kudos from public, anon, authenticated;
grant select on public.kudos to authenticated;

-- is_blocked_between is service-role only, so the select policy goes through this.
create function public.kudos_pair_visible(p_sender uuid, p_recipient uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select auth.uid() in (p_sender, p_recipient)
     and not public.is_blocked_between(p_sender, p_recipient);
$$;
revoke all on function public.kudos_pair_visible(uuid, uuid) from public, anon;
grant execute on function public.kudos_pair_visible(uuid, uuid) to authenticated;

create policy kudos_select_pair on public.kudos
  for select to authenticated
  using (public.kudos_pair_visible(sender_id, recipient_id));
-- No insert, update or delete policies.

-- 3 ---------------------------------------------------------------------------------------------
-- The top-level goal of a goal or step. Internal.
create function public.kudos_goal_root(p_goal uuid)
returns uuid
language sql
stable
security definer
set search_path to 'public'
as $$
  with recursive chain as (
    select id, parent_id, 0 as depth from goals where id = p_goal and deleted_at is null
    union all
    select g.id, g.parent_id, c.depth + 1
    from goals g
    join chain c on g.id = c.parent_id
    where g.deleted_at is null and c.depth < 8
  )
  select id from chain where parent_id is null limit 1;
$$;
revoke all on function public.kudos_goal_root(uuid) from public, anon, authenticated;

-- 4 ---------------------------------------------------------------------------------------------
-- The owner's app records a weekly target hit for the current week.
create function public.record_week_win(
  p_step_id uuid,
  p_week_start date,
  p_count numeric,
  p_target numeric
)
returns json
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_me uuid := auth.uid();
  v_step goals%rowtype;
  v_dow smallint;
  v_today date := (now() at time zone 'utc')::date;
begin
  if v_me is null or p_week_start is null or p_target is null or p_target <= 0
     or p_count is null or p_count < p_target then
    return json_build_object('status', 'invalid');
  end if;

  select * into v_step from goals where id = p_step_id and user_id = v_me and deleted_at is null;
  if not found
     or v_step.planned_days is null
     or lower(coalesce(v_step.repeat_period, '')) not in ('week', 'day')
     or exists (select 1 from goals c where c.parent_id = v_step.id and c.deleted_at is null) then
    return json_build_object('status', 'invalid');
  end if;

  select coalesce((select s.week_start from user_settings s where s.user_id = v_me), 0) into v_dow;
  if extract(dow from p_week_start) <> v_dow
     or p_week_start < v_today - 13
     or p_week_start > v_today + 1
     or not exists (
       select 1 from goal_entries e
       where e.goal_id = p_step_id
         and e.entry_date between p_week_start and p_week_start + 6
     ) then
    return json_build_object('status', 'invalid');
  end if;

  insert into partner_wins (owner_id, step_id, week_start, step_count, step_target)
  values (v_me, p_step_id, p_week_start, p_count, p_target)
  on conflict (step_id, week_start) do nothing;
  return json_build_object('status', 'ok');
end;
$$;
revoke all on function public.record_week_win(uuid, date, numeric, numeric) from public, anon;
grant execute on function public.record_week_win(uuid, date, numeric, numeric) to authenticated;

-- 5 ---------------------------------------------------------------------------------------------
-- A log change dropped the step below its target: the win and its kudos go.
create function public.retract_week_win(p_step_id uuid, p_week_start date)
returns json
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null then
    return json_build_object('status', 'invalid');
  end if;
  delete from partner_wins
  where step_id = p_step_id
    and week_start = p_week_start
    and owner_id = v_me;
  delete from kudos
  where win_key = 'week:' || p_step_id || ':' || to_char(p_week_start, 'YYYY-MM-DD')
    and recipient_id = v_me;
  return json_build_object('status', 'ok');
end;
$$;
revoke all on function public.retract_week_win(uuid, date) from public, anon;
grant execute on function public.retract_week_win(uuid, date) to authenticated;

-- 6 ---------------------------------------------------------------------------------------------
create function public.recent_partner_wins()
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
           g.title as goal_title,
           null::text as step_title,
           null::numeric as step_count,
           null::numeric as step_target,
           g.actual_end_date::timestamptz as happened_at
    from goals g, me
    where g.user_id in (select pid from open_partners)
      and g.parent_id is null
      and g.deleted_at is null
      and g.status in ('done', 'achieved')
      and g.actual_end_date is not null
      and g.actual_end_date >= (now() at time zone 'utc')::date - 3
      and exists (
        select 1 from goal_shares s
        where s.goal_id = g.id and s.owner_id = g.user_id and s.viewer_id = me.id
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
revoke all on function public.recent_partner_wins() from public, anon;
grant execute on function public.recent_partner_wins() to authenticated;

-- 7 ---------------------------------------------------------------------------------------------
create function public.send_kudos(p_recipient uuid, p_win_key text, p_reaction text)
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
           g.id,
           g.actual_end_date >= (now() at time zone 'utc')::date - 3
      into v_owner, v_goal, v_root, v_recent
    from goals g
    where g.id = v_id
      and g.parent_id is null
      and g.deleted_at is null
      and g.status in ('done', 'achieved')
      and g.actual_end_date = v_day;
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
revoke all on function public.send_kudos(uuid, text, text) from public, anon;
grant execute on function public.send_kudos(uuid, text, text) to authenticated;

commit;
