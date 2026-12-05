import { createClient } from 'npm:@supabase/supabase-js@2';
import { hasContactInfo, needsContactBlock, recordContactAttempt } from '../_shared/contactInfo.ts';
import { messageHasBlockedWord } from '../_shared/wordFilter.ts';

/**
 * Sends one partner chat message (slice 12b-2).
 * Input: { connection_id, body }, signed in with the caller's JWT.
 * Success: 200 with the saved messages row.
 * Refusal: { error: code } with one of these stable codes (the app shows its own line for each):
 *   chat_frozen, empty, too_long, not_connected, rate_limited, filtered, contact_info
 * plus signed_out (401) and server_error (500), which the app shows as a general failure.
 */

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const MAX_LENGTH = 1000;
const RATE_LIMIT = 20;
const RATE_WINDOW_MS = 60_000;
const MESSAGE_COLUMNS = 'id, connection_id, sender_id, body, goal_id, created_at';

type ErrorCode =
  | 'chat_frozen'
  | 'empty'
  | 'too_long'
  | 'not_connected'
  | 'rate_limited'
  | 'filtered'
  | 'contact_info'
  | 'signed_out'
  | 'server_error';

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function refuse(code: ErrorCode, status: number): Response {
  return json({ error: code }, status);
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (request.method !== 'POST') {
    return json({ error: 'method_not_allowed' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !anonKey || !serviceKey) {
    return refuse('server_error', 500);
  }

  // Who is sending: the caller's JWT.
  const authHeader = request.headers.get('Authorization');
  if (!authHeader?.toLowerCase().startsWith('bearer ')) {
    return refuse('signed_out', 401);
  }
  const userClient = createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser(
    authHeader.slice(7).trim(),
  );
  const userId = userData.user?.id;
  if (userError || !userId) {
    return refuse('signed_out', 401);
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Frozen chat: the same rule as group chat (profiles.chat_banned_at set, by the 5-a-month
  // contact-info freeze or by hand). Group chat also refuses when the profile can't be read.
  const profile = await admin
    .from('profiles')
    .select('chat_banned_at')
    .eq('id', userId)
    .maybeSingle();
  if (profile.error) {
    return refuse('server_error', 500);
  }
  if (profile.data?.chat_banned_at) {
    return refuse('chat_frozen', 403);
  }

  // The message.
  let payload: { connection_id?: unknown; body?: unknown };
  try {
    payload = (await request.json()) as { connection_id?: unknown; body?: unknown };
  } catch {
    return refuse('empty', 400);
  }
  const connectionId = typeof payload.connection_id === 'string' ? payload.connection_id : '';
  const body = typeof payload.body === 'string' ? payload.body.trim() : '';
  if (!body) {
    return refuse('empty', 400);
  }
  if (body.length > MAX_LENGTH) {
    return refuse('too_long', 400);
  }
  if (!connectionId) {
    return refuse('not_connected', 403);
  }

  // The caller must be one of the two people, and the partnership must be accepted.
  // Blocked, pending and declined all refuse.
  const connection = await admin
    .from('connections')
    .select('requester_id, addressee_id, status')
    .eq('id', connectionId)
    .maybeSingle();
  if (connection.error) {
    return refuse('server_error', 500);
  }
  const row = connection.data as
    | { requester_id?: string | null; addressee_id?: string | null; status?: string | null }
    | null;
  const isParticipant = row != null && (row.requester_id === userId || row.addressee_id === userId);
  if (!row || !isParticipant || row.status !== 'accepted') {
    return refuse('not_connected', 403);
  }
  const partnerId = row.requester_id === userId ? row.addressee_id : row.requester_id;
  if (!partnerId) {
    return refuse('not_connected', 403);
  }

  // ---------------------------------------------------------------------------------------------
  // 12e: user_blocks check goes here (NOT BUILT YET).
  // When slice 12e lands, refuse with 'not_connected' if either person has blocked the other,
  // e.g. via the is_blocked_between(userId, partnerId) function from the 12e migration.
  // ---------------------------------------------------------------------------------------------

  // At most 20 messages a minute per sender, counted from the messages table.
  const since = new Date(Date.now() - RATE_WINDOW_MS).toISOString();
  const recent = await admin
    .from('messages')
    .select('id', { count: 'exact', head: true })
    .eq('sender_id', userId)
    .gte('created_at', since);
  if (recent.error) {
    return refuse('server_error', 500);
  }
  if ((recent.count ?? 0) >= RATE_LIMIT) {
    return refuse('rate_limited', 429);
  }

  // Word filter (the shared list in _shared/wordFilter.ts).
  if (messageHasBlockedWord(body)) {
    return refuse('filtered', 400);
  }

  // Teen contact-info rule, the same as groups: when either person is under 18, under 13,
  // prefers not to say, or has no age on file (or the ages can't be read), contact info and links
  // are refused, and the attempt is logged to contact_info_attempts with the same thresholds,
  // moderation_flags rows and safety alerts as group chat.
  let sensitive = true;
  const ages = await admin.from('profiles').select('age_range').in('id', [userId, partnerId]);
  if (!ages.error) {
    const rows = ages.data ?? [];
    sensitive =
      rows.length < 2 || rows.some((profile) => needsContactBlock(profile.age_range as string | null));
  }
  if (sensitive && hasContactInfo(body)) {
    await recordContactAttempt(admin, {
      place: { connection_id: connectionId },
      placeName: () => Promise.resolve('Partner chat'),
      senderId: userId,
      body,
    });
    return refuse('contact_info', 400);
  }

  // Save it with the service role: the sender is the caller and partner chat has no goal tags.
  const inserted = await admin
    .from('messages')
    .insert({
      connection_id: connectionId,
      sender_id: userId,
      body,
      goal_id: null,
    })
    .select(MESSAGE_COLUMNS)
    .single();
  if (inserted.error || !inserted.data) {
    return refuse('server_error', 500);
  }

  return json(inserted.data, 200);
});
