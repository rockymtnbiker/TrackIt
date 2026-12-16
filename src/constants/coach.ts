/**
 * Coach card on People (docs/coach-booking.md). Dev builds only (Expo Go) until the booking flow
 * is built, so Book a call never ships as a dead button in OTA updates or TestFlight.
 * The one place to turn the card on for everyone later.
 */
export const SHOW_COACH_CARD: boolean = __DEV__;

/** Coach display names by coach_bookings.coach_slug. The name appears only after booking. */
export const COACH_NAMES: Record<string, string> = {
  brittany: 'Brittany',
};

export function coachName(slug: string): string {
  return COACH_NAMES[slug] ?? 'your achievement coach';
}

/** The coach every booking goes to during the test launch (coach_bookings.coach_slug). */
export const LAUNCH_COACH_SLUG = 'brittany';

/**
 * Level up calls per coach per week (Monday to Monday, Mountain Time). Must match the Cal.com
 * weekly booking limit and c_weekly_limit in the coach_week_full function.
 */
export const COACH_WEEKLY_LIMIT = 10;

/** Each coach's Cal.com username (cal.com/<username>/<event>), by coach_slug. */
export const COACH_CAL_USERS: Record<string, string> = {
  brittany: 'coachbrittany',
};

/** The Level up event (first call), on the launch coach's Cal.com page. */
export const LEVEL_UP_EVENT_SLUG = 'level-up';

/** The follow-up event, a separate Cal.com event on the same coach's page. */
export const FOLLOW_UP_EVENT_SLUG = 'next-call';
