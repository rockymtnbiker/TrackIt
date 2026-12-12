import type { GroupInviteInfo } from '../lib/invitesApi';

let pendingFreshGoalId: string | null = null;
let onFinished: (() => void) | null = null;

/** A valid invite code from onboarding, held in memory only until Accept (after Birthday). */
export type PendingInvite = {
  code: string;
  inviterId: string | null;
  inviterName: string | null;
  inviterLetters: string | null;
};

/** The partner a new user accepted during onboarding: Share goals, then the Partner screen. */
export type PartnerLanding = {
  partnerId: string | null;
  name: string;
};

/** A group code from onboarding (slice 14c), held until Join group (after Birthday). */
export type PendingGroupInvite = {
  code: string;
  group: GroupInviteInfo;
};

/** The group a new user joined during onboarding: onboarding ends on its home. */
export type GroupLanding = {
  groupId: string;
};

let pendingInvite: PendingInvite | null = null;
let pendingGroupInvite: PendingGroupInvite | null = null;
let groupLanding: GroupLanding | null = null;
let partnerLanding: PartnerLanding | null = null;
let landingReady = false;

export function setOnboardingFinishedHandler(handler: (() => void) | null): void {
  onFinished = handler;
}

export function setPendingInvite(invite: PendingInvite | null): void {
  pendingInvite = invite;
}

export function getPendingInvite(): PendingInvite | null {
  return pendingInvite;
}

export function setPendingGroupInvite(invite: PendingGroupInvite | null): void {
  pendingGroupInvite = invite;
}

export function getPendingGroupInvite(): PendingGroupInvite | null {
  return pendingGroupInvite;
}

export function setGroupLanding(landing: GroupLanding | null): void {
  groupLanding = landing;
  landingReady = false;
}

/** The group joined during onboarding, for the steps after Join. */
export function getGroupLanding(): GroupLanding | null {
  return groupLanding;
}

/** The group to open once the tabs show, if a new user joined one during onboarding. */
export function takeGroupLanding(): GroupLanding | null {
  if (!landingReady || !groupLanding) {
    return null;
  }
  const landing = groupLanding;
  groupLanding = null;
  landingReady = false;
  return landing;
}

export function setPartnerLanding(landing: PartnerLanding | null): void {
  partnerLanding = landing;
  landingReady = false;
}

/** Forget everything held for onboarding (sign-out, under 13). */
export function clearOnboardingHandoff(): void {
  pendingInvite = null;
  pendingGroupInvite = null;
  partnerLanding = null;
  groupLanding = null;
  landingReady = false;
  pendingFreshGoalId = null;
}

/**
 * Leave onboarding: the root swaps to the tabs. With a new goal, Home opens on it; after an
 * accepted invite, the tabs open on the new partner's screen instead (takePartnerLanding).
 * goalId is null when the first goal was skipped.
 */
export function finishOnboarding(goalId: string | null): void {
  pendingFreshGoalId = goalId;
  if (partnerLanding || groupLanding) {
    landingReady = true;
  }
  onFinished?.();
}

/** The partner accepted during onboarding, for the steps after the first goal. */
export function getPartnerLanding(): PartnerLanding | null {
  return partnerLanding;
}

export function takeFreshGoalId(): string | null {
  const goalId = pendingFreshGoalId;
  pendingFreshGoalId = null;
  return goalId;
}

/** The partner to open once the tabs show, if onboarding ended on Share goals. */
export function takePartnerLanding(): PartnerLanding | null {
  if (!landingReady) {
    return null;
  }
  const landing = partnerLanding;
  partnerLanding = null;
  landingReady = false;
  return landing;
}
