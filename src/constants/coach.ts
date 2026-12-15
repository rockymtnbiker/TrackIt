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
