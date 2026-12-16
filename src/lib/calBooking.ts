import {
  COACH_CAL_USERS,
  FOLLOW_UP_EVENT_SLUG,
  LAUNCH_COACH_SLUG,
  LEVEL_UP_EVENT_SLUG,
} from '../constants/coach';
import type { CoachCallKind } from './coachBookingApi';

/**
 * The Cal.com booking pages: Level up (first call) and the follow-up event (next call), on the
 * coach's own Cal.com page (docs/coach-booking.md). Only the name, the account email and the
 * pending row id go in the URL; never the goal, why, steps, progress or note. Never log the URL.
 */

/** https://cal.com/<coach's username>/<level-up or coaching-call>. */
export function calEventPage(coachSlug: string, kind: CoachCallKind): string {
  const user = COACH_CAL_USERS[coachSlug] ?? COACH_CAL_USERS[LAUNCH_COACH_SLUG];
  const event = kind === 'follow_up' ? FOLLOW_UP_EVENT_SLUG : LEVEL_UP_EVENT_SLUG;
  return `https://cal.com/${user}/${event}`;
}

/** Hosts the WebView may stay on; anything else opens in Safari. */
export function isCalHost(url: string): boolean {
  const host = hostOf(url);
  return host === 'cal.com' || (host !== null && host.endsWith('.cal.com'));
}

/**
 * The booking-confirmed page: cal.com (or app.cal.com) with /booking/<uid> in the path. Other
 * cal.com hosts don't count: the page footer links to go.cal.com/booking (Cal.com marketing).
 */
export function isBookingConfirmedUrl(url: string): boolean {
  const host = hostOf(url);
  if (host !== 'cal.com' && host !== 'app.cal.com') {
    return false;
  }
  const path = pathOf(url);
  return path !== null && /\/booking\/[^/]+/.test(path);
}

export function calBookingUrl(input: {
  bookingId: string;
  coachSlug: string;
  kind: CoachCallKind;
  name: string;
  email: string;
}): string {
  const params: [string, string][] = [];
  if (input.name.trim()) {
    params.push(['name', input.name.trim()]);
  }
  if (input.email.trim()) {
    params.push(['email', input.email.trim()]);
  }
  // Both, until we know which one Cal.com keeps for the hidden question.
  params.push(['trackit_ref', input.bookingId]);
  params.push(['metadata[trackit_ref]', input.bookingId]);
  const query = params
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join('&');
  return `${calEventPage(input.coachSlug, input.kind)}?${query}`;
}

// React Native's URL support is partial, so parse the two parts we need by hand.
function hostOf(url: string): string | null {
  const match = /^https:\/\/([^/?#:]+)/i.exec(url);
  return match ? match[1].toLowerCase() : null;
}

function pathOf(url: string): string | null {
  const match = /^https:\/\/[^/?#]+(\/[^?#]*)?/i.exec(url);
  return match ? (match[1] ?? '/') : null;
}
