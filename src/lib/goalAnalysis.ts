import type { Goal, GoalEntry } from '../types/goal';
import { parseLocalDate, toLocalDateString } from './localDate';
import { addDays, formatShortDate } from '../utils/date';
import type { WeekStart } from './settingsApi';
import {
  behindStatus,
  doneStatus,
  onTrackStatus,
  pastDueStatus,
  weekCompleteStatus,
  type StatusCopy,
} from './statusMessages';
import { endOfWeek, startOfWeek } from './week';
import { calculateStreak, longestStreak, metWeekStreak } from '../utils/streak';
import { entriesOnOrBefore, periodTotalAsOf } from './asOfDate';
import {
  buildChildrenMap,
  completionDates,
  goalStartDate,
  isDaily,
  isLeaf,
  isRepeating,
  isTracked,
  periodTotal,
  targetFor,
  weekTargetFor,
} from './goalTree';
import { isFinished } from './goalStatus';

export type AnalysisTone = 'good' | 'encourage' | 'warn' | 'neutral';

export type GoalAnalysis = {
  headline: string;
  detail: string;
  tone: AnalysisTone;
};

export type GoalStreaks = {
  current: number;
  best: number;
  unit: 'day' | 'week';
};

const WEEK_WINDOW = 6;

function daysBetween(start: string, end: string): number {
  const ms =
    parseLocalDate(end.slice(0, 10)).getTime() -
    parseLocalDate(start.slice(0, 10)).getTime();
  return Math.round(ms / 86_400_000);
}

function formatQty(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

function dayWord(count: number): string {
  return count === 1 ? 'day' : 'days';
}

function withStatus(status: StatusCopy, detail: string): GoalAnalysis {
  return {
    headline: status.message,
    detail,
    tone: status.tone === 'positive' ? 'good' : 'encourage',
  };
}

function hasLogThisWeek(
  node: Goal,
  entries: GoalEntry[],
  today: string,
  weekStartsOn: WeekStart,
): boolean {
  const weekStart = startOfWeek(today, weekStartsOn);
  const weekEnd = endOfWeek(weekStart, weekStartsOn);
  return entriesOnOrBefore(entries, today).some((entry) => {
    const date = entry.entryDate.slice(0, 10);
    return entry.goalId === node.id && date >= weekStart && date <= weekEnd;
  });
}

function dateKey(date: Date): string {
  return toLocalDateString(date);
}

function hasChildren(node: Goal, nodes: Goal[]): boolean {
  return (buildChildrenMap(nodes).get(node.id)?.length ?? 0) > 0;
}

function recentWeekStarts(node: Goal, today: string, weekStartsOn: WeekStart): string[] {
  const current = startOfWeek(today, weekStartsOn);
  const startWeek = startOfWeek(goalStartDate(node), weekStartsOn);
  const firstCandidate = addDays(current, -7 * (WEEK_WINDOW - 1));
  const first = firstCandidate < startWeek ? startWeek : firstCandidate;
  const weeks: string[] = [];
  for (let week = first; week <= current; week = addDays(week, 7)) {
    weeks.push(week);
  }
  return weeks;
}

/** Mean of weekly completion over the last six weeks, as a whole percent. */
function sixWeekAverage(
  node: Goal,
  entries: GoalEntry[],
  today: string,
  weekStartsOn: WeekStart,
): number | null {
  const visible = entriesOnOrBefore(entries, today);
  let sum = 0;
  let count = 0;
  for (const week of recentWeekStarts(node, today, weekStartsOn)) {
    const { target } = weekTargetFor(node, week, weekStartsOn);
    if (target == null || target <= 0) {
      continue;
    }
    sum += periodTotal(node, visible, week, weekStartsOn) / target;
    count += 1;
  }
  if (count === 0) {
    return null;
  }
  return Math.round((sum / count) * 100);
}

function progressDetail(
  node: Goal,
  total: number,
  target: number | null,
  average: number | null,
): string {
  const averageText = average == null ? null : `6-week average ${average}%`;
  const amount = isTracked(node)
    ? `${formatQty(total)} / ${target == null ? '—' : formatQty(target)} ${node.unit ?? ''}`.trim()
    : isDaily(node)
      ? `${formatQty(total)} of ${target == null ? '—' : formatQty(target)} days`
      : `${formatQty(total)} of ${target == null ? '—' : formatQty(target)}`;
  return averageText ? `${amount} · ${averageText}` : amount;
}

function weeklyAnalysis(
  node: Goal,
  entries: GoalEntry[],
  today: string,
  weekStartsOn: WeekStart,
): GoalAnalysis | null {
  const weekStart = startOfWeek(today, weekStartsOn);
  const effective = targetFor(node, weekStart, endOfWeek(weekStart, weekStartsOn));
  const view: Goal = {
    ...node,
    targetAmount: effective.targetAmount,
    repeatPeriod: effective.repeatPeriod,
    plannedDays: effective.plannedDays,
    timesPerDay: effective.timesPerDay,
  };
  const { target, availableDays } = weekTargetFor(node, weekStart, weekStartsOn);
  if (target == null || target <= 0) {
    return null;
  }

  const total = periodTotalAsOf(node, entries, today, weekStartsOn);
  const stats = progressDetail(
    view,
    total,
    target,
    sixWeekAverage(node, entries, today, weekStartsOn),
  );
  if (total >= target) {
    return withStatus(weekCompleteStatus(), stats);
  }

  const span = availableDays.length;
  const elapsed = availableDays.filter((day) => dateKey(day) <= today).length;
  const expected = span > 0 ? (target * elapsed) / span : 0;
  if (total >= expected) {
    return withStatus(onTrackStatus(), stats);
  }

  const remaining = target - total;
  const daysLeft = availableDays.filter((day) => dateKey(day) >= today).length;
  const cantFinish = isDaily(view) && !isTracked(node) && remaining > daysLeft;
  const started = hasLogThisWeek(node, entries, today, weekStartsOn);
  return withStatus(behindStatus(started, !cantFinish), stats);
}

function oneTimeAnalysis(node: Goal, today: string): GoalAnalysis {
  if (node.status === 'achieved') {
    return withStatus(doneStatus(), '');
  }

  const deadline = node.targetEndDate?.slice(0, 10) || null;
  if (deadline && deadline < today) {
    return withStatus(pastDueStatus(), '');
  }
  if (deadline) {
    const left = daysBetween(today, deadline);
    return {
      headline: `Due ${formatShortDate(deadline)} · ${left} ${dayWord(left)} left`,
      detail: '',
      tone: 'neutral',
    };
  }

  return { headline: 'No due date', detail: '', tone: 'neutral' };
}

/**
 * Read-only analysis for one goal as of today.
 * Parents with steps return null; bigDealSummary covers that case.
 * Monthly repeats return null; their week headlines would be the wrong period.
 */
export function goalAnalysis(
  node: Goal,
  nodes: Goal[],
  entries: GoalEntry[],
  today: string,
  weekStartsOn: WeekStart,
): GoalAnalysis | null {
  if (hasChildren(node, nodes)) {
    return null;
  }

  const day = today.slice(0, 10);
  if (isRepeating(node)) {
    if (node.repeatPeriod === 'month') {
      return null;
    }
    return weeklyAnalysis(node, entries, day, weekStartsOn);
  }

  return oneTimeAnalysis(node, day);
}

function weekWasMet(
  node: Goal,
  entries: GoalEntry[],
  weekOf: string,
  today: string,
  weekStartsOn: WeekStart,
): boolean {
  const { target } = weekTargetFor(node, weekOf, weekStartsOn);
  if (target == null || target <= 0) {
    return false;
  }
  return (
    periodTotal(node, entriesOnOrBefore(entries, today), weekOf, weekStartsOn) >= target
  );
}

/** Current and best streak for a repeating step. Null when it does not repeat. */
export function goalStreaks(
  node: Goal,
  entries: GoalEntry[],
  today: string,
  weekStartsOn: WeekStart,
): GoalStreaks | null {
  if (!isRepeating(node)) {
    return null;
  }

  const day = today.slice(0, 10);
  const start = goalStartDate(node);
  const weekStart = startOfWeek(day, weekStartsOn);
  const effective = targetFor(node, weekStart, endOfWeek(weekStart, weekStartsOn));
  const dailyNow = isDaily({
    ...node,
    targetAmount: effective.targetAmount,
    repeatPeriod: effective.repeatPeriod,
    plannedDays: effective.plannedDays,
  });
  if (dailyNow) {
    const dates = completionDates(node, entriesOnOrBefore(entries, day));
    return {
      current: calculateStreak(dates, day, start),
      best: longestStreak(dates, start),
      unit: 'day',
    };
  }

  const startWeek = startOfWeek(start, weekStartsOn);
  const currentWeek = startOfWeek(day, weekStartsOn);
  const met: boolean[] = [];
  for (let week = startWeek; week <= currentWeek; week = addDays(week, 7)) {
    met.push(weekWasMet(node, entries, week, day, weekStartsOn));
  }
  const streak = metWeekStreak(met);
  return { current: streak.current, best: streak.best, unit: 'week' };
}

export type BigDealSummary = {
  headline: string;
  detail: string;
  tone: AnalysisTone;
  done: number;
  total: number;
  nextUpId: string | null;
};

export type StepTreeRow = {
  id: string;
  depth: number;
  leaf: boolean;
  done: number;
  total: number;
};

function leafOverdue(node: Goal, today: string): boolean {
  const end = node.targetEndDate?.slice(0, 10) || null;
  return end != null && !isFinished(node) && end < today.slice(0, 10);
}

function leafCounts(
  id: string,
  childrenMap: Map<string | null, Goal[]>,
): { done: number; total: number } {
  const children = childrenMap.get(id) ?? [];
  let done = 0;
  let total = 0;
  for (const child of children) {
    if (isLeaf(child, childrenMap)) {
      total += 1;
      if (child.status === 'achieved') {
        done += 1;
      }
    } else {
      const nested = leafCounts(child.id, childrenMap);
      done += nested.done;
      total += nested.total;
    }
  }
  return { done, total };
}

/** Progress line for a goal that has steps. Status labels stay separate. */
export function bigDealStepLine(done: number, total: number, active: number): string {
  if (done === 0 && active > 0) {
    return `${active} ${active === 1 ? 'step' : 'steps'} in progress`;
  }
  if (total > 0 && done === total) {
    return `All ${total} ${total === 1 ? 'step' : 'steps'} done`;
  }
  const stepWord = total === 1 ? 'step' : 'steps';
  return `${done} of ${total} ${stepWord} done`;
}

/** Leaf completion for a goal that has children. Null when it has none. */
export function bigDealSummary(
  node: Goal,
  nodes: Goal[],
  today: string,
): BigDealSummary | null {
  const childrenMap = buildChildrenMap(nodes);
  if (isLeaf(node, childrenMap)) {
    return null;
  }

  const counts = leafCounts(node.id, childrenMap);
  const leaves: Goal[] = [];
  const walkLeaves = (id: string) => {
    for (const child of childrenMap.get(id) ?? []) {
      if (isLeaf(child, childrenMap)) {
        leaves.push(child);
      } else {
        walkLeaves(child.id);
      }
    }
  };
  walkLeaves(node.id);

  const overdue = leaves.filter((leaf) => leafOverdue(leaf, today)).length;
  const active = leaves.filter((leaf) => leaf.status === 'active').length;
  const complete = counts.total > 0 && counts.done === counts.total;
  const next = leaves.find((leaf) => leaf.status !== 'achieved') ?? null;

  let detail = 'On track';
  let tone: AnalysisTone = 'good';
  if (complete) {
    detail = 'All steps done';
  } else if (overdue > 0) {
    detail = '';
    tone = 'warn';
  }

  return {
    headline: bigDealStepLine(counts.done, counts.total, active),
    detail,
    tone,
    done: counts.done,
    total: counts.total,
    nextUpId: complete ? null : (next?.id ?? null),
  };
}

/** Every descendant, depth-first in sort order. Depth 0 is a direct child. */
export function stepTree(node: Goal, nodes: Goal[]): StepTreeRow[] {
  const childrenMap = buildChildrenMap(nodes);
  const rows: StepTreeRow[] = [];

  const walk = (id: string, depth: number) => {
    for (const child of childrenMap.get(id) ?? []) {
      const leaf = isLeaf(child, childrenMap);
      const counts = leaf
        ? { done: child.status === 'achieved' ? 1 : 0, total: 1 }
        : leafCounts(child.id, childrenMap);
      rows.push({
        id: child.id,
        depth,
        leaf,
        done: counts.done,
        total: counts.total,
      });
      if (!leaf) {
        walk(child.id, depth + 1);
      }
    }
  };

  walk(node.id, 0);
  return rows;
}
