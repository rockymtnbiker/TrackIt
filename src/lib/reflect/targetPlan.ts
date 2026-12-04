import type { Goal, GoalTarget } from '../../types/goal';
import {
  goalStartDate,
  isDaily,
  isTracked,
  targetFor,
  weekTargetFor,
} from '../goalTree';
import type { WeekStart } from '../settingsApi';
import { endOfWeek } from '../week';

/**
 * Next week's target in reflect mode (slice 11b-2): the stepper's numbers and the goal_targets
 * versions a change writes. Pure, so the fixture check can run it.
 */

export type TargetFields = Pick<GoalTarget, 'targetAmount' | 'repeatPeriod' | 'plannedDays' | 'timesPerDay'>;
export type TargetRow = TargetFields & { effectiveFrom: string };
/** A step's target storage: its goal_targets versions and the goals row's own target_amount. */
export type TargetState = { goalTargetAmount: number | null; rows: TargetRow[] };
/** What to send. goalTargetAmount undefined leaves the goals row alone. */
export type TargetWrites = {
  upserts: TargetRow[];
  deletes: string[];
  goalTargetAmount?: number | null;
};

export type TargetStepper = {
  /** Shown value: per day for a daily amount (stored weekly x7), else per week. */
  value: number;
  perDay: boolean;
  min: number;
  /** Times per week can't pass 7, or the planned day count when days are picked. */
  max: number | null;
  /** A daily yes/no step has no number to change ("Every day"). */
  editable: boolean;
};

const round2 = (value: number) => Math.round(value * 100) / 100;

/** 1 up to 20, 5 up to 100, then 10. */
export function stepSize(value: number): number {
  if (value <= 20) {
    return 1;
  }
  return value <= 100 ? 5 : 10;
}

export function stepUp(value: number, max: number | null): number {
  const size = stepSize(value);
  const next = Math.floor(value / size + 1e-9) * size + size;
  return max == null ? next : Math.min(max, next);
}

export function stepDown(value: number, min = 1): number {
  const size = stepSize(value - 1e-9);
  const next = Math.ceil(value / size - 1e-9) * size - size;
  return Math.max(min, next);
}

function fieldsAt(step: Goal, weekStart: string, weekStartsOn: WeekStart): TargetFields {
  return targetFor(step, weekStart, endOfWeek(weekStart, weekStartsOn));
}

/** The stepper for a repeating step, starting at the target in effect from effectiveFrom. */
export function stepperFor(step: Goal, effectiveFrom: string, weekStartsOn: WeekStart): TargetStepper {
  const fields = fieldsAt(step, effectiveFrom, weekStartsOn);
  const subject = { ...step, ...fields };
  const tracked = isTracked(step);
  const daily = isDaily(subject);
  const weekly = weekTargetFor(step, effectiveFrom, weekStartsOn).target ?? 1;
  if (daily && !tracked) {
    return { value: weekly, perDay: false, min: 1, max: null, editable: false };
  }
  const perDay = daily && tracked;
  const planned = subject.plannedDays?.length ?? 0;
  return {
    value: Math.max(1, perDay ? round2(weekly / 7) : weekly),
    perDay,
    min: 1,
    max: tracked ? null : planned > 0 ? Math.min(7, planned) : 7,
    editable: true,
  };
}

export function storedAmount(shown: number, perDay: boolean): number {
  return perDay ? round2(shown * 7) : shown;
}

export function targetStateOf(step: Goal): TargetState {
  return {
    goalTargetAmount: step.targetAmount,
    rows: (step.targetHistory ?? []).map((row) => ({
      effectiveFrom: row.effectiveFrom,
      targetAmount: row.targetAmount,
      repeatPeriod: row.repeatPeriod,
      plannedDays: row.plannedDays,
      timesPerDay: row.timesPerDay,
    })),
  };
}

/**
 * Where storage should end up for a shown value, starting from the step as it was when the
 * session began. The start value gives back that state unchanged (nothing to write, and any
 * version written earlier in the session is undone). Otherwise:
 * - the old target is kept as a version on the step's start date when no version covers the
 *   step's first week, so earlier weeks and a running week keep reading it;
 * - one version starts on effectiveFrom (replacing one already there), and later versions take
 *   the new amount too;
 * - the goals row holds the newest target.
 */
export function plannedTargetState(
  baseline: Goal,
  shown: number,
  effectiveFrom: string,
  weekStartsOn: WeekStart,
): TargetState {
  const base = targetStateOf(baseline);
  const stepper = stepperFor(baseline, effectiveFrom, weekStartsOn);
  if (!stepper.editable || shown === stepper.value) {
    return base;
  }
  const amount = storedAmount(shown, stepper.perDay);
  const rows = base.rows.filter((row) => row.effectiveFrom !== effectiveFrom);

  const start = goalStartDate(baseline);
  const first = base.rows[0];
  const covered = first != null && start !== '' && first.effectiveFrom <= endOfWeek(start, weekStartsOn);
  if (start !== '' && start < effectiveFrom && !covered && !rows.some((row) => row.effectiveFrom === start)) {
    rows.push({
      effectiveFrom: start,
      targetAmount: baseline.targetAmount,
      repeatPeriod: baseline.repeatPeriod,
      plannedDays: baseline.plannedDays,
      timesPerDay: baseline.timesPerDay,
    });
  }

  rows.push({ ...fieldsAt(baseline, effectiveFrom, weekStartsOn), targetAmount: amount, effectiveFrom });
  const next = rows
    .map((row) => (row.effectiveFrom > effectiveFrom ? { ...row, targetAmount: amount } : row))
    .sort((a, b) => a.effectiveFrom.localeCompare(b.effectiveFrom));
  return { goalTargetAmount: amount, rows: next };
}

function sameRow(a: TargetRow, b: TargetRow): boolean {
  return (
    a.targetAmount === b.targetAmount &&
    a.repeatPeriod === b.repeatPeriod &&
    a.timesPerDay === b.timesPerDay &&
    JSON.stringify(a.plannedDays) === JSON.stringify(b.plannedDays)
  );
}

/** The writes that turn one storage state into another. */
export function targetWrites(from: TargetState, to: TargetState): TargetWrites {
  const before = new Map(from.rows.map((row) => [row.effectiveFrom, row]));
  const after = new Set(to.rows.map((row) => row.effectiveFrom));
  const writes: TargetWrites = {
    upserts: to.rows.filter((row) => {
      const old = before.get(row.effectiveFrom);
      return old == null || !sameRow(old, row);
    }),
    deletes: from.rows.map((row) => row.effectiveFrom).filter((day) => !after.has(day)),
  };
  if (from.goalTargetAmount !== to.goalTargetAmount) {
    writes.goalTargetAmount = to.goalTargetAmount;
  }
  return writes;
}

export function isEmptyWrite(writes: TargetWrites): boolean {
  return (
    writes.upserts.length === 0 && writes.deletes.length === 0 && writes.goalTargetAmount === undefined
  );
}

/** The step as storage leaves it (for showing results and the check script). */
export function withTargetState(step: Goal, state: TargetState): Goal {
  return {
    ...step,
    targetAmount: state.goalTargetAmount,
    targetHistory: state.rows.map((row, index) => ({
      ...row,
      id: `v${index}`,
      goalId: step.id,
      userId: step.userId,
      createdAt: '',
    })),
  };
}
