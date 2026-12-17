-- Slice 15a1: Maya goal-creation crisis log. Run in the Supabase SQL editor. Safe to re-run.
--
-- Data it changes when this file runs: adds one new, empty table. Nothing is deleted or overwritten.
--
-- maya_crisis_flags: one row each time the maya-goal Edge Function raises the crisis flag.
-- It holds who, when and what raised it (the model or the moderation check). It never holds
-- any chat text. App users cannot read or write it; only the Edge Function (service role) inserts.
-- Rows go when the account is deleted (on delete cascade).

begin;

create table if not exists public.maya_crisis_flags (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  source text not null,
  created_at timestamptz not null default now(),
  constraint maya_crisis_flags_source check (source in ('model', 'moderation'))
);

create index if not exists maya_crisis_flags_created_idx
  on public.maya_crisis_flags (created_at desc);

alter table public.maya_crisis_flags enable row level security;

revoke all on public.maya_crisis_flags from public, anon, authenticated;

commit;

-- Rollback:
--   drop table if exists public.maya_crisis_flags;
