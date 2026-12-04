import { useEffect, useSyncExternalStore } from 'react';
import { getMyIdentity, SCREEN_NAME_PATTERN } from './profileApi';
import { containsBlockedWord } from './wordFilter';

/** One screen-name change every 30 days (journey 9, 65b). The server enforces it too. */
export const SCREEN_NAME_LOCK_DAYS = 30;

/** A character counts as a letter when it has upper and lower case (A–Z, é, ß, Ω and so on). */
function isLetter(char: string): boolean {
  return char.toLowerCase() !== char.toUpperCase();
}

/** Icon letters as saved: letters only, uppercase, at most 2. Any combination is allowed. */
export function normalizeIconLetters(input: string): string {
  return Array.from(input)
    .filter(isLetter)
    .join('')
    .toUpperCase()
    .slice(0, 2);
}

/** The letters to draw when none are saved: the first letter of the screen or display name. */
export function fallbackLetters(name: string): string {
  return normalizeIconLetters(name).slice(0, 1);
}

/** When the next screen-name change is allowed, or null when it is allowed now. */
export function screenNameUnlockDate(changedAt: string | null, now = new Date()): Date | null {
  if (!changedAt) {
    return null;
  }
  const changed = new Date(changedAt);
  if (Number.isNaN(changed.getTime())) {
    return null;
  }
  const unlock = new Date(changed.getTime() + SCREEN_NAME_LOCK_DAYS * 86_400_000);
  return unlock.getTime() > now.getTime() ? unlock : null;
}

/** What is wrong with a screen name before asking the server, or null when it can be checked. */
export function screenNameProblem(name: string): 'invalid' | 'blocked' | null {
  if (!SCREEN_NAME_PATTERN.test(name)) {
    return 'invalid';
  }
  return containsBlockedWord(name) ? 'blocked' : null;
}

// The icon letters for the signed-in person, shared by You and the bottom bar so a change on
// You shows on the bar at once.
type IconState = { userId: string | null; letters: string };
let iconState: IconState = { userId: null, letters: '' };
const listeners = new Set<() => void>();
let loadingFor: string | null = null;

function setIconState(next: IconState) {
  iconState = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** After saving new letters. */
export function setMyIconLetters(userId: string, letters: string): void {
  setIconState({ userId, letters });
}

/** Loads the person's icon letters once per sign-in (saved letters, else the name's first letter). */
export function refreshMyIconLetters(userId: string): Promise<void> {
  loadingFor = userId;
  return getMyIdentity()
    .then((identity) => {
      if (loadingFor !== userId) {
        return;
      }
      setIconState({
        userId,
        letters:
          identity.iconLetters ||
          fallbackLetters(identity.screenName || identity.displayName),
      });
    })
    .catch(() => {});
}

/** The icon letters to draw for the signed-in person ('' until loaded). */
export function useMyIconLetters(userId: string | null | undefined): string {
  const state = useSyncExternalStore(subscribe, () => iconState);
  useEffect(() => {
    if (userId && state.userId !== userId && loadingFor !== userId) {
      void refreshMyIconLetters(userId);
    }
  }, [userId, state.userId]);
  return userId && state.userId === userId ? state.letters : '';
}
