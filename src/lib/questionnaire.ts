import AsyncStorage from '@react-native-async-storage/async-storage';
import { addDays } from '../utils/date';
import { parseLocalDate, toLocalDateString } from './localDate';

/**
 * The tester questionnaire: the card on You, and its reminders until the form is first submitted.
 * Day 0 (the first login, or the first open of the update that added this) and whether it was
 * submitted are kept per account, on this phone only. lib/reminders.ts schedules and cancels.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
/** Development only: one day is one minute, so the schedule can be watched in Expo Go. */
const DEV_DAY_MS = 60 * 1000;
const HORIZON_DAYS = 60;
const NOON = 12;

/** The first reminders, by day; after the last of them, LATER_TEXT every EVERY_DAYS days. */
const FIRST_REMINDERS = [
  {
    day: 2,
    body: "Thanks for testing TrackIt! In about a week I'll ask for your feedback. Notice what you like, what's confusing, and what's missing.",
  },
  {
    day: 8,
    body: "You've used TrackIt for a week, and I'd like some feedback. Tap to see the questions.",
  },
  { day: 10, body: "I'm ready for your feedback. Tap here to fill it out." },
];
const LATER_FROM_DAY = 12;
const EVERY_DAYS = 2;
const LATER_TEXT = 'Reminder: tap here to give your TrackIt feedback.';

export const QUESTIONNAIRE_ID_PREFIX = 'questionnaire-';

/** Development has its own key, so day 0 started over there when the schedule changed (Dec 31). */
const dayZeroKey = (userId: string) =>
  `trackit.questionnaire-day0${__DEV__ ? '-dev2' : ''}.${userId}`;
const submittedKey = (userId: string) => `trackit.questionnaire-submitted.${userId}`;

/** Submitted since the app opened: known at once, before the phone's storage has caught up. */
const submittedNow = new Set<string>();

export type QuestionnaireNote = { at: number; body: string; identifier: string };

/** When day 0 was, in milliseconds. Set the first time this runs for an account, then never again. */
export async function questionnaireDayZero(userId: string): Promise<number> {
  const saved = Number(await AsyncStorage.getItem(dayZeroKey(userId)));
  if (Number.isFinite(saved) && saved > 0) {
    return saved;
  }
  const now = Date.now();
  await AsyncStorage.setItem(dayZeroKey(userId), String(now));
  return now;
}

export async function isQuestionnaireSubmitted(userId: string): Promise<boolean> {
  return submittedNow.has(userId) || (await AsyncStorage.getItem(submittedKey(userId))) != null;
}

export async function saveQuestionnaireSubmitted(userId: string): Promise<void> {
  submittedNow.add(userId);
  await AsyncStorage.setItem(submittedKey(userId), new Date().toISOString());
}

/** Noon, local time, that many days after day 0. In development, that many minutes after it. */
function timeOfDay(dayZero: number, day: number, dev: boolean): number {
  if (dev) {
    return dayZero + day * DEV_DAY_MS;
  }
  const date = parseLocalDate(addDays(toLocalDateString(new Date(dayZero)), day));
  date.setHours(NOON, 0, 0, 0);
  return date.getTime();
}

/** The nth reminder's day and text, counting from 0. */
function reminderAt(index: number): { day: number; body: string } {
  return (
    FIRST_REMINDERS[index] ?? {
      day: LATER_FROM_DAY + (index - FIRST_REMINDERS.length) * EVERY_DAYS,
      body: LATER_TEXT,
    }
  );
}

/** Days 2, 8 and 10, then every 2 days from day 12: the ones still ahead within 60 days of now, soonest first. */
export function questionnaireNotes(
  userId: string,
  dayZero: number,
  now: number,
  room: number,
  dev: boolean,
): QuestionnaireNote[] {
  const end = now + HORIZON_DAYS * (dev ? DEV_DAY_MS : DAY_MS);
  const notes: QuestionnaireNote[] = [];
  for (let index = 0; notes.length < room; index += 1) {
    const { day, body } = reminderAt(index);
    const at = timeOfDay(dayZero, day, dev);
    if (at > end) {
      break;
    }
    if (at > now) {
      notes.push({
        at,
        body,
        // A tap is ignored when its identifier was the last one handled, so it names the account
        // and the schedule (v2): the same day under the earlier schedule was another reminder.
        identifier: `${QUESTIONNAIRE_ID_PREFIX}v2-${userId}-${day}`,
      });
    }
  }
  return notes;
}
