import { useCallback, useEffect, useRef, useState } from 'react';
import type { Goal } from '../types/goal';
import type { MayaGoalChat } from './mayaGoalApi';
import { askMayaClosing, type MayaClosing } from './mayaGoalClosing';

type ClosingState = {
  /** The saved goal, or null before the save. */
  goal: Goal | null;
  /** null while her closing message is on its way. */
  closing: MayaClosing | null;
};

/** The closing turn after a save: one request per goal, whatever renders or taps again. */
export function useAvaGoalClosing(options: { firstGoal: boolean; coachBookable: boolean }) {
  const [state, setState] = useState<ClosingState>({ goal: null, closing: null });
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const askedRef = useRef(new Set<string>());
  const currentRef = useRef<string | null>(null);

  useEffect(
    () => () => {
      currentRef.current = null;
    },
    [],
  );

  /** chat: the whole chat, with the fields that were saved. */
  const start = useCallback(async (goal: Goal, chat: MayaGoalChat) => {
    if (askedRef.current.has(goal.id)) {
      return;
    }
    askedRef.current.add(goal.id);
    currentRef.current = goal.id;
    setState({ goal, closing: null });
    const { firstGoal, coachBookable } = optionsRef.current;
    const closing = await askMayaClosing(chat, { firstGoal, coachBookable });
    if (currentRef.current === goal.id) {
      setState({ goal, closing });
    }
  }, []);

  return { ...state, start };
}
