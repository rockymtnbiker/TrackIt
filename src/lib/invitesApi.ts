import { Linking, Platform, Share } from 'react-native';
import { APP_DOWNLOAD_LINK, INVITE_LINK_BASE } from '../constants/appLinks';
import { supabase } from './supabase';

export type RedeemStatus = 'ok' | 'invalid' | 'used' | 'expired' | 'self';

export type RedeemResult = {
  status: RedeemStatus;
  inviterName?: string;
};

export type PartnerInvite = {
  id: string;
  code: string;
  inviteeName: string | null;
  goalId: string | null;
  expiresAt: string;
  createdAt: string | null;
};

type InviteRow = {
  id: string;
  code: string;
  invitee_name: string | null;
  goal_id: string | null;
  expires_at: string;
  created_at?: string | null;
};

const REDEEM_STATUSES: RedeemStatus[] = ['ok', 'invalid', 'used', 'expired', 'self'];

/** Uppercase, and insert the dash when the code was typed without one. */
export function normalizeInviteCode(raw: string): string {
  const compact = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  if (compact.length <= 3) {
    return compact;
  }
  return `${compact.slice(0, 3)}-${compact.slice(3)}`;
}

/**
 * The invite code in copied text: a code on its own, or the ABC-123 inside a whole invite message
 * (the last one, since the message ends with it). Null when there is none.
 */
export function findInviteCode(text: string): string | null {
  const whole = text.trim();
  // A code on its own. A plain lowercase word of six letters is not one.
  if (/^[A-Za-z0-9]{3}[-–—]?[A-Za-z0-9]{3}$/.test(whole) && /[A-Z0-9]/.test(whole.slice(1))) {
    return normalizeInviteCode(whole);
  }
  // Capitals only, so words like "all-day" don't count; not part of a phone number or link.
  const codes = whole.match(/(?<![A-Za-z0-9–—-])[A-Z0-9]{3}[-–—][A-Z0-9]{3}(?![A-Za-z0-9–—-])/g);
  const last = codes?.[codes.length - 1];
  return last ? normalizeInviteCode(last) : null;
}

/**
 * The end of every partner and group invite: where to get the app, then the code. The link and the
 * code each have a line to themselves, so the link is tappable and the code is easy to copy.
 */
export function inviteLinkAndCode(code: string): string {
  const base = INVITE_LINK_BASE?.trim().replace(/\/+$/, '');
  const link = base ? `${base}/${code}` : APP_DOWNLOAD_LINK;
  return `Download TrackIt here:\n${link}\n\nThen enter this invite code:\n${code}`;
}

/** You's "Invite a friend to TrackIt": the app only. No code, and it connects no one. */
export function appShareText(): string {
  return `Check out TrackIt. It helps you set goals and actually get moving on them.\n\n${APP_DOWNLOAD_LINK}`;
}

export function inviteShareMessage(input: {
  name: string;
  goalTitle: string | null;
  code: string;
}): string {
  const name = input.name.trim();
  const greeting = name ? `Hey ${name}, ` : 'Hey, ';
  const goalTitle = input.goalTitle?.trim() ?? '';
  const working = goalTitle
    ? `I'm working on a goal (${goalTitle}) and I'd love for you to be my accountability partner. You'd see my progress and can cheer me on.`
    : "I'm working on some goals and I'd love for you to be my accountability partner.";
  return `${greeting}${working}\n\n${inviteLinkAndCode(input.code)}`;
}

export async function sharePartnerInvite(input: {
  name: string;
  goalTitle: string | null;
  code: string;
}): Promise<void> {
  try {
    await Share.share({ message: inviteShareMessage(input) });
  } catch {
    // The share sheet was dismissed.
  }
}

export async function createPartnerInvite(
  name: string,
  goalId?: string | null,
): Promise<string> {
  const { data, error } = await supabase.rpc('create_partner_invite', {
    p_name: name.trim(),
    p_goal_id: goalId ?? null,
  });
  if (error) {
    throw error;
  }
  if (typeof data !== 'string' || !data.trim()) {
    throw new Error('Could not create an invite code.');
  }
  return data.trim();
}

export async function redeemPartnerInvite(code: string): Promise<RedeemResult> {
  const { data, error } = await supabase.rpc('redeem_partner_invite', {
    p_code: normalizeInviteCode(code),
  });
  if (error) {
    throw error;
  }
  const payload = typeof data === 'string' ? JSON.parse(data) : data;
  const row = (payload ?? {}) as { status?: string; inviter_name?: string | null };
  const status = REDEEM_STATUSES.find((value) => value === row.status) ?? 'invalid';
  const inviterName = row.inviter_name?.trim();
  return inviterName ? { status, inviterName } : { status };
}

/**
 * My pending invites, expired ones included: People lists them as "Invite sent <date>", and Resend
 * swaps an expired code for a new one.
 */
export async function listMyPendingInvites(): Promise<PartnerInvite[]> {
  const { data, error } = await supabase
    .from('partner_invites')
    .select('id, code, invitee_name, goal_id, expires_at, created_at')
    .eq('status', 'pending')
    .order('created_at', { ascending: false });
  if (error) {
    throw error;
  }
  return ((data as InviteRow[] | null) ?? []).map((row) => ({
    id: row.id,
    code: row.code,
    inviteeName: row.invitee_name?.trim() || null,
    goalId: row.goal_id,
    expiresAt: row.expires_at,
    createdAt: row.created_at ?? null,
  }));
}

export async function cancelInvite(id: string): Promise<void> {
  const { error } = await supabase
    .from('partner_invites')
    .update({ status: 'cancelled' })
    .eq('id', id);
  if (error) {
    throw error;
  }
}

// Slice 12d: look up, then accept (boards InviteCode, InviteAccept, InviteAcceptExisting).

export type InviteLookupStatus = RedeemStatus | 'already';

export type InviteLookup = {
  status: InviteLookupStatus;
  inviterName: string | null;
  inviterLetters: string | null;
  inviterId: string | null;
};

const LOOKUP_STATUSES: InviteLookupStatus[] = [...REDEEM_STATUSES, 'already'];

/** Thrown when the 12d functions are not in the database yet. */
export class InviteFunctionsMissing extends Error {
  constructor() {
    super('The invite functions are not set up yet.');
  }
}

function isMissingFunction(error: { code?: string; message?: string }): boolean {
  return error.code === 'PGRST202' || /could not find the function/i.test(error.message ?? '');
}

function payloadOf(data: unknown): Record<string, unknown> {
  const payload = typeof data === 'string' ? JSON.parse(data) : data;
  return (payload ?? {}) as Record<string, unknown>;
}

function textOf(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function lookupStatusOf(value: unknown): InviteLookupStatus {
  return LOOKUP_STATUSES.find((status) => status === value) ?? 'invalid';
}

/** No side effects. Throws InviteFunctionsMissing before the 12d migration has run. */
export async function lookupPartnerInvite(code: string): Promise<InviteLookup> {
  const { data, error } = await supabase.rpc('lookup_partner_invite', {
    p_code: normalizeInviteCode(code),
  });
  if (error) {
    if (isMissingFunction(error)) {
      throw new InviteFunctionsMissing();
    }
    throw error;
  }
  const row = payloadOf(data);
  return {
    status: lookupStatusOf(row.status),
    inviterName: textOf(row.inviter_name),
    inviterLetters: textOf(row.inviter_letters),
    inviterId: textOf(row.inviter_id),
  };
}

/**
 * Connects the two people. Before the 12d migration has run it falls back to the build 3 redeem,
 * which connects the same way.
 */
export async function acceptPartnerInvite(
  code: string,
): Promise<{ status: InviteLookupStatus; inviterName: string | null }> {
  const { data, error } = await supabase.rpc('accept_partner_invite', {
    p_code: normalizeInviteCode(code),
  });
  if (error) {
    if (isMissingFunction(error)) {
      const redeemed = await redeemPartnerInvite(code);
      return { status: redeemed.status, inviterName: redeemed.inviterName ?? null };
    }
    throw error;
  }
  const row = payloadOf(data);
  return { status: lookupStatusOf(row.status), inviterName: textOf(row.inviter_name) };
}

/** Board InviteText: the message the invite opens with. */
export function partnerInviteText(name: string, code: string): string {
  const trimmed = name.trim();
  const greeting = trimmed ? `Hey ${trimmed}!` : 'Hey!';
  return `${greeting} I'm using TrackIt to help me set and reach goals. Want to be my partner?\n\n${inviteLinkAndCode(code)}`;
}

/**
 * Opens Messages with the text (and the number when there is one). The number is used only for
 * this URL; it is never stored. Falls back to the share sheet where Messages can't open.
 */
export async function openInviteMessage(text: string, phone?: string): Promise<boolean> {
  const number = (phone ?? '').replace(/[^\d+]/g, '');
  const separator = Platform.OS === 'ios' ? '&' : '?';
  const url = `sms:${number}${separator}body=${encodeURIComponent(text)}`;
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    return shareInviteText(text);
  }
}

/** "Share an invite link instead": the system share sheet. False: closed without sharing. */
export async function shareInviteText(text: string): Promise<boolean> {
  try {
    const { action } = await Share.share({ message: text });
    return action !== Share.dismissedAction;
  } catch {
    return false;
  }
}

export function isInviteExpired(invite: PartnerInvite, now: Date = new Date()): boolean {
  const expires = Date.parse(invite.expiresAt);
  return Number.isFinite(expires) && expires <= now.getTime();
}

/**
 * People's Resend: the same code while it is valid; an expired one is cancelled and replaced with
 * a new code for the same name (and goal). Returns the code the message used.
 */
export async function resendPartnerInvite(invite: PartnerInvite): Promise<string> {
  let code = invite.code;
  if (isInviteExpired(invite)) {
    code = await createPartnerInvite(invite.inviteeName ?? '', invite.goalId);
    await cancelInvite(invite.id).catch(() => undefined);
  }
  await openInviteMessage(partnerInviteText(invite.inviteeName ?? '', code));
  return code;
}

// Slice 12d-2: cancel a pending invite (cancel_partner_invite).

const NO_INVITE = '00000000-0000-0000-0000-000000000000';

/**
 * 'ok' when my pending invite was cancelled; 'not_found' when it is no longer pending (used or
 * already cancelled). Throws InviteFunctionsMissing before the 12d-2 migration has run.
 */
export async function cancelPartnerInvite(id: string): Promise<'ok' | 'not_found'> {
  const { data, error } = await supabase.rpc('cancel_partner_invite', { p_id: id });
  if (error) {
    if (isMissingFunction(error)) {
      throw new InviteFunctionsMissing();
    }
    throw error;
  }
  return payloadOf(data).status === 'ok' ? 'ok' : 'not_found';
}

/** Whether cancel_partner_invite exists yet: a call for no invite, which changes nothing. */
export async function canCancelPartnerInvites(): Promise<boolean> {
  try {
    await cancelPartnerInvite(NO_INVITE);
    return true;
  } catch {
    return false;
  }
}

// Slice 14c: one code field for partner and group codes (lookup_invite).

export type GroupInviteStatus = 'ok' | 'invalid' | 'already' | 'used' | 'expired' | 'full';

/** A group code that looked up. legacy: an old reusable code, before the 14c migration has run. */
export type GroupInviteInfo = {
  status: GroupInviteStatus;
  inviterName: string | null;
  inviterLetters: string | null;
  groupId: string | null;
  groupName: string;
  memberCount: number;
  /** The Share individual progress setting when the code was looked up; null when unknown. */
  showMemberProgress: boolean | null;
  legacy: boolean;
};

export type AnyInviteLookup =
  | { kind: 'partner'; lookup: InviteLookup }
  | { kind: 'group'; group: GroupInviteInfo };

const GROUP_STATUSES: GroupInviteStatus[] = ['ok', 'invalid', 'already', 'used', 'expired', 'full'];

/** Thrown when lookup_invite is not in the database yet (before the 14c migration). */
export class InviteLookupMissing extends Error {
  constructor() {
    super('The shared invite look-up is not set up yet.');
  }
}

function countOf(value: unknown): number {
  const count = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(count) ? count : 0;
}

/** No side effects. Tells a partner code from a group code. */
export async function lookupInvite(code: string): Promise<AnyInviteLookup> {
  const { data, error } = await supabase.rpc('lookup_invite', {
    p_code: normalizeInviteCode(code),
  });
  if (error) {
    if (isMissingFunction(error)) {
      throw new InviteLookupMissing();
    }
    throw error;
  }
  const row = payloadOf(data);
  if (row.kind === 'group') {
    return {
      kind: 'group',
      group: {
        status: GROUP_STATUSES.find((status) => status === row.status) ?? 'invalid',
        inviterName: textOf(row.inviter_name),
        inviterLetters: textOf(row.inviter_letters),
        groupId: textOf(row.group_id),
        groupName: textOf(row.group_name) ?? 'the group',
        memberCount: countOf(row.member_count),
        showMemberProgress:
          typeof row.show_member_progress === 'boolean' ? row.show_member_progress : null,
        legacy: false,
      },
    };
  }
  return {
    kind: 'partner',
    lookup: {
      status: lookupStatusOf(row.status),
      inviterName: textOf(row.inviter_name),
      inviterLetters: textOf(row.inviter_letters),
      inviterId: textOf(row.inviter_id),
    },
  };
}
