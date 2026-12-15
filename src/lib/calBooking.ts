/**
 * The Cal.com booking page for Level up (docs/coach-booking.md). Only the name, the account
 * email and the pending row id go in the URL; never the goal, why, steps, progress or note.
 * Never log the URL.
 */

export const CAL_BOOKING_PAGE = 'https://cal.com/coachbrittany/level-up';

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

export function calBookingUrl(input: { bookingId: string; name: string; email: string }): string {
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
  return `${CAL_BOOKING_PAGE}?${query}`;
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
