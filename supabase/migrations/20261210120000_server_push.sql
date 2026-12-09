-- Slice 17b: server notifications (push) through Expo. New objects only; no existing function
-- is changed. Relies on (not changed): messages, group_messages, group_members, groups,
-- group_reads, connection_reads, connections, goal_shares, goals, kudos, partner_wins,
-- partner_invites, profiles, notification_prefs, is_blocked_between, kudos_goal_root.
--
-- Flow: triggers put rows in push_outbox. send-partner-message and send-group-message deliver
-- their own rows at once; the send-push Edge Function (cron, every minute) delivers the rest,
-- queues the 7:00 PM group summaries and checks Expo receipts. claim_due_pushes re-checks every
-- rule (blocks, toggles, undone wins, seen kudos, the 2-minute group limit) at send time.

-- 1. Tables --------------------------------------------------------------------------------------

-- Phones that can get pushes. A token moves to whoever registered it last.
create table public.push_tokens (
  token text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  platform text not null check (platform in ('ios', 'android')),
  time_zone text,
  updated_at timestamptz not null default now()
);
create index push_tokens_user_idx on public.push_tokens (user_id, updated_at desc);
alter table public.push_tokens enable row level security;

-- Pushes waiting to go. The text is built at send time, so names are current.
create table public.push_outbox (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users (id) on delete cascade,
  actor_id uuid references auth.users (id) on delete cascade,
  kind text not null check (kind in
    ('message', 'group_message', 'win', 'kudos', 'invite_accepted', 'group_summary')),
  ref_key text not null,
  connection_id uuid,
  group_id uuid,
  goal_id uuid,
  item_count integer,
  send_after timestamptz not null default now(),
  attempts integer not null default 0,
  claimed_at timestamptz,
  sent_at timestamptz,
  skipped text,
  created_at timestamptz not null default now(),
  unique (recipient_id, kind, ref_key)
);
create index push_outbox_due_idx on public.push_outbox (send_after)
  where sent_at is null and skipped is null;
create index push_outbox_group_limit_idx on public.push_outbox (recipient_id, group_id, claimed_at)
  where kind = 'group_message';
alter table public.push_outbox enable row level security;

-- Expo tickets, kept until their receipts are checked (a dead phone often only shows up there).
create table public.push_tickets (
  ticket_id text primary key,
  token text not null,
  outbox_id uuid references public.push_outbox (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.push_tickets enable row level security;

-- Settings > Notifications > Group messages. No row means Right away.
create table public.group_notify_prefs (
  user_id uuid not null references auth.users (id) on delete cascade,
  group_id uuid not null references public.groups (id) on delete cascade,
  mode text not null check (mode in ('instant', 'summary')),
  updated_at timestamptz not null default now(),
  primary key (user_id, group_id)
);
alter table public.group_notify_prefs enable row level security;

create policy group_notify_prefs_select_own on public.group_notify_prefs
  for select to authenticated using (user_id = auth.uid());
create policy group_notify_prefs_insert_own on public.group_notify_prefs
  for insert to authenticated with check (user_id = auth.uid());
create policy group_notify_prefs_update_own on public.group_notify_prefs
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update on public.group_notify_prefs to authenticated;

-- 2. Token calls from the app ----------------------------------------------------------------------

create function public.register_push_token(p_token text, p_platform text, p_time_zone text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_me uuid := auth.uid();
  v_token text := trim(coalesce(p_token, ''));
  v_zone text := nullif(trim(coalesce(p_time_zone, '')), '');
begin
  if v_me is null or v_token = '' or p_platform not in ('ios', 'android') then
    return;
  end if;
  -- Only a zone Postgres knows, so the 7:00 PM summary can never fail on a bad name.
  if v_zone is not null and not exists (select 1 from pg_timezone_names where name = v_zone) then
    v_zone := null;
  end if;
  insert into push_tokens (token, user_id, platform, time_zone, updated_at)
  values (v_token, v_me, p_platform, v_zone, now())
  on conflict (token) do update
    set user_id = excluded.user_id,
        platform = excluded.platform,
        time_zone = coalesce(excluded.time_zone, push_tokens.time_zone),
        updated_at = now();
end;
$$;
revoke all on function public.register_push_token(text, text, text) from public, anon;
grant execute on function public.register_push_token(text, text, text) to authenticated;

create function public.unregister_push_token(p_token text)
returns void
language sql
security definer
set search_path to 'public'
as $$
  delete from push_tokens where token = trim(p_token) and user_id = auth.uid();
$$;
revoke all on function public.unregister_push_token(text) from public, anon;
grant execute on function public.unregister_push_token(text) to authenticated;

-- 3. Win rules (the same as recent_partner_wins) ---------------------------------------------------

-- Partners who may see a win on this goal: accepted partner, not blocked, top-level goal shared.
create function public.push_win_viewers(p_owner uuid, p_goal uuid)
returns table (viewer_id uuid)
language sql
stable
security definer
set search_path to 'public'
as $$
  select distinct s.viewer_id
  from goal_shares s
  join connections c
    on c.status = 'accepted'
   and c.role = 'partner'
   and ((c.requester_id = p_owner and c.addressee_id = s.viewer_id)
     or (c.addressee_id = p_owner and c.requester_id = s.viewer_id))
  where s.goal_id = public.kudos_goal_root(p_goal)
    and s.owner_id = p_owner
    and not public.is_blocked_between(p_owner, s.viewer_id);
$$;
revoke all on function public.push_win_viewers(uuid, uuid) from public, anon, authenticated;

-- A win still stands for this partner: not undone, still shared, no kudos sent for it yet.
create function public.push_win_stands(p_owner uuid, p_viewer uuid, p_key text)
returns boolean
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_kind text := split_part(p_key, ':', 1);
  v_id uuid := split_part(p_key, ':', 2)::uuid;
  v_day date := split_part(p_key, ':', 3)::date;
  v_goal goals%rowtype;
  v_root goals%rowtype;
begin
  if exists (select 1 from kudos k where k.sender_id = p_viewer and k.win_key = p_key) then
    return false;
  end if;
  if not exists (select 1 from public.push_win_viewers(p_owner, v_id) v where v.viewer_id = p_viewer) then
    return false;
  end if;
  if v_kind = 'week' then
    return exists (
      select 1 from partner_wins w
      join goals s on s.id = w.step_id and s.deleted_at is null
      where w.step_id = v_id and w.week_start = v_day and w.owner_id = p_owner
    );
  end if;
  select * into v_goal from goals where id = v_id;
  if not found or v_goal.deleted_at is not null or v_goal.status not in ('done', 'achieved')
     or v_goal.actual_end_date is distinct from v_day then
    return false;
  end if;
  if v_goal.parent_id is not null then
    select * into v_root from goals where id = public.kudos_goal_root(v_id);
    if v_root.status in ('done', 'achieved') and v_root.actual_end_date = v_goal.actual_end_date then
      return false;
    end if;
  end if;
  return true;
end;
$$;
revoke all on function public.push_win_stands(uuid, uuid, text) from public, anon, authenticated;

-- 4. Triggers that queue pushes --------------------------------------------------------------------

-- A partner message: one push for the other person, right away.
create function public.push_queue_message()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_to uuid;
begin
  select case when c.requester_id = new.sender_id then c.addressee_id else c.requester_id end
    into v_to
  from connections c
  where c.id = new.connection_id and c.status = 'accepted';
  if v_to is null or v_to = new.sender_id or public.is_blocked_between(v_to, new.sender_id) then
    return new;
  end if;
  insert into push_outbox (recipient_id, actor_id, kind, ref_key, connection_id)
  values (v_to, new.sender_id, 'message', new.id::text, new.connection_id)
  on conflict do nothing;
  return new;
end;
$$;
create trigger push_queue_message
  after insert on public.messages
  for each row execute function public.push_queue_message();

-- A group message: one push per member set to Right away (not the sender, not blocked).
create function public.push_queue_group_message()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  insert into push_outbox (recipient_id, actor_id, kind, ref_key, group_id)
  select m.user_id, new.sender_id, 'group_message', new.id::text, new.group_id
  from group_members m
  where m.group_id = new.group_id
    and m.user_id <> new.sender_id
    and not public.is_blocked_between(m.user_id, new.sender_id)
    and not exists (
      select 1 from group_notify_prefs p
      where p.user_id = m.user_id and p.group_id = new.group_id and p.mode = 'summary'
    )
  on conflict do nothing;
  return new;
end;
$$;
create trigger push_queue_group_message
  after insert on public.group_messages
  for each row execute function public.push_queue_group_message();

-- Kudos: a push for the person who got them.
create function public.push_queue_kudos()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if public.is_blocked_between(new.recipient_id, new.sender_id) then
    return new;
  end if;
  insert into push_outbox (recipient_id, actor_id, kind, ref_key, goal_id)
  values (new.recipient_id, new.sender_id, 'kudos', new.id::text, new.goal_id)
  on conflict do nothing;
  return new;
end;
$$;
create trigger push_queue_kudos
  after insert on public.kudos
  for each row execute function public.push_queue_kudos();

-- A weekly-target win: due in 5 minutes, so an undo in between sends nothing.
create function public.push_queue_week_win()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  insert into push_outbox (recipient_id, actor_id, kind, ref_key, goal_id, send_after)
  select v.viewer_id, new.owner_id, 'win',
         'week:' || new.step_id || ':' || to_char(new.week_start, 'YYYY-MM-DD'),
         new.step_id, now() + interval '5 minutes'
  from public.push_win_viewers(new.owner_id, new.step_id) v
  on conflict do nothing;
  return new;
end;
$$;
create trigger push_queue_week_win
  after insert on public.partner_wins
  for each row execute function public.push_queue_week_win();

-- A goal or step marked Achieved: due in 5 minutes.
create function public.push_queue_achieved()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if new.status in ('done', 'achieved')
     and new.actual_end_date is not null
     and new.deleted_at is null then
    insert into push_outbox (recipient_id, actor_id, kind, ref_key, goal_id, send_after)
    select v.viewer_id, new.user_id, 'win',
           'achieved:' || new.id || ':' || to_char(new.actual_end_date, 'YYYY-MM-DD'),
           new.id, now() + interval '5 minutes'
    from public.push_win_viewers(new.user_id, new.id) v
    on conflict do nothing;
  end if;
  return new;
end;
$$;
create trigger push_queue_achieved
  after update of status, actual_end_date on public.goals
  for each row
  when (new.status is distinct from old.status
     or new.actual_end_date is distinct from old.actual_end_date)
  execute function public.push_queue_achieved();

-- A partner code used: a push for the person who made the code.
create function public.push_queue_invite_accepted()
returns trigger
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  if new.used_by is null or new.used_by = new.inviter_id then
    return new;
  end if;
  insert into push_outbox (recipient_id, actor_id, kind, ref_key)
  values (new.inviter_id, new.used_by, 'invite_accepted', new.id::text)
  on conflict do nothing;
  return new;
end;
$$;
create trigger push_queue_invite_accepted
  after update of status on public.partner_invites
  for each row
  when (new.status = 'used' and old.status is distinct from 'used')
  execute function public.push_queue_invite_accepted();

revoke all on function public.push_queue_message() from public, anon, authenticated;
revoke all on function public.push_queue_group_message() from public, anon, authenticated;
revoke all on function public.push_queue_kudos() from public, anon, authenticated;
revoke all on function public.push_queue_week_win() from public, anon, authenticated;
revoke all on function public.push_queue_achieved() from public, anon, authenticated;
revoke all on function public.push_queue_invite_accepted() from public, anon, authenticated;

-- 5. The 7:00 PM group summary ---------------------------------------------------------------------

-- Run each minute by send-push. Between 7:00 and 7:59 PM in the person's zone (their most recent
-- phone), one row per Daily summary group per local day, counting today's unread chat messages
-- from people they have not blocked. A count of 0 is kept as skipped so it is decided once.
create function public.queue_group_summaries()
returns integer
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_count integer;
begin
  delete from push_outbox where created_at < now() - interval '30 days';

  with zones as (
    select distinct on (t.user_id) t.user_id, t.time_zone
    from push_tokens t
    where t.time_zone is not null
    order by t.user_id, t.updated_at desc
  ),
  due as (
    select p.user_id, p.group_id, z.time_zone,
           (now() at time zone z.time_zone)::date as local_day
    from group_notify_prefs p
    join zones z on z.user_id = p.user_id
    join group_members m on m.group_id = p.group_id and m.user_id = p.user_id
    where p.mode = 'summary'
      and extract(hour from (now() at time zone z.time_zone)) = 19
  )
  insert into push_outbox (recipient_id, kind, ref_key, group_id, item_count, skipped)
  select d.user_id, 'group_summary', d.group_id || ':' || to_char(d.local_day, 'YYYY-MM-DD'),
         d.group_id, n.total, case when n.total = 0 then 'empty' end
  from due d
  cross join lateral (
    select count(*)::integer as total
    from group_messages gm
    left join group_reads r on r.group_id = gm.group_id and r.user_id = d.user_id
    where gm.group_id = d.group_id
      and gm.sender_id <> d.user_id
      and gm.deleted_at is null
      and gm.created_at >= (d.local_day::timestamp at time zone d.time_zone)
      and gm.created_at > coalesce(r.last_read_at, '-infinity'::timestamptz)
      and not public.is_blocked_between(d.user_id, gm.sender_id)
  ) n
  on conflict do nothing;

  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function public.queue_group_summaries() from public, anon, authenticated;
grant execute on function public.queue_group_summaries() to service_role;

-- 6. Sending -----------------------------------------------------------------------------------------

-- Takes due pushes (all, or one kind and ref for the instant path) and re-checks every rule.
-- Returns one line per phone. Skipped rows say why.
create function public.claim_due_pushes(
  p_limit integer default 200,
  p_kind text default null,
  p_ref text default null
)
returns table (outbox_id uuid, token text, body text, data jsonb)
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  r record;
  v_skip text;
  v_name text;
  v_group text;
  v_conn uuid;
  v_body text;
  v_data jsonb;
begin
  for r in
    select o.*
    from push_outbox o
    where o.sent_at is null
      and o.skipped is null
      and (o.claimed_at is null or o.claimed_at < now() - interval '2 minutes')
      and o.send_after <= now()
      and (p_kind is null or o.kind = p_kind)
      and (p_ref is null or o.ref_key = p_ref)
    order by o.send_after
    limit p_limit
    for update skip locked
  loop
    v_skip := null;

    -- The 2-minute group limit: one claim at a time per person and group.
    if r.kind = 'group_message' then
      perform pg_advisory_xact_lock(hashtextextended(r.recipient_id::text || r.group_id::text, 0));
    end if;

    if r.attempts >= 5 then
      v_skip := 'failed';
    elsif r.actor_id is not null and public.is_blocked_between(r.recipient_id, r.actor_id) then
      v_skip := 'blocked';
    elsif exists (
      select 1 from notification_prefs p
      where p.user_id = r.recipient_id
        and ((r.kind in ('message', 'group_message', 'invite_accepted', 'group_summary')
              and not p.people_messages_on)
          or (r.kind in ('win', 'kudos') and not p.people_activity_on))
    ) then
      v_skip := 'off';
    elsif r.kind = 'message' and (
      not exists (select 1 from messages m where m.id = r.ref_key::uuid)
      or exists (
        select 1 from connection_reads cr
        join messages m on m.id = r.ref_key::uuid
        where cr.connection_id = r.connection_id
          and cr.user_id = r.recipient_id
          and cr.last_read_at >= m.created_at
      )
    ) then
      v_skip := 'seen';
    elsif r.kind = 'group_message' and (
      not exists (select 1 from group_messages gm where gm.id = r.ref_key::uuid and gm.deleted_at is null)
      or not exists (select 1 from group_members m where m.group_id = r.group_id and m.user_id = r.recipient_id)
      or exists (
        select 1 from group_notify_prefs p
        where p.user_id = r.recipient_id and p.group_id = r.group_id and p.mode = 'summary'
      )
    ) then
      v_skip := 'gone';
    elsif r.kind = 'group_message' and exists (
      select 1 from push_outbox o
      where o.kind = 'group_message'
        and o.recipient_id = r.recipient_id
        and o.group_id = r.group_id
        and o.id <> r.id
        and o.claimed_at > now() - interval '2 minutes'
        and o.skipped is null
    ) then
      v_skip := 'limited';
    elsif r.kind = 'kudos'
      and not exists (select 1 from kudos k where k.id = r.ref_key::uuid and k.seen_at is null) then
      v_skip := 'seen';
    elsif r.kind = 'win' and not public.push_win_stands(r.actor_id, r.recipient_id, r.ref_key) then
      v_skip := 'gone';
    elsif r.kind = 'win' and exists (
      select 1 from push_outbox o
      where o.kind = 'win' and o.actor_id = r.actor_id and o.recipient_id = r.recipient_id
        and o.sent_at > now() - interval '1 hour'
    ) then
      v_skip := 'collapsed';
    elsif r.kind = 'group_summary' and (
      coalesce(r.item_count, 0) < 1
      or not exists (select 1 from group_members m where m.group_id = r.group_id and m.user_id = r.recipient_id)
    ) then
      v_skip := 'empty';
    elsif not exists (select 1 from push_tokens t where t.user_id = r.recipient_id) then
      v_skip := 'no_device';
    end if;

    if v_skip is not null then
      update push_outbox set skipped = v_skip where id = r.id;
      continue;
    end if;

    v_name := null;
    if r.actor_id is not null then
      select coalesce(nullif(trim(p.screen_name), ''), nullif(trim(p.display_name), ''), 'Someone')
        into v_name
      from profiles p where p.id = r.actor_id;
      v_name := coalesce(v_name, 'Someone');
    end if;
    if r.group_id is not null then
      select coalesce(nullif(trim(g.name), ''), 'your group') into v_group from groups g where g.id = r.group_id;
      v_group := coalesce(v_group, 'your group');
    end if;

    v_conn := r.connection_id;
    if v_conn is null and r.actor_id is not null then
      select c.id into v_conn
      from connections c
      where c.status = 'accepted' and c.role = 'partner'
        and ((c.requester_id = r.actor_id and c.addressee_id = r.recipient_id)
          or (c.requester_id = r.recipient_id and c.addressee_id = r.actor_id))
      limit 1;
    end if;

    v_body := case r.kind
      when 'message' then v_name || ' sent you a message'
      when 'group_message' then v_name || ' sent a message in ' || v_group
      when 'win' then v_name || ' has a new win. Send kudos?'
      when 'kudos' then v_name || ' sent you kudos'
      when 'invite_accepted' then v_name || ' accepted your invite.'
      else case when r.item_count = 1
        then '1 new message in ' || v_group || ' today'
        else r.item_count || ' new messages in ' || v_group || ' today' end
    end;

    v_data := case
      when r.kind in ('message', 'kudos') then jsonb_build_object(
        'open', 'chat', 'connectionId', v_conn, 'otherId', r.actor_id, 'otherName', v_name)
      when r.kind in ('win', 'invite_accepted') then jsonb_build_object(
        'open', 'partner', 'connectionId', v_conn, 'otherId', r.actor_id, 'otherName', v_name)
      else jsonb_build_object('open', 'group', 'groupId', r.group_id)
    end;

    update push_outbox set claimed_at = now(), attempts = attempts + 1 where id = r.id;

    return query
      select r.id, t.token, v_body, v_data
      from push_tokens t
      where t.user_id = r.recipient_id;
  end loop;
end;
$$;
revoke all on function public.claim_due_pushes(integer, text, text) from public, anon, authenticated;
grant execute on function public.claim_due_pushes(integer, text, text) to service_role;

-- send-push reports back: rows Expo accepted, their tickets, and phones Expo says are gone.
-- p_tickets: [{ "ticket_id": "...", "token": "...", "outbox_id": "..." }]
create function public.finish_pushes(p_sent uuid[], p_tickets jsonb, p_dead_tokens text[])
returns void
language sql
security definer
set search_path to 'public'
as $$
  update push_outbox set sent_at = now() where id = any (coalesce(p_sent, '{}'::uuid[]));
  insert into push_tickets (ticket_id, token, outbox_id)
  select t ->> 'ticket_id', t ->> 'token', (t ->> 'outbox_id')::uuid
  from jsonb_array_elements(coalesce(p_tickets, '[]'::jsonb)) t
  where coalesce(t ->> 'ticket_id', '') <> ''
  on conflict do nothing;
  delete from push_tokens where token = any (coalesce(p_dead_tokens, '{}'::text[]));
$$;
revoke all on function public.finish_pushes(uuid[], jsonb, text[]) from public, anon, authenticated;
grant execute on function public.finish_pushes(uuid[], jsonb, text[]) to service_role;

-- Tickets old enough for Expo's receipts (15 minutes), oldest first.
create function public.due_push_tickets(p_limit integer default 1000)
returns table (ticket_id text, token text)
language sql
stable
security definer
set search_path to 'public'
as $$
  select t.ticket_id, t.token
  from push_tickets t
  where t.created_at < now() - interval '15 minutes'
  order by t.created_at
  limit p_limit;
$$;
revoke all on function public.due_push_tickets(integer) from public, anon, authenticated;
grant execute on function public.due_push_tickets(integer) to service_role;

-- Receipts checked: drop those tickets, and the phones Expo says are gone.
create function public.finish_push_tickets(p_checked text[], p_dead_tokens text[])
returns void
language sql
security definer
set search_path to 'public'
as $$
  delete from push_tickets
  where ticket_id = any (coalesce(p_checked, '{}'::text[]))
     or created_at < now() - interval '2 days';
  delete from push_tokens where token = any (coalesce(p_dead_tokens, '{}'::text[]));
$$;
revoke all on function public.finish_push_tickets(text[], text[]) from public, anon, authenticated;
grant execute on function public.finish_push_tickets(text[], text[]) to service_role;
