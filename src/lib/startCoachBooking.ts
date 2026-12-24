import { LAUNCH_COACH_SLUG } from '../constants/coach';
import { navigationRef } from '../navigation/navigationRef';
import type { BookingReturn } from './useReturnAfterBooking';
import { getMyCoachHistory, isCoachWeekFull, type CoachHistory } from './coachBookingApi';

/**
 * The one way into coach booking (docs/coach-booking.md), used by the People card and every coach
 * prompt (Maya, Reflect). Only call it where useCoachAvailable() is true.
 * - A booked call that hasn't ended: People, where the booked card is.
 * - A call has ended: 23b for a Coaching call, with goalId preselected when it is an active
 *   personal goal, else the last call's goal.
 * - Otherwise: the Level up path. A full week opens 23c; else 23b with goalId preselected.
 * returnTo: where the flow goes when it ends, when that isn't People. beforeOpen runs just before the
 * navigation (to close a sheet); false stops it, because he left while this was loading.
 * Never logs anything. Resolves when the navigation has been made.
 */
export async function startCoachBooking(
  goalId?: string | null,
  options: { returnTo?: BookingReturn; beforeOpen?: () => boolean } = {},
): Promise<void> {
  const { returnTo, beforeOpen = () => true } = options;
  let history: CoachHistory;
  try {
    history = await getMyCoachHistory();
  } catch {
    // Can't read the calls: the Level up path. The server refuses a wrong kind of call with
    // a calm line on 23b.
    history = { kind: 'none' };
  }

  if (!navigationRef.isReady()) {
    return;
  }

  if (history.kind === 'upcoming') {
    if (!beforeOpen()) {
      return;
    }
    navigationRef.navigate('Community', { screen: 'CommunityMain' });
    return;
  }

  if (history.kind === 'past') {
    if (!beforeOpen()) {
      return;
    }
    navigationRef.navigate('Community', {
      screen: 'CoachBooking',
      params: { kind: 'follow_up', preselectGoalIds: goalIds(goalId, history.last.goalId), returnTo },
    });
    return;
  }

  let full = false;
  try {
    full = await isCoachWeekFull(LAUNCH_COACH_SLUG);
  } catch {
    // Fail open: Cal.com enforces the real limit.
    full = false;
  }
  if (!navigationRef.isReady() || !beforeOpen()) {
    return;
  }
  if (full) {
    navigationRef.navigate('Community', { screen: 'CoachWeekFull', params: { returnTo } });
    return;
  }
  navigationRef.navigate('Community', {
    screen: 'CoachBooking',
    params: { kind: 'first', preselectGoalIds: goalIds(goalId), returnTo },
  });
}

function goalIds(...ids: (string | null | undefined)[]): string[] {
  return ids.filter((id): id is string => typeof id === 'string' && id.length > 0);
}
