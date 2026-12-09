import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

/**
 * Slice 17b: sends what claim_due_pushes hands out through the Expo push service, and checks
 * Expo's receipts later. Used by send-push (cron) and, for instant chat pushes, by
 * send-partner-message and send-group-message.
 */

const EXPO_SEND = 'https://exp.host/--/api/v2/push/send';
const EXPO_RECEIPTS = 'https://exp.host/--/api/v2/push/getReceipts';
const SEND_BATCH = 100;
const RECEIPT_BATCH = 1000;

type Claimed = {
  outbox_id: string;
  token: string;
  body: string;
  data: Record<string, unknown> | null;
};

type ExpoTicket = {
  status?: 'ok' | 'error';
  id?: string;
  details?: { error?: string };
};

type ExpoReceipt = {
  status?: 'ok' | 'error';
  details?: { error?: string };
};

function expoHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
  };
  // Optional: set when Enhanced Security for Push Notifications is on in expo.dev.
  const accessToken = Deno.env.get('EXPO_ACCESS_TOKEN');
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }
  return headers;
}

/**
 * Claims due pushes (all of them, or one kind and ref for the instant path), sends them and
 * reports back. A row whose batch Expo refused stays unsent and is retried by the cron.
 * Returns how many outbox rows were claimed.
 */
export async function deliverPushes(
  admin: SupabaseClient,
  options: { kind?: string; ref?: string; limit?: number } = {},
): Promise<number> {
  const { data, error } = await admin.rpc('claim_due_pushes', {
    p_limit: options.limit ?? 200,
    p_kind: options.kind ?? null,
    p_ref: options.ref ?? null,
  });
  if (error) {
    console.error('claim_due_pushes failed', error.message);
    return 0;
  }
  const rows = (data ?? []) as Claimed[];
  if (rows.length === 0) {
    return 0;
  }

  const sent = new Set<string>();
  const tickets: { ticket_id: string; token: string; outbox_id: string }[] = [];
  const dead: string[] = [];

  for (let start = 0; start < rows.length; start += SEND_BATCH) {
    const batch = rows.slice(start, start + SEND_BATCH);
    try {
      const response = await fetch(EXPO_SEND, {
        method: 'POST',
        headers: expoHeaders(),
        body: JSON.stringify(
          batch.map((row) => ({
            to: row.token,
            body: row.body,
            data: row.data ?? {},
            sound: 'default',
          })),
        ),
      });
      if (!response.ok) {
        console.error('Expo push refused a batch', response.status, await response.text());
        continue;
      }
      const result = (await response.json()) as { data?: ExpoTicket[] };
      const results = result.data ?? [];
      batch.forEach((row, index) => {
        const ticket = results[index];
        if (!ticket) {
          return;
        }
        sent.add(row.outbox_id);
        if (ticket.status === 'ok' && ticket.id) {
          tickets.push({ ticket_id: ticket.id, token: row.token, outbox_id: row.outbox_id });
        } else if (ticket.details?.error === 'DeviceNotRegistered') {
          dead.push(row.token);
        }
      });
    } catch (sendError) {
      console.error('Expo push failed', sendError);
    }
  }

  const finished = await admin.rpc('finish_pushes', {
    p_sent: [...sent],
    p_tickets: tickets,
    p_dead_tokens: dead,
  });
  if (finished.error) {
    console.error('finish_pushes failed', finished.error.message);
  }
  return new Set(rows.map((row) => row.outbox_id)).size;
}

/** Expo's receipts for tickets older than 15 minutes: drops phones that are gone. */
export async function checkReceipts(admin: SupabaseClient): Promise<void> {
  const { data, error } = await admin.rpc('due_push_tickets', { p_limit: RECEIPT_BATCH });
  if (error) {
    console.error('due_push_tickets failed', error.message);
    return;
  }
  const due = (data ?? []) as { ticket_id: string; token: string }[];
  if (due.length === 0) {
    return;
  }
  const tokenByTicket = new Map(due.map((row) => [row.ticket_id, row.token]));
  try {
    const response = await fetch(EXPO_RECEIPTS, {
      method: 'POST',
      headers: expoHeaders(),
      body: JSON.stringify({ ids: [...tokenByTicket.keys()] }),
    });
    if (!response.ok) {
      console.error('Expo receipts refused', response.status, await response.text());
      return;
    }
    const result = (await response.json()) as { data?: Record<string, ExpoReceipt> };
    const receipts = result.data ?? {};
    const checked: string[] = [];
    const dead: string[] = [];
    for (const [ticketId, receipt] of Object.entries(receipts)) {
      checked.push(ticketId);
      const token = tokenByTicket.get(ticketId);
      if (token && receipt.status === 'error' && receipt.details?.error === 'DeviceNotRegistered') {
        dead.push(token);
      }
    }
    const finished = await admin.rpc('finish_push_tickets', {
      p_checked: checked,
      p_dead_tokens: dead,
    });
    if (finished.error) {
      console.error('finish_push_tickets failed', finished.error.message);
    }
  } catch (receiptError) {
    console.error('Expo receipts failed', receiptError);
  }
}

/** Lets a chat function answer the sender first and finish the push after. */
export function runAfterResponse(task: Promise<unknown>): void {
  const safe = task.catch((taskError) => console.error('Background push failed', taskError));
  const runtime = (globalThis as { EdgeRuntime?: { waitUntil(promise: Promise<unknown>): void } })
    .EdgeRuntime;
  runtime?.waitUntil(safe);
}
