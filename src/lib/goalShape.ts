import { isDaily, isRepeating, storedTimesPerDay } from './goalTree';
import { parseLocalDate } from './localDate';
import type { Goal, RepeatPeriod } from '../types/goal';

/**
 * The goal's type and amount as the version 2 Create sheet and the Details Repeats editor show
 * them, and how they map to the stored version 1 fields (see docs/goal-types.md, Storage note).
 */
export type GoalKind = 'repeats' | 'once' | 'addsUp';
export type Cadence = 'daily' | 'weekly' | 'monthly';

export type GoalShape = {
  kind: GoalKind;
  cadence: Cadence;
  /** As typed. Blank is allowed: a blank count is 1, a blank amount has no target. */
  amount: string;
  unit: string;
  plannedDays: number[];
};

export const KINDS: { value: GoalKind; label: string }[] = [
  { value: 'repeats', label: 'Repeats' },
  { value: 'once', label: 'One time' },
  { value: 'addsUp', label: 'Adds up' },
];

export const CADENCES: { value: Cadence; label: string; period: string }[] = [
  { value: 'daily', label: 'Daily', period: 'day' },
  { value: 'weekly', label: 'Weekly', period: 'week' },
  { value: 'monthly', label: 'Monthly', period: 'month' },
];

/** Version 1 limits for counts: 1–12 a day, 1–21 a week, 1–60 a month. */
export const COUNT_MAX: Record<Cadence, number> = {
  daily: 12,
  weekly: 21,
  monthly: 60,
};

export const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

/** A unit of "times" (or none) counts; any other unit measures an amount. */
export function isCountUnit(unit: string): boolean {
  const trimmed = unit.trim().toLowerCase();
  return trimmed === '' || trimmed === 'time' || trimmed === 'times';
}

export function clampCount(value: number, max: number): number {
  const rounded = Math.round(value);
  if (!Number.isFinite(rounded) || rounded < 1) {
    return 1;
  }
  return Math.min(max, rounded);
}

export function parseAmount(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  const amount = Number(trimmed);
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

export function formatTargetDate(value: string): string {
  return parseLocalDate(value.slice(0, 10)).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatAmount(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return String(rounded);
}

export type RepeatFields = {
  repeatPeriod: RepeatPeriod | null;
  plannedDays: number[] | null;
  unit: string | null;
  targetAmount: number | null;
  timesPerDay: number;
};

/**
 * The stored fields for a shape, the version 1 way: Daily is a week goal planned on all 7 days,
 * and a daily amount is saved as the weekly total.
 */
export function repeatFieldsFor(shape: GoalShape): RepeatFields {
  const count = isCountUnit(shape.unit);
  const entered = parseAmount(shape.amount);
  const amount = entered ?? 1;
  const unitText = shape.unit.trim();

  const fields: RepeatFields = {
    repeatPeriod: null,
    plannedDays: null,
    unit: null,
    targetAmount: null,
    timesPerDay: 1,
  };

  if (shape.kind === 'repeats') {
    if (shape.cadence === 'daily') {
      fields.repeatPeriod = 'week';
      fields.plannedDays = [...ALL_DAYS];
      if (count) {
        fields.timesPerDay = clampCount(amount, COUNT_MAX.daily);
      } else {
        fields.unit = unitText;
        fields.targetAmount = entered == null ? null : entered * 7;
      }
    } else if (shape.cadence === 'weekly') {
      fields.repeatPeriod = 'week';
      fields.plannedDays = [...shape.plannedDays].sort((a, b) => a - b);
      if (count) {
        fields.targetAmount = clampCount(amount, COUNT_MAX.weekly);
      } else {
        fields.unit = unitText;
        fields.targetAmount = entered;
      }
    } else {
      fields.repeatPeriod = 'month';
      fields.plannedDays = [];
      if (count) {
        fields.targetAmount = clampCount(amount, COUNT_MAX.monthly);
      } else {
        fields.unit = unitText;
        fields.targetAmount = entered;
      }
    }
  } else if (shape.kind === 'addsUp') {
    fields.unit = unitText || 'times';
    fields.targetAmount = entered;
  }

  return fields;
}

/** The shape a stored goal reads as, so the Repeats editor starts from what is saved. */
export function shapeFromGoal(goal: Goal): GoalShape {
  const unit = goal.unit ?? 'times';
  const target = goal.targetAmount;
  if (!isRepeating(goal)) {
    return {
      kind: goal.unit != null ? 'addsUp' : 'once',
      cadence: 'weekly',
      amount: target != null ? formatAmount(target) : '',
      unit,
      plannedDays: [],
    };
  }
  const counts = goal.unit == null;
  if (goal.repeatPeriod === 'month') {
    return {
      kind: 'repeats',
      cadence: 'monthly',
      amount: target != null ? formatAmount(target) : counts ? '1' : '',
      unit,
      plannedDays: [],
    };
  }
  if (isDaily(goal)) {
    return {
      kind: 'repeats',
      cadence: 'daily',
      amount: counts
        ? String(storedTimesPerDay(goal.timesPerDay))
        : target != null
          ? formatAmount(target / 7)
          : '',
      unit,
      plannedDays: [...ALL_DAYS],
    };
  }
  const planned = goal.plannedDays ?? [];
  return {
    kind: 'repeats',
    cadence: 'weekly',
    amount:
      target != null ? formatAmount(target) : counts ? String(Math.max(1, planned.length)) : '',
    unit,
    plannedDays: [...planned],
  };
}
