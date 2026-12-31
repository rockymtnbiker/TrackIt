-- "<group> has a new goal": a push when a group goal is published, straight from Add a group goal
-- or from a draft.
--
-- The same path as "<group> has an updated goal": a row per member in push_outbox, sent by the
-- send-push cron 5 minutes later, never to the person who published it or across a block. It
-- follows Partner and group activity, names only the group, and is dropped if the member left or
-- the goal closed or went back to draft first.
--
-- Sent once per goal: announced goes with a goal back to draft and out again. If it went back to
-- draft before any push was handled, nobody was told, so publishing again sends it.
--
-- Creates: column announced on group_goals and group_goal_drafts. Group goals that exist when this
-- runs count as announced, so they never send one.
-- Changes: push_outbox's kind check gains 'group_goal_new'.
-- Replaces (same arguments): create_group_goal (10 arguments; the 9-argument version calls it),
-- publish_group_goal_draft, unpublish_group_goal, claim_due_pushes.
-- Deletes nothing when it runs. No Edge Function changes: the text is built here.
-- Needs 20261231120000_group_goal_drafts.sql first.

begin;

-- 1. Whether members were already told -----------------------------------------------------------

alter table public.group_goals add column if not exists announced boolean not null default true;
alter table public.group_goals alter column announced set default false;
alter table public.group_goal_drafts add column if not exists announced boolean not null default false;

-- 2. The new kind --------------------------------------------------------------------------------

do $$
declare
  v_name text;
begin
  for v_name in
    select conname from pg_constraint
    where conrelid = 'public.push_outbox'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%kind%'
  loop
    execute format('alter table public.push_outbox drop constraint %I', v_name);
  end loop;
end $$;
alter table public.push_outbox
  add constraint push_outbox_kind_check check (kind in
    ('message', 'group_message', 'win', 'kudos', 'invite_accepted', 'group_summary',
     'group_goal_updated', 'group_goal_new'));

-- 3. Adding a group goal queues the push. Otherwise the same as 20261120220000. ---------------------

create or replace function public.create_group_goal(
  p_group_id uuid,
  p_title text,
  p_why text,
  p_unit text,
  p_target_amount numeric,
  p_repeat_period text,
  p_planned_days smallint[],
  p_times_per_day numeric,
  p_target_end_date date,
  p_connected_on date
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
  v_times numeric := coalesce(p_times_per_day, 1);
  v_id uuid;
  v_member uuid;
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
  if v_period is not null and v_period not in ('week', 'month') then
    raise exception 'A repeating step needs a repeat period of week or month.';
  end if;
  if (v_period is null) <> (p_planned_days is null) then
    raise exception 'A repeating step needs a repeat period of week or month.';
  end if;
  if p_planned_days is not null then
    select coalesce(array_agg(distinct day order by day), '{}')
    into v_days
    from unnest(p_planned_days) as day
    where day between 0 and 6;
  end if;
  if v_times < 1 or v_times > 12 then
    v_times := least(12, greatest(1, round(v_times)));
  end if;

  insert into public.group_goals (
    group_id,
    title,
    why,
    unit,
    target_amount,
    repeat_period,
    planned_days,
    times_per_day,
    target_end_date,
    created_by
  ) values (
    p_group_id,
    v_title,
    v_why,
    v_unit,
    p_target_amount,
    v_period,
    v_days,
    v_times,
    p_target_end_date,
    auth.uid()
  )
  returning id into v_id;

  for v_member in
    select user_id from public.group_members where group_id = p_group_id
  loop
    perform public.copy_group_goal_to_user(v_id, v_member, p_connected_on);
  end loop;

  -- "<group> has a new goal", unless a draft is being published again (publish_group_goal_draft).
  if current_setting('trackit.group_goal_quiet', true) is distinct from 'on' then
    insert into public.push_outbox (recipient_id, actor_id, kind, ref_key, group_id, goal_id, send_after)
    select m.user_id, auth.uid(), 'group_goal_new', v_id::text, p_group_id, v_id,
           now() + interval '5 minutes'
    from public.group_members m
    where m.group_id = p_group_id
      and m.user_id <> auth.uid()
      and not public.is_blocked_between(m.user_id, auth.uid())
    on conflict do nothing;
  end if;
  return v_id;
end;
$$;

-- 4. Publish: quiet when the goal was announced before. Otherwise the same as 20261231120000. ------

create or replace function public.publish_group_goal_draft(p_draft_id uuid, p_connected_on date)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_draft public.group_goal_drafts%rowtype;
  v_id uuid;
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
  if v_draft.announced then
    perform set_config('trackit.group_goal_quiet', 'on', true);
  end if;
  v_id := public.create_group_goal(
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
  perform set_config('trackit.group_goal_quiet', '', true);
  if v_draft.announced then
    update public.group_goals set announced = true where id = v_id;
  end if;
  return v_id;
end;
$$;

-- 5. Back to draft: remembers whether members were told. Otherwise the same as 20261231120000. ------

create or replace function public.unpublish_group_goal(p_group_goal_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_t public.group_goals%rowtype;
  v_draft uuid;
  v_announced boolean;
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

  -- Locking the pushes first waits for a send in progress, so the answer below is final. Pushes
  -- not sent yet are dropped; if none had gone, publishing again sends them.
  perform 1 from public.push_outbox
  where kind = 'group_goal_new' and goal_id = v_t.id
  order by id
  for update;
  -- push_outbox only keeps 30 days, so a goal published over a day ago counts as announced.
  v_announced := v_t.announced or v_t.created_at < now() - interval '1 day' or exists (
    select 1 from public.push_outbox
    where kind = 'group_goal_new'
      and goal_id = v_t.id
      and (claimed_at is not null or sent_at is not null or skipped is not null)
  );
  delete from public.push_outbox
  where kind = 'group_goal_new'
    and goal_id = v_t.id
    and claimed_at is null and sent_at is null and skipped is null;

  insert into public.group_goal_drafts (
    group_id, created_by, title, why, unit, target_amount, repeat_period, planned_days,
    times_per_day, target_end_date, announced
  ) values (
    v_t.group_id, v_t.created_by, v_t.title, v_t.why, v_t.unit, v_t.target_amount, v_t.repeat_period,
    v_t.planned_days, v_t.times_per_day, v_t.target_end_date, v_announced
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

-- 6. Sending: the new kind follows the rules of group_goal_updated. Otherwise the same as
-- 20261214120000. -------------------------------------------------------------------------------

create or replace function public.claim_due_pushes(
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
          or (r.kind in ('win', 'kudos', 'group_goal_updated', 'group_goal_new') and not p.people_activity_on))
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
    elsif r.kind in ('group_goal_updated', 'group_goal_new') and (
      not exists (select 1 from group_members m where m.group_id = r.group_id and m.user_id = r.recipient_id)
      or not exists (select 1 from group_goals gg where gg.id = r.goal_id and gg.archived_at is null)
    ) then
      v_skip := 'gone';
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
      when 'group_goal_updated' then v_group || ' has an updated goal'
      when 'group_goal_new' then v_group || ' has a new goal'
      else case when r.item_count = 1
        then '1 new message in ' || v_group || ' today'
        else r.item_count || ' new messages in ' || v_group || ' today' end
    end;

    v_data := case
      when r.kind in ('message', 'kudos') then jsonb_build_object(
        'open', 'chat', 'connectionId', v_conn, 'otherId', r.actor_id, 'otherName', v_name)
      when r.kind in ('win', 'invite_accepted') then jsonb_build_object(
        'open', 'partner', 'connectionId', v_conn, 'otherId', r.actor_id, 'otherName', v_name)
      when r.kind in ('group_goal_updated', 'group_goal_new') then jsonb_build_object(
        'open', 'group', 'groupId', r.group_id, 'show', 'home')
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

notify pgrst, 'reload schema';

commit;
