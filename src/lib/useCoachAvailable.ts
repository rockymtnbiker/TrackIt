import { useEffect, useState } from 'react';
import { SHOW_COACH_CARD } from '../constants/coach';
import { getStoredAgeRange, isAdultAgeRange } from './profileApi';

/**
 * True only when coach booking is on (SHOW_COACH_CARD) and the stored age_range is a known adult
 * value: the same rule as the People coach card. False while loading and on any error, so a
 * coach prompt never flashes in and leaves no gap when it doesn't render.
 */
export function useCoachAvailable(): boolean {
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    if (!SHOW_COACH_CARD) {
      return undefined;
    }
    let active = true;
    getStoredAgeRange()
      .then((range) => {
        if (active) {
          setAvailable(isAdultAgeRange(range));
        }
      })
      .catch(() => {
        if (active) {
          setAvailable(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  return available;
}
