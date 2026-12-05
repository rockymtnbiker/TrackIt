import type { Connection } from '../types/community';
import type { Goal, GoalEntry } from '../types/goal';
import { effectivePct } from './goalTree';
import { fallbackLetters } from './identity';
import { parseLocalDate } from './localDate';
import { getGoalReflection } from './reflect/goalReflect';
import type { WeekStart } from './settingsApi';

/**
 * Words for the People and Partner screens (boards 5, 19). Pure, so the check script can print
 * them.
 */

const MONTHS_LONG = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const MONTHS_SHORT = MONTHS_LONG.map((month) => month.slice(0, 3));

/** A timestamp or YYYY-MM-DD as a local date, or null. */
function asDate(value: string | null | undefined): Date | null {
  if (!value) {
    return null;
  }
  const date = /^\d{4}-\d{2}-\d{2}$/.test(value) ? parseLocalDate(value) : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function partnerName(connection: Pick<Connection, 'displayName' | 'email'>): string {
  return connection.displayName?.trim() || connection.email?.trim() || 'Partner';
}

/** His icon letters when the app can read them, else the first letter of his name. */
export function avatarLetters(letters: string | null | undefined, name: string): string {
  return letters?.trim() || fallbackLetters(name) || '?';
}

/** "Partners since October"; the year shows when it isn't this year ("October 2025"). */
export function partnersSince(
  connection: Pick<Connection, 'acceptedAt' | 'createdAt'>,
  today: Date,
): string | null {
  const date = asDate(connection.acceptedAt) ?? asDate(connection.createdAt);
  if (!date) {
    return null;
  }
  const month = MONTHS_LONG[date.getMonth()];
  return date.getFullYear() === today.getFullYear()
    ? `Partners since ${month}`
    : `Partners since ${month} ${date.getFullYear()}`;
}

/** What I share with this partner: "Sharing 1 goal", "Sharing 2 goals", "Not sharing yet". */
export function sharingLabel(count: number): string {
  if (count <= 0) {
    return 'Not sharing yet';
  }
  return `Sharing ${count} ${count === 1 ? 'goal' : 'goals'}`;
}

/** "Invite sent Nov 24" (the year shows when it isn't this year). */
export function inviteSentLabel(createdAt: string | null, today: Date): string {
  const date = asDate(createdAt);
  if (!date) {
    return 'Invite sent';
  }
  const day = `${MONTHS_SHORT[date.getMonth()]} ${date.getDate()}`;
  return date.getFullYear() === today.getFullYear()
    ? `Invite sent ${day}`
    : `Invite sent ${day}, ${date.getFullYear()}`;
}

/**
 * A Blocked people row's sub-line: "Partner · blocked Nov 30" for a partner, "Blocked Nov 30" for
 * anyone else (a group member). The year shows when it isn't this year.
 */
export function blockedSubLine(isPartner: boolean, blockedAt: string | null, today: Date): string {
  const date = asDate(blockedAt);
  let day = '';
  if (date) {
    day = ` ${MONTHS_SHORT[date.getMonth()]} ${date.getDate()}`;
    if (date.getFullYear() !== today.getFullYear()) {
      day += `, ${date.getFullYear()}`;
    }
  }
  return isPartner ? `Partner · blocked${day}` : `Blocked${day}`;
}

/** "6 members · 3 new messages" for a group row. */
export function groupSubLine(memberCount: number, unreadCount: number): string {
  const members = `${memberCount} ${memberCount === 1 ? 'member' : 'members'}`;
  if (unreadCount <= 0) {
    return members;
  }
  return `${members} · ${unreadCount} new ${unreadCount === 1 ? 'message' : 'messages'}`;
}

export type PartnerGoalResult = { text: string; met: boolean };

/**
 * A partner's shared goal on the Partner screen: this week's result ("2 of 5", green when the
 * weekly target is met); with several steps in play, steps done ("1 of 3"); with no week result,
 * the goal's percent ("40%", muted).
 */
export function partnerWeekResult(input: {
  goal: Goal;
  goals: Goal[];
  entries: GoalEntry[];
  today: string;
  weekStartsOn: WeekStart;
}): PartnerGoalResult {
  const { goal, goals, entries, today, weekStartsOn } = input;
  const week = getGoalReflection({ goal, goals, entries, weekStart: today, today, weekStartsOn });
  const steps = week.planned.filter((item) => item.kind === 'repeating' || item.kind === 'oneTime');
  const repeating = steps.filter((item) => item.kind === 'repeating');
  if (steps.length === 1 && repeating.length === 1) {
    return { text: repeating[0].result, met: repeating[0].met };
  }
  if (steps.length >= 2) {
    const done = steps.filter(
      (item) =>
        (item.kind === 'repeating' && item.met) || (item.kind === 'oneTime' && item.state === 'done'),
    ).length;
    return { text: `${done} of ${steps.length}`, met: done === steps.length };
  }
  const pct = Math.round(effectivePct(goal, { nodes: goals, entries }) ?? 0);
  return { text: `${pct}%`, met: false };
}
