import { LAUNCH_COACH_SLUG } from '../constants/coach';
import type { CommunityStackParamList } from '../navigation/CommunityStackNavigator';
import { navigationRef } from '../navigation/navigationRef';
import { getMyCoachHistory, isCoachWeekFull, type CoachHistory } from './coachBookingApi';

/** The screen booking starts on. 'booked': he has a call that hasn't ended, so there is none. */
export type CoachBookingStart =
  | { screen: 'booked' }
  | { screen: 'CoachWeekFull' }
  | { screen: 'CoachBooking'; params: NonNullable<CommunityStackParamList['CoachBooking']> };

/**
 * - A booked call that hasn't ended: none.
 * - A call has ended: 23b for a Coaching call, with goalId preselected when it is an active
 *   personal goal, else the last call's goal.
 * - Otherwise: the Level up path. A full week opens 23c; else 23b with goalId preselected.
 */
export async function coachBookingStart(goalId?: string | null): Promise<CoachBookingStart> {
  let history: CoachHistory;
  try {
    history = await getMyCoachHistory();
  } catch {
    // Can't read the calls: the Level up path. The server refuses a wrong kind of call with
    // a calm line on 23b.
    history = { kind: 'none' };
  }
  if (history.kind === 'upcoming') {
    return { screen: 'booked' };
  }
  if (history.kind === 'past') {
    return {
      screen: 'CoachBooking',
      params: { kind: 'follow_up', preselectGoalIds: goalIds(goalId, history.last.goalId) },
    };
  }

  let full = false;
  try {
    full = await isCoachWeekFull(LAUNCH_COACH_SLUG);
  } catch {
    // Fail open: Cal.com enforces the real limit.
    full = false;
  }
  return full
    ? { screen: 'CoachWeekFull' }
    : { screen: 'CoachBooking', params: { kind: 'first', preselectGoalIds: goalIds(goalId) } };
}

/**
 * The one way into coach booking (docs/coach-booking.md), used by the People card and every coach
 * prompt (Maya, Reflect); Ava's goal chat opens the same screens on top of itself instead. Only call
 * it where useCoachAvailable() is true. It opens in People; a booked call shows on its card there.
 * Never logs anything. Resolves when the navigation has been made.
 */
export async function startCoachBooking(goalId?: string | null): Promise<void> {
  const start = await coachBookingStart(goalId);
  if (!navigationRef.isReady()) {
    return;
  }
  navigationRef.navigate(
    'Community',
    start.screen === 'booked' ? { screen: 'CommunityMain' } : start,
  );
}

function goalIds(...ids: (string | null | undefined)[]): string[] {
  return ids.filter((id): id is string => typeof id === 'string' && id.length > 0);
}
