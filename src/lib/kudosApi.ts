import { supabase } from './supabase';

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
  return `${win.partnerName} achieved ${win.goalTitle}`;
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
