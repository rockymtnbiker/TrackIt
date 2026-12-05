import type { PlannedItem } from './goalReflect';
import { qty } from './weekReflect';
import type { SavedChange } from './wrapChanges';

/**
 * A reflected week's goal screen (board ReflectPastGoal): the "What you decided" rows, built from
 * the planned steps' results and the changes saved at Wrap up's Finish. Pure.
 */
export type DecidedRow = { id: string; title: string; lines: string[] };

/** The pinned line on a reflected week and its goal screens. */
export function savedLine(savedOnLabel: string | null): string {
  return savedOnLabel
    ? `Saved ${savedOnLabel}. Past weeks are read-only.`
    : 'Past weeks are read-only.';
}

export const CARRIED_OVER = 'Carried over to next week';

const name = (title: string) => title.trim() || 'Untitled';

function targetText(value: number, perDay: boolean): string {
  return `${qty(value)}${perDay ? ' a day' : ''}`;
}

/**
 * One row per step (or the goal, for its estimate) with what was decided:
 * - a weekly step: "Next week's target: 6" when changed, else "Next week's target: 5, no change";
 * - a one-time step planned that week and not done: "Carried over to next week";
 * - "Started", "Added" and "Estimate: now 35%" from the saved changes.
 * Null when the reflection saved no changes (one from before slice 11d): the section is left out.
 */
export function decidedRows(input: {
  goalId: string;
  goalTitle: string;
  planned: PlannedItem[];
  changes: SavedChange[] | null | undefined;
}): DecidedRow[] | null {
  const { changes, planned } = input;
  if (!changes) {
    return null;
  }
  const rows = new Map<string, DecidedRow>();
  const add = (id: string, title: string, line: string) => {
    const row = rows.get(id) ?? { id, title: name(title), lines: [] };
    row.lines.push(line);
    rows.set(id, row);
  };
  const targetOf = (stepId: string) =>
    changes.find(
      (change): change is Extract<SavedChange, { kind: 'target' }> =>
        change.kind === 'target' && change.step_id === stepId,
    );
  const estimate = changes.find(
    (change): change is Extract<SavedChange, { kind: 'estimate' }> => change.kind === 'estimate',
  );

  for (const item of planned) {
    if (item.kind === 'repeating') {
      const changed = targetOf(item.id);
      if (changed) {
        add(item.id, item.title, `Next week's target: ${targetText(changed.value, changed.per === 'day')}`);
      } else if (item.stepper.editable) {
        add(item.id, item.title, `Next week's target: ${targetText(item.stepper.value, item.stepper.perDay)}, no change`);
      }
    } else if (item.kind === 'oneTime') {
      if (item.state !== 'done') {
        add(item.id, item.title, CARRIED_OVER);
      }
    } else if (item.kind === 'estimate' && estimate) {
      add(item.id, input.goalTitle, `Estimate: now ${Math.round(estimate.pct)}%`);
    }
  }

  for (const change of changes) {
    if (change.kind === 'target' && !rows.has(change.step_id)) {
      add(change.step_id, change.title, `Next week's target: ${targetText(change.value, change.per === 'day')}`);
    } else if (change.kind === 'started') {
      add(change.step_id, change.title, 'Started');
    } else if (change.kind === 'added') {
      add(change.step_id, change.title, 'Added');
    } else if (change.kind === 'estimate' && !rows.has(input.goalId)) {
      add(input.goalId, input.goalTitle, `Estimate: now ${Math.round(change.pct)}%`);
    }
  }
  return [...rows.values()];
}
