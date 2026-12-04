-- Slice 16a-2: Help and feedback (board 68) stores messages in public.feedback, read by Rich in the
-- Table Editor. No email provider is needed yet.
-- Run in the Supabase SQL editor. Safe to re-run. Nothing is dropped and no rows are changed.
--
-- public.feedback already exists in Supabase (version 1's Send feedback writes user_id, body,
-- screen and app_version), but no migration file defines it. This file:
--   1. creates it only if it is missing, with the columns version 1 uses;
--   2. adds two columns for version 2: kind (problem, question or idea) and reply_email (the login
--      email at the time he sent it, so a reply can go there);
--   3. turns on row level security: a signed-in person may add his own messages and nothing else.
--      Nobody reads messages from the app; Rich reads them in the dashboard (service role).
--
-- Before running: check the live table in the Table Editor. If its existing policies already let
-- people read rows, say so; this file adds an insert policy and does not remove any.

begin;

create table if not exists public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  body text not null,
  screen text,
  app_version text,
  created_at timestamptz not null default now()
);

alter table public.feedback
  add column if not exists screen text,
  add column if not exists app_version text,
  add column if not exists created_at timestamptz not null default now(),
  add column if not exists kind text,
  add column if not exists reply_email text;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.feedback'::regclass and conname = 'feedback_kind_check'
  ) then
    alter table public.feedback
      add constraint feedback_kind_check
      check (kind is null or kind in ('problem', 'question', 'idea'));
  end if;
end $$;

alter table public.feedback enable row level security;

drop policy if exists feedback_insert_own on public.feedback;
create policy feedback_insert_own
  on public.feedback
  for insert
  to authenticated
  with check (user_id = auth.uid());

commit;

-- Rollback (keeps the messages):
-- drop policy if exists feedback_insert_own on public.feedback;
-- alter table public.feedback drop constraint if exists feedback_kind_check;
-- alter table public.feedback drop column if exists kind, drop column if exists reply_email;
