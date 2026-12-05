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
