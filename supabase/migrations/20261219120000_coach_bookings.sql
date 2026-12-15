-- Coach booking, step 1 (docs/coach-booking.md). New table only; nothing existing changes.
-- One row per Level up booking. The row id is what Cal.com receives as the hidden booking
-- question trackit_ref. Users may only read their own rows. Pending rows will be created later
-- by a function (refuses under_18, one active booking per user); only the cal-webhook Edge
-- Function (service role) changes status, times and links.
--
-- goal_snapshot: { name, why, progress, steps: string[] }, taken at booking. Null for
-- "Not sure yet", which sends only the note.

create table public.coach_bookings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  coach_slug text not null,
  goal_id uuid references public.goals (id) on delete set null,
  goal_snapshot jsonb,
  note text,
  status text not null default 'pending'
    check (status in ('pending', 'booked', 'cancelled', 'past')),
  cal_booking_uid text unique,
  starts_at timestamptz,
  ends_at timestamptz,
  video_url text,
  reschedule_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- The unique constraint on cal_booking_uid already gives it an index.
create index coach_bookings_user_id_idx on public.coach_bookings (user_id);

alter table public.coach_bookings enable row level security;

create policy coach_bookings_select_own on public.coach_bookings
  for select to authenticated using (user_id = auth.uid());

grant select on public.coach_bookings to authenticated;
