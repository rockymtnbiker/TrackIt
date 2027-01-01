import type { Goal, GoalEntry } from '../types/goal';
import { buildChildrenMap } from './goalTree';
import { amountWithUnit, measuresAmount, shapeFromGoal, updatedRepeatFields, type GoalShape } from './goalShape';

/**
 * A goal has one current type and unit, and its logs hold only a number (or nothing, for a count),
 * so changing the type or unit changes how past logs read. This is what will happen to them.
 */
export type PastLogsWarning = {
  /** The same key for the same effect, so one edit isn't asked about twice. */
  key: 'hidden' | 'zero' | 'ones' | 'unit' | 'rollup';
  title: string;
  message: string;
};

function nameOf(goal: Goal): string {
  return goal.title.trim() || 'Untitled';
}

/** The nearest goal above this one in the given unit: this goal's logs add to its total. */
function aboveIn(goal: Goal, unit: string | null, nodes: Goal[]): Goal | null {
  if (unit == null) {
    return null;
  }
  const seen = new Set([goal.id]);
  let parentId = goal.parentId;
  while (parentId && !seen.has(parentId)) {
    seen.add(parentId);
    const parent = nodes.find((item) => item.id === parentId);
    if (parent?.unit === unit) {
      return parent;
    }
    parentId = parent?.parentId ?? null;
  }
  return null;
}

/** Steps below this goal in the given unit: their logs add to this goal's total. */
function belowIn(goal: Goal, unit: string | null, nodes: Goal[]): Set<string> {
  const found = new Set<string>();
  if (unit == null) {
    return found;
  }
  const children = buildChildrenMap(nodes);
  const seen = new Set([goal.id]);
  const stack = [...(children.get(goal.id) ?? [])];
  while (stack.length > 0) {
    const item = stack.pop();
    if (!item || seen.has(item.id)) {
      continue;
    }
    seen.add(item.id);
    if (item.unit === unit) {
      found.add(item.id);
    }
    stack.push(...(children.get(item.id) ?? []));
  }
  return found;
}

/** What saving `shape` does to the goal's past logs, or null when they read the same. */
export function pastLogsWarning(
  goal: Goal,
  shape: GoalShape,
  nodes: Goal[],
  entries: GoalEntry[],
): PastLogsWarning | null {
  const saved = shapeFromGoal(goal);
  const nextUnit = updatedRepeatFields(goal, shape).unit;
  const own = entries.filter((entry) => entry.goalId === goal.id);
  const noun = goal.parentId != null ? 'step' : 'goal';
  const isAmount = measuresAmount(goal, shape);
  const wasAmount = measuresAmount(goal, saved);
  const total = own.reduce((sum, entry) => sum + (entry.value ?? 0), 0);

  let key: PastLogsWarning['key'] | null = null;
  const lines: string[] = [];
  if (own.length > 0) {
    if (shape.kind === 'once') {
      if (saved.kind !== 'once') {
        key = 'hidden';
        lines.push(
          `Your past logs are kept, but they won't show or count while this is a one-time ${noun}.`,
        );
      }
    } else if (!isAmount) {
      if (own.some((entry) => entry.value != null)) {
        key = 'ones';
        lines.push('Each past log will count as 1 time, whatever its amount.');
      }
    } else if (wasAmount && goal.unit !== nextUnit) {
      if (total > 0) {
        key = 'unit';
        lines.push(
          `Past logs aren't converted: ${amountWithUnit(total, goal.unit ?? '')} will show as ${amountWithUnit(total, nextUnit ?? '')}.`,
        );
      }
    } else if (!wasAmount && own.some((entry) => entry.value == null)) {
      key = 'zero';
      lines.push(`Your past logs have no amount, so they'll count as 0 ${nextUnit ?? ''}.`);
    }
  }

  // Totals only add up steps and goals in exactly the same unit.
  if (goal.unit !== nextUnit) {
    const below = belowIn(goal, goal.unit, nodes);
    if (entries.some((entry) => below.has(entry.goalId) && entry.value != null)) {
      key = key ?? 'rollup';
      lines.push(`Logs on steps in ${goal.unit} will stop adding to this ${noun}.`);
    }
    if (total > 0) {
      const from = aboveIn(goal, goal.unit, nodes);
      const to = aboveIn(goal, nextUnit, nodes);
      if (from) {
        key = key ?? 'rollup';
        lines.push(`This ${noun}'s logs will stop adding to ${nameOf(from)}.`);
      }
      if (to) {
        key = key ?? 'rollup';
        lines.push(`This ${noun}'s logs will add to ${nameOf(to)}.`);
      }
    }
  }

  if (key == null) {
    return null;
  }
  return {
    key,
    title: shape.kind === saved.kind ? 'Change the unit?' : 'Change the type?',
    message: lines.join(' '),
  };
}
