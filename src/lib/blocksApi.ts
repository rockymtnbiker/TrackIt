import { supabase } from './supabase';

/**
 * Blocking a person (user_blocks, shared by groups and partners) and reporting one (slice 12e).
 * A block in either direction pauses partner messages, kudos and shared goals; the partnership
 * stays. The blocked person is never notified.
 */

export type BlockState = 'none' | 'by_me' | 'by_them';

export type BlockedMember = {
  userId: string;
  displayName: string;
  /** Their icon letters, once the 12e migration has run; else null. */
  iconLetters: string | null;
  /** When I blocked them. */
  createdAt: string | null;
};

export const REPORT_REASONS = [
  'Harassment or bullying',
  'Inappropriate content',
  'Spam',
  'Pretending to be someone',
  'Something else',
] as const;

export type ReportReason = (typeof REPORT_REASONS)[number];

async function requireUserId(): Promise<string> {
  const { data, error } = await supabase.auth.getUser();
  if (error) {
    throw error;
  }
  const userId = data.user?.id;
  if (!userId) {
    throw new Error('You must be signed in.');
  }
  return userId;
}

export async function listBlockedMembers(): Promise<BlockedMember[]> {
  const { data, error } = await supabase.rpc('list_blocked_members');
  if (error) {
    throw error;
  }
  if (!Array.isArray(data)) {
    return [];
  }
  const members: BlockedMember[] = [];
  for (const item of data) {
    if (!item || typeof item !== 'object') {
      continue;
    }
    const row = item as {
      user_id?: string;
      display_name?: string;
      icon_letters?: string | null;
      created_at?: string | null;
    };
    if (!row.user_id) {
      continue;
    }
    members.push({
      userId: row.user_id,
      displayName: row.display_name?.trim() || 'Member',
      iconLetters: row.icon_letters?.trim() || null,
      createdAt: row.created_at ?? null,
    });
  }
  return members;
}

export async function blockMember(blockedId: string): Promise<void> {
  const userId = await requireUserId();
  const { error } = await supabase.from('user_blocks').insert({
    blocker_id: userId,
    blocked_id: blockedId,
  });
  if (error && error.code !== '23505') {
    throw error;
  }
}

export async function unblockMember(blockedId: string): Promise<void> {
  const userId = await requireUserId();
  const { error } = await supabase
    .from('user_blocks')
    .delete()
    .eq('blocker_id', userId)
    .eq('blocked_id', blockedId);
  if (error) {
    throw error;
  }
}

/**
 * The block state with each person. "By me" comes from my own user_blocks rows, which I can
 * always read. "By them" needs block_state_with (12e migration); until it exists, or if it fails,
 * the answer is "none".
 */
export async function getBlockStates(otherIds: string[]): Promise<Map<string, BlockState>> {
  const ids = [...new Set(otherIds.filter(Boolean))];
  const states = new Map<string, BlockState>();
  for (const id of ids) {
    states.set(id, 'none');
  }
  if (ids.length === 0) {
    return states;
  }
  const userId = await requireUserId();
  const mine = await supabase
    .from('user_blocks')
    .select('blocked_id')
    .eq('blocker_id', userId)
    .in('blocked_id', ids);
  if (!mine.error) {
    for (const row of (mine.data ?? []) as { blocked_id?: string | null }[]) {
      if (row.blocked_id) {
        states.set(row.blocked_id, 'by_me');
      }
    }
  }
  await Promise.all(
    ids
      .filter((id) => states.get(id) === 'none')
      .map(async (id) => {
        const { data, error } = await supabase.rpc('block_state_with', { p_other: id });
        if (!error && (data === 'by_me' || data === 'by_them')) {
          states.set(id, data);
        }
      }),
  );
  return states;
}

export async function getBlockState(otherId: string): Promise<BlockState> {
  return (await getBlockStates([otherId])).get(otherId) ?? 'none';
}

/** report-person's refusals, as one line for the Report sheet. */
const REPORT_LINES: Record<string, string> = {
  bad_reason: 'Pick a reason first.',
  note_too_long: 'Keep the note under 500 characters.',
  not_found: "That report couldn't be sent.",
  rate_limited: "You've sent a lot of reports. Try again later.",
};

async function refusalCode(error: unknown): Promise<string | null> {
  if (error && typeof error === 'object' && 'context' in error) {
    const context = (error as { context?: Response }).context;
    if (context && typeof context.json === 'function') {
      try {
        const body = (await context.json()) as { error?: unknown };
        return typeof body?.error === 'string' ? body.error : null;
      } catch {
        // The response body was empty or not JSON.
      }
    }
  }
  return null;
}

/** Sends a report through the report-person Edge Function. Throws an Error with a line to show. */
export async function reportPerson(input: {
  reportedId: string;
  reason: ReportReason;
  note?: string;
  messageId?: string | null;
  alsoBlock?: boolean;
}): Promise<{ blocked: boolean }> {
  const note = input.note?.trim();
  const { data, error } = await supabase.functions.invoke('report-person', {
    body: {
      reported_id: input.reportedId,
      reason: input.reason,
      note: note ? note : undefined,
      message_id: input.messageId ?? undefined,
      also_block: input.alsoBlock === true,
    },
  });
  if (error) {
    const code = await refusalCode(error);
    throw new Error((code && REPORT_LINES[code]) || "Couldn't send the report. Try again.");
  }
  return { blocked: (data as { blocked?: unknown } | null)?.blocked === true };
}
