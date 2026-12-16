import type { Goal, GoalEntry } from '../../types/goal';
import { addDays } from '../../utils/date';
import { entriesOnOrBefore, periodTotalAsOf } from '../asOfDate';
import {
  buildChildrenMap,
  effectivePct,
  goalStartDate,
  isDaily,
  isRepeating,
  isTracked,
  paceInfo,
  rollupTotal,
  weekTargetFor,
} from '../goalTree';
import { normalizeDateOnly, parseLocalDate } from '../localDate';
import type { WeekStart } from '../settingsApi';
import { endOfWeek, startOfWeek, weekDays } from '../week';
import { getWeekStreak, type WeeklyReview } from '../weeklyReview';
import { weekSteps } from './weekSteps';
import type { SavedChange } from './wrapChanges';

/**
 * Reflect hub numbers for one week (slice 11a, Maya off). Pure: the caller loads goals, entries and
 * reflections. The hub's system line comes from buildSystemLine so the Maya recap can replace it.
 */

/** A goal counts as On target when its planned steps are at least this far done. */
export const ON_TARGET_DONE = 0.8;

export type ReflectPill = 'on_target' | 'behind' | 'achieved';

export type ReflectGoal = {
  id: string;
  title: string;
  subLine: string;
  pill: ReflectPill | null;
  /** Its planned steps' week result, 0–100, saved with the reflection. Null without planned steps. */
  weekPct: number | null;
  reflectedThisWeek: boolean;
};

export type WeekReflection = {
  weekStart: string;
  /** "Nov 16 to 22", "Nov 30 to Dec 6". */
  rangeLabel: string;
  title: string;
  cardLabel: string;
  /** The week's percent with partial credit, 0–100 (shown on Progress and the reflect screen). */
  percent: number;
  /** Steps done over steps planned, 0–100: what Finish reflection saves. */
  savedPercent: number;
  stepsDone: number;
  stepsTotal: number;
  /** Goals with a target amount and a target date that are at or ahead of pace. Null when none have both. */
  goalsOnPace: { onPace: number; total: number } | null;
  /** "+8%", "0%", "−5%". Null when the week before had no steps. */
  vsPrior: string | null;
  streakWeeks: number;
  goals: ReflectGoal[];
  systemLine: string;
  isReflected: boolean;
  /** A reflected week: the day it was saved ("Nov 16"), else null. */
  savedOnLabel: string | null;
  /** The local day it was saved, YYYY-MM-DD. */
  savedOn: string | null;
  /** A reflected week's saved decisions by goal; empty for older reflections. */
  savedChanges: Record<string, SavedChange[]>;
  isCurrentWeek: boolean;
  /** The week's progress with partial credit (any week). */
  progress: WeekProgress;
  /** Not reflected yet and within the last two weeks (or the current week). */
  canReflect: boolean;
  canGoLater: boolean;
  /** False once the week before would end before his first goal was created. */
  canGoEarlier: boolean;
};

/** A saved reflection (weekly_reviews row): its week and the goals in goal_checkins. */
export type SavedReflection = {
  weekStart: string;
  goalIds: string[];
  /** The local day it was saved (completed_at). */
  savedOn?: string | null;
  /** Each goal's saved decisions (slice 11d); goals from older reflections are missing. */
  changes?: Record<string, SavedChange[]>;
};

export type WeekReflectionInput = {
  userId: string;
  /** All of his goals and steps, any status. */
  goals: Goal[];
  entries: GoalEntry[];
  reflections: SavedReflection[];
  /** The week to show; null opens the default week (last week, or this week once last week is reflected). */
  weekStart: string | null;
  today: string;
  weekStartsOn: WeekStart;
};

/** What the system line is built from. */
export type SystemLineInput = {
  percent: number;
  stepsDone: number;
  stepsTotal: number;
  isCurrentWeek: boolean;
  /** Last week (as opposed to an older week); only matters when the week is not the current one. */
  isLastWeek: boolean;
  onTargetTitles: string[];
  behindTitles: string[];
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "Nov 16". */
export function shortDayLabel(day: string): string {
  const date = parseLocalDate(day);
  return `${MONTHS[date.getMonth()]} ${date.getDate()}`;
}

/** "Nov 16 to 22"; the month repeats only when the week crosses into another month. */
export function weekRangeLabel(weekStart: string, weekStartsOn: WeekStart): string {
  const start = parseLocalDate(weekStart);
  const end = parseLocalDate(endOfWeek(weekStart, weekStartsOn));
  const from = `${MONTHS[start.getMonth()]} ${start.getDate()}`;
  const to =
    end.getMonth() === start.getMonth()
      ? String(end.getDate())
      : `${MONTHS[end.getMonth()]} ${end.getDate()}`;
  return `${from} to ${to}`;
}

/** The hub's card label for a week: "This week", "Last week" or "That week". */
export function weekCardLabel(weekStart: string, today: string, weekStartsOn: WeekStart): string {
  const current = startOfWeek(today, weekStartsOn);
  if (weekStart === current) {
    return 'This week';
  }
  return weekStart === addDays(current, -7) ? 'Last week' : 'That week';
}

/**
 * The week the reflect screen opens on when none is asked for (the reminder): the first waiting
 * week (last week, then the week before), else the current week.
 */
export function defaultReflectWeek(
  today: string,
  weekStartsOn: WeekStart,
  reflections: SavedReflection[],
  goals: Goal[] = [],
  userId: string | null = null,
): string {
  const current = startOfWeek(today, weekStartsOn);
  if (userId) {
    return waitingWeeks({ goals, userId, reflections, today, weekStartsOn })[0] ?? current;
  }
  const last = addDays(current, -7);
  return reflectedWeek(reflections, last, weekStartsOn) ? current : last;
}

/** Only the current week, last week and the week before can be reflected; older weeks are read-only. */
export function inReflectWindow(weekStart: string, today: string, weekStartsOn: WeekStart): boolean {
  const current = startOfWeek(today, weekStartsOn);
  return weekStart <= current && weekStart >= addDays(current, -14);
}

/**
 * Past weeks waiting to be reflected, newest first: last week and the week before, when not yet
 * reflected and some goal of his was active that week. Drives the Progress dot and buttons.
 */
export function waitingWeeks(input: {
  goals: Goal[];
  userId: string;
  reflections: SavedReflection[];
  today: string;
  weekStartsOn: WeekStart;
}): string[] {
  const current = startOfWeek(input.today, input.weekStartsOn);
  return [addDays(current, -7), addDays(current, -14)].filter(
    (week) =>
      reflectedWeek(input.reflections, week, input.weekStartsOn) == null &&
      goalsForWeek(input.goals, input.userId, week, endOfWeek(week, input.weekStartsOn)).length > 0,
  );
}

/** The week his first goal was created in, or null without goals. */
export function firstGoalWeek(goals: Goal[], userId: string, weekStartsOn: WeekStart): string | null {
  let earliest: string | null = null;
  for (const goal of goals) {
    const created = goal.userId === userId ? normalizeDateOnly(goal.createdDate) : null;
    if (created && (earliest == null || created < earliest)) {
      earliest = created;
    }
  }
  return earliest ? startOfWeek(earliest, weekStartsOn) : null;
}

function reflectedWeek(
  reflections: SavedReflection[],
  weekStart: string,
  weekStartsOn: WeekStart,
): SavedReflection | null {
  return (
    reflections.find((item) => startOfWeek(item.weekStart.slice(0, 10), weekStartsOn) === weekStart) ??
    null
  );
}

/** The day a finished goal ended: actual end date, else the day it was closed. */
function endedOn(goal: Goal): string | null {
  return normalizeDateOnly(goal.actualEndDate) ?? normalizeDateOnly(goal.closedAt);
}

function isFinished(goal: Goal): boolean {
  return goal.status === 'achieved' || goal.status === 'closed';
}

/**
 * His top-level goals that were active at some point in the week, judged by dates so an earlier
 * week shows goals as they were. Not started, started later, finished before the week and closed
 * during the week are left out.
 */
export function goalsForWeek(
  goals: Goal[],
  userId: string,
  weekStart: string,
  weekEnd: string,
): Goal[] {
  return goals.filter((goal) => {
    if (goal.parentId != null || goal.userId !== userId || goal.status === 'pending') {
      return false;
    }
    const start = goalStartDate(goal);
    if (!start || start > weekEnd) {
      return false;
    }
    if (isFinished(goal)) {
      const ended = endedOn(goal);
      if (ended != null && ended < weekStart) {
        return false;
      }
      if (goal.status === 'closed' && ended != null && ended <= weekEnd) {
        return false;
      }
    }
    return true;
  });
}

function achievedInWeek(goal: Goal, weekStart: string, weekEnd: string): boolean {
  const ended = endedOn(goal);
  return goal.status === 'achieved' && ended != null && ended >= weekStart && ended <= weekEnd;
}

/** The shown goals and every step under them. */
export function subtreeOf(roots: Goal[], goals: Goal[]): Goal[] {
  const children = buildChildrenMap(goals);
  const out: Goal[] = [];
  const stack = [...roots];
  while (stack.length > 0) {
    const node = stack.pop();
    if (!node) {
      continue;
    }
    out.push(node);
    stack.push(...(children.get(node.id) ?? []));
  }
  return out;
}

function topAncestorId(goal: Goal, byId: Map<string, Goal>): string {
  let current = goal;
  for (let guard = 0; current.parentId != null && guard < 20; guard += 1) {
    const parent = byId.get(current.parentId);
    if (!parent) {
      break;
    }
    current = parent;
  }
  return current.id;
}

/**
 * Steps in play that week, from the same counter as the Steps tab caption (weekSteps). asOf null
 * counts the whole week.
 */
function weekItems(
  roots: Goal[],
  goals: Goal[],
  entries: GoalEntry[],
  weekStart: string,
  asOf: string | null,
  weekStartsOn: WeekStart,
): WeeklyReview {
  const items = weekSteps(roots, goals, entries, weekStart, asOf, weekStartsOn)
    .filter((step) => step.inWeek)
    .map(({ goalId, title, parentTitle, isDone, partial }) => ({
      goalId,
      title,
      parentTitle,
      isDone,
      partial,
    }));
  const totalCount = items.length;
  const doneCount = items.filter((item) => item.isDone).length;
  return {
    items,
    doneCount,
    totalCount,
    inProgressCount: items.filter((item) => !item.isDone && item.partial > 0 && item.partial < 1)
      .length,
    donePct: totalCount === 0 ? 0 : doneCount / totalCount,
    partialPct:
      totalCount === 0 ? 0 : items.reduce((sum, item) => sum + item.partial, 0) / totalCount,
  };
}

export function qty(value: number): string {
  return String(Math.round(value * 100) / 100);
}

const MONEY = new Set(['$', '€', '£', '¥']);

/** "$40 of $50", "3 of 5 applications", "4 of 4". */
export function amountOf(total: number, target: number, unit: string | null): string {
  const clean = unit?.trim() ?? '';
  if (MONEY.has(clean)) {
    return `${clean}${qty(total)} of ${clean}${qty(target)}`;
  }
  return clean ? `${qty(total)} of ${qty(target)} ${clean}` : `${qty(total)} of ${qty(target)}`;
}

/** A weekly repeating goal or step's result for the week. Null without a weekly target. */
function weekCountLine(
  goal: Goal,
  entries: GoalEntry[],
  weekStart: string,
  asOf: string,
  weekStartsOn: WeekStart,
): string | null {
  if (!isRepeating(goal) || goal.repeatPeriod !== 'week') {
    return null;
  }
  const { target } = weekTargetFor(goal, weekStart, weekStartsOn);
  if (target == null || target <= 0) {
    return null;
  }
  const total = periodTotalAsOf(goal, entries, asOf, weekStartsOn);
  if (isTracked(goal)) {
    return amountOf(total, target, goal.unit);
  }
  if (isDaily(goal)) {
    return `${qty(total)} of ${qty(target)} days`;
  }
  return `${qty(total)} of ${qty(target)} this week`;
}

function goalSubLine(
  goal: Goal,
  items: WeeklyReview['items'],
  goals: Goal[],
  entries: GoalEntry[],
  weekStart: string,
  asOf: string,
  weekStartsOn: WeekStart,
): string {
  const own = weekCountLine(goal, entries, weekStart, asOf, weekStartsOn);
  if (own) {
    return own;
  }
  if (items.length === 1 && items[0].goalId !== goal.id) {
    const step = goals.find((node) => node.id === items[0].goalId);
    const line = step ? weekCountLine(step, entries, weekStart, asOf, weekStartsOn) : null;
    if (line) {
      return line;
    }
  }
  // Planned steps, counted the same way as the pill.
  const steps = items.filter((item) => item.goalId !== goal.id);
  if (steps.length > 0) {
    const done = steps.filter((item) => item.isDone).length;
    return `${done} of ${steps.length} ${steps.length === 1 ? 'step' : 'steps'} this week`;
  }
  const visible = entriesOnOrBefore(entries, asOf);
  if (isTracked(goal) && goal.targetAmount != null) {
    const total = rollupTotal(goal, goals, visible) ?? 0;
    return amountOf(total, goal.targetAmount, goal.unit);
  }
  // A goal achieved after this week was still open then.
  const ended = endedOn(goal);
  const asItWas =
    goal.status === 'achieved' && (ended == null || ended > asOf)
      ? { ...goal, status: 'active' as const }
      : goal;
  const pct = effectivePct(asItWas, { nodes: goals, entries: visible });
  return pct == null ? '' : `${Math.round(pct)}% done`;
}

function hasPace(goal: Goal): boolean {
  return goal.targetAmount != null && Boolean(goal.targetEndDate);
}

/** At or ahead of pace as of asOf. Null when the goal has no target amount and date. */
export function atOrAheadOfPace(goal: Goal, goals: Goal[], entries: GoalEntry[], asOf: string): boolean | null {
  if (!hasPace(goal)) {
    return null;
  }
  const total = rollupTotal(goal, goals, entriesOnOrBefore(entries, asOf)) ?? 0;
  const pace = paceInfo(goal, total, asOf);
  return pace == null ? null : pace.pctDone >= pace.pctExpected;
}

/** The week's steps grouped under their top-level goal. */
function itemsByTopGoal(items: WeeklyReview['items'], goals: Goal[]): Map<string, WeeklyReview['items']> {
  const byId = new Map(goals.map((goal) => [goal.id, goal]));
  const out = new Map<string, WeeklyReview['items']>();
  for (const item of items) {
    const node = byId.get(item.goalId);
    const top = node ? topAncestorId(node, byId) : item.goalId;
    out.set(top, [...(out.get(top) ?? []), item]);
  }
  return out;
}

/** A goal's planned steps: its steps, or the goal itself when it repeats weekly. */
function plannedItems(goal: Goal, items: WeeklyReview['items']): WeeklyReview['items'] {
  return items.filter(
    (item) => item.goalId !== goal.id || (isRepeating(goal) && goal.repeatPeriod === 'week'),
  );
}

/**
 * 0–1, unrounded. Null without planned steps. One planned step counts its week result (6 of 7
 * days is 86%); several count how many are done, so the pill agrees with "1 of 2 steps this week".
 */
function plannedDone(goal: Goal, items: WeeklyReview['items']): number | null {
  const planned = plannedItems(goal, items);
  if (planned.length === 0) {
    return null;
  }
  if (planned.length === 1) {
    return planned[0].partial;
  }
  return planned.filter((item) => item.isDone).length / planned.length;
}

function goalPill(
  goal: Goal,
  items: WeeklyReview['items'],
  goals: Goal[],
  entries: GoalEntry[],
  weekStart: string,
  weekEnd: string,
  asOf: string,
): ReflectPill | null {
  if (achievedInWeek(goal, weekStart, weekEnd)) {
    return 'achieved';
  }
  // A one-time goal with no steps is judged by pace instead (its week result is only done or not).
  const done = plannedDone(goal, items);
  if (done != null) {
    return done >= ON_TARGET_DONE ? 'on_target' : 'behind';
  }
  const pace = atOrAheadOfPace(goal, goals, entries, asOf);
  if (pace == null) {
    return null;
  }
  return pace ? 'on_target' : 'behind';
}

/** "+8%", "0%", "−5%" (a real minus sign). */
export function formatVsPrior(points: number): string {
  if (points > 0) {
    return `+${points}%`;
  }
  if (points < 0) {
    return `−${Math.abs(points)}%`;
  }
  return '0%';
}

export function capitalize(text: string): string {
  return text.length > 0 ? text.charAt(0).toUpperCase() + text.slice(1) : text;
}

/** "Running", "Running and reading", or "3 goals". */
function namesPhrase(titles: string[]): { text: string; plural: boolean } {
  if (titles.length === 1) {
    return { text: capitalize(titles[0]), plural: false };
  }
  if (titles.length === 2) {
    return { text: `${capitalize(titles[0])} and ${titles[1]}`, plural: true };
  }
  return { text: `${titles.length} goals`, plural: true };
}

/**
 * The plain system line on the hub when Maya is off. Short, warm, never a question, and never
 * "behind", "missed", "only" or "failed". The Maya recap replaces this function later.
 */
export function buildSystemLine(input: SystemLineInput): string {
  if (input.stepsTotal === 0) {
    return 'No steps were planned this week.';
  }
  // The current week is not over: a neutral opener and the present tense.
  const opener = input.isCurrentWeek
    ? "Here's where this week stands."
    : input.percent >= 80
      ? 'Way to go!'
      : input.percent >= 50
        ? 'Good week.'
        : input.stepsDone > 0
          ? 'Every step counts.'
          : input.isLastWeek
            ? 'Last week was a quiet one.'
            : 'That week was a quiet one.';
  const count = input.isCurrentWeek
    ? `So far, ${input.stepsDone} of ${input.stepsTotal} done.`
    : `${input.stepsDone} of ${input.stepsTotal} done.`;
  const parts = [opener, count];
  const titles = (list: string[]) => list.map((title) => title.trim() || 'Untitled');
  if (input.onTargetTitles.length > 0) {
    const names = namesPhrase(titles(input.onTargetTitles));
    const verb = input.isCurrentWeek
      ? names.plural
        ? 'are'
        : 'is'
      : names.plural
        ? 'were'
        : 'was';
    parts.push(`${names.text} ${verb} on target.`);
  }
  if (input.behindTitles.length > 0) {
    const names = namesPhrase(titles(input.behindTitles));
    parts.push(`${names.text} ${names.plural ? 'have' : 'has'} room to grow.`);
  }
  return parts.join(' ');
}

export function getWeekReflection(
  input: WeekReflectionInput,
  systemLine: (line: SystemLineInput) => string = buildSystemLine,
): WeekReflection {
  const { goals, entries, userId, today, weekStartsOn, reflections } = input;
  const current = startOfWeek(today, weekStartsOn);
  const last = addDays(current, -7);
  const requested = input.weekStart
    ? startOfWeek(input.weekStart, weekStartsOn)
    : defaultReflectWeek(today, weekStartsOn, reflections, goals, userId);
  // No reflecting a week that has not started.
  const weekStart = requested > current ? current : requested;
  const weekEnd = endOfWeek(weekStart, weekStartsOn);
  const isCurrentWeek = weekStart === current;
  const asOf = isCurrentWeek ? today : weekEnd;

  const saved = reflectedWeek(reflections, weekStart, weekStartsOn);

  const shown = goalsForWeek(goals, userId, weekStart, weekEnd);
  const week = weekItems(shown, goals, entries, weekStart, isCurrentWeek ? asOf : null, weekStartsOn);
  // Saved with the reflection and used for the system line: steps done over steps planned.
  const savedPercent =
    week.totalCount === 0 ? 0 : Math.round((week.doneCount / week.totalCount) * 100);
  // Shown everywhere: partial credit (3 of 4 runs is 75%).
  const progress = weekProgress({ goals, entries, userId, weekStart, today, weekStartsOn });
  const percent = progress.percent;

  const priorStart = addDays(weekStart, -7);
  const priorEnd = endOfWeek(priorStart, weekStartsOn);
  // The same point in the week before, as version 1 compares (the whole week for past weeks),
  // with the same partial credit.
  const prior = weekProgress({
    goals,
    entries,
    userId,
    weekStart: priorStart,
    today,
    weekStartsOn,
    asOf: addDays(asOf, -7),
  });
  const vsPrior = prior.hasPlanned ? formatVsPrior(percent - prior.percent) : null;

  const paced = shown.filter(hasPace);
  const goalsOnPace =
    paced.length === 0
      ? null
      : {
          onPace: paced.filter(
            (goal) =>
              achievedInWeek(goal, weekStart, weekEnd) ||
              atOrAheadOfPace(goal, goals, entries, asOf) === true,
          ).length,
          total: paced.length,
        };

  const itemsByGoal = itemsByTopGoal(week.items, goals);

  const ordered = [...shown].sort((a, b) => a.sortOrder - b.sortOrder);
  const reflectGoals: ReflectGoal[] = ordered.map((goal) => {
    const items = itemsByGoal.get(goal.id) ?? [];
    return {
      id: goal.id,
      title: goal.title,
      subLine: goalSubLine(goal, items, goals, entries, weekStart, asOf, weekStartsOn),
      pill: goalPill(goal, items, goals, entries, weekStart, weekEnd, asOf),
      weekPct: (() => {
        const done = plannedDone(goal, items);
        return done == null ? null : Math.round(done * 100);
      })(),
      reflectedThisWeek: saved?.goalIds.includes(goal.id) ?? false,
    };
  });

  const earliest = firstGoalWeek(goals, userId, weekStartsOn);

  const byPill = (pills: ReflectPill[]) =>
    reflectGoals.filter((goal) => goal.pill != null && pills.includes(goal.pill)).map((goal) => goal.title);

  let title: string;
  let cardLabel: string;
  if (isCurrentWeek) {
    title = "Start this week's reflection early";
    cardLabel = 'This week';
  } else if (weekStart === last) {
    title = 'Reflect on last week';
    cardLabel = 'Last week';
  } else {
    title = 'Reflect on that week';
    cardLabel = 'That week';
  }

  return {
    weekStart,
    rangeLabel: weekRangeLabel(weekStart, weekStartsOn),
    title,
    cardLabel,
    percent,
    savedPercent,
    stepsDone: week.doneCount,
    stepsTotal: week.totalCount,
    goalsOnPace,
    vsPrior,
    streakWeeks: getWeekStreak(goals, entries, parseLocalDate(asOf), weekStartsOn),
    goals: reflectGoals,
    systemLine: systemLine({
      percent: savedPercent,
      stepsDone: week.doneCount,
      stepsTotal: week.totalCount,
      isCurrentWeek,
      isLastWeek: weekStart === last,
      onTargetTitles: byPill(['on_target', 'achieved']),
      behindTitles: byPill(['behind']),
    }),
    isReflected: saved != null,
    savedOn: saved?.savedOn ?? null,
    savedOnLabel: saved?.savedOn ? shortDayLabel(saved.savedOn) : null,
    savedChanges: saved?.changes ?? {},
    isCurrentWeek,
    progress,
    canReflect: saved == null && inReflectWindow(weekStart, today, weekStartsOn),
    canGoLater: weekStart < current,
    canGoEarlier: earliest != null && priorEnd >= earliest,
  };
}

export type WeekProgressStatus = 'all_done' | 'on_track' | 'keep_going';

/** A week's progress with partial credit (Progress tab, the chart and the reflect screen). */
export type WeekProgress = {
  weekStart: string;
  /** 0–100, rounded; 0 without planned steps. */
  percent: number;
  /** Some goal has planned steps that week. */
  hasPlanned: boolean;
  /** Today's place in the week, 1–7 (7 for a past week). */
  dayNumber: number;
  /** The current week's status; a past week is judged at its end. */
  status: WeekProgressStatus;
  /** Some goal of his is active that week. */
  hasActiveGoals: boolean;
  /** Each shown goal's percent of its planned steps, 0–100; null without planned steps. */
  goalPct: Record<string, number | null>;
};

/**
 * One week's progress with partial credit: 3 of 4 runs is 75%. A goal's percent is the average of
 * its planned steps (each capped at 100%); the week's is the average of the goals that have
 * planned steps. A past week counts the whole week (a one-time step only when done); the current
 * week counts to today. On track when the percent is at least the share of the week's days already
 * finished (today not counted). Step counts, pills, saved reflections and streaks keep their math.
 */
export function weekProgress(input: {
  goals: Goal[];
  entries: GoalEntry[];
  userId: string;
  weekStart: string;
  today: string;
  weekStartsOn: WeekStart;
  /** Count up to this day instead (vs prior week compares the same point in the week). */
  asOf?: string;
}): WeekProgress {
  const { goals, entries, userId, today, weekStartsOn } = input;
  const weekStart = startOfWeek(input.weekStart, weekStartsOn);
  const weekEnd = endOfWeek(weekStart, weekStartsOn);
  const isCurrent = weekStart === startOfWeek(today, weekStartsOn);
  const cutoff = input.asOf ?? (isCurrent ? today : null);
  const shown = goalsForWeek(goals, userId, weekStart, weekEnd);
  const week = weekItems(shown, goals, entries, weekStart, cutoff, weekStartsOn);
  const itemsByGoal = itemsByTopGoal(week.items, goals);

  const goalPct: Record<string, number | null> = {};
  const fractions: number[] = [];
  let planned = 0;
  let done = 0;
  for (const goal of shown) {
    const items = plannedItems(goal, itemsByGoal.get(goal.id) ?? []);
    if (items.length === 0) {
      goalPct[goal.id] = null;
      continue;
    }
    const fraction =
      items.reduce((sum, item) => sum + Math.max(0, Math.min(1, item.partial)), 0) / items.length;
    goalPct[goal.id] = Math.round(fraction * 100);
    fractions.push(fraction);
    planned += items.length;
    done += items.filter((item) => item.isDone).length;
  }

  const fraction = fractions.length === 0 ? 0 : fractions.reduce((a, b) => a + b, 0) / fractions.length;
  const finishedDays = isCurrent
    ? Math.max(0, weekDays(today, weekStartsOn).indexOf(today.slice(0, 10)))
    : 7;
  const status: WeekProgressStatus =
    planned > 0 && done === planned
      ? 'all_done'
      : fraction >= finishedDays / 7
        ? 'on_track'
        : 'keep_going';
  return {
    weekStart,
    percent: Math.round(fraction * 100),
    hasPlanned: fractions.length > 0,
    dayNumber: Math.min(7, finishedDays + 1),
    status,
    hasActiveGoals: shown.length > 0,
    goalPct,
  };
}

/** The current week's progress (same math as any week). */
export function currentWeekProgress(input: {
  goals: Goal[];
  entries: GoalEntry[];
  userId: string;
  today: string;
  weekStartsOn: WeekStart;
}): WeekProgress {
  return weekProgress({ ...input, weekStart: input.today });
}

/** The current week card's message on Progress. */
export function progressCardStatus(status: WeekProgressStatus): string {
  if (status === 'all_done') {
    return 'Way to go! 🎉';
  }
  return status === 'on_track' ? 'Right on track!' : 'You got this!';
}

/** One bar on the Progress chart. */
export type WeekBar = {
  weekStart: string;
  /** Null without planned steps (drawn as an empty track with "–"). */
  percent: number | null;
  reflected: boolean;
  isCurrent: boolean;
};

/** The chart's bars for the given weeks, oldest first. */
export function weekBars(input: {
  goals: Goal[];
  entries: GoalEntry[];
  userId: string;
  reflections: SavedReflection[];
  weeks: string[];
  today: string;
  weekStartsOn: WeekStart;
}): WeekBar[] {
  const current = startOfWeek(input.today, input.weekStartsOn);
  return input.weeks.map((weekStart) => {
    const progress = weekProgress({ ...input, weekStart });
    return {
      weekStart,
      percent: progress.hasPlanned ? progress.percent : null,
      reflected: reflectedWeek(input.reflections, weekStart, input.weekStartsOn) != null,
      isCurrent: weekStart === current,
    };
  });
}

/** "Nov 29 – Dec 5", "Nov 15 – 21". */
export function weekRangeDash(weekStart: string, weekStartsOn: WeekStart): string {
  return weekRangeLabel(weekStart, weekStartsOn).replace(' to ', ' – ');
}

/**
 * Home's "Last week's reflection is waiting" banner: from the first day of the week until last
 * week has a completed reflection, and only when some goal of his was active last week.
 */
export function lastWeekWaiting(input: {
  goals: Goal[];
  userId: string;
  today: string;
  weekStartsOn: WeekStart;
  /** completed_at of last week's saved reflection, if any. */
  lastWeekCompletedAt: string | null;
}): string | null {
  if (input.lastWeekCompletedAt) {
    return null;
  }
  const last = addDays(startOfWeek(input.today, input.weekStartsOn), -7);
  const active = goalsForWeek(input.goals, input.userId, last, endOfWeek(last, input.weekStartsOn));
  return active.length > 0 ? last : null;
}
