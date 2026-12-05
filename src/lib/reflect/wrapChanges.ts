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
};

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
