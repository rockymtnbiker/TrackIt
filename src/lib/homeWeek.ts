import type { Goal } from '../types/goal';
import { liveNodes } from './goalStatus';
import type { WeekStart } from './settingsApi';
import { startOfWeek } from './week';

function rootOf(goal: Goal, byId: Map<string, Goal>): Goal {
  let current = goal;
  const seen = new Set<string>();
  while (current.parentId != null && !seen.has(current.id)) {
    seen.add(current.id);
    const parent = byId.get(current.parentId);
    if (!parent) {
      break;
    }
    current = parent;
  }
  return current;
}

/** The first day of the week an Achieved goal was achieved in, in Home's week. */
function achievedWeek(goal: Goal, weekStartsOn: WeekStart): string | null {
  const end = goal.actualEndDate?.slice(0, 10);
  return end ? startOfWeek(end, weekStartsOn) : null;
}

/**
 * The goals Home shows for the week of selectedDate. An Achieved top-level goal (saved as
 * 'achieved' or as build 3's 'done'):
 * - in a week before the one it was achieved in, shows as it did while it was being worked on:
 *   it reads as Active and its steps stay, so Home draws its normal card;
 * - in the week it was achieved in, stays alone (no steps) for the Achieved badge card;
 * - in later weeks, is left out with its steps.
 * Everything else follows liveNodes: Closed goals and skipped steps are left out.
 */
export function nodesForWeek(
  all: Goal[],
  selectedDate: string,
  weekStartsOn: WeekStart,
): Goal[] {
  const selectedWeek = startOfWeek(selectedDate, weekStartsOn);
  const byId = new Map(all.map((goal) => [goal.id, goal]));
  const view: Goal[] = [];
  for (const goal of all) {
    const root = rootOf(goal, byId);
    if (root.status !== 'achieved') {
      view.push(goal);
      continue;
    }
    const week = achievedWeek(root, weekStartsOn);
    if (week != null && selectedWeek < week) {
      view.push(goal.id === root.id ? { ...goal, status: 'active' } : goal);
      continue;
    }
    if (goal.id === root.id && (week == null || selectedWeek === week)) {
      view.push(goal);
    }
  }
  return liveNodes(view);
}

/** A top-level goal that is Achieved: Home draws it as the Achieved badge card, not as rows. */
export function isAchievedGoal(goal: Goal): boolean {
  return goal.parentId == null && goal.status === 'achieved';
}

/** The Achieved badge card shows only in the week the goal was achieved (Home's week). */
export function achievedInWeekOf(
  goal: Goal,
  selectedDate: string,
  weekStartsOn: WeekStart,
): boolean {
  const week = achievedWeek(goal, weekStartsOn);
  return (
    isAchievedGoal(goal) && week != null && week === startOfWeek(selectedDate, weekStartsOn)
  );
}
