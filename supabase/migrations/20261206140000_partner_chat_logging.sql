-- Slice 12b-2: let partner chat log contact-info attempts and flags the same way groups do.
-- Run in the Supabase SQL editor after review, BEFORE deploying send-partner-message.
-- No rows change: existing rows all have a group_id and keep it.
-- contact_info_attempts was never created on the live database (migration 20261121010000 was
-- not run), so it is created here in its final shape when missing.
--
-- moderation_flags and contact_info_attempts required a group. A row now names either a group
-- (group chat) or a partner connection (partner chat), never both and never neither.

begin;

create table if not exists public.contact_info_attempts (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references auth.users (id) on delete cascade,
  group_id uuid references public.groups (id) on delete cascade,
  connection_id uuid references public.connections (id) on delete cascade,
  body_snapshot text not null,
  created_at timestamptz not null default now(),
  constraint contact_info_attempts_body_len check (char_length(body_snapshot) between 1 and 1000)
);

create index if not exists contact_info_attempts_sender_created_idx
  on public.contact_info_attempts (sender_id, created_at desc);

alter table public.contact_info_attempts enable row level security;

revoke all on public.contact_info_attempts from public, anon, authenticated;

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
