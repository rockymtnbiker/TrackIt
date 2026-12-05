import type { Goal, GoalEntry } from '../types/goal';
import { isRepeating } from './goalTree';

/**
 * A step's status as people see it. Not started is stored as 'pending'; No longer needed is a
 * step with skipped_on set (its stored status is left alone). Steps are never Closed.
 */
export type StepStatus = 'pending' | 'active' | 'achieved' | 'skipped';

export const STEP_STATUS_LABEL: Record<StepStatus, string> = {
  pending: 'Not started',
  active: 'Active',
  achieved: 'Achieved',
  skipped: 'No longer needed',
};

export const STEP_STATUS_SUB: Record<StepStatus, string> = {
  pending: 'Waiting for its turn',
  active: 'Working on it',
  achieved: 'You did it',
  skipped: 'Skip it',
};

export const STEP_STATUS_ORDER: StepStatus[] = ['pending', 'active', 'achieved', 'skipped'];

export function stepStatusOf(step: Pick<Goal, 'status' | 'skippedOn'>): StepStatus {
  if (step.skippedOn != null || step.status === 'closed') {
    return 'skipped';
  }
  return step.status;
}

/** Anything logged on the step itself: an entry, or a progress estimate above 0. */
export function hasLoggedProgress(step: Goal, entries: GoalEntry[]): boolean {
  return (step.progressPct ?? 0) > 0 || entries.some((entry) => entry.goalId === step.id);
}

/** Not started can be picked only while nothing has been logged on the step. */
export function canSetNotStarted(step: Goal, entries: GoalEntry[]): boolean {
  return !hasLoggedProgress(step, entries);
}

/**
 * The status a step added with "+ Add a step" starts with. Repeating steps start Active. A
 * one-time step starts Active when its goal (or parent step) has no open Active one-time step,
 * and Not started otherwise.
 */
export function newStepStatus(parentId: string, nodes: Goal[], repeating: boolean): 'active' | 'pending' {
  if (repeating) {
    return 'active';
  }
  const activeOneTime = nodes.some(
    (node) =>
      node.parentId === parentId &&
      !isRepeating(node) &&
      node.status === 'active' &&
      node.skippedOn == null,
  );
  return activeOneTime ? 'pending' : 'active';
}
