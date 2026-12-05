-- Slice 12e: block, unblock and report a person. Run in the Supabase SQL editor after review.
--
-- Blocking is one row in user_blocks (blocker -> blocked), the table groups already use, so one
-- block works everywhere. The partnership stays 'accepted' and goal_shares rows are kept; while a
-- block exists in either direction, partner messages (send-partner-message), kudos (slice 13) and
-- shared goals (can_view_goal, below) are paused. Unblocking deletes the row and everything comes
-- back as it was. The blocked person is never notified.
--
-- 1. is_blocked_between(a, b): either direction. For can_view_goal and the Edge Functions only.
-- 2. block_state_with(other): 'none', 'by_me' or 'by_them', for the caller.
-- 3. can_view_goal: a goal shared through goal_shares is hidden while the pair is blocked.
-- 4. list_blocked_members: screen names (falling back to display names) and icon letters.
-- 5. person_reports: Report a person. The old draft's person_reports table (no connection_id) is
--    dropped and made again, but only when it is empty; if it has rows the migration stops.
-- 6. Version 1 blocks (connections.status = 'blocked') become user_blocks rows, and the
--    partnership goes back to 'accepted'. Shares that version 1 deleted stay deleted.
--
-- block_partner is NOT dropped here; see 20261206170000_drop_block_partner.sql.

begin;

-- 1 ---------------------------------------------------------------------------------------------
create or replace function public.is_blocked_between(p_a uuid, p_b uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.user_blocks b
    where (b.blocker_id = p_a and b.blocked_id = p_b)
       or (b.blocker_id = p_b and b.blocked_id = p_a)
  );
$$;

-- Not callable from the app: it would let anyone check whether any two people blocked each other.
revoke all on function public.is_blocked_between(uuid, uuid) from public, anon, authenticated;
grant execute on function public.is_blocked_between(uuid, uuid) to service_role;

-- 2 ---------------------------------------------------------------------------------------------
create or replace function public.block_state_with(p_other uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select case
    when auth.uid() is null or p_other is null then 'none'
    when exists (
      select 1 from public.user_blocks b
      where b.blocker_id = auth.uid() and b.blocked_id = p_other
    ) then 'by_me'
    when exists (
      select 1 from public.user_blocks b
      where b.blocker_id = p_other and b.blocked_id = auth.uid()
    ) then 'by_them'
    else 'none'
  end;
$$;

revoke all on function public.block_state_with(uuid) from public, anon;
grant execute on function public.block_state_with(uuid) to authenticated;

-- 3 ---------------------------------------------------------------------------------------------
-- The same as the definition in 20261120220000_groups_catchup.sql plus one line in the
-- goal_shares branch. Own goals and group shares are unchanged. The argument stays named gid.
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
        or (
          c.parent_id is null
          and exists (
            select 1
            from public.group_goal_shares gs
            join public.group_members m
              on m.group_id = gs.group_id
             and m.user_id = auth.uid()
            where gs.goal_id = c.id
          )
        )
    );
$$;

revoke all on function public.can_view_goal(uuid) from public, anon;
grant execute on function public.can_view_goal(uuid) to authenticated;

-- 4 ---------------------------------------------------------------------------------------------
-- Same jsonb shape plus icon_letters; the name is the screen name when there is one.
create or replace function public.list_blocked_members()
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'user_id', b.blocked_id,
        'display_name', coalesce(
          nullif(btrim(p.screen_name), ''),
          nullif(btrim(p.display_name), ''),
          'Member'
        ),
        'icon_letters', p.icon_letters,
        'created_at', b.created_at
      )
      order by b.created_at desc
    ),
    '[]'::jsonb
  )
  from public.user_blocks b
  left join public.profiles p on p.id = b.blocked_id
  where b.blocker_id = auth.uid();
$$;

revoke all on function public.list_blocked_members() from public, anon;
grant execute on function public.list_blocked_members() to authenticated;

-- 5 ---------------------------------------------------------------------------------------------
-- The old draft's table has different columns; replace it only when it has no reports in it.
do $$ begin
  if to_regclass('public.person_reports') is not null then
    if exists (select 1 from public.person_reports) then
      raise exception 'person_reports has rows; stop and ask';
    end if;
    drop table public.person_reports;
  end if;
end $$;

create table if not exists public.person_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references auth.users (id) on delete cascade,
  reported_id uuid not null references auth.users (id) on delete cascade,
  connection_id uuid references public.connections (id) on delete set null,
  -- A partner chat message. No foreign key, so the report stays if the message is deleted.
  message_id uuid,
  reason text not null,
  note text,
  created_at timestamptz not null default now(),
  constraint person_reports_not_self check (reporter_id <> reported_id),
  constraint person_reports_reason check (reason in (
    'Harassment or bullying',
    'Inappropriate content',
    'Spam',
    'Pretending to be someone',
    'Something else'
  )),
  constraint person_reports_note_len check (note is null or char_length(note) <= 500)
);

create index if not exists person_reports_created_idx
  on public.person_reports (created_at desc);

alter table public.person_reports enable row level security;

revoke all on public.person_reports from public, anon, authenticated;
grant insert on public.person_reports to authenticated;

-- Insert only, as yourself. No select policy, so nobody can read reports from the app.
drop policy if exists person_reports_insert_own on public.person_reports;
create policy person_reports_insert_own
  on public.person_reports
  for insert
  to authenticated
  with check (reporter_id = auth.uid() and reported_id <> auth.uid());

-- 6 ---------------------------------------------------------------------------------------------
-- Rows whose blocked_by isn't one of the two people can't be converted and are left as they are.
insert into public.user_blocks (blocker_id, blocked_id)
select
  c.blocked_by,
  case when c.blocked_by = c.requester_id then c.addressee_id else c.requester_id end
from public.connections c
where c.status = 'blocked'
  and c.blocked_by in (c.requester_id, c.addressee_id)
on conflict (blocker_id, blocked_id) do nothing;

update public.connections
set status = 'accepted'
where status = 'blocked'
  and blocked_by in (requester_id, addressee_id);

commit;
