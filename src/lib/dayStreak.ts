import { DAY_STREAK_BADGE_DAYS } from '../constants/badges';
import { longestStreak } from '../utils/streak';

/**
 * 7 day streak badge: true once he has logged on DAY_STREAK_BADGE_DAYS days in a row at any time.
 * Any goal counts and one log a day is enough. logDates are entry dates (YYYY-MM-DD, any order).
 */
export function earnedDayStreak(logDates: string[]): boolean {
  return longestStreak(logDates) >= DAY_STREAK_BADGE_DAYS;
}
