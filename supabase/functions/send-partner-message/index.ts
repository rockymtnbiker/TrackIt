import { createClient } from 'npm:@supabase/supabase-js@2';
import { hasContactInfo, needsContactBlock, recordContactAttempt } from '../_shared/contactInfo.ts';
import { deliverPushes, runAfterResponse } from '../_shared/push.ts';
import { messageHasBlockedWord } from '../_shared/wordFilter.ts';

/**
 * Sends one partner chat message (slice 12b-2).
 * Input: { connection_id, body, goal_id? }, signed in with the caller's JWT. goal_id (a top-level
 * goal, step or sub-step) is attached only when its top-level goal is shared between the two
 * (either direction); otherwise the message is sent with no goal.
 * Success: 200 with the saved messages row.
 * Refusal: { error: code } with one of these stable codes (the app shows its own line for each):
 *   chat_frozen, guidelines_needed, empty, too_long, not_connected, blocked, rate_limited, filtered,
 *   contact_info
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
/** How far up a step's parents the goal tag check walks to reach the top-level goal. */
const MAX_GOAL_DEPTH = 8;

type ErrorCode =
  | 'chat_frozen'
  | 'guidelines_needed'
  | 'empty'
  | 'too_long'
  | 'not_connected'
  | 'blocked'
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
    .select('chat_banned_at, guidelines_agreed_at')
    .eq('id', userId)
    .maybeSingle();
  if (profile.error) {
    return refuse('server_error', 500);
  }
  if (profile.data?.chat_banned_at) {
    return refuse('chat_frozen', 403);
  }
  // The same agreement as group chat (profiles.guidelines_agreed_at).
  if (!profile.data?.guidelines_agreed_at) {
    return refuse('guidelines_needed', 403);
  }

  // The message.
  let payload: { connection_id?: unknown; body?: unknown; goal_id?: unknown };
  try {
    payload = (await request.json()) as typeof payload;
  } catch {
    return refuse('empty', 400);
  }
  const connectionId = typeof payload.connection_id === 'string' ? payload.connection_id : '';
  const body = typeof payload.body === 'string' ? payload.body.trim() : '';
  const requestedGoalId =
    typeof payload.goal_id === 'string' && payload.goal_id ? payload.goal_id : null;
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

  // A block in either direction pauses messages (user_blocks, slice 12e). If the check can't run,
  // the message is not sent.
  const blockCheck = await admin.rpc('is_blocked_between', { p_a: userId, p_b: partnerId });
  if (blockCheck.error) {
    return refuse('server_error', 500);
  }
  if (blockCheck.data === true) {
    return refuse('blocked', 403);
  }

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

  // The goal tag: a top-level goal, step or sub-step, kept only when it and every goal above it
  // are not deleted, all belong to one of the two, and that person shares the top-level goal with
  // the other. The id is stored as given (the step's own id).
  let goalId: string | null = null;
  if (requestedGoalId) {
    let ownerId: string | null = null;
    let rootId: string | null = null;
    let currentId: string | null = requestedGoalId;
    for (let depth = 0; currentId && depth <= MAX_GOAL_DEPTH; depth += 1) {
      const node = await admin
        .from('goals')
        .select('id, parent_id, user_id, deleted_at')
        .eq('id', currentId)
        .maybeSingle();
      const row = node.data as
        | { id: string; parent_id: string | null; user_id: string | null; deleted_at: string | null }
        | null;
      if (node.error || !row || row.deleted_at || !row.user_id) {
        break;
      }
      if (ownerId && row.user_id !== ownerId) {
        break;
      }
      ownerId = row.user_id;
      if (row.parent_id == null) {
        rootId = row.id;
        break;
      }
      currentId = row.parent_id;
    }
    const viewerId = ownerId === userId ? partnerId : ownerId === partnerId ? userId : null;
    if (rootId && ownerId && viewerId) {
      const share = await admin
        .from('goal_shares')
        .select('goal_id')
        .eq('goal_id', rootId)
        .eq('owner_id', ownerId)
        .eq('viewer_id', viewerId)
        .limit(1)
        .maybeSingle();
      if (!share.error && share.data) {
        goalId = requestedGoalId;
      }
    }
  }

  // Save it with the service role: the sender is the caller.
  const inserted = await admin
    .from('messages')
    .insert({
      connection_id: connectionId,
      sender_id: userId,
      body,
      goal_id: goalId,
    })
    .select(MESSAGE_COLUMNS)
    .single();
  if (inserted.error || !inserted.data) {
    return refuse('server_error', 500);
  }

  // Slice 17b: push the other person now (queued by the messages trigger). If this fails, the
  // send-push cron sends it within a minute.
  runAfterResponse(deliverPushes(admin, { kind: 'message', ref: String(inserted.data.id) }));

  return json(inserted.data, 200);
});
