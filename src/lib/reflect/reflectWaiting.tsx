import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState } from 'react-native';
import { useAuth } from '../../context/AuthContext';
import { useSettings } from '../../context/SettingsContext';
import { getAllGoals } from '../goalTreeApi';
import { todayLocal } from '../localDate';
import { listReflectionHistory } from '../reviewApi';
import { waitingWeeks } from './weekReflect';
import { savedReflectionsOf } from './weekReflectApi';

type ReflectWaitingValue = {
  /** Past weeks waiting to be reflected, newest first (last week, then the week before). */
  waiting: string[];
  /** Checks again (after Finish reflection, and when Progress gains focus). */
  refresh: () => void;
};

const ReflectWaitingContext = createContext<ReflectWaitingValue>({
  waiting: [],
  refresh: () => {},
});

/**
 * Which of the last two weeks are waiting to be reflected: the Progress tab's blue dot and its
 * Reflect buttons. Checks on sign-in, when the week start changes, when the app comes back, and
 * when asked.
 */
export function ReflectWaitingProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const { settings } = useSettings();
  const weekStartsOn = settings.weekStart;
  const [waiting, setWaiting] = useState<string[]>([]);
  const generation = useRef(0);

  const refresh = useCallback(() => {
    const gen = ++generation.current;
    if (!userId) {
      setWaiting([]);
      return;
    }
    void Promise.all([getAllGoals(userId), listReflectionHistory()])
      .then(([goals, reviews]) => {
        if (gen !== generation.current) {
          return;
        }
        const next = waitingWeeks({
          goals,
          userId,
          reflections: savedReflectionsOf(reviews),
          today: todayLocal(),
          weekStartsOn,
        });
        setWaiting((current) => (current.join() === next.join() ? current : next));
      })
      .catch((error: unknown) => console.warn('Could not check waiting reflections', error));
  }, [userId, weekStartsOn]);

  useEffect(() => {
    refresh();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        refresh();
      }
    });
    return () => subscription.remove();
  }, [refresh]);

  const value = useMemo(() => ({ waiting, refresh }), [waiting, refresh]);
  return <ReflectWaitingContext.Provider value={value}>{children}</ReflectWaitingContext.Provider>;
}

export function useReflectWaiting(): ReflectWaitingValue {
  return useContext(ReflectWaitingContext);
}
