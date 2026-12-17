import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

/**
 * Cal.com webhook for Level up bookings (coach booking step 1, docs/coach-booking.md).
 * Source of truth for public.coach_bookings: finds the row by trackit_ref and sets status, the
 * Cal.com uid, times and links. On a new booking it emails the coach the goal snapshot.
 *
 * Signature: Cal.com sends X-Cal-Signature-256 = hex HMAC-SHA256 of the raw body with the webhook
 * secret (Cal.com source, packages/features/webhooks/lib/sendPayload.ts). No match → 401.
 * Anything we can't use (other events, no trackit_ref, no row) → 200 so Cal.com doesn't retry.
 *
 * Never log the snapshot or the note. Deploy with --no-verify-jwt: Cal.com sends no Supabase JWT.
 * Secrets: CAL_WEBHOOK_SECRET, COACH_RESEND_API_KEY (the coach email's own Resend key; falls
 * back to RESEND_API_KEY, which safety alerts use, when unset), COACH_EMAIL_FROM (plus the
 * Supabase defaults). Never log either Resend key.
 */

type Status = 'pending' | 'booked' | 'cancelled' | 'past';

type BookingRow = {
  id: string;
  status: Status;
  user_id: string;
  kind: 'first' | 'follow_up' | null;
  cal_booking_uid: string | null;
  starts_at: string | null;
  ends_at: string | null;
  video_url: string | null;
  reschedule_url: string | null;
  goal_snapshot: unknown;
  note: string | null;
};

type CalPayload = {
  uid?: string;
  rescheduleUid?: string;
  startTime?: string;
  endTime?: string;
  responses?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  videoCallData?: { url?: string };
  organizer?: { email?: string; timeZone?: string };
};

const HANDLED = ['BOOKING_CREATED', 'BOOKING_RESCHEDULED', 'BOOKING_CANCELLED'] as const;
type HandledEvent = (typeof HANDLED)[number];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const ROW_COLUMNS =
  'id, status, user_id, kind, cal_booking_uid, starts_at, ends_at, video_url, reschedule_url, goal_snapshot, note';

/**
 * Call lengths, used when a row has no end time: Level up 20 minutes, Coaching call 30. Must
 * match LEVEL_UP_CALL_MINUTES and COACHING_CALL_MINUTES in src/constants/coach.ts.
 */
const CALL_MS = { first: 20 * 60 * 1000, follow_up: 30 * 60 * 1000 } as const;

function text(body: string, status: number): Response {
  return new Response(body, { status, headers: { 'Content-Type': 'text/plain' } });
}

function str(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

async function hmacHex(secret: string, body: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body));
  return Array.from(new Uint8Array(signature), (b) => b.toString(16).padStart(2, '0')).join('');
}

function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/** trackit_ref from the hidden booking question (value or bare string), else from metadata. */
function trackitRef(payload: CalPayload): string | null {
  const response = payload.responses?.trackit_ref;
  const fromResponses =
    str(response) ??
    (response && typeof response === 'object' ? str((response as { value?: unknown }).value) : null);
  const ref = fromResponses ?? str(payload.metadata?.trackit_ref);
  return ref && UUID.test(ref) ? ref.toLowerCase() : null;
}

function videoUrl(payload: CalPayload): string | null {
  return str(payload.metadata?.videoCallUrl) ?? str(payload.videoCallData?.url);
}

/** Cal.com's reschedule page for a booking uid. */
function rescheduleUrl(uid: string): string {
  return `https://cal.com/reschedule/${encodeURIComponent(uid)}`;
}

function sameInstant(a: string | null, b: string | null): boolean {
  if (a === null || b === null) {
    return a === b;
  }
  return new Date(a).getTime() === new Date(b).getTime();
}

type Snapshot = { name: string; why: string | null; progress: string | null; steps: string[] };

function readSnapshot(value: unknown): Snapshot | null {
  if (!value || typeof value !== 'object') {
    return null;
  }
  const raw = value as Record<string, unknown>;
  const name = str(raw.name);
  if (!name) {
    return null;
  }
  const progress =
    typeof raw.progress === 'number' ? `${raw.progress}%` : str(raw.progress);
  // Sub-steps arrive indented with leading spaces (two per level); keep the indent.
  const steps = Array.isArray(raw.steps)
    ? raw.steps
        .map((step) => {
          const value = typeof step === 'string' ? step : (step as { title?: unknown })?.title;
          if (typeof value !== 'string' || !value.trim()) {
            return null;
          }
          const indent = value.match(/^ */)?.[0] ?? '';
          return `${indent}- ${value.trim()}`;
        })
        .filter((step): step is string => step !== null)
    : [];
  return { name, why: str(raw.why), progress, steps };
}

function callTime(startIso: string | null, timeZone: string | undefined): string {
  if (!startIso) {
    return 'Not set';
  }
  const options: Intl.DateTimeFormatOptions = {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  };
  try {
    return new Date(startIso).toLocaleString('en-US', { ...options, timeZone: timeZone || 'UTC' });
  } catch {
    return new Date(startIso).toLocaleString('en-US', { ...options, timeZone: 'UTC' });
  }
}

/** "Tuesday, December 16" in the coach's time zone. */
function callDay(iso: string, timeZone: string | undefined): string {
  const options: Intl.DateTimeFormatOptions = { weekday: 'long', month: 'long', day: 'numeric' };
  try {
    return new Date(iso).toLocaleDateString('en-US', { ...options, timeZone: timeZone || 'UTC' });
  } catch {
    return new Date(iso).toLocaleDateString('en-US', { ...options, timeZone: 'UTC' });
  }
}

/**
 * When this person's previous call ended: their latest other booked row whose end has passed.
 * Only that time is read; nothing else from earlier calls goes in the email. Null if none.
 */
async function previousCallEnd(
  admin: SupabaseClient,
  row: BookingRow,
): Promise<string | null> {
  const { data, error } = await admin
    .from('coach_bookings')
    .select('kind, starts_at, ends_at')
    .eq('user_id', row.user_id)
    .eq('status', 'booked')
    .neq('id', row.id)
    .not('starts_at', 'is', null)
    .order('starts_at', { ascending: false })
    .limit(20);
  if (error) {
    throw error;
  }
  const now = Date.now();
  type Other = { kind: string | null; starts_at: string; ends_at: string | null };
  for (const other of (data ?? []) as Other[]) {
    const length = other.kind === 'follow_up' ? CALL_MS.follow_up : CALL_MS.first;
    const end = other.ends_at ?? new Date(new Date(other.starts_at).getTime() + length).toISOString();
    if (new Date(end).getTime() <= now) {
      return end;
    }
  }
  return null;
}

/**
 * The coach's email for a new booking. Plain text, Achievement Coach naming. A follow-up adds
 * one line with the date of the previous call (lastCallEnd).
 */
function coachEmailText(
  row: BookingRow,
  startIso: string | null,
  timeZone?: string,
  lastCallEnd?: string | null,
): string {
  const followUp = row.kind === 'follow_up';
  const lines = [
    followUp ? 'A new follow-up call is booked.' : 'A new Level up call is booked.',
    '',
    `Call time: ${callTime(startIso, timeZone)}`,
  ];
  if (followUp) {
    lines.push(
      `Follow-up call. Last call: ${lastCallEnd ? callDay(lastCallEnd, timeZone) : 'Not found'}`,
    );
  }
  const snapshot = readSnapshot(row.goal_snapshot);
  if (snapshot) {
    lines.push('', `Goal: ${snapshot.name}`);
    lines.push(`Why it matters: ${snapshot.why ?? 'Not shared'}`);
    lines.push(`Progress: ${snapshot.progress ?? 'Not shared'}`);
    lines.push('Steps:');
    if (snapshot.steps.length) {
      snapshot.steps.forEach((step) => lines.push(step));
    } else {
      lines.push('- None yet');
    }
  } else {
    lines.push('', 'Goal: Not sure yet');
  }
  lines.push('', `Note: ${str(row.note) ?? 'No note'}`);
  lines.push(
    '',
    'This is a snapshot from TrackIt taken at booking. As their Achievement Coach, this is all you see.',
  );
  return lines.join('\n');
}

/**
 * Sends the coach email through Resend with the coach email's own key, COACH_RESEND_API_KEY,
 * else RESEND_API_KEY. Throws when it can't; the caller logs the reason, never the key.
 */
async function emailCoach(to: string, subject: string, body: string): Promise<void> {
  const apiKey =
    Deno.env.get('COACH_RESEND_API_KEY')?.trim() || Deno.env.get('RESEND_API_KEY')?.trim();
  const from = Deno.env.get('COACH_EMAIL_FROM') || 'TrackIt <onboarding@resend.dev>';
  if (!apiKey) {
    throw new Error('resend_not_configured');
  }
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to: [to], subject, text: body }),
  });
  if (!response.ok) {
    throw new Error(`resend_${response.status}`);
  }
}

async function findRow(
  admin: SupabaseClient,
  ref: string | null,
  payload: CalPayload,
): Promise<BookingRow | null> {
  if (ref) {
    const { data, error } = await admin
      .from('coach_bookings')
      .select(ROW_COLUMNS)
      .eq('id', ref)
      .maybeSingle();
    if (error) {
      throw error;
    }
    if (data) {
      return data as BookingRow;
    }
  }
  // A reschedule keeps the booking answers, but fall back to the earlier Cal.com uid just in case.
  const earlier = str(payload.rescheduleUid);
  if (earlier) {
    const { data, error } = await admin
      .from('coach_bookings')
      .select(ROW_COLUMNS)
      .eq('cal_booking_uid', earlier)
      .maybeSingle();
    if (error) {
      throw error;
    }
    return (data as BookingRow | null) ?? null;
  }
  return null;
}

type Changes = Partial<
  Pick<BookingRow, 'status' | 'cal_booking_uid' | 'starts_at' | 'ends_at' | 'video_url' | 'reschedule_url'>
>;

/** What the event changes on the row, or null when it changes nothing (repeat or stale event). */
function changesFor(event: HandledEvent, row: BookingRow, payload: CalPayload): Changes | null {
  const uid = str(payload.uid);
  if (!uid) {
    return null;
  }

  if (event === 'BOOKING_CANCELLED') {
    // Only the booking this row points at; a stale uid (e.g. the pre-reschedule one) is ignored.
    if (row.cal_booking_uid !== uid || row.status === 'cancelled') {
      return null;
    }
    return { status: 'cancelled' };
  }

  if (row.status === 'cancelled' || row.status === 'past') {
    return null;
  }

  if (event === 'BOOKING_CREATED') {
    // A late CREATED after a reschedule must not undo the newer booking.
    if (row.cal_booking_uid && row.cal_booking_uid !== uid) {
      return null;
    }
  } else {
    const known = [uid, str(payload.rescheduleUid)];
    if (row.cal_booking_uid && !known.includes(row.cal_booking_uid)) {
      return null;
    }
  }

  const next: Changes = {
    status: 'booked',
    cal_booking_uid: uid,
    starts_at: str(payload.startTime),
    ends_at: str(payload.endTime),
    video_url: videoUrl(payload) ?? row.video_url,
    reschedule_url: rescheduleUrl(uid),
  };
  const unchanged =
    row.status === next.status &&
    row.cal_booking_uid === next.cal_booking_uid &&
    sameInstant(row.starts_at, next.starts_at ?? null) &&
    sameInstant(row.ends_at, next.ends_at ?? null) &&
    row.video_url === next.video_url &&
    row.reschedule_url === next.reschedule_url;
  return unchanged ? null : next;
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') {
    return text('method_not_allowed', 405);
  }

  const secret = Deno.env.get('CAL_WEBHOOK_SECRET');
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!secret || !supabaseUrl || !serviceKey) {
    console.error('cal-webhook: missing secrets');
    return text('server_error', 500);
  }

  const rawBody = await request.text();
  const given = (request.headers.get('x-cal-signature-256') ?? '').trim().toLowerCase();
  const expected = await hmacHex(secret, rawBody);
  if (!given || !sameText(given, expected)) {
    return text('bad_signature', 401);
  }

  let parsed: { triggerEvent?: string; payload?: CalPayload };
  try {
    parsed = JSON.parse(rawBody);
  } catch {
    return text('ignored', 200);
  }

  const event = parsed.triggerEvent as HandledEvent;
  const payload = parsed.payload;
  if (!HANDLED.includes(event) || !payload) {
    return text('ignored', 200);
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  try {
    const row = await findRow(admin, trackitRef(payload), payload);
    if (!row) {
      console.log(`cal-webhook: ${event} with no matching row`);
      return text('ignored', 200);
    }

    const changes = changesFor(event, row, payload);
    if (!changes) {
      console.log(`cal-webhook: ${event} for ${row.id} changed nothing`);
      return text('ok', 200);
    }

    // Save first: the booking matters most, and Cal.com may not retry. The update only applies
    // while the row is as we read it, so two copies of one event can't both email the coach.
    const { data: saved, error } = await admin
      .from('coach_bookings')
      .update({ ...changes, updated_at: new Date().toISOString() })
      .eq('id', row.id)
      .eq('status', row.status)
      .select('id');
    if (error) {
      throw error;
    }
    if (!saved?.length) {
      console.log(`cal-webhook: ${event} for ${row.id} lost a race, changed nothing`);
      return text('ok', 200);
    }
    console.log(`cal-webhook: ${event} for ${row.id} → ${changes.status ?? row.status}`);

    // Only the first BOOKING_CREATED (pending → booked) emails the coach.
    if (event === 'BOOKING_CREATED' && row.status === 'pending') {
      const coachEmail = str(payload.organizer?.email);
      if (!coachEmail) {
        console.error(`cal-webhook: ${row.id} has no organizer email`);
      } else {
        try {
          const followUp = row.kind === 'follow_up';
          let lastCallEnd: string | null = null;
          if (followUp) {
            try {
              lastCallEnd = await previousCallEnd(admin, row);
            } catch {
              // The email still goes; the line says Not found.
              lastCallEnd = null;
            }
          }
          await emailCoach(
            coachEmail,
            followUp ? 'New follow-up call booked' : 'New Level up call booked',
            coachEmailText(row, changes.starts_at ?? null, payload.organizer?.timeZone, lastCallEnd),
          );
        } catch (mailError) {
          const reason = mailError instanceof Error ? mailError.message : 'unknown';
          console.error(`cal-webhook: coach email for ${row.id} failed (${reason})`);
        }
      }
    }
    return text('ok', 200);
  } catch (error) {
    const message = error instanceof Error ? error.message : 'unknown';
    console.error(`cal-webhook: ${event} failed (${message})`);
    return text('server_error', 500);
  }
});
