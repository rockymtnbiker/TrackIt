/**
 * Coach card on People (docs/coach-booking.md). Dev builds only (Expo Go) until the booking flow
 * is built, so Book a call never ships as a dead button in OTA updates or TestFlight.
 * The one place to turn the card on for everyone later.
 */
export const SHOW_COACH_CARD: boolean = __DEV__;
