import { callMinutes } from '../constants/coach';
import { summaryFor } from '../screens/goal/goalSummary';
import type { Goal, GoalEntry } from '../types/goal';
import { isSkipped } from './goalStatus';
import { buildChildrenMap } from './goalTree';
import type { WeekStart } from './settingsApi';
import { supabase } from './supabase';

/**
 * Coach booking (docs/coach-booking.md). The snapshot is what the Achievement Coach sees of the
 * one goal picked on 23b, taken now and sent once. Never log it or the note.
 */

export const COACH_NOTE_MAX = 500;
const WHY_MAX = 1000;
const STEPS_MAX = 30;
/** Each level of sub-step is indented by this in its text. */
const STEP_INDENT = '  ';

export type GoalSnapshot = {
  name: string;
  why: string | null;
  /** The goal screen Summary's ring and first tile, e.g. "3/4 this week · Weeks on target 5 of 8". */
  progress: string;
  /** Step titles in order; sub-steps follow their parent, indented. At most 30, none skipped. */
  steps: string[];
};

/** Progress worded from the Summary tab: the big ring's figure, then its first tile. */
function progressText(
  goal: Goal,
  nodes: Goal[],
  entries: GoalEntry[],
  today: string,
  weekStartsOn: WeekStart,
): string {
  const summary = summaryFor(goal, nodes, entries, today, weekStartsOn);
  const ring = `${summary.ring.value} ${summary.ring.caption}`.trim();
  const tile = summary.tiles[0];
  return tile ? `${ring} · ${tile.label} ${tile.value}` : ring;
}

function stepLines(goal: Goal, nodes: Goal[]): string[] {
  const children = buildChildrenMap(nodes);
  const lines: string[] = [];
  const walk = (parentId: string, depth: number) => {
    const kids = [...(children.get(parentId) ?? [])].sort((a, b) => a.sortOrder - b.sortOrder);
    for (const step of kids) {
      if (lines.length >= STEPS_MAX) {
        return;
      }
      if (isSkipped(step)) {
        continue;
      }
      const title = step.title.trim();
      if (title) {
        lines.push(`${STEP_INDENT.repeat(depth)}${title}`);
      }
      walk(step.id, depth + 1);
    }
  };
  walk(goal.id, 0);
  return lines;
}

export function buildGoalSnapshot(
  goal: Goal,
  nodes: Goal[],
  entries: GoalEntry[],
  today: string,
  weekStartsOn: WeekStart,
): GoalSnapshot {
  const why = goal.why?.trim() ?? '';
  return {
    name: goal.title.trim(),
    why: why ? why.slice(0, WHY_MAX) : null,
    progress: progressText(goal, nodes, entries, today, weekStartsOn),
    steps: stepLines(goal, nodes),
  };
}

/** Every id in the goal's tree (the goal and all its steps), for loading entries. */
export function subtreeIds(rootId: string, nodes: Goal[]): string[] {
  const children = buildChildrenMap(nodes);
  const ids: string[] = [];
  const stack = [rootId];
  while (stack.length > 0) {
    const id = stack.pop();
    if (id == null || ids.includes(id)) {
      continue;
    }
    ids.push(id);
    for (const child of children.get(id) ?? []) {
      stack.push(child.id);
    }
  }
  return ids;
}

/** first: the Level up call. follow_up: a next call with the same coach, after a first call. */
export type CoachCallKind = 'first' | 'follow_up';

/**
 * Saves the pending booking (create_pending_coach_booking) and returns its id, which Cal.com
 * gets as trackit_ref. goalId null is "Not sure yet": only the note is sent. The server picks
 * the coach: the launch coach for a first call, the last call's coach for a follow-up.
 */
export async function createPendingCoachBooking(
  goalId: string | null,
  snapshot: GoalSnapshot | null,
  note: string,
  kind: CoachCallKind,
): Promise<string> {
  const trimmed = note.trim();
  const { data, error } = await supabase.rpc('create_pending_coach_booking', {
    goal_id: goalId,
    goal_snapshot: goalId ? snapshot : null,
    note: trimmed ? trimmed : null,
    kind,
  });
  if (error) {
    throw error;
  }
  if (typeof data !== 'string') {
    throw new Error('server_error');
  }
  return data;
}

export type CoachBookingStatus = 'pending' | 'booked' | 'cancelled' | 'past';

/** What screens 24 and 24a show. The snapshot's goal name only; never the rest of it. */
export type CoachBooking = {
  id: string;
  status: CoachBookingStatus;
  kind: CoachCallKind;
  coachSlug: string;
  /** The goal picked for this call, or null for "Not sure yet" (may since be deleted). */
  goalId: string | null;
  startsAt: string | null;
  endsAt: string | null;
  videoUrl: string | null;
  rescheduleUrl: string | null;
  /** The snapshot's goal name, or null for "Not sure yet". */
  goalName: string | null;
};

type BookingRow = {
  id: string;
  status: CoachBookingStatus;
  kind: CoachCallKind | null;
  coach_slug: string;
  goal_id: string | null;
  starts_at: string | null;
  ends_at: string | null;
  video_url: string | null;
  reschedule_url: string | null;
  goal_name: string | null;
};

// goal_name reads only the name out of the snapshot (PostgREST JSON path).
const BOOKING_COLUMNS =
  'id, status, kind, coach_slug, goal_id, starts_at, ends_at, video_url, reschedule_url, goal_name:goal_snapshot->>name';

function fromRow(row: BookingRow): CoachBooking {
  const name = row.goal_name?.trim();
  return {
    id: row.id,
    status: row.status,
    kind: row.kind === 'follow_up' ? 'follow_up' : 'first',
    coachSlug: row.coach_slug,
    goalId: row.goal_id,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    videoUrl: row.video_url,
    rescheduleUrl: row.reschedule_url,
    goalName: name ? name : null,
  };
}

/**
 * The call's end: ends_at, else the start plus the call length (20 minutes for Level up, 30 for
 * a Coaching call). Null without a start.
 */
export function callEndsAt(booking: CoachBooking): Date | null {
  if (booking.endsAt) {
    return new Date(booking.endsAt);
  }
  if (booking.startsAt) {
    return new Date(new Date(booking.startsAt).getTime() + callMinutes(booking.kind) * 60 * 1000);
  }
  return null;
}

/** Booked and not ended yet. */
export function isActiveBooking(booking: CoachBooking, now: Date = new Date()): boolean {
  if (booking.status !== 'booked') {
    return false;
  }
  const end = callEndsAt(booking);
  return end === null || end.getTime() > now.getTime();
}

/** One of my coach_bookings rows (RLS: my own only). Null when it isn't there. */
export async function getCoachBooking(id: string): Promise<CoachBooking | null> {
  const { data, error } = await supabase
    .from('coach_bookings')
    .select(BOOKING_COLUMNS)
    .eq('id', id)
    .maybeSingle();
  if (error) {
    throw error;
  }
  return data ? fromRow(data as unknown as BookingRow) : null;
}

/** My booked call that hasn't ended, soonest first, or null. */
export async function getMyActiveCoachBooking(): Promise<CoachBooking | null> {
  const { data, error } = await supabase
    .from('coach_bookings')
    .select(BOOKING_COLUMNS)
    .eq('status', 'booked')
    .order('starts_at', { ascending: true })
    .limit(10);
  if (error) {
    throw error;
  }
  const rows = ((data as unknown as BookingRow[] | null) ?? []).map(fromRow);
  return rows.find((booking) => isActiveBooking(booking)) ?? null;
}

/** What the coach slot on People shows, from my booked calls (cancelled ones don't count). */
export type CoachHistory =
  /** No booked call ever: the Level up card. */
  | { kind: 'none' }
  /** A booked call that hasn't ended: the booked card. */
  | { kind: 'upcoming'; booking: CoachBooking }
  /** Calls that have all ended: the "your Achievement Coach" card, from the latest one. */
  | { kind: 'past'; last: CoachBooking };

/** My booked calls, read for the coach slot. */
export async function getMyCoachHistory(now: Date = new Date()): Promise<CoachHistory> {
  const { data, error } = await supabase
    .from('coach_bookings')
    .select(BOOKING_COLUMNS)
    .eq('status', 'booked')
    .order('starts_at', { ascending: false })
    .limit(50);
  if (error) {
    throw error;
  }
  const rows = ((data as unknown as BookingRow[] | null) ?? []).map(fromRow);
  const upcoming = rows
    .filter((booking) => isActiveBooking(booking, now))
    .sort((a, b) => (a.startsAt ?? '').localeCompare(b.startsAt ?? ''))[0];
  if (upcoming) {
    return { kind: 'upcoming', booking: upcoming };
  }
  // Newest first, so the first ended call is the last one he had.
  const last = rows.find((booking) => {
    const end = callEndsAt(booking);
    return end !== null && end.getTime() <= now.getTime();
  });
  return last ? { kind: 'past', last } : { kind: 'none' };
}

/** "Tue, Dec 16" in the phone's own time zone. */
export function formatCallDay(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

/** "Wed, Dec 16 · 7:00 PM MST" in the phone's own time zone. */
export function formatCallTime(iso: string): string {
  const date = new Date(iso);
  const day = date.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const time = date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  let zone = '';
  try {
    zone =
      new Intl.DateTimeFormat('en-US', { timeZoneName: 'short' })
        .formatToParts(date)
        .find((part) => part.type === 'timeZoneName')?.value ?? '';
  } catch {
    zone = '';
  }
  return zone ? `${day} · ${time} ${zone}` : `${day} · ${time}`;
}

/**
 * True when this coach's week is full (screen 23c). The server counts this week's booked calls
 * against the weekly limit. Throws on failure; the caller lets him continue (Cal.com enforces the
 * real limit).
 */
export async function isCoachWeekFull(coachSlug: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('coach_week_full', { coach_slug: coachSlug });
  if (error) {
    throw error;
  }
  return data === true;
}

const MESSAGES: Record<string, string> = {
  already_booked: 'You already have a call booked.',
  already_had_first_call: 'You have had your Level up call. Book your next call from People.',
  no_first_call: 'Your next call opens after your Level up call.',
  not_adult: 'Calls with an Achievement Coach are for adults.',
  not_signed_in: 'Please sign in again, then try once more.',
  goal_not_found: 'That goal is no longer available. Pick another one.',
  note_too_long: `Keep the note to ${COACH_NOTE_MAX} characters.`,
  snapshot_too_large: 'That goal has too much to send. Pick another one or Not sure yet.',
};

/** One calm line for a refusal or a failure. Never includes the note or the snapshot. */
export function coachBookingErrorMessage(error: unknown): string {
  const message =
    error && typeof error === 'object' && 'message' in error && typeof error.message === 'string'
      ? error.message
      : '';
  const code = Object.keys(MESSAGES).find((key) => message.includes(key));
  return code ? MESSAGES[code] : 'Something went wrong. Please try again.';
}
