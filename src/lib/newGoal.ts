import { repeatFieldsFor, type GoalShape } from './goalShape';
import type { GoalInput } from './goalTreeApi';
import { todayLocal } from './localDate';
import { captureStatusDates } from './statusDates';

/** In an empty name field, never saved. */
export const NAME_EXAMPLE = 'Ex: Run 4 times a week';

/** Above the Why field. The field starts empty, and only what is typed is saved. */
export const WHY_HEADING = 'Why?';
export const WHY_SUB =
  'What does achieving this goal mean to you? I want to achieve this goal so that…';
/** The same line on a step's Details. */
export const WHY_SUB_STEP =
  'What does achieving this step mean to you? I want to achieve this step so that…';
/** The same line on the group goal form. */
export const WHY_SUB_GROUP =
  'What does achieving this goal mean to the group? We want to achieve this goal so that…';
export const WHY_LABEL = `${WHY_HEADING} ${WHY_SUB}`;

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
    why: '',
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
    why: draft.why.trim() || null,
    ...fields,
    targetEndDate: draft.targetDate,
    status: 'active',
    actualStartDate: dates.actual_start_date,
    actualEndDate: dates.actual_end_date,
  };
}
