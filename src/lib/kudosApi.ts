import { parseLocalDate } from './localDate';
import { supabase } from './supabase';
import { formatFullDate } from '../utils/date';

/**
 * Slice 13a: kudos, the sending side. A partner's recent win (a goal they achieved, or a weekly
 * repeating step that hit its target) can get one kudos from me. Before the 13a migration has run
 * the functions are missing: there are no wins and nothing to send.
 */

export type WinKind = 'achieved' | 'week';

export type PartnerWin = {
  partnerId: string;
  partnerName: string;
  partnerLetters: string | null;
  kind: WinKind;
  /** 'achieved:<goal id>:<date>' or 'week:<step id>:<week start>'. */
  key: string;
  goalId: string;
  goalTitle: string;
  stepTitle: string | null;
  happenedAt: string;
};

export type ReactionId = 'well_done' | 'on_fire' | 'strong' | 'perfect';

export const REACTIONS: { id: ReactionId; emoji: string; label: string }[] = [
  { id: 'well_done', emoji: '👏', label: 'Well done' },
  { id: 'on_fire', emoji: '🔥', label: 'On fire' },
  { id: 'strong', emoji: '💪', label: 'Strong' },
  { id: 'perfect', emoji: '💯', label: 'Perfect' },
];

export type SendKudosStatus =
  | 'ok'
  | 'already_sent'
  | 'expired'
  | 'no_win'
  | 'blocked'
  | 'not_connected'
  | 'invalid';

const SEND_STATUSES: SendKudosStatus[] = [
  'ok',
  'already_sent',
  'expired',
  'no_win',
  'blocked',
  'not_connected',
  'invalid',
];

type WinRow = {
  partner_id: string;
  partner_name: string | null;
  partner_letters: string | null;
  win_kind: string;
  win_key: string;
  goal_id: string;
  goal_title: string | null;
  step_title: string | null;
  happened_at: string;
};

function isMissingFunction(error: { code?: string; message?: string }): boolean {
  return error.code === 'PGRST202' || /could not find the function/i.test(error.message ?? '');
}

function statusOf(data: unknown): string | null {
  const payload = typeof data === 'string' ? JSON.parse(data) : data;
  const status = (payload as { status?: unknown } | null)?.status;
  return typeof status === 'string' ? status : null;
}

/** My partners' recent wins I haven't sent kudos for, newest first. [] before the migration. */
export async function recentPartnerWins(): Promise<PartnerWin[]> {
  const { data, error } = await supabase.rpc('recent_partner_wins');
  if (error) {
    if (isMissingFunction(error)) {
      return [];
    }
    throw error;
  }
  return ((data as WinRow[] | null) ?? [])
    .filter((row) => row.win_kind === 'achieved' || row.win_kind === 'week')
    .map((row) => ({
      partnerId: row.partner_id,
      partnerName: row.partner_name?.trim() || 'Your partner',
      partnerLetters: row.partner_letters?.trim() || null,
      kind: row.win_kind as WinKind,
      key: row.win_key,
      goalId: row.goal_id,
      goalTitle: row.goal_title?.trim() || 'a goal',
      stepTitle: row.step_title?.trim() || null,
      happenedAt: row.happened_at,
    }));
}

/** The banner line: "Sam hit their weekly target for Run" or "Sam achieved Run a 10K". */
export function winText(win: PartnerWin): string {
  if (win.kind === 'week') {
    return `${win.partnerName} hit their weekly target for ${win.stepTitle ?? win.goalTitle}`;
  }
  // Slice 13c: a finished step is an achieved win with its step's title.
  if (win.stepTitle) {
    return `${win.partnerName} finished ${win.stepTitle}`;
  }
  return `${win.partnerName} achieved ${win.goalTitle}`;
}

/**
 * The day the win happened, as a label ("Today", "Yesterday", a weekday). An achieved win's
 * time is its end date at midnight UTC, so its day comes from the key's date (local), not the time.
 */
export function winDayLabel(win: PartnerWin): string {
  const day = win.kind === 'achieved' ? win.key.split(':')[2] : undefined;
  const local = day ? parseLocalDate(day) : null;
  if (local && Number.isFinite(local.getTime())) {
    return kudosTimeLabel(local.toISOString());
  }
  return kudosTimeLabel(win.happenedAt);
}

/** Throws on a network error; a missing function reads as 'invalid'. */
export async function sendKudos(
  recipientId: string,
  winKey: string,
  reaction: ReactionId,
): Promise<SendKudosStatus> {
  const { data, error } = await supabase.rpc('send_kudos', {
    p_recipient: recipientId,
    p_win_key: winKey,
    p_reaction: reaction,
  });
  if (error) {
    if (isMissingFunction(error)) {
      return 'invalid';
    }
    throw error;
  }
  const status = statusOf(data);
  return SEND_STATUSES.find((value) => value === status) ?? 'invalid';
}

/**
 * Records my weekly win. 'missing' before the migration (nothing is remembered locally then, so
 * it records once the function exists).
 */
export async function recordWeekWin(
  stepId: string,
  weekStart: string,
  count: number,
  target: number,
): Promise<'ok' | 'invalid' | 'missing'> {
  const { data, error } = await supabase.rpc('record_week_win', {
    p_step_id: stepId,
    p_week_start: weekStart,
    p_count: count,
    p_target: target,
  });
  if (error) {
    if (isMissingFunction(error)) {
      return 'missing';
    }
    throw error;
  }
  return statusOf(data) === 'ok' ? 'ok' : 'invalid';
}

/** Removes my weekly win (and kudos already sent for it) after a log change took it below target. */
export async function retractWeekWin(
  stepId: string,
  weekStart: string,
): Promise<'ok' | 'invalid' | 'missing'> {
  const { data, error } = await supabase.rpc('retract_week_win', {
    p_step_id: stepId,
    p_week_start: weekStart,
  });
  if (error) {
    if (isMissingFunction(error)) {
      return 'missing';
    }
    throw error;
  }
  return statusOf(data) === 'ok' ? 'ok' : 'invalid';
}

// Slice 13b: kudos, receiving side.

export type ReceivedKudos = {
  id: string;
  senderId: string;
  senderName: string;
  senderLetters: string | null;
  /** The open partnership with the sender; null once it has ended (then nothing opens). */
  connectionId: string | null;
  /** The step for a weekly win, the goal for an achieved win. */
  goalId: string;
  goalTitle: string;
  kind: WinKind;
  reaction: ReactionId;
  createdAt: string;
  seenAt: string | null;
};

export type PartnerKudosLine = {
  id: string;
  direction: 'sent' | 'received';
  goalId: string;
  goalTitle: string;
  reaction: ReactionId;
  createdAt: string;
};

type ReceivedRow = {
  id: string;
  sender_id: string;
  sender_name: string | null;
  sender_letters: string | null;
  connection_id: string | null;
  goal_id: string;
  goal_title: string | null;
  win_kind: string;
  reaction: string;
  created_at: string;
  seen_at: string | null;
};

type LineRow = {
  id: string;
  direction: string;
  goal_id: string;
  goal_title: string | null;
  reaction: string;
  created_at: string;
};

function reactionOf(value: string): ReactionId | null {
  return REACTIONS.find((item) => item.id === value)?.id ?? null;
}

export function reactionEmoji(reaction: ReactionId): string {
  return REACTIONS.find((item) => item.id === reaction)?.emoji ?? '👏';
}

/** Kudos sent to me, newest first; blocked pairs are left out. [] before the 13b migration. */
export async function receivedKudos(): Promise<ReceivedKudos[]> {
  const { data, error } = await supabase.rpc('received_kudos');
  if (error) {
    if (isMissingFunction(error)) {
      return [];
    }
    throw error;
  }
  const out: ReceivedKudos[] = [];
  for (const row of (data as ReceivedRow[] | null) ?? []) {
    const reaction = reactionOf(row.reaction);
    if (!reaction) {
      continue;
    }
    out.push({
      id: row.id,
      senderId: row.sender_id,
      senderName: row.sender_name?.trim() || 'Your partner',
      senderLetters: row.sender_letters?.trim() || null,
      connectionId: row.connection_id,
      goalId: row.goal_id,
      goalTitle: row.goal_title?.trim() || 'a goal',
      kind: row.win_kind === 'week' ? 'week' : 'achieved',
      reaction,
      createdAt: row.created_at,
      seenAt: row.seen_at,
    });
  }
  return out;
}

/** Kudos both ways between me and one partner, oldest first. [] before the migration. */
export async function kudosWithPartner(partnerId: string): Promise<PartnerKudosLine[]> {
  const { data, error } = await supabase.rpc('kudos_with_partner', { p_partner: partnerId });
  if (error) {
    if (isMissingFunction(error)) {
      return [];
    }
    throw error;
  }
  const out: PartnerKudosLine[] = [];
  for (const row of (data as LineRow[] | null) ?? []) {
    const reaction = reactionOf(row.reaction);
    if (!reaction) {
      continue;
    }
    out.push({
      id: row.id,
      direction: row.direction === 'sent' ? 'sent' : 'received',
      goalId: row.goal_id,
      goalTitle: row.goal_title?.trim() || 'a goal',
      reaction,
      createdAt: row.created_at,
    });
  }
  return out;
}

/** Marks my received kudos seen. Never throws. */
export async function markKudosSeen(ids: string[]): Promise<void> {
  if (ids.length === 0) {
    return;
  }
  try {
    await supabase.rpc('mark_kudos_seen', { p_ids: ids });
  } catch {
    // Best effort: the banner comes back on the next load if this failed.
  }
}

/** Today, Yesterday, a weekday name within 6 days, otherwise "Dec 3" (with the year if not this year). */
export function kudosTimeLabel(iso: string, now: Date = new Date()): string {
  const when = new Date(iso);
  if (!Number.isFinite(when.getTime())) {
    return '';
  }
  const startOf = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const days = Math.round((startOf(now).getTime() - startOf(when).getTime()) / 86400000);
  if (days <= 0) {
    return 'Today';
  }
  if (days === 1) {
    return 'Yesterday';
  }
  if (days <= 6) {
    return when.toLocaleDateString('en-US', { weekday: 'long' });
  }
  const sameYear = when.getFullYear() === now.getFullYear();
  return sameYear
    ? when.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
    : formatFullDate(when);
}

/** Distinct reactions, newest first. */
export function distinctReactions(items: { reaction: ReactionId }[]): ReactionId[] {
  const seen: ReactionId[] = [];
  for (const item of items) {
    if (!seen.includes(item.reaction)) {
      seen.push(item.reaction);
    }
  }
  return seen;
}
