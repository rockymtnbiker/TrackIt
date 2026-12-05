import type { Goal, GoalEntry } from '../../types/goal';
import { addDays } from '../../utils/date';
import { periodTotalAsOf } from '../asOfDate';
import {
  buildChildrenMap,
  effectivePct,
  isDaily,
  isEstimate,
  isRepeating,
  isTracked,
  rollupTotal,
  weekTargetFor,
} from '../goalTree';
import { entriesOnOrBefore } from '../asOfDate';
import type { WeekStart } from '../settingsApi';
import { endOfWeek, startOfWeek } from '../week';
import { stepperFor, type TargetStepper } from './targetPlan';
import { weekSteps } from './weekSteps';
import {
  amountOf,
  atOrAheadOfPace,
  capitalize,
  qty,
  weekCardLabel,
  weekRangeLabel,
} from './weekReflect';

/**
 * A goal in reflect mode (slice 11b, Maya off): the steps planned in the viewed week with their
 * results, and the goal's plain comment. Pure: the goal screen passes what it already loaded.
 */

export type PlannedRepeating = {
  kind: 'repeating';
  id: string;
  title: string;
  /** "3 of 5", "$30 of $50". */
  result: string;
  /** 0–1 of the week's target. */
  fraction: number;
  met: boolean;
  /** The target for the week after the reflected week (never earlier than this week). */
  nextTarget: number | null;
  /** Next week's target stepper, starting at nextTarget (per day for a daily amount). */
  stepper: TargetStepper;
};

export type PlannedOneTime = {
  kind: 'oneTime';
  id: string;
  title: string;
  /** In progress only shows for the current week. */
  state: 'done' | 'not_started' | 'in_progress';
};

export type PlannedEstimate = {
  kind: 'estimate';
  id: string;
  title: string;
  pct: number;
};

export type PlannedAmount = {
  kind: 'amount';
  id: string;
  title: string;
  /** "$40 of $50" as of the week's end. */
  result: string;
  fraction: number;
  onPace: boolean;
};

export type PlannedItem = PlannedRepeating | PlannedOneTime | PlannedEstimate | PlannedAmount;

export type GoalReflection = {
  weekStart: string;
  /** "Nov 16 to 22". */
  rangeLabel: string;
  /** "Last week", "That week", or "This week" for the current week. */
  cardLabel: string;
  comment: string;
  planned: PlannedItem[];
  /** Steps planned in the viewed week, for the Steps tab's "This week" tag. */
  plannedIds: string[];
  isCurrentWeek: boolean;
  /** The Summary's "N of M steps" when its comment leads with a step count, else null. */
  stepCount: { done: number; total: number } | null;
  /** Where a new target starts: the week after this one, never before the current week. */
  nextWeek: string;
};

/** What the goal's comment is built from. */
export type GoalCommentInput = {
  isCurrentWeek: boolean;
  /** The lead result: one repeating step, several steps, an amount, an estimate, or a single step. */
  lead:
    | { kind: 'count'; text: string; pct: number }
    | { kind: 'steps'; done: number; total: number }
    | { kind: 'amount'; text: string; onPace: boolean }
    | { kind: 'estimate'; pct: number }
    | { kind: 'next'; title: string }
    | { kind: 'none' };
  /** One-time steps done in the week. */
  doneTitles: string[];
  pointer: 'target' | 'estimate' | null;
};

/** "3 of 5 applications", "6 of 7 days", "4 of 4 times" for a weekly step. */
function countPhrase(step: Goal, total: number, target: number): string {
  if (isTracked(step)) {
    return amountOf(total, target, step.unit);
  }
  if (isDaily(step)) {
    return `${qty(total)} of ${qty(target)} days`;
  }
  return `${qty(total)} of ${qty(target)} times`;
}

function money(unit: string | null): boolean {
  return ['$', '€', '£', '¥'].includes(unit?.trim() ?? '');
}

/** The card's right-hand result: "3 of 5", "$30 of $50". */
function shortResult(step: Goal, total: number, target: number): string {
  return money(step.unit) ? amountOf(total, target, step.unit) : `${qty(total)} of ${qty(target)}`;
}

function namesDone(titles: string[]): string | null {
  const clean = titles.map((title) => title.trim() || 'Untitled');
  if (clean.length === 0) {
    return null;
  }
  if (clean.length === 1) {
    return `${capitalize(clean[0])} is done.`;
  }
  if (clean.length === 2) {
    return `${capitalize(clean[0])} and ${clean[1]} are done.`;
  }
  return `${clean.length} steps are done.`;
}

/**
 * The goal's plain comment in reflect mode when Maya is off. Four parts: the result, the steps
 * done, a word of encouragement, and a pointer to what can be changed below. Short, warm, never
 * a question, and never "behind", "missed", "only" or "failed". Maya's comment replaces this later.
 */
export function buildGoalComment(input: GoalCommentInput): string {
  const now = input.isCurrentWeek;
  const parts: string[] = [];
  let cheer: string | null = 'You got this!';
  const { lead } = input;
  if (lead.kind === 'count') {
    parts.push(`${lead.text} ${now ? 'so far this week' : 'this week'}, that is ${lead.pct}%.`);
    cheer = lead.pct >= 100 ? 'Way to go!' : lead.pct >= 80 ? 'Nice work!' : 'You got this!';
  } else if (lead.kind === 'steps') {
    parts.push(`${lead.done} of ${lead.total} steps done ${now ? 'so far this week' : 'this week'}.`);
    const pct = lead.total === 0 ? 0 : (lead.done / lead.total) * 100;
    cheer = pct >= 100 ? 'Way to go!' : pct >= 80 ? 'Nice work!' : 'You got this!';
  } else if (lead.kind === 'amount') {
    parts.push(`${lead.text} so far.`);
    cheer = lead.onPace ? 'Nice work!' : 'You got this!';
  } else if (lead.kind === 'estimate') {
    parts.push(`You put it at ${lead.pct}%.`);
  } else if (lead.kind === 'next') {
    parts.push(`${capitalize(lead.title.trim() || 'Untitled')} is next.`);
  } else {
    parts.push(`Nothing ${now ? 'is' : 'was'} planned for this goal this week.`);
    cheer = null;
  }
  const done = namesDone(input.doneTitles);
  if (done) {
    parts.push(done);
  }
  if (cheer) {
    parts.push(cheer);
  }
  if (input.pointer === 'target') {
    parts.push("Check next week's target below.");
  } else if (input.pointer === 'estimate') {
    parts.push('Update your estimate below.');
  }
  return parts.join(' ');
}

export function getGoalReflection(
  input: {
    goal: Goal;
    /** All of his goals and steps. */
    goals: Goal[];
    entries: GoalEntry[];
    weekStart: string;
    today: string;
    weekStartsOn: WeekStart;
    /** A reflected week: the day it was saved, so "next week" is the week after as it was then. */
    savedOn?: string | null;
    /** A reflected week is read-only: the comment points to nothing below. */
    past?: boolean;
  },
  comment: (line: GoalCommentInput) => string = buildGoalComment,
): GoalReflection {
  const { goal, goals, entries, today, weekStartsOn } = input;
  const current = startOfWeek(today, weekStartsOn);
  const weekStart = startOfWeek(input.weekStart, weekStartsOn);
  const weekEnd = endOfWeek(weekStart, weekStartsOn);
  const isCurrentWeek = weekStart === current;
  const asOf = isCurrentWeek ? today : weekEnd;
  // A new target starts the week after the reflected week, and never before this week.
  const asOfSave = input.savedOn ? startOfWeek(input.savedOn, weekStartsOn) : current;
  const nextWeek = addDays(weekStart, 7) > asOfSave ? addDays(weekStart, 7) : asOfSave;

  // Steps in play that week, from the same counter as the hub and the Steps tab caption.
  const week = {
    items: weekSteps([goal], goals, entries, weekStart, isCurrentWeek ? asOf : null, weekStartsOn)
      .filter((step) => step.inWeek),
  };
  const byId = new Map(goals.map((node) => [node.id, node]));
  const hasSteps = (buildChildrenMap(goals).get(goal.id)?.length ?? 0) > 0;
  const visible = entriesOnOrBefore(entries, asOf);

  const planned: PlannedItem[] = [];
  const doneTitles: string[] = [];
  const counts: { text: string; pct: number }[] = [];

  // A goal on My estimate (its own percent) shows the estimate card first.
  const onEstimate =
    isEstimate(goal, goals) || (!hasSteps && !isRepeating(goal) && !isTracked(goal));
  if (onEstimate) {
    planned.push({
      kind: 'estimate',
      id: goal.id,
      title: goal.title,
      pct: Math.round(effectivePct(goal, { nodes: goals, entries: visible }) ?? 0),
    });
  }

  for (const item of week.items) {
    const node = byId.get(item.goalId);
    if (!node) {
      continue;
    }
    if (isRepeating(node)) {
      const { target } = weekTargetFor(node, weekStart, weekStartsOn);
      if (target == null || target <= 0) {
        continue;
      }
      const total = periodTotalAsOf(node, entries, asOf, weekStartsOn);
      const fraction = Math.max(0, Math.min(1, total / target));
      planned.push({
        kind: 'repeating',
        id: node.id,
        title: node.title,
        result: shortResult(node, total, target),
        fraction,
        met: total >= target,
        nextTarget: weekTargetFor(node, nextWeek, weekStartsOn).target,
        stepper: stepperFor(node, nextWeek, weekStartsOn),
      });
      counts.push({ text: countPhrase(node, total, target), pct: Math.round((total / target) * 100) });
      continue;
    }
    if (node.id === goal.id) {
      if (onEstimate) {
        continue;
      }
      if (isTracked(goal) && goal.targetAmount != null && goal.targetAmount > 0) {
        const total = rollupTotal(goal, goals, visible) ?? 0;
        planned.push({
          kind: 'amount',
          id: goal.id,
          title: goal.title,
          result: amountOf(total, goal.targetAmount, goal.unit),
          fraction: Math.max(0, Math.min(1, total / goal.targetAmount)),
          onPace: atOrAheadOfPace(goal, goals, entries, asOf) !== false,
        });
        continue;
      }
    }
    const state = item.isDone
      ? 'done'
      : isCurrentWeek && item.partial > 0
        ? 'in_progress'
        : 'not_started';
    planned.push({ kind: 'oneTime', id: node.id, title: node.title, state });
    if (state === 'done') {
      doneTitles.push(node.title);
    }
  }

  // The estimate card first, then steps in their own order.
  const order = (item: PlannedItem) =>
    item.kind === 'estimate' ? -Infinity : (byId.get(item.id)?.sortOrder ?? 0);
  planned.sort((x, y) => order(x) - order(y));

  const repeating = planned.filter((item) => item.kind === 'repeating');
  const steps = planned.filter((item) => item.kind === 'repeating' || item.kind === 'oneTime');
  const amount = planned.find((item): item is PlannedAmount => item.kind === 'amount');
  const estimate = planned.find((item): item is PlannedEstimate => item.kind === 'estimate');
  const open = planned.filter(
    (item): item is PlannedOneTime => item.kind === 'oneTime' && item.state !== 'done',
  );

  let lead: GoalCommentInput['lead'];
  if (counts.length === 1) {
    lead = { kind: 'count', ...counts[0] };
  } else if (steps.length >= 2) {
    const done = steps.filter(
      (item) => (item.kind === 'repeating' && item.met) || (item.kind === 'oneTime' && item.state === 'done'),
    ).length;
    lead = { kind: 'steps', done, total: steps.length };
  } else if (amount) {
    lead = { kind: 'amount', text: amount.result, onPace: amount.onPace };
  } else if (estimate) {
    lead = { kind: 'estimate', pct: estimate.pct };
  } else if (open.length === 1) {
    lead = { kind: 'next', title: open[0].title };
  } else if (doneTitles.length > 0) {
    lead = { kind: 'steps', done: doneTitles.length, total: doneTitles.length };
  } else {
    lead = { kind: 'none' };
  }

  return {
    weekStart,
    rangeLabel: weekRangeLabel(weekStart, weekStartsOn),
    cardLabel: weekCardLabel(weekStart, today, weekStartsOn),
    comment: comment({
      isCurrentWeek,
      lead,
      // The lead already counts them when it is a steps total.
      doneTitles: lead.kind === 'steps' && lead.done === lead.total ? [] : doneTitles,
      pointer: input.past ? null : repeating.length > 0 ? 'target' : estimate ? 'estimate' : null,
    }),
    planned,
    plannedIds: week.items.map((item) => item.goalId).filter((id) => id !== goal.id),
    isCurrentWeek,
    stepCount: lead.kind === 'steps' ? { done: lead.done, total: lead.total } : null,
    nextWeek,
  };
}
