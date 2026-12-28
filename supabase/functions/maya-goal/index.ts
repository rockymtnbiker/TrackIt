import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { sendMayaCrisisAlert } from '../_shared/safetyAlert.ts';
import {
  askMaya,
  crisisReply,
  moderationFlagsSelfHarm,
  parseRequest,
  type ChatMessage,
} from './core.ts';

/**
 * Maya helping create a goal (slices 15a1, 15a1c). Chats are not saved: the app sends the whole chat
 * each turn. Goal-creation chats don't count toward the 3-a-day Ask Maya limit.
 *
 * Input (signed in with the caller's JWT):
 *   { messages: [{ role: 'user' | 'maya', text }], fields, firstGoal?, today?, coachBookable?, readyToConfirm?, goalSaved? }
 *   messages is empty to open the chat, else ends with his message. At his 31st message: unavailable, 'limit'.
 *   coachBookable (default false) counts only for adults. readyToConfirm: from her last reply.
 *   goalSaved: true for one last turn right after the goal is saved. Send the whole chat and the saved fields, and add no
 *   message of the app's own. The reply is her closing message, always with showSuccessTeamChoice true (unless crisis).
 *   It doesn't count toward the 30. On every other turn showSuccessTeamChoice is false.
 * Success: 200 { message, fields: { name, why, type, amount, unit, period, targetDate, firstStep,
 *   notes, milestones: [{ name, steps, amount, unit, period, targetDate }] }, readyToConfirm, showSuccessTeamChoice, crisis }. When crisis is true the app shows its fixed crisis screen (18c).
 * Maya unavailable (spending limit, timeout, not set up, chat limit): 200 { unavailable: true, reason }.
 * Refusal: { error: code }: signed_out (401), bad_request (400).
 *
 * Secrets: OPENAI_API_KEY (shared with send-group-message), MAYA_MODEL.
 * Never logs chat text: only error codes.
 */

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

/** Under 18, unknown, "prefer not" or anything not a known adult range gets the under-18 rules. */
const ADULT_RANGES = new Set(['18_24', '25_34', '35_49', '50_plus']);

async function isUnder18OrUnknown(admin: SupabaseClient, userId: string): Promise<boolean> {
  const { data, error } = await admin
    .from('profiles')
    .select('age_range')
    .eq('id', userId)
    .maybeSingle();
  if (error) {
    return true;
  }
  const range = (data?.age_range as string | null | undefined)?.trim() ?? '';
  return !ADULT_RANGES.has(range);
}

async function screenName(admin: SupabaseClient, userId: string): Promise<string> {
  const { data } = await admin
    .from('profiles')
    .select('screen_name, display_name')
    .eq('id', userId)
    .maybeSingle();
  const screen = (data?.screen_name as string | null | undefined)?.trim();
  const display = (data?.display_name as string | null | undefined)?.trim();
  return screen || display || 'Member';
}

/** One row (who, when, source; no text) and the safety alert email. Failures are swallowed. */
async function recordCrisis(
  admin: SupabaseClient,
  userId: string,
  source: 'model' | 'moderation',
): Promise<void> {
  try {
    const inserted = await admin
      .from('maya_crisis_flags')
      .insert({ user_id: userId, source })
      .select('id')
      .maybeSingle();
    if (inserted.error) {
      console.error('maya-goal: crisis row not saved', inserted.error.code);
    }
    await sendMayaCrisisAlert({
      userName: await screenName(admin, userId),
      userId,
      source,
      flagId: (inserted.data?.id as string | undefined) ?? null,
    });
  } catch {
    console.error('maya-goal: crisis alert failed');
  }
}

function lastUserText(messages: ChatMessage[]): string | null {
  const last = messages[messages.length - 1];
  return last?.role === 'user' ? last.text : null;
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (request.method !== 'POST') {
    return json({ error: 'bad_request' }, 405);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !anonKey || !serviceKey) {
    return json({ unavailable: true, reason: 'not_configured' }, 200);
  }

  const authHeader = request.headers.get('Authorization');
  if (!authHeader?.toLowerCase().startsWith('bearer ')) {
    return json({ error: 'signed_out' }, 401);
  }
  const userClient = createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser(
    authHeader.slice(7).trim(),
  );
  const userId = userData.user?.id;
  if (userError || !userId) {
    return json({ error: 'signed_out' }, 401);
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'bad_request' }, 400);
  }
  const parsed = parseRequest(body, new Date().toISOString().slice(0, 10));
  if (!parsed.ok) {
    return json({ error: parsed.error }, 400);
  }
  const chat = parsed.request;

  const apiKey = Deno.env.get('OPENAI_API_KEY');
  const model = Deno.env.get('MAYA_MODEL')?.trim();
  if (!apiKey || !model) {
    console.error('maya-goal: OPENAI_API_KEY or MAYA_MODEL missing');
    return json({ unavailable: true, reason: 'not_configured' }, 200);
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const latest = lastUserText(chat.messages);
  if (latest && (await moderationFlagsSelfHarm(apiKey, latest))) {
    await recordCrisis(admin, userId, 'moderation');
    return json(crisisReply(chat.fields), 200);
  }

  const under18 = await isUnder18OrUnknown(admin, userId);
  const reply = await askMaya({ apiKey, model, request: chat, under18 });
  if ('unavailable' in reply) {
    // Status and error code only: never OpenAI's message or any chat text.
    console.error('maya-goal: unavailable', reply.reason, reply.status ?? '', reply.code ?? '');
    return json({ unavailable: true, reason: reply.reason }, 200);
  }
  if (reply.crisis) {
    await recordCrisis(admin, userId, 'model');
  }
  return json(reply, 200);
});
