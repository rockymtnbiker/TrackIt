import type { Weekday } from '../types';
import { parseLocalDate, todayLocal, toLocalDateString } from '../lib/localDate';

const WEEKDAY_ORDER: Weekday[] = [
  'sunday',
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
];

export const WEEKDAYS = WEEKDAY_ORDER;

export const WEEKDAY_SHORT_LABELS: Record<Weekday, string> = {
  sunday: 'Sun',
  monday: 'Mon',
  tuesday: 'Tue',
  wednesday: 'Wed',
  thursday: 'Thu',
  friday: 'Fri',
  saturday: 'Sat',
};

export function getWeekday(dateString: string = todayLocal()): Weekday {
  return WEEKDAY_ORDER[parseLocalDate(dateString.slice(0, 10)).getDay()];
}

export function isScheduledToday(
  scheduledDays: Weekday[],
  dateString: string = todayLocal(),
): boolean {
  return scheduledDays.includes(getWeekday(dateString));
}

/** Alias — checks whether an activity is scheduled on a specific date. */
export const isScheduledOnDate = isScheduledToday;

export function compareDateStrings(a: string, b: string): number {
  return a.localeCompare(b);
}

export function isFutureDate(
  dateString: string,
  referenceToday: string = todayLocal(),
): boolean {
  return dateString > referenceToday;
}

export function isPastDate(
  dateString: string,
  referenceToday: string = todayLocal(),
): boolean {
  return dateString < referenceToday;
}

/** True when the item already existed on the given date (inclusive). */
export function existsOnDate(
  createdDate: string,
  dateString: string,
): boolean {
  return dateString >= createdDate;
}

/**
 * True when the item is active on dateString:
 * created already, and within its startDate–endDate range (when set).
 */
export function isItemActiveOnDate(
  item: { createdDate: string; startDate?: string; endDate?: string },
  dateString: string,
): boolean {
  if (dateString < item.createdDate) {
    return false;
  }
  if (item.startDate && dateString < item.startDate) {
    return false;
  }
  if (item.endDate && dateString > item.endDate) {
    return false;
  }
  return true;
}

export function formatScheduledDays(scheduledDays: Weekday[]): string {
  return scheduledDays
    .map((day) => WEEKDAY_SHORT_LABELS[day])
    .join(', ');
}

/** `YYYY-MM-DD` in the device's local timezone. */
export function localDateString(date: Date = new Date()): string {
  return toLocalDateString(date);
}

export function todayDateString(): string {
  return todayLocal();
}

/** A date with its year, as the app shows it everywhere: "Jun 30, 27". Stored as YYYY-MM-DD. */
export function formatFullDate(date: Date): string {
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: '2-digit' });
}

/** YYYY-MM-DD as "Jun 30, 27". */
export function formatDate(dateString: string): string {
  return formatFullDate(parseLocalDate(dateString.slice(0, 10)));
}

/** Text from Ava, with any YYYY-MM-DD she wrote as "Jun 30, 27". */
export function withReadableDates(text: string): string {
  return text.replace(/\b\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])\b/g, formatDate);
}

/** Short month+day label (e.g. "Jul 26") for compact date ranges. */
export function formatShortDate(dateString: string): string {
  const date = parseLocalDate(dateString.slice(0, 10));
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  });
}

/** Formats start/end as "Jul 26 – Aug 1", a single date, or undefined. */
export function formatOptionalDateRange(
  startDate?: string,
  endDate?: string,
): string | undefined {
  const start = startDate?.trim();
  const end = endDate?.trim();
  if (start && end) {
    return `${formatShortDate(start)} – ${formatShortDate(end)}`;
  }
  if (start) {
    return formatShortDate(start);
  }
  if (end) {
    return formatShortDate(end);
  }
  return undefined;
}

export function dateFromIso(dateString: string): Date {
  return parseLocalDate(dateString.slice(0, 10));
}

export function isoFromDate(date: Date): string {
  return toLocalDateString(date);
}

export function toggleDateInLog(log: string[], date: string): string[] {
  return log.includes(date)
    ? log.filter((entry) => entry !== date)
    : [...log, date];
}

export function addDays(dateString: string, delta: number): string {
  const date = parseLocalDate(dateString.slice(0, 10));
  date.setDate(date.getDate() + delta);
  return toLocalDateString(date);
}

export function toDateString(
  year: number,
  monthIndex: number,
  day: number,
): string {
  const month = String(monthIndex + 1).padStart(2, '0');
  const dayString = String(day).padStart(2, '0');
  return `${year}-${month}-${dayString}`;
}

export function parseDateString(dateString: string): Date {
  return parseLocalDate(dateString.slice(0, 10));
}

export function isDateInMonth(
  dateString: string,
  referenceDate: string = todayLocal(),
): boolean {
  const ref = parseLocalDate(referenceDate.slice(0, 10));
  const date = parseLocalDate(dateString.slice(0, 10));
  return (
    date.getFullYear() === ref.getFullYear() &&
    date.getMonth() === ref.getMonth()
  );
}

export function weeksInMonth(
  referenceDate: string = todayLocal(),
): number {
  const ref = parseLocalDate(referenceDate.slice(0, 10));
  const daysInMonth = new Date(
    ref.getFullYear(),
    ref.getMonth() + 1,
    0,
  ).getDate();
  return Math.ceil(daysInMonth / 7);
}

export function countCompletionsInMonth(
  completionLog: string[],
  referenceDate: string = todayLocal(),
): number {
  return completionLog.filter((date) => isDateInMonth(date, referenceDate))
    .length;
}
