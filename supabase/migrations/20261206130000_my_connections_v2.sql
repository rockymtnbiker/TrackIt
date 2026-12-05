-- Slice 12b-1: my_connections v2. Run in the Supabase SQL editor after review. No rows change.
--
-- Same 7 columns in the same order and the same join and filters as the current function; two new
-- columns at the end:
--   other_letters: the partner's icon letters (profiles.icon_letters);
--   accepted_at:   when the partnership was accepted (responded_at), else when it was created.
-- other_name is now the screen name, falling back to the display name.
-- The return type changes, so the function is dropped and created again. The app reads the new
-- columns when they are there and falls back when they are not, so either order of app update
-- and migration is safe.

begin;

drop function if exists public.my_connections();

create function public.my_connections()
returns table(
  id uuid,
  other_id uuid,
  other_name text,
  role text,
  status text,
  direction text,
  created_at timestamptz,
  other_letters text,
  accepted_at timestamptz
)
language sql
stable
security definer
set search_path to 'public'
as $$
  select c.id,
    case when c.requester_id = auth.uid() then c.addressee_id else c.requester_id end,
    coalesce(p.screen_name, p.display_name),
    c.role,
    c.status,
    case when c.requester_id = auth.uid() then 'outgoing' else 'incoming' end,
    c.created_at,
    p.icon_letters,
    coalesce(c.responded_at, c.created_at)
  from connections c
  join profiles p on p.id = case when c.requester_id = auth.uid() then c.addressee_id else c.requester_id end
  where auth.uid() in (c.requester_id, c.addressee_id)
    and not (c.status = 'blocked' and c.blocked_by <> auth.uid())
    and c.status <> 'declined';
$$;

revoke all on function public.my_connections() from public, anon;
grant execute on function public.my_connections() to authenticated;

commit;
