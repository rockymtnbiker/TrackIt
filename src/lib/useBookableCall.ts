import { useEffect, useState } from 'react';
import { getMyCoachHistory, type CoachHistory } from './coachBookingApi';
import { bookableCall, type BookableCall } from './mayaGoalClosing';
import { useCoachAvailable } from './useCoachAvailable';

/**
 * Which coach call he could book now: null for under 18 or no known age, while booking is off,
 * while loading, with a call already booked, and when his calls can't be read.
 */
export function useBookableCall(enabled: boolean): BookableCall {
  const adult = useCoachAvailable() && enabled;
  const [history, setHistory] = useState<CoachHistory['kind'] | null>(null);
  useEffect(() => {
    if (!adult) {
      return undefined;
    }
    let active = true;
    getMyCoachHistory()
      .then(({ kind }) => {
        if (active) {
          setHistory(kind);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [adult]);
  return bookableCall(adult, history);
}
