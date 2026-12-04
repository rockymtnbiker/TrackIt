import type { Goal, GoalStatus } from '../types/goal';

/**
 * Goal status in the app: Pending and Active are set automatically; a goal ends as Achieved or
 * Closed (journey 8). Steps use Achieved for "checked off".
 *
 * The database still holds 'done' for Achieved: TestFlight build 3 reads only pending, active and
 * done, so the app keeps writing 'done' until build 3 is retired (see statusForDb). Both 'done'
 * and 'achieved' read as Achieved.
 */
export function statusFromDb(value: string | null | undefined): GoalStatus {
  if (value === 'done' || value === 'achieved') {
    return 'achieved';
  }
  if (value === 'active' || value === 'closed') {
    return value;
  }
  return 'pending';
}

/**
 * The value saved to goals.status.
 * TEMP (build 3): Achieved is saved as 'done' because build 3 shows any other value as Pending.
 * When build 3 is retired, return status unchanged here and run the done-to-achieved migration.
 */
export function statusForDb(status: GoalStatus): string {
  return status === 'achieved' ? 'done' : status;
}

export function isAchieved(goal: Pick<Goal, 'status'>): boolean {
  return goal.status === 'achieved';
}

export function isClosed(goal: Pick<Goal, 'status'>): boolean {
  return goal.status === 'closed';
}

/** Achieved or Closed: the goal has ended. */
export function isFinished(goal: Pick<Goal, 'status'>): boolean {
  return goal.status === 'achieved' || goal.status === 'closed';
}

/** A step marked "No longer needed" on the Achieved screen. */
export function isSkipped(goal: Pick<Goal, 'skippedOn'>): boolean {
  return goal.skippedOn != null;
}

/** A step still to do: not achieved, not closed, not skipped. */
export function isOpen(goal: Pick<Goal, 'status' | 'skippedOn'>): boolean {
  return !isFinished(goal) && !isSkipped(goal);
}

/**
 * The goals that still count for Home and reminders: a Closed goal and everything under it are
 * left out, and so are skipped steps and the steps under an Achieved goal ("Leave them" keeps
 * them open for when the goal is reopened). An Achieved goal itself stays; Home decides how long
 * it shows.
 */
export function liveNodes(nodes: Goal[]): Goal[] {
  const byId = new Map(nodes.map((goal) => [goal.id, goal]));
  const ended = new Map<string, boolean>();
  const isEnded = (goal: Goal): boolean => {
    const known = ended.get(goal.id);
    if (known != null) {
      return known;
    }
    ended.set(goal.id, false);
    const parent = goal.parentId ? byId.get(goal.parentId) : undefined;
    const result =
      isClosed(goal) ||
      isSkipped(goal) ||
      (parent != null && (isAchieved(parent) || isEnded(parent)));
    ended.set(goal.id, result);
    return result;
  };
  return nodes.filter((goal) => !isEnded(goal));
}
