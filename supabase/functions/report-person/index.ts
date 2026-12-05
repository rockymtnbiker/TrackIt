import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { sendPersonReportAlert } from '../_shared/safetyAlert.ts';

/**
 * Report a person (slice 12e). The reported person is never told.
 * Input: { reported_id, reason, note?, message_id?, also_block? }, signed in with the caller's JWT.
 * Success: 200 { ok: true, blocked: boolean }.
 * Refusal: { error: code }: signed_out, bad_reason, note_too_long, not_found, rate_limited,
 * server_error.
 */

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const REASONS = [
  'Harassment or bullying',
  'Inappropriate content',
  'Spam',
  'Pretending to be someone',
  'Something else',
] as const;
const NOTE_MAX = 500;
/** At most 10 reports an hour per reporter, so the inbox can't be flooded. */
const REPORT_LIMIT = 10;
const REPORT_WINDOW_MS = 60 * 60 * 1000;

type ErrorCode =
  | 'signed_out'
  | 'bad_reason'
  | 'note_too_long'
  | 'not_found'
  | 'rate_limited'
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

/** Screen name, else display name, else "Member". */
async function personName(admin: SupabaseClient, userId: string): Promise<string> {
  const profile = await admin
    .from('profiles')
    .select('screen_name, display_name')
    .eq('id', userId)
    .maybeSingle();
  const screen = (profile.data?.screen_name as string | null | undefined)?.trim();
  const display = (profile.data?.display_name as string | null | undefined)?.trim();
  return screen || display || 'Member';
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

  // Who is reporting: the caller's JWT.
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

  // The report.
  let payload: {
    reported_id?: unknown;
    reason?: unknown;
    note?: unknown;
    message_id?: unknown;
    also_block?: unknown;
  };
  try {
    payload = (await request.json()) as typeof payload;
  } catch {
    return refuse('not_found', 400);
  }
  const reportedId = typeof payload.reported_id === 'string' ? payload.reported_id : '';
  const reason = typeof payload.reason === 'string' ? payload.reason : '';
  const note = typeof payload.note === 'string' && payload.note.trim() ? payload.note.trim() : null;
  const messageId =
    typeof payload.message_id === 'string' && payload.message_id ? payload.message_id : null;
  const alsoBlock = payload.also_block === true;

  if (!reportedId || reportedId === userId) {
    return refuse('not_found', 400);
  }
  if (!(REASONS as readonly string[]).includes(reason)) {
    return refuse('bad_reason', 400);
  }
  if (note && note.length > NOTE_MAX) {
    return refuse('note_too_long', 400);
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const reported = await admin.from('profiles').select('id').eq('id', reportedId).maybeSingle();
  if (reported.error) {
    return refuse('server_error', 500);
  }
  if (!reported.data) {
    return refuse('not_found', 404);
  }

  const since = new Date(Date.now() - REPORT_WINDOW_MS).toISOString();
  const recent = await admin
    .from('person_reports')
    .select('id', { count: 'exact', head: true })
    .eq('reporter_id', userId)
    .gte('created_at', since);
  if (recent.error) {
    return refuse('server_error', 500);
  }
  if ((recent.count ?? 0) >= REPORT_LIMIT) {
    return refuse('rate_limited', 429);
  }

  // The partnership between the two, if there is one (any status).
  const connection = await admin
    .from('connections')
    .select('id')
    .or(
      `and(requester_id.eq.${userId},addressee_id.eq.${reportedId}),` +
        `and(requester_id.eq.${reportedId},addressee_id.eq.${userId})`,
    )
    .limit(1)
    .maybeSingle();
  const connectionId = (connection.data?.id as string | undefined) ?? null;

  // A reported message must be one the reported person sent in a partner chat the caller is in.
  let messageText: string | null = null;
  if (messageId) {
    const message = await admin
      .from('messages')
      .select('body, sender_id, connection_id')
      .eq('id', messageId)
      .maybeSingle();
    if (message.error) {
      return refuse('server_error', 500);
    }
    const row = message.data as
      | { body?: string | null; sender_id?: string | null; connection_id?: string | null }
      | null;
    if (!row || row.sender_id !== reportedId || !connectionId || row.connection_id !== connectionId) {
      return refuse('not_found', 404);
    }
    messageText = row.body ?? '';
  }

  const inserted = await admin
    .from('person_reports')
    .insert({
      reporter_id: userId,
      reported_id: reportedId,
      connection_id: connectionId,
      message_id: messageId,
      reason,
      note,
    })
    .select('id')
    .single();
  if (inserted.error || !inserted.data) {
    return refuse('server_error', 500);
  }

  let blocked = false;
  if (alsoBlock) {
    const block = await admin
      .from('user_blocks')
      .upsert(
        { blocker_id: userId, blocked_id: reportedId },
        { onConflict: 'blocker_id,blocked_id', ignoreDuplicates: true },
      );
    blocked = !block.error;
  }

  const [reporterName, reportedName] = await Promise.all([
    personName(admin, userId),
    personName(admin, reportedId),
  ]);
  try {
    await sendPersonReportAlert({
      reporterName,
      reporterId: userId,
      reportedName,
      reportedId,
      reason,
      note,
      message: messageText,
      alsoBlocked: blocked,
      reportId: inserted.data.id as string,
    });
  } catch {
    // The report is saved; a failed email doesn't undo it.
  }

  return json({ ok: true, blocked }, 200);
});
