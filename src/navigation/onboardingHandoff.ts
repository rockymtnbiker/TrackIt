import { CommonActions } from '@react-navigation/native';
import { navigationRef } from './navigationRef';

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

let pendingInvite: PendingInvite | null = null;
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

export function setPartnerLanding(landing: PartnerLanding | null): void {
  partnerLanding = landing;
  landingReady = false;
}

/** Forget everything held for onboarding (sign-out, under 13). */
export function clearOnboardingHandoff(): void {
  pendingInvite = null;
  partnerLanding = null;
  landingReady = false;
  pendingFreshGoalId = null;
}

/**
 * Remember the new goal, then let the root swap from onboarding to the tabs. A new user who
 * accepted a partner during onboarding goes to "Share with <name>?" first (still in onboarding).
 */
export function finishOnboarding(goalId: string): void {
  if (partnerLanding?.partnerId && !landingReady && navigationRef.isReady()) {
    landingReady = true;
    navigationRef.dispatch(
      CommonActions.reset({
        index: 0,
        routes: [
          {
            name: 'ShareGoals',
            params: { partnerId: partnerLanding.partnerId, name: partnerLanding.name },
          },
        ],
      }),
    );
    return;
  }
  pendingFreshGoalId = goalId;
  onFinished?.();
}

/** From the onboarding Share goals screen: leave onboarding and land on the Partner screen. */
export function finishPartnerOnboarding(): void {
  landingReady = true;
  onFinished?.();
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
