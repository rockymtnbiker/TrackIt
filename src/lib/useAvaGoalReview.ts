import { useCallback, useRef, useState } from 'react';
import type { Goal } from '../types/goal';
import { createGoalTree } from './goalTreeApi';
import { todayLocal } from './localDate';
import type { MayaGoalFields } from './mayaGoalApi';
import { mayaGoalPlan } from './mayaGoalPlan';
import { fieldsFromReview, reviewBlocked, reviewFromFields, type GoalReview } from './mayaGoalReview';

type ReviewState = { review: GoalReview; saving: boolean; failed: boolean };

/** The review card's edits and Save. fields: the chat's when the card opened. */
export function useAvaGoalReview(fields: MayaGoalFields, onSaved: (goal: Goal, fields: MayaGoalFields) => void) {
  const [state, setState] = useState<ReviewState>(() => ({
    review: reviewFromFields(fields, todayLocal()),
    saving: false,
    failed: false,
  }));
  const stateRef = useRef(state);
  const onSavedRef = useRef(onSaved);
  onSavedRef.current = onSaved;
  /** Set at once, before React draws the button as off, so a double tap saves one goal. */
  const lockedRef = useRef(false);

  const update = useCallback((changes: Partial<ReviewState>) => {
    stateRef.current = { ...stateRef.current, ...changes };
    setState(stateRef.current);
  }, []);

  const edit = useCallback(
    (change: (review: GoalReview) => GoalReview) => {
      // What is being saved doesn't change under him.
      if (!lockedRef.current) {
        update({ review: change(stateRef.current.review) });
      }
    },
    [update],
  );

  const currentFields = useCallback(
    () => fieldsFromReview(stateRef.current.review, fields),
    [fields],
  );

  const save = useCallback(async () => {
    if (lockedRef.current || reviewBlocked(stateRef.current.review)) {
      return;
    }
    lockedRef.current = true;
    update({ saving: true, failed: false });
    const saved = currentFields();
    let goal: Goal;
    try {
      goal = await createGoalTree(mayaGoalPlan(saved, todayLocal()));
    } catch {
      lockedRef.current = false;
      update({ saving: false, failed: true });
      return;
    }
    // Stays locked: this goal is saved.
    onSavedRef.current(goal, saved);
  }, [currentFields, update]);

  return { ...state, blocked: reviewBlocked(state.review), edit, save, currentFields };
}
