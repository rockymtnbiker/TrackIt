import { AVA_REVIEW_COPY } from '../constants/maya/goalChat';
import { COUNT_MAX, isCountUnit, parseAmount } from './goalShape';
import type { MayaGoalFields, MayaMilestone } from './mayaGoalApi';
import { draftFromFields, shapeFields } from './mayaGoalChat';
import type { NewGoalDraft } from './newGoal';

/**
 * The review card's contents, without the screen (docs/ava-goal-chat.md): Ava's fields as he can
 * edit them, and back to the chat's saved fields.
 */

export type ReviewItem = {
  id: string;
  text: string;
  /** Her name for it, kept for the chat while his is empty. */
  original: string;
};

export type ReviewMilestone = ReviewItem & {
  steps: ReviewItem[];
  repeat: Pick<MayaMilestone, 'amount' | 'unit' | 'period'>;
};

export type GoalReview = NewGoalDraft & {
  firstStep: string;
  /** Set when the first step is also one of the milestones or steps below: they share one name. */
  firstStepId: string | null;
  milestones: ReviewMilestone[];
};

const sameText = (left: string, right: string) =>
  left.trim().toLowerCase() === right.trim().toLowerCase();

const allItems = (milestones: ReviewMilestone[]): ReviewItem[] =>
  milestones.flatMap((milestone) => [milestone, ...milestone.steps]);

export function reviewFromFields(fields: MayaGoalFields, today: string): GoalReview {
  const milestones = fields.milestones.map((milestone, index) => ({
    id: `${index}`,
    text: milestone.name,
    original: milestone.name,
    steps: milestone.steps.map((step, stepIndex) => ({
      id: `${index}.${stepIndex}`,
      text: step,
      original: step,
    })),
    repeat: { amount: milestone.amount, unit: milestone.unit, period: milestone.period },
  }));
  const firstStep = fields.firstStep ?? '';
  const linked = firstStep
    ? allItems(milestones).find((item) => sameText(item.text, firstStep))
    : undefined;
  return {
    ...draftFromFields(fields, today),
    firstStep,
    firstStepId: linked?.id ?? null,
    milestones,
  };
}

/** Rename a milestone or step. The first step row follows when it is the same one. */
export function renameItem(review: GoalReview, id: string, text: string): GoalReview {
  const rename = <T extends ReviewItem>(item: T): T => (item.id === id ? { ...item, text } : item);
  return {
    ...review,
    firstStep: review.firstStepId === id ? text : review.firstStep,
    milestones: review.milestones.map((milestone) => ({
      ...rename(milestone),
      steps: milestone.steps.map(rename),
    })),
  };
}

export function renameFirstStep(review: GoalReview, text: string): GoalReview {
  return review.firstStepId === null
    ? { ...review, firstStep: text }
    : renameItem(review, review.firstStepId, text);
}

/** Remove a milestone (with its steps) or one step. */
export function removeItem(review: GoalReview, id: string): GoalReview {
  const milestones = review.milestones
    .filter((milestone) => milestone.id !== id)
    .map((milestone) => ({
      ...milestone,
      steps: milestone.steps.filter((step) => step.id !== id),
    }));
  const firstStepGone =
    review.firstStepId !== null &&
    !allItems(milestones).some((item) => item.id === review.firstStepId);
  return {
    ...review,
    milestones,
    ...(firstStepGone ? { firstStep: '', firstStepId: null } : {}),
  };
}

/** Why Save is off, or null when it can be tapped. */
export function reviewBlocked(review: GoalReview): string | null {
  if (!review.title.trim()) {
    return AVA_REVIEW_COPY.nameNeeded;
  }
  // Saving would drop it without a word, and a milestone's steps with it.
  return allItems(review.milestones).some((item) => !item.text.trim())
    ? AVA_REVIEW_COPY.stepNameNeeded
    : null;
}

/** The card as the chat's saved fields: what is saved, and what Ava gets with his next message. */
export function fieldsFromReview(review: GoalReview, before: MayaGoalFields): MayaGoalFields {
  const name = (item: ReviewItem) => item.text.trim() || item.original;
  const linked = allItems(review.milestones).find((item) => item.id === review.firstStepId);
  const typed = parseAmount(review.amount);
  // The same limits the save uses, so Ava has the number that is saved.
  const amount =
    typed !== null && review.kind === 'repeats' && isCountUnit(review.unit)
      ? Math.min(COUNT_MAX[review.cadence], Math.max(1, Math.round(typed)))
      : typed;
  return {
    ...before,
    name: review.title.trim() || null,
    why: review.why.trim() || null,
    // The kind is changed in the chat only.
    ...(before.type === null ? {} : { ...shapeFields(review), type: before.type }),
    ...(before.type === null || before.type === 'one_time' ? {} : { amount }),
    targetDate: review.targetDate,
    // Only one-time goals have one; the card doesn't show it for the others.
    firstStep:
      review.kind !== 'once' ? null : linked ? name(linked) : review.firstStep.trim() || null,
    milestones: review.milestones.map((milestone) => ({
      name: name(milestone),
      steps: milestone.steps.map(name),
      ...milestone.repeat,
    })),
  };
}

/** "2 times a week" under a milestone that repeats on its own; null for the others. */
export function repeatText({ amount, unit, period }: ReviewMilestone['repeat']): string | null {
  if (amount == null || unit == null || period == null) {
    return null;
  }
  const word = isCountUnit(unit) ? (amount === 1 ? 'time' : 'times') : unit;
  return `${amount} ${word} a ${period}`;
}
