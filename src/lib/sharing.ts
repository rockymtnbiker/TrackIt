import type { Connection, GoalShare } from '../types/community';
import type { Goal } from '../types/goal';
import { getBlockStates, type BlockState } from './blocksApi';
import { getMyConnections, getMyShares, shareGoal, unshareGoal } from './communityApi';
import { isFinished } from './goalStatus';
import { getAllGoals } from './goalTreeApi';
import { partnerName } from './partners';

/**
 * What I share with each partner (slice 12c): one source for the Sharing screen, the per-goal
 * share sheet, the per-partner share screen, People's "Sharing N goals" and the Partner screen's
 * "What you share" list, so they all agree after a toggle. Partner shares only (goal_shares);
 * group shares join in slice 14. A block never deletes a share: it only pauses it.
 */

export type SharePartner = {
  id: string;
  name: string;
  letters: string | null;
  /** I blocked them: the toggle is disabled and the share is kept, paused. */
  blockedByMe: boolean;
};

export type SharingData = {
  /** Top-level goals that are Active or Not started, in Home's order. */
  goals: Goal[];
  /** Accepted partners (no coaches, no pending invites), by name. */
  partners: SharePartner[];
  /** Keys from shareKey(goalId, partnerId) for each of my partner shares. */
  shared: Set<string>;
};

export const shareKey = (goalId: string, partnerId: string) => `${goalId}:${partnerId}`;

/** The goals that can be shared and are counted: top-level, Active or Not started. */
export function shareableGoals(all: Goal[]): Goal[] {
  return all
    .filter((goal) => goal.parentId == null && !isFinished(goal))
    .sort((a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title));
}

export function sharePartnersFrom(
  connections: Connection[],
  blocks: Map<string, BlockState>,
): SharePartner[] {
  return connections
    .filter(
      (connection) =>
        connection.status.toLowerCase() === 'accepted' &&
        connection.role !== 'coach' &&
        connection.partnerId != null,
    )
    .map((connection) => ({
      id: connection.partnerId as string,
      name: partnerName(connection),
      letters: connection.iconLetters,
      blockedByMe: blocks.get(connection.partnerId as string) === 'by_me',
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Only shares of shareable goals count, so every screen shows the same number. */
export function sharedKeys(shares: GoalShare[], goals: Goal[]): Set<string> {
  const ids = new Set(goals.map((goal) => goal.id));
  return new Set(
    shares.filter((share) => ids.has(share.goalId)).map((share) => shareKey(share.goalId, share.viewerId)),
  );
}

/** How many shareable goals I share with this partner. */
export function shareCount(data: Pick<SharingData, 'goals' | 'shared'>, partnerId: string): number {
  return data.goals.filter((goal) => data.shared.has(shareKey(goal.id, partnerId))).length;
}

export async function loadSharingData(): Promise<SharingData> {
  const [all, connections, shares] = await Promise.all([
    getAllGoals(),
    getMyConnections(),
    getMyShares(),
  ]);
  const partnerIds = connections
    .filter((connection) => connection.status.toLowerCase() === 'accepted')
    .map((connection) => connection.partnerId)
    .filter((id): id is string => id != null);
  const blocks = await getBlockStates(partnerIds).catch(() => new Map<string, BlockState>());
  const goals = shareableGoals(all);
  return {
    goals,
    partners: sharePartnersFrom(connections, blocks),
    shared: sharedKeys(shares, goals),
  };
}

/** On inserts goal_shares (me -> partner); off deletes it. */
export async function setShared(goalId: string, partnerId: string, on: boolean): Promise<void> {
  if (on) {
    await shareGoal(goalId, partnerId);
  } else {
    await unshareGoal(goalId, partnerId);
  }
}
