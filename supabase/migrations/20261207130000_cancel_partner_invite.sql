-- Slice 12d-2: cancel one of my pending partner invites. Run in the Supabase SQL editor after
-- review. No rows change when it runs.
--
-- cancel_partner_invite(p_id): sets status = 'cancelled' on my own pending invite. Returns
-- { status: 'ok' } when a row changed, { status: 'not_found' } otherwise (someone else's invite,
-- already used, already cancelled). A used invite is never changed. A cancelled code reads as
-- invalid in lookup_partner_invite and the build 3 redeem, so it stops working at once.
-- The old cancel_invite(p_id), for the version 1 email invites, is not touched.

create or replace function public.cancel_partner_invite(p_id uuid)
returns json
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  update partner_invites
  set status = 'cancelled'
  where id = p_id
    and inviter_id = auth.uid()
    and status = 'pending';

  if found then
    return json_build_object('status', 'ok');
  end if;
  return json_build_object('status', 'not_found');
end;
$$;

revoke all on function public.cancel_partner_invite(uuid) from public, anon;
grant execute on function public.cancel_partner_invite(uuid) to authenticated;
