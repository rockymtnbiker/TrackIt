import { useSyncExternalStore } from 'react';

/**
 * The "Goal added" toast on Home (board 53). The Create sheet sets it after saving;
 * the bottom-bar area shows it for 4 seconds with a View link to the new goal.
 */
let goalId: string | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

const SHOW_MS = 4000;

function emit() {
  listeners.forEach((listener) => listener());
}

export function showGoalAddedToast(id: string): void {
  goalId = id;
  if (timer) {
    clearTimeout(timer);
  }
  timer = setTimeout(hideGoalAddedToast, SHOW_MS);
  emit();
}

export function hideGoalAddedToast(): void {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  goalId = null;
  emit();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The new goal's id while the toast shows, otherwise null. */
export function useGoalAddedToast(): string | null {
  return useSyncExternalStore(subscribe, () => goalId);
}
