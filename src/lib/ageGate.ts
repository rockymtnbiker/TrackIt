import { useSyncExternalStore } from 'react';
import type { AgeRange } from './profileApi';

/** Whole years between the birthdate and today, in local time. */
export function ageOn(birthdate: Date, today: Date = new Date()): number {
  let age = today.getFullYear() - birthdate.getFullYear();
  const beforeBirthday =
    today.getMonth() < birthdate.getMonth() ||
    (today.getMonth() === birthdate.getMonth() && today.getDate() < birthdate.getDate());
  if (beforeBirthday) {
    age -= 1;
  }
  return age;
}

/**
 * The stored age_range for an age of 13 or more. 13 to 17 is 'under_18', which is the flag
 * the teen safety layer reads (chat contact blocking, coach card hidden).
 */
export function ageRangeForAge(age: number): AgeRange {
  if (age < 18) {
    return 'under_18';
  }
  if (age < 25) {
    return '18_24';
  }
  if (age < 35) {
    return '25_34';
  }
  if (age < 50) {
    return '35_49';
  }
  return '50_plus';
}

/**
 * Under-13 block for this app session only. Kept in memory, never saved: nothing about the
 * person's age goes to the database or the device. Closing and reopening the app clears it.
 */
let blockedThisSession = false;
let noticeShowing = false;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((listener) => listener());
}

export function isUnder13BlockedThisSession(): boolean {
  return blockedThisSession;
}

/** Called when someone enters an under-13 birthdate. Shows screen 33 until they tap Done. */
export function blockUnder13ForSession(): void {
  blockedThisSession = true;
  noticeShowing = true;
  emit();
}

export function closeUnder13Notice(): void {
  noticeShowing = false;
  emit();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** True while the signed-out under-13 notice should cover the app. */
export function useUnder13Notice(): boolean {
  return useSyncExternalStore(subscribe, () => noticeShowing);
}
