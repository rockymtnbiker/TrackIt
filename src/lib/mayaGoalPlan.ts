import { repeatFieldsFor, type Cadence, type GoalShape } from './goalShape';
import type { GoalInput, GoalTreeInput } from './goalTreeApi';
import type { MayaGoalFields, MayaGoalPeriod, MayaMilestone } from './mayaGoalApi';

/**
 * Turns Ava's goal fields into the goal and steps to save (docs/ava-goal-chat.md has the rules).
 * A repeating goal or step can't hold steps, so when Ava's does, it becomes a one-time parent with
 * the repeating part as its first step.
 */

/** The server sends at most this many of each. */
const MILESTONES_MAX = 6;
const SUB_STEPS_MAX = 6;

const CADENCE: Record<MayaGoalPeriod, Cadence> = { day: 'daily', week: 'weekly', month: 'monthly' };

type Repeat = { amount: number | null; unit: string | null; period: MayaGoalPeriod | null };

/** Same storage and count limits as the Create form (12 a day, 21 a week, 60 a month). */
function storedShape(kind: GoalShape['kind'], { amount, unit, period }: Repeat) {
  return repeatFieldsFor({
    kind,
    cadence: CADENCE[period ?? 'week'],
    amount: amount == null ? '' : String(amount),
    unit: unit ?? '',
    plannedDays: [],
  });
}

const HOW_OFTEN =
  /\b(once|twice|(\d+|one|two|three|four|five|six|seven)( times?| days?)?) (a|an|per|each|every) (day|week|month)\b|\b(every|each) (single )?(day|week|month)\b|\b(daily|weekly|monthly)\b/g;

/** What a step is about: without how often, spaces and punctuation ("Work out daily" is "workout"). */
function stepKey(text: string): string {
  const plain = text.toLowerCase();
  const letters = (value: string) => value.replace(/[^\p{L}\p{N}]+/gu, '');
  return letters(plain.replace(HOW_OFTEN, ' ')) || letters(plain) || plain.trim();
}

/** The same step in slightly different words, so it is shown and saved once. */
export function sameStep(left: string, right: string): boolean {
  return stepKey(left) === stepKey(right);
}

/** The Create form doesn't take a date that has passed either. */
export function upcomingDate(date: string | null, today: string): string | null {
  return date && date >= today ? date : null;
}

function started(active: boolean, today: string): Pick<GoalInput, 'status' | 'actualStartDate'> {
  return active ? { status: 'active', actualStartDate: today } : { status: 'pending' };
}

function repeatingStep(title: string, repeat: Repeat, today: string): GoalTreeInput {
  return { title, ...storedShape('repeats', repeat), ...started(true, today) };
}

/** One-time steps in order: one is Active and the rest wait, as with "+ Add a step". */
function milestoneStep(
  milestone: MayaMilestone,
  active: boolean,
  firstStep: string | null,
  today: string,
): GoalTreeInput {
  const title = milestone.name.trim();
  const names = milestone.steps
    .map((step) => step.trim())
    .filter(Boolean)
    .slice(0, SUB_STEPS_MAX);
  const repeats = isRepeatingMilestone(milestone);
  if (repeats && names.length === 0) {
    return repeatingStep(title, milestone, today);
  }
  const chosen = firstStep ? names.findIndex((name) => sameStep(name, firstStep)) : -1;
  const activeIndex = Math.max(chosen, 0);
  return {
    title,
    targetEndDate: repeats ? null : upcomingDate(milestone.targetDate, today),
    ...started(active, today),
    steps: [
      ...(repeats ? [repeatingStep(title, milestone, today)] : []),
      ...names.map((name, index) => ({
        title: name,
        ...started(active && index === activeIndex, today),
      })),
    ],
  };
}

export function isRepeatingMilestone({ amount, unit, period }: Repeat): boolean {
  return amount != null && unit != null && period != null;
}

export function mayaGoalPlan(fields: MayaGoalFields, today: string): GoalTreeInput {
  const title = fields.name?.trim() ?? '';
  const milestones = fields.milestones.filter(({ name }) => name.trim()).slice(0, MILESTONES_MAX);
  const firstStep = fields.firstStep?.trim() || null;

  // Her first step can also be one of the milestones or their steps: then it isn't added again,
  // and that one is the Active one.
  const isFirst = ({ name, steps }: MayaMilestone) =>
    firstStep !== null && [name, ...steps].some((text) => sameStep(text, firstStep));
  const named = milestones.findIndex(isFirst);
  const addFirstStep = firstStep !== null && named < 0;
  // A repeating milestone is always Active, so it doesn't take the turn of a one-time one.
  const isOneTime = (milestone: MayaMilestone) =>
    !isRepeatingMilestone(milestone) || milestone.steps.some((step) => step.trim());
  const next = named >= 0 && isOneTime(milestones[named]!) ? named : milestones.findIndex(isOneTime);

  const steps: GoalTreeInput[] = [
    ...(addFirstStep ? [{ title: firstStep, ...started(true, today) }] : []),
    ...milestones.map((milestone, index) =>
      milestoneStep(milestone, !addFirstStep && index === next, firstStep, today),
    ),
  ];

  const repeats = fields.type === 'repeats';
  if (repeats && steps.length > 0) {
    steps.unshift(repeatingStep(title, fields, today));
  }
  const kind = fields.type === 'adds_up' ? 'addsUp' : repeats && steps.length === 0 ? 'repeats' : 'once';

  return {
    title,
    why: fields.why?.trim() || null,
    ...storedShape(kind, fields),
    targetEndDate: upcomingDate(fields.targetDate, today),
    ...started(true, today),
    steps,
  };
}
