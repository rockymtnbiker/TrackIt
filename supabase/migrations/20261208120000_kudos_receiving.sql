-- Slice 13b: kudos, receiving side. New objects only; nothing existing is renamed, dropped or
-- redefined. Run the whole file in the Supabase SQL editor after review. No rows change when it runs.
--
-- received_kudos()            kudos sent to me, newest first, with the sender's name and letters,
--                             the goal title, and the open partnership (null once it has ended).
--                             Blocked pairs (either way) are left out.
-- kudos_with_partner(uuid)    both directions between me and one partner, oldest first, for the
--                             chat lines. None for a blocked pair.
-- mark_kudos_seen(uuid[])     sets seen_at on my received kudos only.
--
-- Titles: kudos.goal_id is the step for a weekly win and the goal for an achieved win, so the
-- title is that row's title. A kudos I sent shows the title only while the partner still shares
-- that goal with me; otherwise it reads "a goal".

begin;

-- 1 ---------------------------------------------------------------------------------------------
create function public.received_kudos()
returns table (
  id uuid,
  sender_id uuid,
  sender_name text,
  sender_letters text,
  connection_id uuid,
  goal_id uuid,
  goal_title text,
  win_kind text,
  reaction text,
  created_at timestamptz,
  seen_at timestamptz
)
language sql
stable
security definer
set search_path to 'public'
as $$
  select k.id,
         k.sender_id,
         coalesce(nullif(trim(p.screen_name), ''), nullif(trim(p.display_name), ''), 'Your partner'),
         p.icon_letters,
         (select c.id
            from connections c
           where c.status = 'accepted'
             and c.role = 'partner'
             and ((c.requester_id = k.sender_id and c.addressee_id = k.recipient_id)
               or (c.requester_id = k.recipient_id and c.addressee_id = k.sender_id))
           limit 1),
         k.goal_id,
         coalesce(nullif(trim(g.title), ''), 'a goal'),
         k.win_kind,
         k.reaction,
         k.created_at,
         k.seen_at
    from kudos k
    left join profiles p on p.id = k.sender_id
    left join goals g on g.id = k.goal_id
   where k.recipient_id = auth.uid()
     and not public.is_blocked_between(k.recipient_id, k.sender_id)
   order by k.created_at desc;
$$;
revoke all on function public.received_kudos() from public, anon;
grant execute on function public.received_kudos() to authenticated;

-- 2 ---------------------------------------------------------------------------------------------
create function public.kudos_with_partner(p_partner uuid)
returns table (
  id uuid,
  direction text,
  goal_id uuid,
  goal_title text,
  reaction text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path to 'public'
as $$
  with me as (
    select auth.uid() as id
  )
  select k.id,
         case when k.sender_id = me.id then 'sent' else 'received' end,
         k.goal_id,
         case
           when k.recipient_id = me.id then coalesce(nullif(trim(g.title), ''), 'a goal')
           when exists (
             select 1 from goal_shares sh
              where sh.goal_id = public.kudos_goal_root(k.goal_id)
                and sh.owner_id = k.recipient_id
                and sh.viewer_id = me.id
           ) then coalesce(nullif(trim(g.title), ''), 'a goal')
           else 'a goal'
         end,
         k.reaction,
         k.created_at
    from kudos k
    cross join me
    left join goals g on g.id = k.goal_id
   where me.id is not null
     and p_partner is not null
     and ((k.sender_id = me.id and k.recipient_id = p_partner)
       or (k.sender_id = p_partner and k.recipient_id = me.id))
     and not public.is_blocked_between(me.id, p_partner)
   order by k.created_at asc;
$$;
revoke all on function public.kudos_with_partner(uuid) from public, anon;
grant execute on function public.kudos_with_partner(uuid) to authenticated;

-- 3 ---------------------------------------------------------------------------------------------
create function public.mark_kudos_seen(p_ids uuid[])
returns json
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_me uuid := auth.uid();
  v_rows int;
begin
  if v_me is null or p_ids is null then
    return json_build_object('status', 'invalid');
  end if;
  update kudos
     set seen_at = now()
   where id = any (p_ids)
     and recipient_id = v_me
     and seen_at is null;
  get diagnostics v_rows = row_count;
  return json_build_object('status', 'ok', 'updated', v_rows);
end;
$$;
revoke all on function public.mark_kudos_seen(uuid[]) from public, anon;
grant execute on function public.mark_kudos_seen(uuid[]) to authenticated;

commit;
