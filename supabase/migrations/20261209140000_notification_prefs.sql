-- Slice 17a: notification toggles for Settings > Notifications. New table only.
-- No row means everything is on.
create table public.notification_prefs (
  user_id uuid primary key references auth.users (id) on delete cascade,
  reflection_on boolean not null default true,
  people_messages_on boolean not null default true,
  people_activity_on boolean not null default true,
  nudges_on boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.notification_prefs enable row level security;

create policy notification_prefs_select_own on public.notification_prefs
  for select to authenticated using (user_id = auth.uid());
create policy notification_prefs_insert_own on public.notification_prefs
  for insert to authenticated with check (user_id = auth.uid());
create policy notification_prefs_update_own on public.notification_prefs
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select, insert, update on public.notification_prefs to authenticated;
