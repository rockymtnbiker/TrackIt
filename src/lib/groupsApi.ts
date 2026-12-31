import { Share } from 'react-native';
import {
  inviteLinkAndCode,
  normalizeInviteCode,
  openInviteMessage,
  type GroupInviteStatus,
} from './invitesApi';
import { todayLocal } from './localDate';
import { supabase } from './supabase';

export const GROUP_BAD_CODE = "That code didn't work. Check it and try again.";
export const GROUP_UNDER_13 = 'Groups are for ages 13 and up.';

export type MyGroup = {
  id: string;
  name: string;
  memberCount: number;
  unreadCount: number;
};

export type GroupRole = 'admin' | 'member';

export type GroupDetail = {
  id: string;
  name: string;
  everyoneAdmin: boolean;
  showMemberProgress: boolean;
  role: GroupRole;
  memberCount: number;
};

export type GroupProgressMember = {
  userId: string;
  displayName: string;
  progress: number;
  target: number | null;
  pct: number;
};

export type GroupGoalProgress = {
  groupGoalId: string;
  collectivePct: number;
  tracking: number;
  hit: number;
  members: GroupProgressMember[] | null;
};

export type GroupWeekProgress = {
  showMemberProgress: boolean;
  overallPct: number;
  activeMembers: number;
  goals: GroupGoalProgress[];
};

export type GroupMember = {
  userId: string;
  /** The screen name (slice 14b), else the display name, else "Member". */
  displayName: string;
  iconLetters: string | null;
  role: GroupRole;
  joinedAt: string;
};

export type GroupPreview = {
  groupId: string;
  name: string;
  memberCount: number;
  alreadyMember: boolean;
};

export type CreatedGroup = {
  id: string;
  name: string;
  description: string | null;
  inviteCode: string;
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function asRole(value: unknown): GroupRole {
  return value === 'admin' ? 'admin' : 'member';
}

function asCount(value: unknown): number {
  const count = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(count) ? count : 0;
}

export function groupErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  if (
    error &&
    typeof error === 'object' &&
    'message' in error &&
    typeof error.message === 'string' &&
    error.message
  ) {
    return error.message;
  }
  return fallback;
}

/** The server's assert_group_age refusal when profiles.age_range is empty. */
export function isAgeRangeMissing(error: unknown): boolean {
  return groupErrorMessage(error, '').startsWith('Tell us your age range first');
}

export function groupShareMessage(name: string, code: string): string {
  return `Join my group ${name} on TrackIt.\n\n${inviteLinkAndCode(code)}`;
}

export async function shareGroupInvite(name: string, code: string): Promise<void> {
  try {
    await Share.share({ message: groupShareMessage(name, code) });
  } catch {
    // The share sheet was dismissed.
  }
}

export async function listMyGroups(): Promise<MyGroup[]> {
  const { data, error } = await supabase.rpc('list_my_groups');
  if (error) {
    throw error;
  }
  if (!Array.isArray(data)) {
    return [];
  }
  const groups: MyGroup[] = [];
  for (const item of data) {
    const row = asRecord(item);
    if (!row || typeof row.id !== 'string' || typeof row.name !== 'string') {
      continue;
    }
    groups.push({
      id: row.id,
      name: row.name,
      memberCount: asCount(row.member_count),
      unreadCount: asCount(row.unread_count),
    });
  }
  return groups;
}

export async function getGroup(groupId: string): Promise<GroupDetail> {
  const { data, error } = await supabase.rpc('get_group', { p_group_id: groupId });
  if (error) {
    throw error;
  }
  const row = asRecord(data);
  if (!row || typeof row.id !== 'string' || typeof row.name !== 'string') {
    throw new Error('You are not in this group.');
  }
  return {
    id: row.id,
    name: row.name,
    everyoneAdmin: row.everyone_admin === true,
    showMemberProgress: row.show_member_progress === true,
    role: asRole(row.role),
    memberCount: asCount(row.member_count),
  };
}

export async function listGroupMembers(groupId: string): Promise<GroupMember[]> {
  const { data, error } = await supabase.rpc('list_group_members', { p_group_id: groupId });
  if (error) {
    throw error;
  }
  if (!Array.isArray(data)) {
    return [];
  }
  const members: GroupMember[] = [];
  for (const item of data) {
    const row = asRecord(item);
    if (!row || typeof row.user_id !== 'string') {
      continue;
    }
    const name = [row.screen_name, row.display_name].find(
      (value): value is string => typeof value === 'string' && value.trim() !== '',
    );
    members.push({
      userId: row.user_id,
      displayName: name?.trim() ?? 'Member',
      iconLetters:
        typeof row.icon_letters === 'string' && row.icon_letters.trim() ? row.icon_letters.trim() : null,
      role: asRole(row.role),
      joinedAt: typeof row.joined_at === 'string' ? row.joined_at : '',
    });
  }
  return members;
}

export async function createGroup(name: string, description: string): Promise<CreatedGroup> {
  const { data, error } = await supabase.rpc('create_group', {
    p_name: name,
    p_description: description,
  });
  if (error) {
    throw error;
  }
  const row = asRecord(data);
  if (!row || typeof row.id !== 'string' || typeof row.invite_code !== 'string') {
    throw new Error('Could not create the group.');
  }
  return {
    id: row.id,
    name: typeof row.name === 'string' ? row.name : name.trim(),
    description: typeof row.description === 'string' ? row.description : null,
    inviteCode: row.invite_code,
  };
}

/** Start a group (board 22, slice 14d): a name only. No description and no invite code. */
export async function startGroup(name: string): Promise<{ id: string; name: string }> {
  const { data, error } = await supabase.rpc('start_group', { p_name: name });
  if (error) {
    throw error;
  }
  const row = asRecord(data);
  if (!row || typeof row.id !== 'string') {
    throw new Error('Could not create the group.');
  }
  return { id: row.id, name: typeof row.name === 'string' ? row.name : name.trim() };
}

export async function previewGroupCode(code: string): Promise<GroupPreview> {
  return lookupGroupCode(code, false);
}

export async function joinGroupByCode(code: string): Promise<GroupPreview> {
  return lookupGroupCode(code, true);
}

async function lookupGroupCode(code: string, join: boolean): Promise<GroupPreview> {
  const { data, error } = await supabase.rpc('join_group_by_code', {
    p_code: code,
    p_join: join,
  });
  if (error) {
    throw error;
  }
  const row = asRecord(data);
  if (!row || typeof row.group_id !== 'string' || typeof row.name !== 'string') {
    throw new Error(GROUP_BAD_CODE);
  }
  return {
    groupId: row.group_id,
    name: row.name,
    memberCount: asCount(row.member_count),
    alreadyMember: row.already_member === true,
  };
}

/**
 * Leaves the group; true when that deleted it (the last member left). Never refused for being the
 * last admin: newAdminId becomes admin, or without one the longest-standing member does.
 */
export async function leaveGroup(
  groupId: string,
  keepCopies = true,
  newAdminId: string | null = null,
): Promise<boolean> {
  const { data, error } = await supabase.rpc('leave_group', {
    p_group_id: groupId,
    p_keep_copies: keepCopies,
    ...(newAdminId ? { p_new_admin: newAdminId } : {}),
  });
  if (error) {
    throw error;
  }
  const row = asRecord(data);
  return row?.deleted === true;
}

export async function setMemberRole(
  groupId: string,
  userId: string,
  role: GroupRole,
): Promise<void> {
  const { error } = await supabase.rpc('set_member_role', {
    p_group_id: groupId,
    p_user_id: userId,
    p_role: role,
  });
  if (error) {
    throw error;
  }
}

export async function removeMember(groupId: string, userId: string): Promise<void> {
  const { error } = await supabase.rpc('remove_member', {
    p_group_id: groupId,
    p_user_id: userId,
  });
  if (error) {
    throw error;
  }
}

export async function renameGroup(groupId: string, name: string): Promise<string> {
  const { data, error } = await supabase.rpc('rename_group', {
    p_group_id: groupId,
    p_name: name,
  });
  if (error) {
    throw error;
  }
  if (typeof data !== 'string' || !data.trim()) {
    throw new Error('Could not rename the group.');
  }
  return data;
}

function asNumber(value: unknown): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim() && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return 0;
}

function parseProgressMember(value: unknown): GroupProgressMember | null {
  const row = asRecord(value);
  if (!row || typeof row.user_id !== 'string') {
    return null;
  }
  const name = typeof row.display_name === 'string' ? row.display_name.trim() : '';
  return {
    userId: row.user_id,
    displayName: name || 'Member',
    progress: asNumber(row.progress),
    target: row.target == null ? null : asNumber(row.target),
    pct: Math.round(asNumber(row.pct)),
  };
}

export async function getGroupProgress(groupId: string, weekStart: string): Promise<GroupWeekProgress> {
  const { data, error } = await supabase.rpc('get_group_progress', {
    p_group_id: groupId,
    p_week_start: weekStart,
  });
  if (error) {
    throw error;
  }
  const row = asRecord(data);
  const goals: GroupGoalProgress[] = [];
  if (row && Array.isArray(row.goals)) {
    for (const item of row.goals) {
      const goal = asRecord(item);
      if (!goal || typeof goal.group_goal_id !== 'string') {
        continue;
      }
      const members = Array.isArray(goal.members)
        ? goal.members
            .map(parseProgressMember)
            .filter((member): member is GroupProgressMember => member != null)
        : null;
      goals.push({
        groupGoalId: goal.group_goal_id,
        collectivePct: Math.round(asNumber(goal.collective_pct)),
        tracking: asCount(goal.tracking),
        hit: asCount(goal.hit),
        members,
      });
    }
  }
  return {
    showMemberProgress: row?.show_member_progress === true,
    overallPct: Math.round(asNumber(row?.overall_pct)),
    activeMembers: asCount(row?.active_members),
    goals,
  };
}

export async function setShowMemberProgress(groupId: string, on: boolean): Promise<void> {
  const { error } = await supabase.rpc('set_show_member_progress', {
    p_group_id: groupId,
    p_on: on,
  });
  if (error) {
    throw error;
  }
}

export async function setEveryoneAdmin(groupId: string, on: boolean): Promise<void> {
  const { error } = await supabase.rpc('set_everyone_admin', {
    p_group_id: groupId,
    p_on: on,
  });
  if (error) {
    throw error;
  }
}

export async function deleteGroup(groupId: string): Promise<void> {
  const { error } = await supabase.rpc('delete_group', { p_group_id: groupId });
  if (error) {
    throw error;
  }
}

export type GroupGoalInput = {
  title: string;
  why: string | null;
  unit: string | null;
  targetAmount: number | null;
  repeatPeriod: 'week' | 'month' | null;
  plannedDays: number[] | null;
  timesPerDay: number;
  targetEndDate: string | null;
};

export type GroupGoalTemplate = GroupGoalInput & {
  id: string;
  groupId: string;
};

export type GroupGoalLabel = {
  groupId: string;
  name: string;
  /** The admin closed the group goal (slice 14d). */
  closed: boolean;
};

type GroupGoalRow = {
  id?: string;
  group_id?: string;
  title?: string;
  why?: string | null;
  unit?: string | null;
  target_amount?: number | string | null;
  repeat_period?: string | null;
  planned_days?: number[] | null;
  times_per_day?: number | string | null;
  target_end_date?: string | null;
};

function amountOrNull(value: number | string | null | undefined): number | null {
  if (value == null || value === '') {
    return null;
  }
  const amount = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(amount) ? amount : null;
}

function mapGroupGoal(row: GroupGoalRow): GroupGoalTemplate | null {
  if (!row.id || !row.group_id || !row.title) {
    return null;
  }
  const period = row.repeat_period === 'week' || row.repeat_period === 'month' ? row.repeat_period : null;
  const times = amountOrNull(row.times_per_day);
  return {
    id: row.id,
    groupId: row.group_id,
    title: row.title,
    why: row.why?.trim() ? row.why.trim() : null,
    unit: row.unit?.trim() ? row.unit.trim() : null,
    targetAmount: amountOrNull(row.target_amount),
    repeatPeriod: period,
    plannedDays: period ? (row.planned_days ?? []) : null,
    timesPerDay: times == null ? 1 : Math.min(12, Math.max(1, Math.round(times))),
    targetEndDate: row.target_end_date?.slice(0, 10) ?? null,
  };
}

function groupGoalArgs(input: GroupGoalInput) {
  return {
    p_title: input.title,
    p_why: input.why,
    p_unit: input.unit,
    p_target_amount: input.targetAmount,
    p_repeat_period: input.repeatPeriod,
    p_planned_days: input.plannedDays,
    p_times_per_day: input.timesPerDay,
    p_target_end_date: input.targetEndDate,
  };
}

export async function listGroupGoals(groupId: string): Promise<GroupGoalTemplate[]> {
  const { data, error } = await supabase
    .from('group_goals')
    .select(
      'id, group_id, title, why, unit, target_amount, repeat_period, planned_days, times_per_day, target_end_date',
    )
    .eq('group_id', groupId)
    .is('archived_at', null)
    .order('created_at', { ascending: true });
  if (error) {
    throw error;
  }
  const goals: GroupGoalTemplate[] = [];
  for (const row of (data ?? []) as GroupGoalRow[]) {
    const goal = mapGroupGoal(row);
    if (goal) {
      goals.push(goal);
    }
  }
  return goals;
}

export async function createGroupGoal(groupId: string, input: GroupGoalInput): Promise<void> {
  const { error } = await supabase.rpc('create_group_goal', {
    p_group_id: groupId,
    ...groupGoalArgs(input),
    p_connected_on: todayLocal(),
  });
  if (error) {
    throw error;
  }
}

export async function updateGroupGoal(groupGoalId: string, input: GroupGoalInput): Promise<void> {
  const { error } = await supabase.rpc('update_group_goal', {
    p_group_goal_id: groupGoalId,
    ...groupGoalArgs(input),
  });
  if (error) {
    throw error;
  }
}

export async function archiveGroupGoal(groupGoalId: string): Promise<void> {
  const { error } = await supabase.rpc('archive_group_goal', { p_group_goal_id: groupGoalId });
  if (error) {
    throw error;
  }
}

/**
 * Group goal drafts (migration 20261231120000): kept apart from group goals, so nothing counts,
 * copies or lists them. The server returns only the caller's own. Empty before the migration.
 */
export async function listMyGroupGoalDrafts(groupId: string): Promise<GroupGoalTemplate[]> {
  const { data, error } = await supabase
    .from('group_goal_drafts')
    .select(
      'id, group_id, title, why, unit, target_amount, repeat_period, planned_days, times_per_day, target_end_date',
    )
    .eq('group_id', groupId)
    .order('created_at', { ascending: true });
  if (error) {
    if (error.code === 'PGRST205' || error.code === '42P01') {
      return [];
    }
    throw error;
  }
  return ((data ?? []) as GroupGoalRow[])
    .map(mapGroupGoal)
    .filter((draft): draft is GroupGoalTemplate => draft != null);
}

/** Saves a new draft (draftId null) or every field of one of mine. Returns its id. */
export async function saveGroupGoalDraft(
  groupId: string,
  draftId: string | null,
  input: GroupGoalInput,
): Promise<string> {
  const { data, error } = await supabase.rpc('save_group_goal_draft', {
    p_draft_id: draftId,
    p_group_id: groupId,
    ...groupGoalArgs(input),
  });
  if (error) {
    throw error;
  }
  return data as string;
}

/** Turns a saved draft into a group goal: members get their copies and counting starts today. */
export async function publishGroupGoalDraft(draftId: string): Promise<void> {
  const { error } = await supabase.rpc('publish_group_goal_draft', {
    p_draft_id: draftId,
    p_connected_on: todayLocal(),
  });
  if (error) {
    throw error;
  }
}

export async function deleteGroupGoalDraft(draftId: string): Promise<void> {
  const { error } = await supabase.rpc('delete_group_goal_draft', { p_draft_id: draftId });
  if (error) {
    throw error;
  }
}

/** I created this group goal and nobody has logged progress on it. False before the migration. */
export async function canUnpublishGroupGoal(groupGoalId: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('can_unpublish_group_goal', {
    p_group_goal_id: groupGoalId,
  });
  return !error && data === true;
}

/** Back to draft: the server refuses once any member has logged progress. */
export async function unpublishGroupGoal(groupGoalId: string): Promise<void> {
  const { error } = await supabase.rpc('unpublish_group_goal', { p_group_goal_id: groupGoalId });
  if (error) {
    throw error;
  }
}

export async function connectGoalToGroupGoal(personalGoalId: string, groupGoalId: string): Promise<void> {
  const { error } = await supabase.rpc('connect_goal_to_group_goal', {
    p_personal_goal_id: personalGoalId,
    p_group_goal_id: groupGoalId,
    p_connected_on: todayLocal(),
  });
  if (error) {
    throw error;
  }
}

/** Slice C: reason 'deleted' when the goal is being deleted, so its Past goals entry says so. */
export async function disconnectGoal(goalId: string, reason?: 'deleted'): Promise<void> {
  const { error } = await supabase.rpc(
    'disconnect_goal',
    reason ? { p_goal_id: goalId, p_reason: reason } : { p_goal_id: goalId },
  );
  if (error) {
    throw error;
  }
}

export async function addGroupGoalToMyGoals(groupGoalId: string): Promise<void> {
  const { error } = await supabase.rpc('add_group_goal_to_my_goals', {
    p_group_goal_id: groupGoalId,
    p_connected_on: todayLocal(),
  });
  if (error) {
    throw error;
  }
}

export async function countMyGroupCopies(groupId: string): Promise<number> {
  const userId = (await supabase.auth.getUser()).data.user?.id;
  if (!userId) {
    return 0;
  }
  const templates = await listGroupGoals(groupId);
  const ids = templates.map((goal) => goal.id);
  if (ids.length === 0) {
    return 0;
  }
  const { data, error } = await supabase
    .from('goals')
    .select('group_link')
    .eq('user_id', userId)
    .in('group_goal_id', ids)
    .is('deleted_at', null);
  if (error) {
    throw error;
  }
  return ((data ?? []) as { group_link?: string | null }[]).filter((row) => row.group_link !== 'connected')
    .length;
}

export async function listMyLinkedGroupGoalIds(): Promise<Set<string>> {
  const userId = (await supabase.auth.getUser()).data.user?.id;
  const linked = new Set<string>();
  if (!userId) {
    return linked;
  }
  const { data, error } = await supabase
    .from('goals')
    .select('group_goal_id')
    .eq('user_id', userId)
    .not('group_goal_id', 'is', null)
    .is('deleted_at', null);
  if (error) {
    throw error;
  }
  for (const row of (data ?? []) as { group_goal_id?: string | null }[]) {
    if (row.group_goal_id) {
      linked.add(row.group_goal_id);
    }
  }
  return linked;
}

export async function loadGroupGoalLabels(ids: string[]): Promise<Map<string, GroupGoalLabel>> {
  const labels = new Map<string, GroupGoalLabel>();
  if (ids.length === 0) {
    return labels;
  }
  const { data, error } = await supabase
    .from('group_goals')
    .select('id, group_id, archived_at')
    .in('id', ids);
  if (error || !data) {
    return labels;
  }
  const rows = (data as { id?: string; group_id?: string; archived_at?: string | null }[]).filter(
    (row): row is { id: string; group_id: string; archived_at?: string | null } =>
      Boolean(row.id && row.group_id),
  );
  const groupIds = [...new Set(rows.map((row) => row.group_id))];
  if (groupIds.length === 0) {
    return labels;
  }
  const groups = await supabase.from('groups').select('id, name').in('id', groupIds);
  if (groups.error || !groups.data) {
    return labels;
  }
  const names = new Map(
    (groups.data as { id?: string; name?: string }[])
      .filter((row): row is { id: string; name: string } => Boolean(row.id && row.name))
      .map((row) => [row.id, row.name]),
  );
  for (const row of rows) {
    const name = names.get(row.group_id);
    if (name) {
      labels.set(row.id, { groupId: row.group_id, name, closed: row.archived_at != null });
    }
  }
  return labels;
}

// Slice 14c: per-person group invites (group_invites) and joining by one.

export type GroupInviteState = 'live' | 'expired' | 'joined';

export type GroupInvite = {
  id: string;
  inviteeName: string | null;
  code: string;
  state: GroupInviteState;
  createdAt: string;
  expiresAt: string;
  usedAt: string | null;
  /** The screen name of the person who joined with it. */
  joinedName: string | null;
};

/** Board 20c with group wording. Ends with the link and the code, like the partner invite. */
export function groupInviteText(name: string, groupName: string, code: string): string {
  const trimmed = name.trim();
  const greeting = trimmed ? `Hey ${trimmed}!` : 'Hey!';
  return `${greeting} I'm using TrackIt to work on goals with ${groupName}. Want to join?\n\n${inviteLinkAndCode(code)}`;
}

export async function createGroupInvite(
  groupId: string,
  name: string,
): Promise<{ id: string; code: string; expiresAt: string }> {
  const { data, error } = await supabase.rpc('create_group_invite', {
    p_group_id: groupId,
    p_name: name.trim(),
  });
  if (error) {
    throw error;
  }
  const row = asRecord(data);
  if (!row || typeof row.id !== 'string' || typeof row.code !== 'string') {
    throw new Error('Could not create an invite code.');
  }
  return {
    id: row.id,
    code: row.code,
    expiresAt: typeof row.expires_at === 'string' ? row.expires_at : '',
  };
}

/** Live and expired invites first, then the ones accepted in the last 14 days. */
export async function listGroupInvites(groupId: string): Promise<GroupInvite[]> {
  const { data, error } = await supabase.rpc('list_group_invites', { p_group_id: groupId });
  if (error) {
    throw error;
  }
  const rows = Array.isArray(data) ? data : [];
  return rows.flatMap((value) => {
    const row = asRecord(value);
    if (!row || typeof row.id !== 'string' || typeof row.code !== 'string') {
      return [];
    }
    const state: GroupInviteState =
      row.state === 'joined' ? 'joined' : row.state === 'expired' ? 'expired' : 'live';
    const text = (field: unknown) => (typeof field === 'string' && field.trim() ? field.trim() : null);
    return [
      {
        id: row.id,
        inviteeName: text(row.invitee_name),
        code: row.code,
        state,
        createdAt: typeof row.created_at === 'string' ? row.created_at : '',
        expiresAt: typeof row.expires_at === 'string' ? row.expires_at : '',
        usedAt: text(row.used_at),
        joinedName: text(row.joined_name),
      },
    ];
  });
}

export async function cancelGroupInvite(id: string): Promise<'ok' | 'not_found'> {
  const { data, error } = await supabase.rpc('cancel_group_invite', { p_id: id });
  if (error) {
    throw error;
  }
  return asRecord(data)?.status === 'ok' ? 'ok' : 'not_found';
}

/**
 * Resend: the same code while it is live; an expired one is replaced with a new code for the same
 * name and the old one is cancelled. Opens Messages with the invite text.
 */
export async function resendGroupInvite(
  groupId: string,
  groupName: string,
  invite: GroupInvite,
): Promise<void> {
  let code = invite.code;
  if (invite.state === 'expired') {
    code = (await createGroupInvite(groupId, invite.inviteeName ?? '')).code;
    await cancelGroupInvite(invite.id).catch(() => undefined);
  }
  await openInviteMessage(groupInviteText(invite.inviteeName ?? '', groupName, code));
}

/**
 * Board 47c's Join group. legacy: an old reusable code before the 14c migration, joined the old
 * way. Statuses other than ok mean the code changed since the look-up.
 */
export async function acceptGroupInvite(
  code: string,
  legacy: boolean,
): Promise<{ status: GroupInviteStatus; groupId: string | null }> {
  if (legacy) {
    const joined = await joinGroupByCode(code);
    return { status: 'ok', groupId: joined.groupId };
  }
  const { data, error } = await supabase.rpc('accept_group_invite', {
    p_code: normalizeInviteCode(code),
  });
  if (error) {
    throw error;
  }
  const row = asRecord(typeof data === 'string' ? JSON.parse(data) : data) ?? {};
  const statuses: GroupInviteStatus[] = ['ok', 'invalid', 'already', 'used', 'expired', 'full'];
  return {
    status: statuses.find((status) => status === row.status) ?? 'invalid',
    groupId: typeof row.group_id === 'string' ? row.group_id : null,
  };
}

/** Slice C: how a member's tie to a group goal ended. */
export type PastGroupEnded =
  | 'disconnected'
  | 'achieved'
  | 'closed'
  | 'deleted'
  | 'group_closed'
  | 'group_deleted'
  | 'left'
  | 'removed';

/** Slice C: a group goal in the member's Past goals, with only their own runs. */
export type PastGroupEntry = {
  id: string;
  groupGoalId: string | null;
  title: string;
  groupName: string | null;
  unit: string | null;
  once: boolean;
  firstFrom: string | null;
  lastTo: string | null;
  ended: PastGroupEnded;
  doneOn: string | null;
  runs: number;
  amount: number;
  /** The goal it came from, while that goal still exists. */
  sourceGoalId: string | null;
  sourceTitle: string | null;
  sourceStatus: string | null;
};

type PastGroupRow = {
  id?: string;
  group_goal_id?: string | null;
  title?: string;
  group_name?: string | null;
  unit?: string | null;
  once?: boolean;
  first_from?: string | null;
  last_to?: string | null;
  ended?: string;
  done_on?: string | null;
  runs?: number | string;
  amount?: number | string;
  source_goal_id?: string | null;
  source_title?: string | null;
  source_status?: string | null;
};

const PAST_ENDED: PastGroupEnded[] = [
  'disconnected',
  'achieved',
  'closed',
  'deleted',
  'group_closed',
  'group_deleted',
  'left',
  'removed',
];

/** The member's group goal entries for Past goals, newest first. Empty before the migration. */
export async function listMyPastGroupGoals(): Promise<PastGroupEntry[]> {
  const { data, error } = await supabase.rpc('list_my_past_group_goals');
  if (error || !Array.isArray(data)) {
    return [];
  }
  return (data as PastGroupRow[])
    .filter((row): row is PastGroupRow & { id: string } => Boolean(row.id))
    .map((row) => ({
      id: row.id,
      groupGoalId: row.group_goal_id ?? null,
      title: row.title ?? '',
      groupName: row.group_name ?? null,
      unit: row.unit ?? null,
      once: row.once === true,
      firstFrom: row.first_from ?? null,
      lastTo: row.last_to ?? null,
      ended: PAST_ENDED.includes(row.ended as PastGroupEnded)
        ? (row.ended as PastGroupEnded)
        : 'disconnected',
      doneOn: row.done_on ?? null,
      runs: Number(row.runs ?? 0) || 0,
      amount: Number(row.amount ?? 0) || 0,
      sourceGoalId: row.source_goal_id ?? null,
      sourceTitle: row.source_title ?? null,
      sourceStatus: row.source_status ?? null,
    }));
}
