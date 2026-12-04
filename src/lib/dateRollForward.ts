/**
 * Target-date wheels never go back in time: a pick that lands before the earliest allowed day
 * moves forward a year (or more) instead of snapping back, so the month he scrolled to stays on
 * screen. Pure date math, no React Native, so scripts/check-date-roll.mjs can run it.
 */

/** Days in a month (monthIndex 0 = January). */
export function daysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate();
}

/** Midnight on year/month/day, with the day cut to the month's length (Feb 30 → Feb 28 or 29). */
export function clampedDate(year: number, monthIndex: number, day: number): Date {
  return new Date(year, monthIndex, Math.min(day, daysInMonth(year, monthIndex)));
}

/**
 * The picked day, or the same month and day in the first later year that is on or after
 * earliest. Times are ignored.
 */
export function rollForward(picked: Date, earliest: Date): Date {
  const floor = new Date(earliest.getFullYear(), earliest.getMonth(), earliest.getDate());
  const month = picked.getMonth();
  const day = picked.getDate();
  let year = picked.getFullYear();
  let date = clampedDate(year, month, day);
  while (date.getTime() < floor.getTime()) {
    year += 1;
    date = clampedDate(year, month, day);
  }
  return date;
}

/** January 1 of earliest's year: the native wheel's floor, so it offers only this year and later. */
export function firstDayOfYear(earliest: Date): Date {
  return new Date(earliest.getFullYear(), 0, 1);
}
