import { useEffect, useRef } from 'react';
import { Alert, AppState } from 'react-native';
import { useAuth } from '../context/AuthContext';
import {
  getGoalNameNotices,
  goalNameNoticeText,
  markGoalNameNoticesSeen,
  type GoalNameNotice,
} from '../lib/goalNameNotices';

/**
 * Slice B: when the app opens or returns, shows each unseen goal name notice once, one after
 * another (no push). A notice is marked seen when its OK is tapped.
 */
export function GoalNameNotices() {
  const { user } = useAuth();
  const showing = useRef(false);

  useEffect(() => {
    if (!user) {
      return;
    }
    const showNext = (queue: GoalNameNotice[]) => {
      const [notice, ...rest] = queue;
      if (!notice) {
        showing.current = false;
        return;
      }
      Alert.alert('Shared goal renamed', goalNameNoticeText(notice), [
        {
          text: 'OK',
          onPress: () => {
            void markGoalNameNoticesSeen([notice.id]);
            showNext(rest);
          },
        },
      ]);
    };
    const check = async () => {
      if (showing.current) {
        return;
      }
      showing.current = true;
      const notices = await getGoalNameNotices();
      showNext(notices);
    };
    void check();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        void check();
      }
    });
    return () => subscription.remove();
  }, [user]);

  return null;
}
