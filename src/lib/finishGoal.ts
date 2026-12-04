import type { CloseReason, Goal, GoalEntry } from '../types/goal';
import { buildChildrenMap, effectivePct, isRepeating, isTracked, rollupTotal } from './goalTree';
import { isOpen } from './goalStatus';
import { GOALS_TABLE } from './goalTables';
import { setGoalStatus } from './goalTreeApi';
import { disconnectGoal } from './groupsApi';
import { supabase } from './supabase';

/** What to do with open steps when a goal is achieved (screen 16). */
export type OpenStepsChoice = 'skip' | 'achieve' | 'leave';

/** Every step under the goal, at any depth, that is still open. */
export function openStepsUnder(goal: Goal, nodes: Goal[]): Goal[] {
  const childrenMap = buildChildrenMap(nodes);
  const open: Goal[] = [];
  const stack = [...(childrenMap.get(goal.id) ?? [])];
  const seen = new Set<string>();
  while (stack.length > 0) {
    const step = stack.pop();
    if (!step || seen.has(step.id)) {
      continue;
    }
    seen.add(step.id);
    if (isOpen(step)) {
      open.push(step);
    }
    stack.push(...(childrenMap.get(step.id) ?? []));
  }
  return open;
}

/**
 * Mark a goal Achieved (the celebration saves this as soon as it opens). A goal connected to a
 * group goal is then disconnected; runs already counted stay in the group totals.
 */
export async function achieveGoal(goal: Goal, today: string): Promise<void> {
  if (goal.status !== 'achieved') {
    await setGoalStatus(goal.id, 'achieved', today);
  }
  await disconnectIfConnected(goal);
}

/** Apply the open-steps choice from the celebration ("Leave them" changes nothing). */
export async function applyOpenSteps(
  goal: Goal,
  open: Goal[],
  choice: OpenStepsChoice,
  today: string,
): Promise<void> {
  if (open.length === 0 || choice === 'leave') {
    return;
  }
  if (choice === 'achieve') {
    for (const step of open) {
      await setGoalStatus(step.id, 'achieved', today);
    }
    return;
  }
  const { error } = await supabase
    .from(GOALS_TABLE)
    .update({ skipped_on: today })
    .in(
      'id',
      open.map((step) => step.id),
    )
    .eq('user_id', goal.userId);
  if (error) {
    throw error;
  }
}

/** Mark a goal Closed. Its steps are never touched. */
export async function closeGoal(
  goal: Goal,
  reason: CloseReason,
  progressAtClose: number | null,
  today: string,
): Promise<void> {
  await setGoalStatus(goal.id, 'closed', today, { reason, progressAtClose });
  await disconnectIfConnected(goal);
}

async function disconnectIfConnected(goal: Goal): Promise<void> {
  // A group copy can only be unlinked by an admin; it stays linked (journey 6).
  if (goal.groupGoalId != null && goal.groupLink === 'connected') {
    await disconnectGoal(goal.id);
  }
}

/**
 * Progress % saved with a closed goal: one time = its percent (estimate or steps); adds up = the
 * total against the target; repeating = the weeks (or months) on target.
 */
export function progressAtClose(
  goal: Goal,
  nodes: Goal[],
  entries: GoalEntry[],
  periods: { met: number; total: number },
): number | null {
  if (isRepeating(goal)) {
    return periods.total > 0 ? Math.round((periods.met / periods.total) * 100) : null;
  }
  if (isTracked(goal)) {
    const total = rollupTotal(goal, nodes, entries) ?? 0;
    const target = goal.targetAmount;
    return target != null && target > 0 ? Math.min(100, Math.round((total / target) * 100)) : null;
  }
  return effectivePct(goal, { nodes, entries });
}
