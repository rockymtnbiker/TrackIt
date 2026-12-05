-- Slice 12b-2: let partner chat log contact-info attempts and flags the same way groups do.
-- Run in the Supabase SQL editor after review, BEFORE deploying send-partner-message.
-- No rows change: existing rows all have a group_id and keep it.
--
-- moderation_flags and contact_info_attempts required a group. A row now names either a group
-- (group chat) or a partner connection (partner chat), never both and never neither.

begin;

alter table public.contact_info_attempts
  alter column group_id drop not null,
  add column if not exists connection_id uuid references public.connections (id) on delete cascade;

alter table public.contact_info_attempts
  drop constraint if exists contact_info_attempts_one_place,
  add constraint contact_info_attempts_one_place
    check ((group_id is null) <> (connection_id is null));

alter table public.moderation_flags
  alter column group_id drop not null,
  add column if not exists connection_id uuid references public.connections (id) on delete cascade;

alter table public.moderation_flags
  drop constraint if exists moderation_flags_one_place,
  add constraint moderation_flags_one_place
    check ((group_id is null) <> (connection_id is null));

commit;
