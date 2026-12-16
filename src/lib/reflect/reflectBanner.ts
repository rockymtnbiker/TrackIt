import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useState } from 'react';
import { getAllGoals } from '../goalTreeApi';
import { todayLocal } from '../localDate';
import { getReview } from '../reviewApi';
import type { WeekStart } from '../settingsApi';
import { addDays } from '../../utils/date';
import { startOfWeek } from '../week';
import { lastWeekWaiting } from './weekReflect';

/**
 * Last week's start while its reflection is waiting (Home's banner), else null. Loads each time
 * the screen gains focus, so the banner clears after Finish reflection. `checked` turns true once
 * the first check has answered (or failed), so Home's week line never shows ahead of the banner.
 */
export function useReflectionWaiting(
  userId: string | null,
  weekStartsOn: WeekStart,
): { waiting: string | null; checked: boolean } {
  const [waiting, setWaiting] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  useFocusEffect(
    useCallback(() => {
      if (!userId) {
        setWaiting(null);
        setChecked(false);
        return;
      }
      let live = true;
      const today = todayLocal();
      const last = addDays(startOfWeek(today, weekStartsOn), -7);
      void Promise.all([getAllGoals(userId), getReview(last)])
        .then(([goals, review]) => {
          if (live) {
            setWaiting(
              lastWeekWaiting({
                goals,
                userId,
                today,
                weekStartsOn,
                lastWeekCompletedAt: review?.completedAt || null,
              }),
            );
            setChecked(true);
          }
        })
        .catch((error: unknown) => {
          console.warn('Could not check last week’s reflection', error);
          if (live) {
            setChecked(true);
          }
        });
      return () => {
        live = false;
      };
    }, [userId, weekStartsOn]),
  );
  return { waiting, checked };
}
