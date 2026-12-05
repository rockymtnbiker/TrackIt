import type { Goal, GoalEntry } from '../../types/goal';
import {
  buildChildrenMap,
  effectivePct,
  goalStartDate,
  isLeaf,
  isRepeating,
  periodTarget,
  periodTotal,
  weekTargetFor,
} from '../goalTree';
import { normalizeDateOnly, todayLocal } from '../localDate';
import type { WeekStart } from '../settingsApi';
import type { StepStatus } from '../stepStatus';
import { endOfWeek } from '../week';

/**
 * One lowest-level step (a step with no sub-steps, or a sub-step) for a week.
 * The Steps tab counts every one; the Reflect hub and the goal sub-line count only inWeek ones.
 */
export type WeekStep = {
  goalId: string;
  title: string;
  parentTitle: string | null;
  isDone: boolean;
  /** 0–1. Repeating: week result / week target. One-time: 1 when done, live percent in the current week. */
  partial: number;
  /**
   * In play that week: a weekly repeating step, or a one-time step that was open at the cutoff,
   * due that week or achieved that week. One-time steps finished before the week and monthly
   * repeating steps are not.
   */
  inWeek: boolean;
  /** Counted by the Steps tab caption: Active, Not started (pending) and Achieved; not Closed. */
  onTab: boolean;
};

export type StepCount = { done: number; total: number };

function day(value: string | null | undefined): string | null {
  return normalizeDateOnly(value);
}

/** When a finished step ended, else its planned end. */
function endDate(goal: Goal): string | null {
  return day(goal.actualEndDate) ?? day(goal.closedAt) ?? day(goal.targetEndDate);
}

/** The hub's older start rule for one-time steps: actual start, else planned start, else created. */
function plannedStart(goal: Goal): string {
  return day(goal.actualStartDate) ?? day(goal.targetStartDate) ?? day(goal.createdDate) ?? '';
}

/**
 * Every lowest-level step under the roots (a root with no steps counts as its own step), for the
 * week starting weekStart. asOf null counts the whole week; entries and achievements after the
 * cutoff do not count.
 *
 * Repeating steps are left out only when they start after the week or ended before it.
 * A repeating step is done when its result reaches its target for that week (the rule that turns
 * its calendar week green); a monthly one uses the month the week ends in.
 * A one-time step is done when it was achieved by the cutoff.
 */
export function weekSteps(
  roots: Goal[],
  goals: Goal[],
  entries: GoalEntry[],
  weekStart: string,
  asOf: string | null,
  weekStartsOn: WeekStart,
): WeekStep[] {
  const start = weekStart;
  const end = endOfWeek(start, weekStartsOn);
  const cutoff = asOf ?? end;
  const today = todayLocal();
  const isCurrentWeek = today >= start && today <= end;
  const visible = entries.filter((entry) => entry.entryDate.slice(0, 10) <= cutoff);
  const children = buildChildrenMap(goals);
  const byId = new Map(goals.map((goal) => [goal.id, goal]));

  const leaves: Goal[] = [];
  const walk = (node: Goal) => {
    if (isLeaf(node, children)) {
      leaves.push(node);
      return;
    }
    for (const child of children.get(node.id) ?? []) {
      walk(child);
    }
  };
  roots.forEach(walk);

  const steps: WeekStep[] = [];
  for (const goal of leaves) {
    // "No longer needed" steps are left out of every count.
    if (goal.skippedOn != null) {
      continue;
    }
    // Not started steps count on the Steps tab only, never in the week's numbers.
    const started = goal.status !== 'pending';
    const onTab = goal.status !== 'closed';
    const parentTitle = goal.parentId == null ? null : (byId.get(goal.parentId)?.title ?? null);

    if (isRepeating(goal)) {
      const begins = goalStartDate(goal);
      const ended = endDate(goal);
      if ((begins && begins > end) || (ended != null && ended < start)) {
        continue;
      }
      const monthly = goal.repeatPeriod === 'month';
      const total = periodTotal(goal, visible, monthly ? end : start, weekStartsOn);
      const target = monthly
        ? periodTarget(goal, end, weekStartsOn)
        : weekTargetFor(goal, start, weekStartsOn).target;
      const partial = target != null && target > 0 ? Math.min(total / target, 1) : 0;
      steps.push({
        goalId: goal.id,
        title: goal.title,
        parentTitle,
        isDone: partial >= 1,
        partial,
        inWeek: !monthly && started,
        onTab,
      });
      continue;
    }

    const completedOn = day(goal.actualEndDate);
    const completionAfterCutoff = completedOn != null && completedOn > cutoff;
    const isDone = goal.status === 'achieved' && !completionAfterCutoff;
    const deadline = day(goal.targetEndDate);
    const deadlineThisWeek = deadline != null && deadline >= start && deadline <= end;
    const completedThisWeek =
      isDone && completedOn != null && completedOn >= start && completedOn <= end;
    const openAtCutoff = goal.status === 'active' || completionAfterCutoff;
    const inWeek =
      plannedStart(goal) <= end && (openAtCutoff || deadlineThisWeek || completedThisWeek);

    let partial = isDone ? 1 : 0;
    if (isCurrentWeek && !isDone) {
      const open = goal.status === 'achieved' ? { ...goal, status: 'active' as const } : goal;
      const pct = effectivePct(open, { nodes: goals, entries: visible });
      partial = pct == null ? 0 : pct / 100;
    }
    steps.push({
      goalId: goal.id,
      title: goal.title,
      parentTitle,
      isDone,
      partial,
      inWeek: inWeek && started,
      onTab,
    });
  }
  return steps;
}

export function countSteps(steps: WeekStep[]): StepCount {
  return { done: steps.filter((step) => step.isDone).length, total: steps.length };
}

/**
 * The Steps tab caption ("1 OF 4 DONE"): every lowest-level step under the goal for that week.
 * The goal itself is not counted.
 */
export function goalStepCount(
  goal: Goal,
  goals: Goal[],
  entries: GoalEntry[],
  weekStart: string,
  asOf: string | null,
  weekStartsOn: WeekStart,
): StepCount {
  const children = buildChildrenMap(goals).get(goal.id) ?? [];
  return countSteps(
    weekSteps(children, goals, entries, weekStart, asOf, weekStartsOn).filter((step) => step.onTab),
  );
}

/**
 * The Steps tab caption, exactly as shown: "0 OF 4 STEPS DONE" on the flat list, "0 OF 4 DONE"
 * on the nested list. Counts every lowest-level step for the week with goalStepCount; checks
 * still saving (pending) count at once, as achieved today.
 */
export function stepsCaption(input: {
  goal: Goal;
  nodes: Goal[];
  entries: GoalEntry[];
  /** The reflected week, else this week. */
  weekStart: string;
  weekStartsOn: WeekStart;
  today: string;
  nested: boolean;
  /** Statuses still saving: Not started, Active, Achieved or No longer needed ('skipped'). */
  pending?: ReadonlyMap<string, StepStatus>;
}): StepCount & { text: string } {
  const counted = input.nodes.map((node): Goal => {
    const pending = input.pending?.get(node.id);
    if (pending == null) {
      return node;
    }
    if (pending === 'skipped') {
      return { ...node, skippedOn: input.today };
    }
    if (pending === node.status && node.skippedOn == null) {
      return node;
    }
    return pending === 'achieved'
      ? { ...node, status: pending, skippedOn: null, actualEndDate: input.today }
      : { ...node, status: pending, skippedOn: null, actualEndDate: null };
  });
  const count = goalStepCount(input.goal, counted, input.entries, input.weekStart, null, input.weekStartsOn);
  const word = input.nested ? 'DONE' : count.total === 1 ? 'STEP DONE' : 'STEPS DONE';
  return { ...count, text: `${count.done} OF ${count.total} ${word}` };
}
