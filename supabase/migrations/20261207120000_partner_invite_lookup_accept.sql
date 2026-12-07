-- Slice 12d: look up an invite code, then accept it as a separate step.
-- Run the whole file in the Supabase SQL editor after review. No rows change when it runs.
--
-- Dec 7: only section 4 was run on its own, which replaced the build 3 redeem_partner_invite with
-- the wrapper and lost the original. This version rebuilds it as redeem_partner_invite_build3
-- (step 1) and is safe to run on the database as it is now; every step can run again.
--
-- 1. redeem_partner_invite_build3(p_code), internal: the build 3 redeem, rebuilt. It finds the
--    pending invite, connects the pair (a new accepted connections row, or an existing row that
--    isn't accepted flipped to accepted, with responded_at = now()), marks the invite used and
--    shares the invite's goal if it has one. Statuses: ok, invalid, used, expired, self.
-- 2. lookup_partner_invite(p_code): no side effects. Returns status, inviter_name,
--    inviter_letters and inviter_id.
-- 3. accept_partner_invite(p_code): the same checks, then step 1, then responded_at = now() on
--    the pair's connection. Returns status and inviter_name.
-- 4. redeem_partner_invite(p_code), the name build 3 calls: the blocked check, then step 1, then
--    responded_at. Otherwise it behaves as before.
--
-- A blocked pair (either way, including a version 1 connection with status 'blocked') reads as
-- invalid, the same as a bad code, so the block isn't revealed.
-- The check at the top stops the whole file, with nothing changed, if partner_invites has no
-- inviter_id or its status check would refuse 'used'.

begin;

do $$
declare
  v_def text;
begin
  if not exists (
    select 1 from information_schema.columns
    where table_schema = 'public' and table_name = 'partner_invites' and column_name = 'inviter_id'
  ) then
    raise exception 'partner_invites has no inviter_id column. Nothing was changed. Send Claude the partner_invites columns.';
  end if;
  for v_def in
    select pg_get_constraintdef(c.oid)
    from pg_constraint c
    where c.conrelid = 'public.partner_invites'::regclass and c.contype = 'c'
  loop
    if v_def ilike '%status%' and v_def not ilike '%''used''%' then
      raise exception 'partner_invites has a status check without ''used'': %. Nothing was changed. Send Claude this message.', v_def;
    end if;
  end loop;
end $$;

-- 1. The build 3 redeem, rebuilt. Internal: only the functions below call it.
create or replace function public.redeem_partner_invite_build3(p_code text)
returns json
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_me uuid := auth.uid();
  v_compact text := left(regexp_replace(upper(coalesce(p_code, '')), '[^A-Z0-9]', '', 'g'), 6);
  v_invite record;
  v_connection record;
  v_name text;
begin
  if v_me is null or length(v_compact) <> 6 then
    return json_build_object('status', 'invalid');
  end if;

  -- Locked, so two people can't use one code at the same moment.
  select i.id, i.inviter_id, i.status, i.expires_at, i.goal_id
    into v_invite
  from partner_invites i
  where regexp_replace(upper(i.code), '[^A-Z0-9]', '', 'g') = v_compact
  order by i.created_at desc
  limit 1
  for update;

  if not found or v_invite.status = 'cancelled' then
    return json_build_object('status', 'invalid');
  end if;
  if v_invite.inviter_id = v_me then
    return json_build_object('status', 'self');
  end if;
  if v_invite.status = 'expired'
     or (v_invite.status = 'pending' and v_invite.expires_at <= now()) then
    return json_build_object('status', 'expired');
  end if;
  if v_invite.status <> 'pending' then
    return json_build_object('status', 'used');
  end if;

  select c.id, c.status
    into v_connection
  from connections c
  where (c.requester_id = v_me and c.addressee_id = v_invite.inviter_id)
     or (c.requester_id = v_invite.inviter_id and c.addressee_id = v_me)
  order by (c.status = 'accepted') desc, c.created_at desc
  limit 1;

  if found and v_connection.status = 'blocked' then
    return json_build_object('status', 'invalid');
  end if;

  if not found then
    insert into connections (requester_id, addressee_id, status, responded_at)
    values (v_invite.inviter_id, v_me, 'accepted', now());
  elsif v_connection.status <> 'accepted' then
    update connections
    set status = 'accepted', responded_at = now()
    where id = v_connection.id;
  end if;

  update partner_invites set status = 'used' where id = v_invite.id;

  -- The goal the invite was sent for, if it is still the inviter's.
  if v_invite.goal_id is not null then
    insert into goal_shares (owner_id, viewer_id, goal_id)
    select v_invite.inviter_id, v_me, v_invite.goal_id
    where exists (
      select 1 from goals g where g.id = v_invite.goal_id and g.user_id = v_invite.inviter_id
    )
    on conflict do nothing;
  end if;

  select coalesce(nullif(trim(p.screen_name), ''), nullif(trim(p.display_name), ''))
    into v_name
  from profiles p
  where p.id = v_invite.inviter_id;

  return json_build_object('status', 'ok', 'inviter_name', v_name);
end;
$$;

revoke all on function public.redeem_partner_invite_build3(text) from public, anon, authenticated;

-- Shared checks for lookup and accept. Internal: not callable from the app.
create or replace function public.partner_invite_check(p_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_me uuid := auth.uid();
  v_compact text := left(regexp_replace(upper(coalesce(p_code, '')), '[^A-Z0-9]', '', 'g'), 6);
  v_invite record;
  v_name text;
  v_letters text;
begin
  if v_me is null or length(v_compact) <> 6 then
    return jsonb_build_object('status', 'invalid');
  end if;

  select i.inviter_id, i.status, i.expires_at
    into v_invite
  from partner_invites i
  where regexp_replace(upper(i.code), '[^A-Z0-9]', '', 'g') = v_compact
  order by i.created_at desc
  limit 1;

  if not found or v_invite.status = 'cancelled' then
    return jsonb_build_object('status', 'invalid');
  end if;

  if v_invite.inviter_id = v_me then
    return jsonb_build_object('status', 'self');
  end if;

  -- A block either way reads the same as a bad code (a version 1 'blocked' connection too).
  if public.is_blocked_between(v_me, v_invite.inviter_id)
     or exists (
       select 1 from connections c
       where c.status = 'blocked'
         and ((c.requester_id = v_me and c.addressee_id = v_invite.inviter_id)
           or (c.requester_id = v_invite.inviter_id and c.addressee_id = v_me))
     ) then
    return jsonb_build_object('status', 'invalid');
  end if;

  if v_invite.status = 'expired'
     or (v_invite.status = 'pending' and v_invite.expires_at <= now()) then
    return jsonb_build_object('status', 'expired');
  end if;

  if v_invite.status <> 'pending' then
    return jsonb_build_object('status', 'used');
  end if;

  select coalesce(nullif(trim(p.screen_name), ''), nullif(trim(p.display_name), '')), p.icon_letters
    into v_name, v_letters
  from profiles p
  where p.id = v_invite.inviter_id;

  if exists (
    select 1 from connections c
    where c.status = 'accepted'
      and ((c.requester_id = v_me and c.addressee_id = v_invite.inviter_id)
        or (c.requester_id = v_invite.inviter_id and c.addressee_id = v_me))
  ) then
    return jsonb_build_object('status', 'already', 'inviter_name', v_name,
      'inviter_letters', v_letters, 'inviter_id', v_invite.inviter_id);
  end if;

  return jsonb_build_object('status', 'ok', 'inviter_name', v_name,
    'inviter_letters', v_letters, 'inviter_id', v_invite.inviter_id);
end;
$$;

revoke all on function public.partner_invite_check(text) from public, anon, authenticated;

-- 2. Look up: no side effects.
create or replace function public.lookup_partner_invite(p_code text)
returns json
language sql
stable
security definer
set search_path to 'public'
as $$
  select public.partner_invite_check(p_code)::json;
$$;

revoke all on function public.lookup_partner_invite(text) from public, anon;
grant execute on function public.lookup_partner_invite(text) to authenticated;

-- The code as build 3 sends it: XXX-XXX.
create or replace function public.partner_invite_code_format(p_code text)
returns text
language sql
immutable
set search_path to 'public'
as $$
  select case
    when length(c) > 3 then left(c, 3) || '-' || substr(c, 4)
    else c
  end
  from (select left(regexp_replace(upper(coalesce(p_code, '')), '[^A-Z0-9]', '', 'g'), 6) as c) s;
$$;

revoke all on function public.partner_invite_code_format(text) from public, anon, authenticated;

-- After the build 3 redeem connects the pair: the accept time.
create or replace function public.partner_invite_mark_responded(p_other uuid)
returns void
language sql
security definer
set search_path to 'public'
as $$
  update connections c
  set responded_at = now()
  where c.status = 'accepted'
    and ((c.requester_id = auth.uid() and c.addressee_id = p_other)
      or (c.requester_id = p_other and c.addressee_id = auth.uid()));
$$;

revoke all on function public.partner_invite_mark_responded(uuid) from public, anon, authenticated;

-- 3. Accept: the same checks, then connect through the build 3 redeem.
create or replace function public.accept_partner_invite(p_code text)
returns json
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_check jsonb := public.partner_invite_check(p_code);
  v_result jsonb;
  v_status text;
begin
  if v_check ->> 'status' <> 'ok' then
    return json_build_object('status', v_check ->> 'status',
      'inviter_name', case when v_check ->> 'status' = 'already' then v_check ->> 'inviter_name' end);
  end if;

  v_result := public.redeem_partner_invite_build3(public.partner_invite_code_format(p_code))::text::jsonb;
  v_status := coalesce(v_result ->> 'status', 'invalid');

  if v_status = 'ok' then
    perform public.partner_invite_mark_responded((v_check ->> 'inviter_id')::uuid);
  end if;

  return json_build_object('status', v_status,
    'inviter_name', coalesce(v_check ->> 'inviter_name', v_result ->> 'inviter_name'));
end;
$$;

revoke all on function public.accept_partner_invite(text) from public, anon;
grant execute on function public.accept_partner_invite(text) to authenticated;

-- 4. Build 3 keeps calling redeem_partner_invite: now with the blocked check and responded_at.
create or replace function public.redeem_partner_invite(p_code text)
returns json
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_check jsonb := public.partner_invite_check(p_code);
  v_result jsonb;
begin
  -- Only the block changes the answer here; every other status comes from the build 3 logic.
  if v_check ->> 'status' = 'invalid' then
    return json_build_object('status', 'invalid');
  end if;

  v_result := public.redeem_partner_invite_build3(p_code)::text::jsonb;

  -- Set responded_at only for a new connection: when the pair is already partners (check status
  -- 'already'), keep it, so "Partners since" doesn't reset.
  if v_result ->> 'status' = 'ok' and v_check ->> 'status' = 'ok' then
    perform public.partner_invite_mark_responded((v_check ->> 'inviter_id')::uuid);
  end if;

  return v_result::json;
end;
$$;

revoke all on function public.redeem_partner_invite(text) from public, anon;
grant execute on function public.redeem_partner_invite(text) to authenticated;

commit;
