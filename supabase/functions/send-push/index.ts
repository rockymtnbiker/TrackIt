import { createClient } from 'npm:@supabase/supabase-js@2';
import { checkReceipts, deliverPushes } from '../_shared/push.ts';

/**
 * Slice 17b: called every minute by a Supabase cron job with
 * `Authorization: Bearer <PUSH_CRON_SECRET>`. Deploy with JWT verification off; the secret
 * protects it. Each run: queues the 7:00 PM group summaries, sends every due push (wins after
 * their 5 minutes, anything the chat functions could not send at once), then checks receipts.
 */

const ROUNDS = 5;
const ROUND_LIMIT = 200;

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function sameSecret(a: string, b: string): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let index = 0; index < a.length; index += 1) {
    diff |= a.charCodeAt(index) ^ b.charCodeAt(index);
  }
  return diff === 0;
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') {
    return json({ error: 'method_not_allowed' }, 405);
  }
  const secret = Deno.env.get('PUSH_CRON_SECRET');
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!secret || !supabaseUrl || !serviceKey) {
    return json({ error: 'not_configured' }, 500);
  }
  const header = request.headers.get('Authorization') ?? '';
  const given = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : '';
  if (!given || !sameSecret(given, secret)) {
    return json({ error: 'unauthorized' }, 401);
  }

  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const queued = await admin.rpc('queue_group_summaries');
  if (queued.error) {
    console.error('queue_group_summaries failed', queued.error.message);
  }

  let claimed = 0;
  for (let round = 0; round < ROUNDS; round += 1) {
    const count = await deliverPushes(admin, { limit: ROUND_LIMIT });
    claimed += count;
    if (count < ROUND_LIMIT) {
      break;
    }
  }

  await checkReceipts(admin);

  return json({ summaries: queued.data ?? 0, claimed }, 200);
});
