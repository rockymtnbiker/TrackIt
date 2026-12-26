import { COUNT_MAX, isCountUnit } from './goalShape';
import type { MayaGoalFields, MayaGoalPeriod, MayaMilestone } from './mayaGoalApi';
import { sameStep } from './mayaGoalPlan';

/**
 * The goal summary in Ava's chat, without the screen (docs/ava-goal-chat.md): her fields as lines he
 * can edit, and back to the chat's saved fields.
 */

type Repeat = Pick<MayaMilestone, 'amount' | 'unit' | 'period'>;

export type ReviewStep = {
  id: string;
  text: string;
  repeat: Repeat;
  steps: { id: string; text: string }[];
};

export type GoalReview = {
  title: string;
  why: string;
  targetDate: string | null;
  steps: ReviewStep[];
  /** The step or sub-step Ava calls the first step. */
  firstId: string | null;
};

/** Her first step when it isn't one of the others: shown before them, as it is saved. */
const OWN_FIRST = 'first';
const NO_REPEAT: Repeat = { amount: null, unit: null, period: null };

export function reviewFromFields(fields: MayaGoalFields, today: string): GoalReview {
  const steps: ReviewStep[] = fields.milestones.map((milestone, index) => ({
    id: `${index}`,
    text: milestone.name,
    repeat: { amount: milestone.amount, unit: milestone.unit, period: milestone.period },
    steps: milestone.steps.map((text, stepIndex) => ({ id: `${index}.${stepIndex}`, text })),
  }));
  const first = fields.firstStep?.trim();
  const same = first
    ? steps.flatMap((step) => [step, ...step.steps]).find((step) => sameStep(step.text, first))
    : undefined;
  return {
    title: fields.name ?? '',
    why: fields.why ?? '',
    // The save leaves out a date that has passed.
    targetDate: fields.targetDate && fields.targetDate >= today ? fields.targetDate : null,
    steps:
      first && !same
        ? [{ id: OWN_FIRST, text: first, repeat: NO_REPEAT, steps: [] }, ...steps]
        : steps,
    firstId: first ? (same?.id ?? OWN_FIRST) : null,
  };
}

function firstStepIsListed({ firstStep, milestones }: MayaGoalFields): boolean {
  return milestones.some(({ name, steps }) =>
    [name, ...steps].some((text) => sameStep(text, firstStep ?? '')),
  );
}

/**
 * She keeps the first step apart from the steps, so when he has her remove or reword that step, her
 * reply can still carry the old one there. It would come back as a step of its own: drop it.
 */
export function withoutRemovedFirstStep(
  before: MayaGoalFields,
  after: MayaGoalFields,
): MayaGoalFields {
  const removed =
    before.firstStep !== null &&
    after.firstStep !== null &&
    after.milestones.length > 0 &&
    sameStep(before.firstStep, after.firstStep) &&
    firstStepIsListed(before) &&
    !firstStepIsListed(after);
  return removed ? { ...after, firstStep: null } : after;
}

/** Change the wording of a step or sub-step. */
export function renameStep(review: GoalReview, id: string, text: string): GoalReview {
  const rename = <T extends { id: string; text: string }>(step: T): T =>
    step.id === id ? { ...step, text } : step;
  return {
    ...review,
    steps: review.steps.map((step) => ({ ...rename(step), steps: step.steps.map(rename) })),
  };
}

/** Remove a step with its sub-steps, or one sub-step. */
export function removeStep(review: GoalReview, id: string): GoalReview {
  return {
    ...review,
    steps: review.steps
      .filter((step) => step.id !== id)
      .map((step) => ({ ...step, steps: step.steps.filter((sub) => sub.id !== id) })),
  };
}

/** The summary as the chat's saved fields: what is saved, and what Ava gets with his next message. */
export function fieldsFromReview(review: GoalReview, before: MayaGoalFields): MayaGoalFields {
  const first = review.steps
    .flatMap((step) => [step, ...step.steps])
    .find((step) => step.id === review.firstId);
  return {
    ...before,
    name: review.title.trim() || null,
    why: review.why.trim() || null,
    targetDate: review.targetDate,
    firstStep: first?.text.trim() || null,
    milestones: review.steps
      .filter((step) => step.id !== OWN_FIRST)
      .map((step) => ({
        name: step.text.trim(),
        steps: step.steps.map((sub) => sub.text.trim()),
        ...step.repeat,
      })),
  };
}

const CADENCE = { day: 'daily', week: 'weekly', month: 'monthly' } as const;

function amountText(amount: number, unit: string): string {
  return /^[$€£]$/.test(unit.trim()) ? `${unit.trim()}${amount}` : `${amount} ${unit.trim()}`;
}

function howOften(amount: number | null, unit: string | null, period: MayaGoalPeriod): string {
  if (isCountUnit(unit ?? '')) {
    // The same limits as the save.
    const times = Math.min(COUNT_MAX[CADENCE[period]], Math.max(1, Math.round(amount ?? 1)));
    return `${times === 1 ? 'once' : `${times} times`} a ${period}`;
  }
  return amount == null
    ? `${unit?.trim()} every ${period}`
    : `${amountText(amount, unit ?? '')} a ${period}`;
}

/** "once a day" for a step that repeats; null for the others. */
export function stepRepeatText({ amount, unit, period }: Repeat): string | null {
  return amount == null || unit == null || period == null ? null : howOften(amount, unit, period);
}

/** The goal's own amount: "3 times a week", "$500 in total"; null when it has none. */
export function goalAmountText({ type, amount, unit, period }: MayaGoalFields): string | null {
  if (type === 'repeats') {
    return howOften(amount, unit, period ?? 'week');
  }
  return type === 'adds_up' && amount != null ? `${amountText(amount, unit ?? 'times')} in total` : null;
}
