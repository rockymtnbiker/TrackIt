import type { Goal, GoalEntry } from '../types/goal';
import { normalizeDateOnly, parseLocalDate, todayLocal, toLocalDateString } from './localDate';
import { addDays } from '../utils/date';
import {
  buildChildrenMap,
  effectivePct,
  isLeaf,
  isRepeating,
  isTracked,
  periodTotal,
  weekTargetFor,
} from './goalTree';
import type { WeekStart } from './settingsApi';
import { behindStatus, pastDueStatus } from './statusMessages';
import { endOfWeek, startOfWeek } from './week';

export type WeeklyItem = {
  goalId: string;
  title: string;
  parentTitle: string | null;
  isDone: boolean;
  /**
   * 0–1. Repeating steps are logged / week target.
   * Current-week one-time steps use live percent. Past weeks are 0 or 1.
   */
  partial: number;
};

export type WeeklyReview = {
  items: WeeklyItem[];
  doneCount: number;
  totalCount: number;
  inProgressCount: number;
  donePct: number;
  partialPct: number;
};

function day(value: string | null | undefined): string | null {
  return normalizeDateOnly(value);
}

/**
 * When the step starts. Actual start wins; otherwise the planned start, then
 * the day it was created.
 */
function startDate(goal: Goal): string {
  return (
    normalizeDateOnly(goal.actualStartDate) ??
    normalizeDateOnly(goal.targetStartDate) ??
    normalizeDateOnly(goal.createdDate) ??
    ''
  );
}

function parentTitle(goal: Goal, byId: Map<string, Goal>): string | null {
  if (goal.parentId == null) {
    return null;
  }
  return byId.get(goal.parentId)?.title ?? null;
}

function endOfWeekDate(weekOf: string, weekStartsOn: WeekStart): Date {
  const end = parseLocalDate(endOfWeek(weekOf, weekStartsOn));
  end.setHours(23, 59, 59, 999);
  return end;
}

/**
 * Actionable steps for the user's week that starts at weekStart.
 * Week bounds are local calendar days, matching the 6-week section.
 * asOf defaults to the last day of that week at 23:59. Entries and
 * completions after that moment do not count.
 */
export function getWeeklyItems(
  goals: Goal[],
  entries: GoalEntry[],
  weekStart: Date,
  asOf: Date | undefined,
  weekStartsOn: WeekStart,
): WeeklyReview {
  const start = toLocalDateString(weekStart);
  const end = endOfWeek(start, weekStartsOn);
  const today = todayLocal();
  const isCurrentWeek = today >= start && today <= end;
  const cutoff = toLocalDateString(asOf ?? endOfWeekDate(start, weekStartsOn));
  const visibleEntries = entries.filter((entry) => entry.entryDate.slice(0, 10) <= cutoff);
  const childrenMap = buildChildrenMap(goals);
  const byId = new Map(goals.map((goal) => [goal.id, goal]));
  const items: WeeklyItem[] = [];

  for (const goal of goals) {
    if (!isLeaf(goal, childrenMap)) {
      continue;
    }
    if (startDate(goal) > end) {
      continue;
    }
    if (goal.repeatPeriod === 'month') {
      continue;
    }

    if (isRepeating(goal) && goal.repeatPeriod === 'week') {
      const total = periodTotal(goal, visibleEntries, start, weekStartsOn);
      const { target } = weekTargetFor(goal, start, weekStartsOn);
      const partial = target != null && target > 0 ? Math.min(total / target, 1) : 0;
      items.push({
        goalId: goal.id,
        title: goal.title,
        parentTitle: parentTitle(goal, byId),
        isDone: partial >= 1,
        partial,
      });
      continue;
    }

    if (isRepeating(goal)) {
      continue;
    }

    const deadline = day(goal.targetEndDate);
    const completedOn = day(goal.actualEndDate);
    const deadlineThisWeek = deadline != null && deadline >= start && deadline <= end;
    const completionAfterCutoff = completedOn != null && completedOn > cutoff;
    const completedThisWeek =
      goal.status === 'achieved' &&
      completedOn != null &&
      !completionAfterCutoff &&
      completedOn >= start &&
      completedOn <= end;
    const openAtCutoff = goal.status === 'active' || completionAfterCutoff;
    if (!openAtCutoff && !deadlineThisWeek && !completedThisWeek) {
      continue;
    }

    const isDone = goal.status === 'achieved' && !completionAfterCutoff;
    let partial = isDone ? 1 : 0;
    if (isCurrentWeek && !isDone) {
      const open = goal.status === 'achieved' ? { ...goal, status: 'active' as const } : goal;
      const pct = effectivePct(open, { nodes: goals, entries: visibleEntries });
      partial = pct == null ? 0 : pct / 100;
    }
    items.push({
      goalId: goal.id,
      title: goal.title,
      parentTitle: parentTitle(goal, byId),
      isDone,
      partial,
    });
  }

  const totalCount = items.length;
  const doneCount = items.filter((item) => item.isDone).length;
  const inProgressCount = items.filter(
    (item) => !item.isDone && item.partial > 0 && item.partial < 1,
  ).length;
  const donePct = totalCount === 0 ? 0 : doneCount / totalCount;
  const partialPct =
    totalCount === 0 ? 0 : items.reduce((sum, item) => sum + item.partial, 0) / totalCount;

  return { items, doneCount, totalCount, inProgressCount, donePct, partialPct };
}

const WEEK_STREAK_LOOKBACK = 52;
/** A week counts toward the Review week-streak tile at this done percent. */
export const WEEK_STREAK_DONE = 0.8;

/**
 * Consecutive weeks at 80%+ done, walking back from last week.
 * The current week adds 1 when it is already at 80%, and does not break the
 * streak when it is not.
 */
export function getWeekStreak(
  goals: Goal[],
  entries: GoalEntry[],
  today: Date,
  weekStartsOn: WeekStart,
): number {
  // TODO: one-time steps need completed_at for history
  const repeatingGoals = goals.filter(
    (goal) =>
      isRepeating(goal) && goal.repeatPeriod === 'week',
  );
  const currentWeekStart = startOfWeek(toLocalDateString(today), weekStartsOn);
  let streak = 0;

  for (let weeksAgo = 1; weeksAgo <= WEEK_STREAK_LOOKBACK; weeksAgo += 1) {
    const start = addDays(currentWeekStart, -7 * weeksAgo);
    const end = endOfWeek(start, weekStartsOn);
    const review = getWeeklyItems(
      repeatingGoals,
      entries,
      parseLocalDate(start),
      undefined,
      weekStartsOn,
    );
    const beforeAnyStart =
      review.totalCount === 0 && goals.every((goal) => startDate(goal) > end);
    if (beforeAnyStart || review.donePct < WEEK_STREAK_DONE) {
      break;
    }
    streak += 1;
  }

  const current = getWeeklyItems(
    goals,
    entries,
    parseLocalDate(currentWeekStart),
    today,
    weekStartsOn,
  );
  if (current.donePct >= WEEK_STREAK_DONE) {
    streak += 1;
  }

  return streak;
}

export type AtRiskItem = {
  goalId: string;
  title: string;
  parentTitle: string | null;
  detail: string;
};

const WEEKDAY_LABELS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const AT_RISK_RATE = 1.5;
const AT_RISK_LIMIT = 3;

type RankedRisk = AtRiskItem & {
  /** Lower sorts first: overdue, then can't-finish, then rate. */
  group: number;
  severity: number;
};

function daysBetween(start: string, end: string): number {
  const ms = parseLocalDate(end).getTime() - parseLocalDate(start).getTime();
  return Math.round(ms / 86_400_000);
}

/**
 * Not-done weekly steps that can no longer be finished at a normal pace.
 * Overdue one-time steps and repeating steps that cannot finish this week
 * sort ahead of pace risk. Returns at most three.
 */
export function getAtRiskItems(
  goals: Goal[],
  entries: GoalEntry[],
  today: Date,
  weekStartsOn: WeekStart,
): AtRiskItem[] {
  const todayString = toLocalDateString(today);
  const weekStart = startOfWeek(todayString, weekStartsOn);
  const review = getWeeklyItems(
    goals,
    entries,
    parseLocalDate(weekStart),
    today,
    weekStartsOn,
  );
  const visibleEntries = entries.filter((entry) => entry.entryDate.slice(0, 10) <= todayString);
  const byId = new Map(goals.map((goal) => [goal.id, goal]));
  const ranked: RankedRisk[] = [];

  for (const item of review.items) {
    if (item.isDone) {
      continue;
    }
    const goal = byId.get(item.goalId);
    if (goal == null) {
      continue;
    }

    if (isRepeating(goal) && goal.repeatPeriod === 'week') {
      const { target, availableDays } = weekTargetFor(goal, weekStart, weekStartsOn);
      const span = availableDays.length;
      const daysLeft = availableDays.filter((day) => toLocalDateString(day) >= todayString).length;
      if (target == null || target <= 0 || daysLeft <= 0 || span <= 0) {
        continue;
      }
      const logged = periodTotal(goal, visibleEntries, todayString, weekStartsOn);
      const remaining = target - logged;
      if (remaining <= 0) {
        continue;
      }
      const normalRate = target / span;
      const requiredRate = remaining / daysLeft;
      const severity = normalRate > 0 ? requiredRate / normalRate : Number.POSITIVE_INFINITY;
      const cantFinish = !isTracked(goal) && remaining > daysLeft;
      if (!cantFinish && requiredRate <= AT_RISK_RATE * normalRate) {
        continue;
      }
      const started = visibleEntries.some((entry) => {
        const date = entry.entryDate.slice(0, 10);
        return entry.goalId === goal.id && date >= weekStart && date <= todayString;
      });
      ranked.push({
        goalId: goal.id,
        title: item.title,
        parentTitle: item.parentTitle,
        detail: behindStatus(started, !cantFinish).message,
        group: cantFinish ? 1 : 2,
        severity,
      });
      continue;
    }

    if (isRepeating(goal)) {
      continue;
    }

    const deadline = day(goal.targetEndDate);
    if (deadline == null) {
      continue;
    }
    const daysUntil = daysBetween(todayString, deadline);
    if (daysUntil > 2) {
      continue;
    }
    const overdue = daysUntil < 0;
    ranked.push({
      goalId: goal.id,
      title: item.title,
      parentTitle: item.parentTitle,
      detail: overdue
        ? pastDueStatus().message
        : `due ${WEEKDAY_LABELS[parseLocalDate(deadline).getDay()]}`,
      group: overdue ? 0 : 2,
      severity: overdue ? -daysUntil : 1.5 + (2 - daysUntil) * 0.5,
    });
  }

  ranked.sort((a, b) => a.group - b.group || b.severity - a.severity);
  return ranked.slice(0, AT_RISK_LIMIT).map(({ goalId, title, parentTitle, detail }) => ({
    goalId,
    title,
    parentTitle,
    detail,
  }));
}
