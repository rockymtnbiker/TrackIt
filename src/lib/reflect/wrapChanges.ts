import { qty } from './weekReflect';

/**
 * What changed during a reflection, for Wrap up's NEXT WEEK list (board ReflectWrapOff). Kept in
 * memory by week; cleared on Finish or when the hub closes. Target changes come from the target
 * session store; this holds the rest: steps started, steps added, My estimate changes, and goals
 * created from Wrap up. Only changes the app can see are recorded; anything else is "No change".
 */
export type WrapChange =
  | { kind: 'started'; goalId: string; stepId: string; title: string }
  | { kind: 'added'; goalId: string; stepId: string; title: string }
  | { kind: 'estimate'; goalId: string; pct: number }
  | { kind: 'newGoal'; goalId: string; title: string };

/** A step whose next-week target ended up different from its start-of-session target. */
export type TargetChangeLine = {
  goalId: string;
  stepId: string;
  title: string;
  /** The stepper's final value: per day for a daily amount, else per week. */
  value: number;
  perDay: boolean;
  unit: string | null;
  /** The first day the new target applies. */
  effectiveFrom: string;
};

/**
 * One decision saved with the reflection: goal_checkins[].changes (slice 11d). The same changes
 * Wrap up lists, so a past week can show "What you decided". Older reflections have none.
 */
export type SavedChange =
  | {
      kind: 'target';
      step_id: string;
      title: string;
      value: number;
      per: 'day' | 'week';
      unit: string | null;
      effective_from: string;
    }
  | { kind: 'started'; step_id: string; title: string }
  | { kind: 'added'; step_id: string; title: string }
  | { kind: 'estimate'; pct: number }
  | { kind: 'new_goal'; title: string };

export type WrapLine = { text: string; muted: boolean };
export type WrapRow = { id: string; title: string; lines: WrapLine[] };

const byWeek = new Map<string, WrapChange[]>();

function sameChange(a: WrapChange, b: WrapChange): boolean {
  if (a.kind !== b.kind) {
    return false;
  }
  if (a.kind === 'estimate' || a.kind === 'newGoal') {
    return a.goalId === b.goalId;
  }
  return a.stepId === (b as { stepId: string }).stepId;
}

/** Records a change; a later change of the same kind for the same step or goal replaces it. */
export function recordWrapChange(weekStart: string, change: WrapChange): void {
  const list = (byWeek.get(weekStart) ?? []).filter((item) => !sameChange(item, change));
  byWeek.set(weekStart, [...list, change]);
}

export function wrapChangesFor(weekStart: string): WrapChange[] {
  return byWeek.get(weekStart) ?? [];
}

export function clearWrapChanges(weekStart?: string): void {
  if (weekStart) {
    byWeek.delete(weekStart);
  } else {
    byWeek.clear();
  }
}

const name = (title: string) => title.trim() || 'Untitled';

/**
 * NEXT WEEK rows: every goal from the hub with one line per change ("No change" when none), then
 * a row for each goal created from Wrap up ("New goal").
 */
export function wrapUpRows(
  goals: { id: string; title: string }[],
  changes: WrapChange[],
  targets: TargetChangeLine[],
): WrapRow[] {
  const rows: WrapRow[] = goals.map((goal) => {
    const lines: WrapLine[] = [];
    for (const target of targets.filter((item) => item.goalId === goal.id)) {
      lines.push({
        text: `${name(target.title)}: now ${qty(target.value)} ${target.perDay ? 'a day' : 'a week'}`,
        muted: false,
      });
    }
    for (const change of changes) {
      if (change.goalId !== goal.id) {
        continue;
      }
      if (change.kind === 'started') {
        lines.push({ text: `${name(change.title)}: started`, muted: false });
      } else if (change.kind === 'added') {
        lines.push({ text: `${name(change.title)}: added`, muted: false });
      } else if (change.kind === 'estimate') {
        lines.push({ text: `Estimate: now ${Math.round(change.pct)}%`, muted: false });
      } else {
        // Created from Wrap up and already in the hub's list (the hub reloaded).
        lines.unshift({ text: 'New goal', muted: false });
      }
    }
    return {
      id: goal.id,
      title: name(goal.title),
      lines: lines.length > 0 ? lines : [{ text: 'No change', muted: true }],
    };
  });
  for (const change of changes) {
    if (change.kind === 'newGoal' && !goals.some((goal) => goal.id === change.goalId)) {
      rows.push({ id: change.goalId, title: name(change.title), lines: [{ text: 'New goal', muted: false }] });
    }
  }
  return rows;
}

/** A goal's changes as saved in its goal_checkins entry at Wrap up's Finish. */
export function savedChangesFor(
  goalId: string,
  changes: WrapChange[],
  targets: TargetChangeLine[],
): SavedChange[] {
  const saved: SavedChange[] = [];
  for (const target of targets) {
    if (target.goalId === goalId) {
      saved.push({
        kind: 'target',
        step_id: target.stepId,
        title: target.title,
        value: target.value,
        per: target.perDay ? 'day' : 'week',
        unit: target.unit,
        effective_from: target.effectiveFrom,
      });
    }
  }
  for (const change of changes) {
    if (change.goalId !== goalId) {
      continue;
    }
    if (change.kind === 'started' || change.kind === 'added') {
      saved.push({ kind: change.kind, step_id: change.stepId, title: change.title });
    } else if (change.kind === 'estimate') {
      saved.push({ kind: 'estimate', pct: Math.round(change.pct) });
    } else {
      saved.push({ kind: 'new_goal', title: change.title });
    }
  }
  return saved;
}

/** Goals created from Wrap up that are not among the hub's goals (each gets its own entry). */
export function newGoalsOf(goalIds: string[], changes: WrapChange[]): { id: string; title: string }[] {
  return changes
    .filter((change) => change.kind === 'newGoal' && !goalIds.includes(change.goalId))
    .map((change) => ({ id: change.goalId, title: (change as { title: string }).title }));
}

const str = (value: unknown): value is string => typeof value === 'string';
const num = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

/** Reads a saved changes array; null when there is none (a reflection from before slice 11d). */
export function asSavedChanges(value: unknown): SavedChange[] | null {
  if (!Array.isArray(value)) {
    return null;
  }
  const saved: SavedChange[] = [];
  for (const item of value) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const row = item as Record<string, unknown>;
    if (row.kind === 'target' && str(row.step_id) && num(row.value)) {
      saved.push({
        kind: 'target',
        step_id: row.step_id,
        title: str(row.title) ? row.title : '',
        value: row.value,
        per: row.per === 'day' ? 'day' : 'week',
        unit: str(row.unit) ? row.unit : null,
        effective_from: str(row.effective_from) ? row.effective_from : '',
      });
    } else if ((row.kind === 'started' || row.kind === 'added') && str(row.step_id)) {
      saved.push({ kind: row.kind, step_id: row.step_id, title: str(row.title) ? row.title : '' });
    } else if (row.kind === 'estimate' && num(row.pct)) {
      saved.push({ kind: 'estimate', pct: row.pct });
    } else if (row.kind === 'new_goal') {
      saved.push({ kind: 'new_goal', title: str(row.title) ? row.title : '' });
    }
  }
  return saved;
}
