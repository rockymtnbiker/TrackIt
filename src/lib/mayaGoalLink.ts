import * as Crypto from 'expo-crypto';
import { isRepeatingInput, repeatingPart, type GoalTreeInput, type LinkedGoal } from './goalTreeApi';
import { sameStep } from './mayaGoalPlan';

/**
 * Which saved row each step of Ava's goal is, so Save changes updates rows in place
 * (docs/ava-goal-chat.md). Her fields have no ids, so the steps are matched again after every
 * change: one edit at a time leaves little to guess.
 */

function flat(tree: LinkedGoal): LinkedGoal[] {
  return [tree, ...tree.steps.flatMap(flat)];
}

/** The plan with a new id for everything in it. */
export function withNewIds(plan: GoalTreeInput): LinkedGoal {
  return { ...plan, id: Crypto.randomUUID(), steps: (plan.steps ?? []).map(withNewIds) };
}

/**
 * The changed plan, with each step's row. before: the plan as it was last linked. saved: the goal
 * as last saved, for a step that was taken out and put back.
 */
export function linkPlan(before: LinkedGoal, plan: GoalTreeInput, saved: LinkedGoal): LinkedGoal {
  const next = withNewIds(plan);
  /** The new steps that have their old one, and the old ones that are taken. */
  const linked = new Map<LinkedGoal, LinkedGoal>([[next, before]]);
  const taken = new Set([before.id, saved.id]);
  const link = (step: LinkedGoal, old: LinkedGoal | undefined): boolean => {
    if (!old || taken.has(old.id)) {
      return false;
    }
    taken.add(old.id);
    linked.set(step, old);
    return true;
  };

  // 1. The same name in the same place, then anywhere in the same step.
  const byName = (parent: LinkedGoal) => {
    const olds = linked.get(parent)?.steps ?? [];
    parent.steps.forEach((step, index) => {
      const old = olds[index];
      if (old && sameStep(old.title, step.title)) {
        link(step, old);
      }
    });
    for (const step of parent.steps) {
      if (!linked.has(step)) {
        link(step, olds.find((old) => !taken.has(old.id) && sameStep(old.title, step.title)));
      }
      byName(step);
    }
  };
  byName(next);

  // 2. The same name anywhere: moved to another step, or put back.
  const everyOld = [...flat(before), ...flat(saved)];
  for (const step of flat(next)) {
    if (!linked.has(step)) {
      link(step, everyOld.find((old) => !taken.has(old.id) && sameStep(old.title, step.title)));
    }
  }

  // 3. Other words in the same place: the one after the same step as before.
  const byPlace = (parent: LinkedGoal) => {
    const olds = linked.get(parent)?.steps ?? [];
    parent.steps.forEach((step, index) => {
      if (!linked.has(step)) {
        const previous = parent.steps[index - 1];
        const previousId = previous && linked.get(previous)?.id;
        if (!previous || previousId) {
          link(step, olds[previous ? olds.findIndex(({ id }) => id === previousId) + 1 : 0]);
        }
      }
      byPlace(step);
    });
  };
  byPlace(next);

  const build = (step: LinkedGoal): LinkedGoal => {
    const old = linked.get(step);
    const built = { ...step, id: old?.id ?? step.id, steps: step.steps.map(build) };
    const part = old && repeatingPart(old);
    if (!part || !isRepeatingInput(step) || step.steps.length > 0) {
      return built;
    }
    // Its other steps were removed. What he logged is on its repeating part, so that part stays.
    const { targetEndDate, why, ...repeat } = built;
    return {
      ...built,
      repeatPeriod: null,
      plannedDays: null,
      timesPerDay: null,
      targetAmount: null,
      unit: null,
      steps: [{ ...repeat, id: part.id }],
    };
  };
  return build(next);
}

export function sameGoal(left: LinkedGoal, right: LinkedGoal): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}
