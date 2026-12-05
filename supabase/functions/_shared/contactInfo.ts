import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { sendSafetyAlert } from './safetyAlert.ts';

/**
 * Contact-info detection, the teen rule and the contact-attempt logging, shared by
 * send-group-message and send-partner-message. Moved here unchanged from send-group-message.
 */

export function hasPhone(text: string): boolean {
  if (/(?:\+?\d{1,3}[\s.-]?)?\(\d{3}\)[\s.-]?\d{3}[\s.-]?\d{4}/.test(text)) {
    return true;
  }
  if (/\b\d{3}[\s.-]\d{3}[\s.-]\d{4}\b/.test(text)) {
    return true;
  }
  return /\b\d{10,11}\b/.test(text);
}

export function hasEmail(text: string): boolean {
  return /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i.test(text);
}

export function hasLink(text: string): boolean {
  if (/\bhttps?:\/\/\S+/i.test(text) || /\bwww\.\S+/i.test(text)) {
    return true;
  }
  return /\b[a-z0-9][a-z0-9-]{1,62}\.(?:com|net|org|io|co|app|dev|me|gg|tv|info|biz|us|uk|ca|edu|gov)\b/i.test(
    text,
  );
}

export function hasHandle(text: string): boolean {
  const withoutEmail = text.replace(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi, ' ');
  return /(^|[^\w@])@[a-z0-9_]{2,30}\b/i.test(withoutEmail);
}

export function hasStreet(text: string): boolean {
  return /\b\d{1,6}\s+(?:[a-z0-9.'-]+\s+){1,5}(?:street|st|avenue|ave|road|rd|boulevard|blvd|lane|ln|drive|dr|court|ct|place|pl|terrace|ter|way)\b/i.test(
    text,
  );
}

export function hasContactInfo(text: string): boolean {
  return hasPhone(text) || hasEmail(text) || hasLink(text) || hasHandle(text) || hasStreet(text);
}

/** The teen rule: under 18, under 13, prefer not to say, or no age on file. */
export function needsContactBlock(age: string | null | undefined): boolean {
  const value = (age ?? '').trim().toLowerCase().replace(/[_-]+/g, ' ');
  if (!value) {
    return true;
  }
  if (value === 'under 18' || value === 'under 13') {
    return true;
  }
  return value === 'prefer not' || value === 'prefer not to say';
}

const CONTACT_THRESHOLDS = [
  {
    reason: 'repeated contact-info attempts: 2 in a day',
    count: 2,
    windowMs: 24 * 60 * 60 * 1000,
    freeze: false,
  },
  {
    reason: 'repeated contact-info attempts: 3 in a week',
    count: 3,
    windowMs: 7 * 24 * 60 * 60 * 1000,
    freeze: false,
  },
  {
    reason: 'repeated contact-info attempts: 5 in a month — chat frozen',
    count: 5,
    windowMs: 30 * 24 * 60 * 60 * 1000,
    freeze: true,
  },
] as const;

/** Where a message was sent: a group, or a partner connection. */
export type ChatPlace =
  | { group_id: string; connection_id?: undefined }
  | { connection_id: string; group_id?: undefined };

export type FlagRow = ChatPlace & {
  sender_id: string;
  body_snapshot: string;
  source: 'auto' | 'report';
  reason: string;
  categories: unknown;
  urgent: boolean;
};

export async function insertFlag(admin: SupabaseClient, row: FlagRow): Promise<string | null> {
  const inserted = await admin
    .from('moderation_flags')
    .insert(row as Record<string, unknown>)
    .select('id')
    .maybeSingle();
  const id = inserted.data?.id;
  return typeof id === 'string' ? id : null;
}

export async function senderLabel(admin: SupabaseClient, userId: string): Promise<string> {
  const profile = await admin.from('profiles').select('display_name').eq('id', userId).maybeSingle();
  const name = (profile.data?.display_name as string | undefined)?.trim();
  return name || 'Member';
}

/**
 * Logs a refused contact-info message to contact_info_attempts. At 2 in a day, 3 in a week and
 * 5 in a month (counted across groups and partner chats) it writes an urgent moderation_flags row
 * and emails a safety alert; at 5 it also freezes chat (profiles.chat_banned_at).
 * `placeName` is the label the alert shows (the group's name, or "Partner chat").
 */
export async function recordContactAttempt(
  admin: SupabaseClient,
  input: { place: ChatPlace; placeName: () => Promise<string>; senderId: string; body: string },
): Promise<void> {
  const saved = await admin.from('contact_info_attempts').insert({
    sender_id: input.senderId,
    ...input.place,
    body_snapshot: input.body,
  });
  if (saved.error) {
    return;
  }

  const monthAgo = new Date(Date.now() - CONTACT_THRESHOLDS[2].windowMs).toISOString();
  const attempts = await admin
    .from('contact_info_attempts')
    .select('body_snapshot, created_at')
    .eq('sender_id', input.senderId)
    .gte('created_at', monthAgo)
    .order('created_at', { ascending: true });
  if (attempts.error || !attempts.data) {
    return;
  }

  const rows = attempts.data as { body_snapshot?: string; created_at?: string }[];
  const now = Date.now();
  for (const threshold of CONTACT_THRESHOLDS) {
    const windowStart = now - threshold.windowMs;
    const texts = rows
      .filter((row) => {
        const at = Date.parse(row.created_at ?? '');
        return Number.isFinite(at) && at >= windowStart && (row.body_snapshot ?? '').length > 0;
      })
      .map((row) => row.body_snapshot as string);
    if (texts.length < threshold.count) {
      continue;
    }
    if (threshold.freeze) {
      await admin
        .from('profiles')
        .update({ chat_banned_at: new Date().toISOString() })
        .eq('id', input.senderId)
        .is('chat_banned_at', null);
    }
    const already = await admin
      .from('moderation_flags')
      .select('id')
      .eq('sender_id', input.senderId)
      .eq('reason', threshold.reason)
      .gte('created_at', new Date(windowStart).toISOString())
      .limit(1);
    if (already.error || (already.data?.length ?? 0) > 0) {
      continue;
    }
    const flagId = await insertFlag(admin, {
      ...input.place,
      sender_id: input.senderId,
      body_snapshot: input.body,
      source: 'auto',
      reason: threshold.reason,
      categories: texts,
      urgent: true,
    });
    const [groupName, senderName] = await Promise.all([
      input.placeName(),
      senderLabel(admin, input.senderId),
    ]);
    await sendSafetyAlert({
      kind: 'urgent',
      groupName,
      senderName,
      senderId: input.senderId,
      reason: threshold.reason,
      categories: texts,
      message: texts.join('\n'),
      flagId,
    });
  }
}
