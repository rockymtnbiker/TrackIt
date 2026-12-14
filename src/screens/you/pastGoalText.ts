import { CLOSE_REASONS } from '../goal/StatusSheets';
import { formatAmount } from '../../lib/goalShape';
import { isFinished } from '../../lib/goalStatus';
import { goalStartDate, isRepeating, isTracked, rollupTotal } from '../../lib/goalTree';
import { parseLocalDate, toLocalDateString } from '../../lib/localDate';
import type { PastGroupEntry } from '../../lib/groupsApi';
import type { WeekStart } from '../../lib/settingsApi';
import type { Goal, GoalEntry } from '../../types/goal';
import { periodsOnTarget } from '../goal/goalSummary';

/** The day a past goal ended: actual_end_date, else the local day of closed_at. */
export function endDay(goal: Goal): string | null {
  const end = goal.actualEndDate?.slice(0, 10);
  if (end) {
    return end;
  }
  if (goal.closedAt) {
    const closed = new Date(goal.closedAt);
    return Number.isNaN(closed.getTime()) ? null : toLocalDateString(closed);
  }
  return null;
}

/** Every Achieved or Closed top-level goal, newest first. */
export function pastGoals(nodes: Goal[]): Goal[] {
  return nodes
    .filter((goal) => goal.parentId == null && isFinished(goal))
    .sort((a, b) => (endDay(b) ?? '').localeCompare(endDay(a) ?? ''));
}

/** "Nov 2026" for the list. */
export function monthYear(day: string | null): string {
  if (!day) {
    return '';
  }
  return parseLocalDate(day).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
}

/** "Oct 31", with the year when it is not this year. */
function shortDate(day: string, today: string): string {
  const sameYear = day.slice(0, 4) === today.slice(0, 4);
  return parseLocalDate(day).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}

function span(goal: Goal, end: string): string {
  const start = goalStartDate(goal) || end;
  const days =
    Math.max(
      0,
      Math.round((parseLocalDate(end).getTime() - parseLocalDate(start).getTime()) / 86_400_000),
    ) + 1;
  if (days < 14) {
    return `${days} ${days === 1 ? 'day' : 'days'}`;
  }
  return `${Math.round(days / 7)} weeks`;
}

/** "Closed Oct 31 · lasted 4 weeks" or "Finished Nov 12 · took 14 weeks". */
export function endedLine(goal: Goal, today: string): string {
  const end = endDay(goal) ?? today;
  return goal.status === 'closed'
    ? `Closed ${shortDate(end, today)} · lasted ${span(goal, end)}`
    : `Finished ${shortDate(end, today)} · took ${span(goal, end)}`;
}

/**
 * The line under a closed group copy's title (slice 14d): "Closed by <group> · <date>", or
 * "Closed · <date>" once the group's name can't be read (the member left the group).
 */
export function groupClosedLine(goal: Goal, today: string, groupName: string | null): string {
  const day = shortDate(endDay(goal) ?? today, today);
  return groupName ? `Closed by ${groupName} · ${day}` : `Closed · ${day}`;
}

/** An Achieved copy of a group goal (slice 14f): it keeps the group tag in Past goals. */
export function isAchievedGroupCopy(goal: Goal): boolean {
  return goal.status === 'achieved' && goal.groupGoalId != null && goal.groupLink !== 'connected';
}

/** A Closed copy of a group goal the admin closed: reopening makes it the member's own goal. */
export function isClosedGroupCopy(goal: Goal): boolean {
  return goal.status === 'closed' && goal.groupGoalId != null && goal.groupLink !== 'connected';
}

export function reasonText(goal: Goal): string {
  return CLOSE_REASONS.find((row) => row.reason === goal.closeReason)?.label ?? '—';
}

function withUnit(value: number, unit: string | null): string {
  if (unit === '$') {
    return `$${formatAmount(value)}`;
  }
  return unit ? `${formatAmount(value)} ${unit}` : formatAmount(value);
}

/** The Progress row on an Achieved goal: 100%, "50 of 50 km", or "10 of 14 weeks on target". */
export function achievedProgress(
  goal: Goal,
  nodes: Goal[],
  entries: GoalEntry[],
  today: string,
  weekStartsOn: WeekStart,
): string {
  if (isRepeating(goal)) {
    const end = endDay(goal) ?? today;
    const periods = periodsOnTarget(goal, entries, end < today ? end : today, weekStartsOn);
    const word = goal.repeatPeriod === 'month' ? 'months' : 'weeks';
    return `${periods.met} of ${periods.total} ${word} on target`;
  }
  if (isTracked(goal)) {
    const total = rollupTotal(goal, nodes, entries) ?? 0;
    return goal.targetAmount != null
      ? `${formatAmount(total)} of ${withUnit(goal.targetAmount, goal.unit)}`
      : withUnit(total, goal.unit);
  }
  return '100%';
}

/** Slice C: a group goal entry shows Achieved when a one-time goal was finished while it counted. */
export function isAchievedGroupEntry(entry: PastGroupEntry): boolean {
  return entry.doneOn != null;
}

/** Slice C: the line under a group goal entry's title, by how the tie ended. */
export function groupEntryLine(entry: PastGroupEntry, today: string): string {
  const day = shortDate(entry.lastTo ?? today, today);
  const group = entry.groupName?.trim() || null;
  switch (entry.ended) {
    case 'achieved':
      return `Your goal was achieved · ${day}`;
    case 'closed':
      return `Your goal was closed · ${day}`;
    case 'deleted':
      return `Your goal was deleted · ${day}`;
    case 'group_closed':
      return group ? `Closed by ${group} · ${day}` : `Closed · ${day}`;
    case 'group_deleted':
      return `${group ?? 'The group'} was deleted · ${day}`;
    case 'left':
      return `Left ${group ?? 'the group'} · ${day}`;
    case 'removed':
      return `Removed from ${group ?? 'the group'} · ${day}`;
    default:
      return `Disconnected ${day}`;
  }
}

/** Slice C: "Nov 30 – Dec 14" for a group goal entry. */
export function groupEntryDates(entry: PastGroupEntry, today: string): string {
  const from = entry.firstFrom;
  const to = entry.lastTo;
  if (!from && !to) {
    return '—';
  }
  if (!from || !to || from === to) {
    return shortDate((from ?? to) as string, today);
  }
  return `${shortDate(from, today)} – ${shortDate(to, today)}`;
}

/** Slice C: what the member counted toward the group goal: "9 times", "12 km", or Done. */
export function groupEntryCounted(entry: PastGroupEntry): string {
  if (entry.once) {
    return entry.doneOn ? 'Done' : 'Not done';
  }
  if (entry.unit) {
    return withUnit(entry.amount, entry.unit);
  }
  return `${entry.runs} ${entry.runs === 1 ? 'time' : 'times'}`;
}
