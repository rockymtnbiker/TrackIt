import { repeatFieldsFor, type GoalShape } from './goalShape';
import type { GoalInput } from './goalTreeApi';
import { todayLocal } from './localDate';
import { captureStatusDates } from './statusDates';

/** The Why field starts with this; the person finishes the sentence. */
export const WHY_START = 'I want this so that I can ';

/** A new top-level goal as the Create sheet (and onboarding's First goal) fills it in. */
export type NewGoalDraft = GoalShape & {
  title: string;
  why: string;
  targetDate: string | null;
};

/** The Create sheet's starting shape: repeats weekly, once a week, any days. */
export function newGoalDraft(): NewGoalDraft {
  return {
    title: '',
    why: WHY_START,
    kind: 'repeats',
    cadence: 'weekly',
    amount: '1',
    unit: 'times',
    plannedDays: [],
    targetDate: null,
  };
}

/**
 * Turns the sheet into the stored goal, the version 1 way (see docs/goal-types.md, Storage note):
 * Daily is a week goal planned on all 7 days, and a daily amount is saved as the weekly total.
 */
export function newGoalFields(draft: NewGoalDraft): GoalInput {
  const fields = repeatFieldsFor(draft);
  const dates = captureStatusDates(
    'active',
    { actual_start_date: null, actual_end_date: null },
    todayLocal(),
  );

  return {
    title: draft.title.trim(),
    parentId: null,
    category: null,
    // The whole sentence is the why; the untouched starting text counts as no why.
    why: draft.why.trim() && draft.why.trim() !== WHY_START.trim() ? draft.why.trim() : null,
    ...fields,
    targetEndDate: draft.targetDate,
    status: 'active',
    actualStartDate: dates.actual_start_date,
    actualEndDate: dates.actual_end_date,
  };
}
