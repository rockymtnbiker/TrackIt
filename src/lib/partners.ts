import type { Connection } from '../types/community';
import type { Goal, GoalEntry } from '../types/goal';
import { effectivePct, weekTargetFor } from './goalTree';
import { fallbackLetters } from './identity';
import { parseLocalDate } from './localDate';
import { getGoalReflection } from './reflect/goalReflect';
import type { WeekStart } from './settingsApi';
import { startOfWeek } from './week';
import { addDays, formatFullDate } from '../utils/date';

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
    : `Invite sent ${formatFullDate(date)}`;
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
      day = ` ${formatFullDate(date)}`;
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

export type PartnerWeekHero = {
  /** The average of each counted goal's week percent, each capped at 100. */
  pct: number;
  onTrack: number;
  counted: number;
};

/**
 * Slice 14g: the Partner screen's hero card. Counts only shared goals with a weekly target (one
 * or more repeating steps this week); one-time and percent-only goals are left out. A goal is on
 * track when each of its repeating steps has done at least what was planned up to today (the
 * group pace rule; with no planned days, the days of the week so far). Null when no shared goal
 * has a weekly target. Uses the same week start as the rows.
 */
export function partnerWeekHero(input: {
  goals: Goal[];
  entries: GoalEntry[];
  today: string;
  weekStartsOn: WeekStart;
}): PartnerWeekHero | null {
  const { goals, entries, today, weekStartsOn } = input;
  const weekStart = startOfWeek(today, weekStartsOn);
  const byId = new Map(goals.map((goal) => [goal.id, goal]));
  let pctSum = 0;
  let counted = 0;
  let onTrack = 0;
  for (const goal of goals) {
    if (goal.parentId != null) {
      continue;
    }
    const week = getGoalReflection({ goal, goals, entries, weekStart: today, today, weekStartsOn });
    const repeating = week.planned.filter((item) => item.kind === 'repeating');
    if (repeating.length === 0) {
      continue;
    }
    counted += 1;
    const fractions = repeating.map((item) => Math.max(0, Math.min(1, item.fraction)));
    pctSum += (fractions.reduce((sum, value) => sum + value, 0) / fractions.length) * 100;
    const paced = repeating.every((item) => {
      if (item.met) {
        return true;
      }
      const node = byId.get(item.id);
      const target = node ? weekTargetFor(node, weekStart, weekStartsOn).target : null;
      if (!node || target == null || target <= 0) {
        return item.fraction >= 1;
      }
      const planned = new Set(node.plannedDays ?? []);
      let started = 0;
      for (let offset = 0; offset < 7; offset += 1) {
        const date = addDays(weekStart, offset);
        if (date <= today && (planned.size === 0 || planned.has(parseLocalDate(date).getDay()))) {
          started += 1;
        }
      }
      const expected = Math.floor((started * target) / (planned.size === 0 ? 7 : planned.size));
      return item.fraction * target + 1e-9 >= expected;
    });
    if (paced) {
      onTrack += 1;
    }
  }
  if (counted === 0) {
    return null;
  }
  return { pct: Math.round(pctSum / counted), onTrack, counted };
}
