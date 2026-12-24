import { useSyncExternalStore } from 'react';
import { AppState } from 'react-native';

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

/** iOS takes a moment to report that Messages has opened. */
const APP_SWITCH_MS = 600;

/** For leaving Invite a partner: he may be in Messages, so the toast waits until he is back. */
export function showGoalAddedToastWhenActive(id: string): void {
  setTimeout(() => {
    if (AppState.currentState === 'active') {
      showGoalAddedToast(id);
      return;
    }
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        subscription.remove();
        showGoalAddedToast(id);
      }
    });
  }, APP_SWITCH_MS);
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
