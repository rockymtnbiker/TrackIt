import { formatAmount, formatTargetDate } from '../../lib/goalShape';
import {
  buildChildrenMap,
  dayCount,
  dayTotal,
  effectivePct,
  getPeriodRange,
  goalStartDate,
  isDaily,
  isPeriodTargetMet,
  isRepeating,
  isTracked,
  periodTarget,
  periodTotal,
  rollupTotal,
  timesPerDay,
} from '../../lib/goalTree';
import type { WeekStart } from '../../lib/settingsApi';
import type { Goal, GoalEntry } from '../../types/goal';
import { addDays } from '../../utils/date';

/** What the Summary tab's big ring shows. */
export type RingModel = {
  /** 0 to 1. */
  fraction: number;
  /** Slices for a count of 7 or fewer (one per time); 0 means a smooth ring. */
  segments: number;
  filledSegments: number;
  /** "3/4", "12/20", "40%". */
  value: string;
  /** "this week", "miles today", "of 500 $". */
  caption: string;
  /** A solid green check: a one-time goal achieved, or an Adds up goal at its total. */
  complete: boolean;
};

export type Tile = { label: string; value: string };

export type SummaryModel = {
  ring: RingModel;
  tiles: Tile[];
  /** How Log progress behaves. */
  log: 'tap' | 'amount' | 'estimate';
};

export type GoalTypeName = 'repeatingCount' | 'repeatingAmount' | 'oneTime' | 'addsUp';

export function goalTypeName(goal: Goal): GoalTypeName {
  if (isRepeating(goal)) {
    return isTracked(goal) ? 'repeatingAmount' : 'repeatingCount';
  }
  return isTracked(goal) ? 'addsUp' : 'oneTime';
}

function withUnit(value: string, unit: string | null): string {
  return unit ? `${value} ${unit}` : value;
}

function targetDateTile(goal: Goal): Tile {
  return {
    label: 'Target date',
    value: goal.targetEndDate ? formatTargetDate(goal.targetEndDate) : 'None',
  };
}

/** Weeks (or months) from the goal's start through this one where the target was met. */
export function periodsOnTarget(
  goal: Goal,
  entries: GoalEntry[],
  today: string,
  weekStartsOn: WeekStart,
): { met: number; total: number } {
  const period = goal.repeatPeriod ?? 'week';
  let day = goalStartDate(goal) || today;
  if (day > today) {
    day = today;
  }
  let met = 0;
  let total = 0;
  // A guard so a bad start date can never loop for long (about 20 years of weeks).
  for (let guard = 0; day <= today && guard < 1100; guard += 1) {
    const range = getPeriodRange(day, period, weekStartsOn);
    const isMet = isPeriodTargetMet(goal, entries, range.start, weekStartsOn);
    // The current week (or month) counts only once it is met; it is not over yet.
    if (range.end < today || isMet) {
      total += 1;
    }
    if (isMet) {
      met += 1;
    }
    day = addDays(range.end, 1);
  }
  return { met, total };
}

function fractionOf(done: number, target: number | null): number {
  if (target == null || target <= 0) {
    return done > 0 ? 1 : 0;
  }
  return Math.max(0, Math.min(1, done / target));
}

export function summaryFor(
  goal: Goal,
  nodes: Goal[],
  entries: GoalEntry[],
  today: string,
  weekStartsOn: WeekStart,
): SummaryModel {
  const kind = goalTypeName(goal);
  const own = entries.filter((entry) => entry.goalId === goal.id);

  if (kind === 'repeatingCount' || kind === 'repeatingAmount') {
    const tracked = kind === 'repeatingAmount';
    const daily = isDaily(goal);
    let done: number;
    let target: number | null;
    let caption: string;
    if (daily) {
      done = tracked ? dayTotal(entries, goal.id, today) : dayCount(entries, goal.id, today);
      target = tracked
        ? goal.targetAmount != null
          ? goal.targetAmount / 7
          : null
        : timesPerDay(goal);
      caption = tracked ? withUnit('', goal.unit).trim() + ' today' : 'today';
    } else {
      done = periodTotal(goal, entries, today, weekStartsOn);
      target = periodTarget(goal, today, weekStartsOn);
      const period = goal.repeatPeriod === 'month' ? 'this month' : 'this week';
      caption = tracked && goal.unit ? `${goal.unit} ${period}` : period;
    }
    const segments = !tracked && target != null && target >= 1 && target <= 7 ? target : 0;
    const onTarget = periodsOnTarget(goal, entries, today, weekStartsOn);
    const periodWord = goal.repeatPeriod === 'month' ? 'Months' : 'Weeks';
    const totalValue = tracked
      ? withUnit(formatAmount(own.reduce((sum, entry) => sum + (entry.value ?? 0), 0)), goal.unit)
      : `${own.length} ${own.length === 1 ? 'time' : 'times'}`;
    return {
      ring: {
        fraction: fractionOf(done, target),
        segments,
        filledSegments: Math.min(segments, done),
        value:
          target != null ? `${formatAmount(done)}/${formatAmount(target)}` : formatAmount(done),
        caption,
        complete: false,
      },
      tiles: [
        { label: `${periodWord} on target`, value: `${onTarget.met} of ${onTarget.total}` },
        { label: 'Total', value: totalValue },
        targetDateTile(goal),
      ],
      log: tracked ? 'amount' : 'tap',
    };
  }

  if (kind === 'addsUp') {
    const total = rollupTotal(goal, nodes, entries) ?? 0;
    const target = goal.targetAmount;
    const week = getPeriodRange(today, 'week', weekStartsOn);
    const thisWeek =
      rollupTotal(
        goal,
        nodes,
        entries.filter((entry) => entry.entryDate >= week.start && entry.entryDate <= week.end),
      ) ?? 0;
    const complete =
      goal.status === 'achieved' || (target != null && target > 0 && total >= target);
    return {
      ring: {
        fraction: fractionOf(total, target),
        segments: 0,
        filledSegments: 0,
        value:
          target != null ? `${formatAmount(total)}/${formatAmount(target)}` : formatAmount(total),
        caption: goal.unit ?? '',
        complete,
      },
      tiles: [
        { label: 'This week', value: withUnit(formatAmount(thisWeek), goal.unit) },
        {
          label: 'To go',
          value:
            target != null
              ? withUnit(formatAmount(Math.max(0, target - total)), goal.unit)
              : 'No target',
        },
        targetDateTile(goal),
      ],
      log: 'amount',
    };
  }

  // One time.
  const pct = effectivePct(goal, { nodes, entries }) ?? 0;
  const children = buildChildrenMap(nodes).get(goal.id) ?? [];
  const finished = children.filter((child) => child.status === 'achieved').length;
  const start = goalStartDate(goal);
  const daysActive =
    start && start <= today
      ? Math.round(
          (new Date(`${today}T12:00:00`).getTime() - new Date(`${start}T12:00:00`).getTime()) /
            86400000,
        ) + 1
      : 0;
  return {
    ring: {
      fraction: pct / 100,
      segments: 0,
      filledSegments: 0,
      value: `${pct}%`,
      caption: goal.status === 'achieved' ? 'achieved' : 'progress',
      complete: goal.status === 'achieved',
    },
    tiles: [
      {
        label: 'Steps done',
        value: children.length > 0 ? `${finished} of ${children.length}` : 'No steps',
      },
      { label: 'Days active', value: String(daysActive) },
      targetDateTile(goal),
    ],
    log: 'estimate',
  };
}
