// Posts a sample signed Cal.com webhook to the cal-webhook Edge Function (docs/coach-booking.md).
// Test tool only; not shipped in the app. No real booking or Cal.com account needed.
//
// PowerShell:
//   $env:CAL_WEBHOOK_SECRET = "<the same secret the function has>"
//   node scripts/test-cal-webhook.mjs --ref <coach_bookings row id> --organizer <your email>
//
// Options:
//   --url <function url>   default http://127.0.0.1:54321/functions/v1/cal-webhook (supabase functions serve)
//   --ref <uuid>           the coach_bookings row id (sent as the hidden booking question trackit_ref)
//   --event <name>         BOOKING_CREATED (default), BOOKING_RESCHEDULED or BOOKING_CANCELLED
//   --uid <text>           the Cal.com booking uid (default test-uid-1)
//   --old-uid <text>       for BOOKING_RESCHEDULED: the earlier uid (default test-uid-1)
//   --organizer <email>    where the coach email goes (default: none, so no email is sent)
//   --bad-signature        sign with the wrong secret; expect 401

import { createHmac } from 'node:crypto';

function arg(name, fallback = null) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const secret = process.env.CAL_WEBHOOK_SECRET;
if (!secret) {
  console.error('Set CAL_WEBHOOK_SECRET first (the same value the function has).');
  process.exit(1);
}

const url = arg('url', 'http://127.0.0.1:54321/functions/v1/cal-webhook');
const event = arg('event', 'BOOKING_CREATED');
const ref = arg('ref', '00000000-0000-4000-8000-000000000000');
const uid = arg('uid', 'test-uid-1');
const organizer = arg('organizer', 'no-email@example.invalid');
const badSignature = process.argv.includes('--bad-signature');

const start = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000);
start.setUTCMinutes(0, 0, 0);
const end = new Date(start.getTime() + 20 * 60 * 1000);

const payload = {
  title: 'Level up',
  type: 'level-up',
  uid,
  bookingId: 1,
  startTime: start.toISOString(),
  endTime: end.toISOString(),
  organizer: { name: 'Test coach', email: organizer, timeZone: 'America/Denver' },
  attendees: [{ name: 'Test person', email: 'person@example.invalid', timeZone: 'America/Denver' }],
  responses: {
    name: { label: 'Your name', value: 'Test person' },
    email: { label: 'Email address', value: 'person@example.invalid' },
    trackit_ref: { label: 'trackit_ref', value: ref, isHidden: true },
  },
  metadata: { videoCallUrl: `https://app.cal.com/video/${uid}` },
  status: event === 'BOOKING_CANCELLED' ? 'CANCELLED' : 'ACCEPTED',
};
if (event === 'BOOKING_RESCHEDULED') {
  payload.rescheduleUid = arg('old-uid', 'test-uid-1');
}

// Sign exactly the bytes we send, the way Cal.com does: hex HMAC-SHA256 of the raw body.
const body = JSON.stringify({ triggerEvent: event, createdAt: new Date().toISOString(), payload });
const signature = createHmac('sha256', badSignature ? `${secret}-wrong` : secret)
  .update(body)
  .digest('hex');

const response = await fetch(url, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'X-Cal-Signature-256': signature },
  body,
});
console.log(`${event} → ${response.status} ${await response.text()}`);
