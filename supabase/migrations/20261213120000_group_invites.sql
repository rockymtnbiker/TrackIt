-- Slice 14c: per-person group invites, the 25-member cap, and one code for partners and groups.
-- Run in the Supabase SQL editor after review. One transaction: if any statement fails, nothing changes.
-- Run it before publishing the 14c app update.
--
-- Data it changes:
--   * groups.invite_code: the not-null rule is dropped and every old reusable code is set to null,
--     so old codes stop working at once.
--   Nothing else: no member, goal, chat or partner invite rows change.
--
-- New:
--   * table group_invites (closed to direct access; only the functions below use it)
--   * invite_code_taken, generate_invite_code: one code space for partner and group codes
--   * trigger invite_code_guard on partner_invites and group_invites: refuses a code the other
--     table already holds (create_partner_invite itself is not changed)
--   * create_group_invite, list_group_invites, cancel_group_invite (admins)
--   * group_invite_check (internal), lookup_invite, accept_group_invite
-- Replaced (same signatures, so build 3 keeps calling them):
--   * join_group_by_code: takes the new single-use codes, not the old reusable ones; cap 25
--   * create_group: no reusable code; returns a fresh single-use invite as invite_code
--   * get_group: invite_code is always null
--   * reset_invite_code: refuses (only the original build 3 bundle calls it)
-- Joining sends no push: no trigger on group_invites or group_members queues one.
-- create_partner_invite is not changed.
--
-- Signatures: every new function is dropped first if it exists, so a rerun leaves one version.
-- The four replaced functions keep their arguments and return types exactly, so create or replace
-- updates them in place and keeps their grants.

begin;

-- 1. Old reusable codes: cleared.
alter table public.groups alter column invite_code drop not null;
update public.groups set invite_code = null where invite_code is not null;

-- 2. Per-person invites.
create table if not exists public.group_invites (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  inviter_id uuid not null references auth.users (id) on delete cascade,
  invitee_name text,
  code text not null,
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '14 days',
  used_by uuid references auth.users (id) on delete set null,
  used_at timestamptz,
  constraint group_invites_status check (status in ('pending', 'used', 'cancelled')),
  constraint group_invites_code_format check (code ~ '^[A-Z0-9]{3}-[A-Z0-9]{3}$'),
  constraint group_invites_name_len check (invitee_name is null or char_length(invitee_name) <= 60)
);

create unique index if not exists group_invites_code_key on public.group_invites (code);
create index if not exists group_invites_group_id_idx on public.group_invites (group_id);

alter table public.group_invites enable row level security;
revoke all on public.group_invites from public, anon, authenticated;

-- 3. One code space. Codes are compared without the dash, in capitals.
drop function if exists public.invite_code_compact(text);
create or replace function public.invite_code_compact(p_code text)
returns text
language sql
immutable
set search_path = public
as $$
  select left(regexp_replace(upper(coalesce(p_code, '')), '[^A-Z0-9]', '', 'g'), 6);
$$;

drop function if exists public.invite_code_taken(text);
create or replace function public.invite_code_taken(p_code text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.partner_invites
    where public.invite_code_compact(code) = public.invite_code_compact(p_code)
  ) or exists (
    select 1 from public.group_invites
    where public.invite_code_compact(code) = public.invite_code_compact(p_code)
  );
$$;

-- Same alphabet and ABC-123 form as create_partner_invite; free in both tables.
drop function if exists public.generate_invite_code();
create or replace function public.generate_invite_code()
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_code text;
  i int;
  tries int := 0;
begin
  loop
    v_code := '';
    for i in 1..6 loop
      v_code := v_code || substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1);
    end loop;
    v_code := substr(v_code, 1, 3) || '-' || substr(v_code, 4, 3);
    exit when not public.invite_code_taken(v_code);
    tries := tries + 1;
    if tries > 20 then
      raise exception 'Could not create an invite code. Try again.';
    end if;
  end loop;
  return v_code;
end;
$$;

-- The guard for both directions. create_partner_invite checks only partner_invites, so this
-- trigger refuses a partner code that a group invite already holds (and the reverse). The lock
-- makes two inserts of the same code into different tables wait for each other.
-- Both triggers use this function, so they go first.
drop trigger if exists partner_invites_code_guard on public.partner_invites;
drop trigger if exists group_invites_code_guard on public.group_invites;
drop function if exists public.invite_code_guard();
create or replace function public.invite_code_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_compact text := public.invite_code_compact(new.code);
begin
  perform pg_advisory_xact_lock(hashtext('invite_code:' || v_compact));
  if tg_table_name = 'partner_invites' then
    if exists (
      select 1 from public.group_invites where public.invite_code_compact(code) = v_compact
    ) then
      raise exception 'Could not create an invite code. Try again.';
    end if;
  else
    if exists (
      select 1 from public.partner_invites where public.invite_code_compact(code) = v_compact
    ) then
      raise exception 'Could not create an invite code. Try again.';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists partner_invites_code_guard on public.partner_invites;
create trigger partner_invites_code_guard
  before insert or update of code on public.partner_invites
  for each row execute function public.invite_code_guard();

drop trigger if exists group_invites_code_guard on public.group_invites;
create trigger group_invites_code_guard
  before insert or update of code on public.group_invites
  for each row execute function public.invite_code_guard();

-- 4. Admins: create, list, cancel.
drop function if exists public.create_group_invite(uuid, text);
create or replace function public.create_group_invite(p_group_id uuid, p_name text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text := nullif(btrim(coalesce(p_name, '')), '');
  v_members int;
  v_pending int;
  v_id uuid;
  v_code text;
  v_expires timestamptz;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;
  perform 1 from public.groups where id = p_group_id for update;
  if not found then
    raise exception 'This group no longer exists.';
  end if;
  if not public.is_group_admin(p_group_id) then
    raise exception 'Only admins can invite people.';
  end if;
  if v_name is not null and char_length(v_name) > 60 then
    raise exception 'Name must be 60 characters or less.';
  end if;
  select count(*)::int into v_members from public.group_members where group_id = p_group_id;
  select count(*)::int into v_pending
  from public.group_invites
  where group_id = p_group_id and status = 'pending' and expires_at > now();
  if v_members + v_pending >= 25 then
    raise exception 'This group is full. A group can have 25 members, counting open invitations.';
  end if;
  v_code := public.generate_invite_code();
  insert into public.group_invites (group_id, inviter_id, invitee_name, code)
  values (p_group_id, auth.uid(), v_name, v_code)
  returning id, expires_at into v_id, v_expires;
  return jsonb_build_object('id', v_id, 'code', v_code, 'expires_at', v_expires);
end;
$$;

-- Live and expired pending invites first (newest first), then invites accepted in the last
-- 14 days (newest first). Cancelled invites are never listed.
drop function if exists public.list_group_invites(uuid);
create or replace function public.list_group_invites(p_group_id uuid)
returns table (
  id uuid,
  invitee_name text,
  code text,
  state text,
  created_at timestamptz,
  expires_at timestamptz,
  used_at timestamptz,
  joined_name text
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_group_admin(p_group_id) then
    raise exception 'Only admins can see invitations.';
  end if;
  return query
  select
    i.id,
    i.invitee_name,
    i.code,
    case
      when i.status = 'used' then 'joined'
      when i.expires_at <= now() then 'expired'
      else 'live'
    end as state,
    i.created_at,
    i.expires_at,
    i.used_at,
    case when i.status = 'used' then
      coalesce(nullif(btrim(p.screen_name), ''), nullif(btrim(p.display_name), ''), i.invitee_name)
    end as joined_name
  from public.group_invites i
  left join public.profiles p on p.id = i.used_by
  where i.group_id = p_group_id
    and (i.status = 'pending' or (i.status = 'used' and i.used_at > now() - interval '14 days'))
  order by (i.status = 'used'), coalesce(i.used_at, i.created_at) desc;
end;
$$;

drop function if exists public.cancel_group_invite(uuid);
create or replace function public.cancel_group_invite(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.group_invites i
  set status = 'cancelled'
  where i.id = p_id
    and i.status = 'pending'
    and public.is_group_admin(i.group_id);
  if found then
    return jsonb_build_object('status', 'ok');
  end if;
  return jsonb_build_object('status', 'not_found');
end;
$$;

-- 5. Look up and accept.
-- Internal. Statuses: ok, invalid, already, used, expired, full. A block between the inviter and
-- me reads as invalid, the same as a bad code.
drop function if exists public.group_invite_check(text);
create or replace function public.group_invite_check(p_code text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_me uuid := auth.uid();
  v_compact text := public.invite_code_compact(p_code);
  v_invite public.group_invites%rowtype;
  v_group public.groups%rowtype;
  v_count int;
  v_name text;
  v_letters text;
  v_status text;
begin
  if v_me is null or length(v_compact) <> 6 then
    return jsonb_build_object('status', 'invalid');
  end if;
  select * into v_invite
  from public.group_invites
  where public.invite_code_compact(code) = v_compact;
  if not found or v_invite.status = 'cancelled' then
    return jsonb_build_object('status', 'invalid');
  end if;
  if public.is_blocked_between(v_me, v_invite.inviter_id)
     or exists (
       select 1 from public.connections c
       where c.status = 'blocked'
         and ((c.requester_id = v_me and c.addressee_id = v_invite.inviter_id)
           or (c.requester_id = v_invite.inviter_id and c.addressee_id = v_me))
     ) then
    return jsonb_build_object('status', 'invalid');
  end if;
  select * into v_group from public.groups where id = v_invite.group_id;
  select count(*)::int into v_count from public.group_members where group_id = v_group.id;
  select coalesce(nullif(btrim(p.screen_name), ''), nullif(btrim(p.display_name), '')), p.icon_letters
    into v_name, v_letters
  from public.profiles p
  where p.id = v_invite.inviter_id;

  if exists (
    select 1 from public.group_members where group_id = v_group.id and user_id = v_me
  ) then
    v_status := 'already';
  elsif v_invite.status = 'used' then
    v_status := 'used';
  elsif v_invite.expires_at <= now() then
    v_status := 'expired';
  elsif v_count >= 25 then
    v_status := 'full';
  else
    v_status := 'ok';
  end if;

  return jsonb_build_object(
    'status', v_status,
    'invite_id', v_invite.id,
    'inviter_name', v_name,
    'inviter_letters', v_letters,
    'inviter_id', v_invite.inviter_id,
    'group_id', v_group.id,
    'group_name', v_group.name,
    'member_count', v_count,
    'show_member_progress', v_group.show_member_progress
  );
end;
$$;

-- No side effects. kind 'group' for a group code; otherwise kind 'partner' with the partner answer
-- unchanged. Codes are unique across both tables, so a code is never both.
drop function if exists public.lookup_invite(text);
create or replace function public.lookup_invite(p_code text)
returns json
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_compact text := public.invite_code_compact(p_code);
begin
  if exists (
    select 1 from public.group_invites where public.invite_code_compact(code) = v_compact
  ) then
    return (jsonb_build_object('kind', 'group') || public.group_invite_check(p_code))::json;
  end if;
  return (jsonb_build_object('kind', 'partner') || public.partner_invite_check(p_code))::json;
end;
$$;

-- Joins the group: the same checks under lock, then the age rule. Sends no push.
drop function if exists public.accept_group_invite(text);
create or replace function public.accept_group_invite(p_code text)
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  v_compact text := public.invite_code_compact(p_code);
  v_group_id uuid;
  v_check jsonb;
  v_role text;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;
  select group_id into v_group_id
  from public.group_invites
  where public.invite_code_compact(code) = v_compact;
  if v_group_id is null then
    return json_build_object('status', 'invalid');
  end if;
  -- The group first, then the invite: the same order as create_group_invite.
  perform 1 from public.groups where id = v_group_id for update;
  perform 1 from public.group_invites
  where public.invite_code_compact(code) = v_compact
  for update;

  v_check := public.group_invite_check(p_code);
  if v_check ->> 'status' <> 'ok' then
    return json_build_object(
      'status', v_check ->> 'status',
      'group_id', case when v_check ->> 'status' = 'already' then v_check ->> 'group_id' end,
      'group_name', v_check ->> 'group_name'
    );
  end if;

  perform public.assert_group_age();
  select case when everyone_admin then 'admin' else 'member' end into v_role
  from public.groups where id = v_group_id;
  insert into public.group_members (group_id, user_id, role)
  values (v_group_id, auth.uid(), v_role);
  update public.group_invites
  set status = 'used', used_by = auth.uid(), used_at = now()
  where id = (v_check ->> 'invite_id')::uuid;

  return json_build_object(
    'status', 'ok',
    'group_id', v_group_id,
    'group_name', v_check ->> 'group_name'
  );
end;
$$;

-- 6. Build 3's calls, kept working on the new codes.
-- Same signature and return shape. Old reusable codes now read as a bad code.
create or replace function public.join_group_by_code(p_code text, p_join boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_check jsonb;
  v_result jsonb;
  v_status text;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;
  v_check := public.group_invite_check(p_code);
  v_status := v_check ->> 'status';
  if v_status = 'ok' and p_join then
    v_result := public.accept_group_invite(p_code)::jsonb;
    v_status := v_result ->> 'status';
    if v_status = 'ok' then
      return jsonb_build_object(
        'group_id', v_result ->> 'group_id',
        'name', v_result ->> 'group_name',
        'member_count', (v_check ->> 'member_count')::int + 1,
        'already_member', false
      );
    end if;
  end if;
  if v_status in ('ok', 'already') then
    return jsonb_build_object(
      'group_id', v_check ->> 'group_id',
      'name', v_check ->> 'group_name',
      'member_count', (v_check ->> 'member_count')::int,
      'already_member', v_status = 'already'
    );
  end if;
  if v_status = 'full' then
    raise exception 'This group is full.';
  end if;
  if v_status = 'expired' then
    raise exception 'That invitation has expired. Ask for a new one.';
  end if;
  if v_status = 'used' then
    raise exception 'That invitation has already been used.';
  end if;
  raise exception 'That code didn''t work. Check it and try again.';
end;
$$;

-- No reusable code. invite_code is a fresh single-use invite, so build 3's Start a group sheet
-- shows a code that works for one person.
create or replace function public.create_group(p_name text, p_description text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text := btrim(coalesce(p_name, ''));
  v_description text := nullif(btrim(coalesce(p_description, '')), '');
  v_id uuid;
  v_code text;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;
  perform public.assert_group_age();
  if v_name = '' then
    raise exception 'Enter a group name.';
  end if;
  if char_length(v_name) > 40 then
    raise exception 'Group name must be 40 characters or less.';
  end if;
  if v_description is not null and char_length(v_description) > 200 then
    raise exception 'Description must be 200 characters or less.';
  end if;
  insert into public.groups (name, description, created_by)
  values (v_name, v_description, auth.uid())
  returning id into v_id;
  insert into public.group_members (group_id, user_id, role)
  values (v_id, auth.uid(), 'admin');
  v_code := public.generate_invite_code();
  insert into public.group_invites (group_id, inviter_id, code)
  values (v_id, auth.uid(), v_code);
  return jsonb_build_object(
    'id', v_id,
    'name', v_name,
    'description', v_description,
    'invite_code', v_code
  );
end;
$$;

-- The current text (chat_safety), with invite_code always null.
create or replace function public.get_group(p_group_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_role text;
  v_group public.groups%rowtype;
  v_count int;
begin
  if auth.uid() is null then
    raise exception 'You must be signed in.';
  end if;
  select role into v_role
  from public.group_members
  where group_id = p_group_id and user_id = auth.uid();
  if v_role is null then
    raise exception 'You are not in this group.';
  end if;
  select * into v_group from public.groups where id = p_group_id;
  select count(*)::int into v_count
  from public.group_members
  where group_id = p_group_id;
  return jsonb_build_object(
    'id', v_group.id,
    'name', v_group.name,
    'description', v_group.description,
    'everyone_admin', v_group.everyone_admin,
    'show_member_progress', v_group.show_member_progress,
    'chat_admins_only', v_group.chat_admins_only,
    'invite_code', null,
    'role', v_role,
    'member_count', v_count
  );
end;
$$;

create or replace function public.reset_invite_code(p_group_id uuid)
returns text
language plpgsql
security definer
set search_path = public
as $$
begin
  raise exception 'Invites are for one person now. Update the app to invite people.';
end;
$$;

-- 7. Access.
revoke all on function public.invite_code_compact(text) from public, anon, authenticated;
revoke all on function public.invite_code_taken(text) from public, anon, authenticated;
revoke all on function public.generate_invite_code() from public, anon, authenticated;
revoke all on function public.invite_code_guard() from public, anon, authenticated;
revoke all on function public.group_invite_check(text) from public, anon, authenticated;
revoke all on function public.create_group_invite(uuid, text) from public, anon;
revoke all on function public.list_group_invites(uuid) from public, anon;
revoke all on function public.cancel_group_invite(uuid) from public, anon;
revoke all on function public.lookup_invite(text) from public, anon;
revoke all on function public.accept_group_invite(text) from public, anon;
grant execute on function public.create_group_invite(uuid, text) to authenticated;
grant execute on function public.list_group_invites(uuid) to authenticated;
grant execute on function public.cancel_group_invite(uuid) to authenticated;
grant execute on function public.lookup_invite(text) to authenticated;
grant execute on function public.accept_group_invite(text) to authenticated;
-- join_group_by_code, create_group, get_group and reset_invite_code keep their existing grants
-- (create or replace does not change them).

commit;
