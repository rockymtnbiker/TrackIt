/**
 * Coach booking on or off for everyone (docs/coach-booking.md): the People coach card and every
 * coach prompt (useCoachAvailable). On in all builds since Dec 16. The age rule still applies:
 * only known adult age ranges see anything coach-related. Set false to hide it all again.
 */
export const SHOW_COACH_CARD: boolean = true;

/** Coach display names by coach_bookings.coach_slug. The name appears only after booking. */
export const COACH_NAMES: Record<string, string> = {
  brittany: 'Brittany',
};

export function coachName(slug: string): string {
  return COACH_NAMES[slug] ?? 'your Achievement Coach';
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
/** Level up call length. Must match the Cal.com Level up event. */
export const LEVEL_UP_CALL_MINUTES = 20;

/** The follow-up event, "Coaching call", a separate Cal.com event on the same coach's page. */
export const FOLLOW_UP_EVENT_SLUG = 'coaching-call';
/** Coaching call length. Must match the Cal.com coaching-call event. */
export const COACHING_CALL_MINUTES = 30;

/** Screen headers for each kind of call (23b, the Cal.com page, Change time). */
export function callTitle(kind: 'first' | 'follow_up'): string {
  return kind === 'follow_up' ? 'Coaching call' : 'Level up';
}

/** Call length in minutes for each kind of call. */
export function callMinutes(kind: 'first' | 'follow_up'): number {
  return kind === 'follow_up' ? COACHING_CALL_MINUTES : LEVEL_UP_CALL_MINUTES;
}
