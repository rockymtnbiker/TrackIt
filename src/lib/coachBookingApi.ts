import { summaryFor } from '../screens/goal/goalSummary';
import type { Goal, GoalEntry } from '../types/goal';
import { isSkipped } from './goalStatus';
import { buildChildrenMap } from './goalTree';
import type { WeekStart } from './settingsApi';
import { supabase } from './supabase';

/**
 * Coach booking (docs/coach-booking.md). The snapshot is what the achievement coach sees of the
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

/**
 * Saves the pending booking (create_pending_coach_booking) and returns its id, which Cal.com
 * gets as trackit_ref. goalId null is "Not sure yet": only the note is sent.
 */
export async function createPendingCoachBooking(
  goalId: string | null,
  snapshot: GoalSnapshot | null,
  note: string,
): Promise<string> {
  const trimmed = note.trim();
  const { data, error } = await supabase.rpc('create_pending_coach_booking', {
    goal_id: goalId,
    goal_snapshot: goalId ? snapshot : null,
    note: trimmed ? trimmed : null,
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

export type CoachBooking = {
  id: string;
  status: CoachBookingStatus;
  startsAt: string | null;
  videoUrl: string | null;
};

/** One of my coach_bookings rows (RLS: my own only). Null when it isn't there. */
export async function getCoachBooking(id: string): Promise<CoachBooking | null> {
  const { data, error } = await supabase
    .from('coach_bookings')
    .select('id, status, starts_at, video_url')
    .eq('id', id)
    .maybeSingle();
  if (error) {
    throw error;
  }
  if (!data) {
    return null;
  }
  const row = data as { id: string; status: CoachBookingStatus; starts_at: string | null; video_url: string | null };
  return { id: row.id, status: row.status, startsAt: row.starts_at, videoUrl: row.video_url };
}

const MESSAGES: Record<string, string> = {
  already_booked: 'You already have a call booked.',
  not_adult: 'Calls with an achievement coach are for adults.',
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
