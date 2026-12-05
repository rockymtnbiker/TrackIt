import { useSyncExternalStore } from 'react';
import { clearTargetSession } from './targetSession';
import { clearWrapChanges } from './wrapChanges';

/**
 * Goals marked "Done with this goal" during a reflection, kept in memory by week. The hub shows
 * the green checks from here; Finish saves every goal, then the week is cleared, and leaving the
 * hub clears it too. Nothing here is saved. Clearing also ends the week's target session
 * (targetSession.ts), after saving any target still waiting.
 */
const doneByWeek = new Map<string, ReadonlySet<string>>();
const listeners = new Set<() => void>();
const EMPTY: ReadonlySet<string> = new Set();

function emit(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function markGoalReflected(weekStart: string, goalId: string): void {
  const next = new Set(doneByWeek.get(weekStart) ?? EMPTY);
  next.add(goalId);
  doneByWeek.set(weekStart, next);
  emit();
}

export function clearReflectSession(weekStart?: string): void {
  clearTargetSession(weekStart);
  clearWrapChanges(weekStart);
  if (weekStart) {
    doneByWeek.delete(weekStart);
  } else {
    doneByWeek.clear();
  }
  emit();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The goal ids marked done for this week. */
export function useReflectedGoals(weekStart: string | null): ReadonlySet<string> {
  return useSyncExternalStore(subscribe, () =>
    weekStart ? (doneByWeek.get(weekStart) ?? EMPTY) : EMPTY,
  );
}
