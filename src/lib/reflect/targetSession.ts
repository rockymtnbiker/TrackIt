import { useSyncExternalStore } from 'react';
import type { Goal } from '../../types/goal';
import type { WeekStart } from '../settingsApi';
import {
  isEmptyWrite,
  plannedTargetState,
  stepperFor,
  targetStateOf,
  targetWrites,
  type TargetState,
  type TargetWrites,
} from './targetPlan';
import type { TargetChangeLine } from './wrapChanges';

/**
 * Next week's target changes during a reflection, in memory by week and step. Each step keeps
 * the step as it was when the session began (its start target), the value shown now, and what
 * this session has written. A save goes out about 600 ms after the last tap, or at once when the
 * goal screen loses focus; Finish reads which goals changed for target_changed.
 */

export type ApplyTargetWrites = (baseline: Goal, writes: TargetWrites) => Promise<void>;

type StepSession = {
  goalId: string;
  baseline: Goal;
  effectiveFrom: string;
  weekStartsOn: WeekStart;
  startValue: number;
  value: number;
  written: TargetState;
  timer: ReturnType<typeof setTimeout> | null;
  saving: Promise<void>;
};

export const SAVE_DELAY_MS = 600;

let apply: ApplyTargetWrites = async () => {};
let delayMs = SAVE_DELAY_MS;
let onError: (error: unknown) => void = (error) => console.warn('Could not save the target', error);

const sessions = new Map<string, StepSession>();
const listeners = new Set<() => void>();

const keyOf = (weekStart: string, stepId: string) => `${weekStart}|${stepId}`;

function emit(): void {
  for (const listener of listeners) {
    listener();
  }
}

/** Where saves go (goalTreeApi.applyTargetWrites in the app; a recorder in the check script). */
export function configureTargetSaver(options: {
  apply: ApplyTargetWrites;
  delayMs?: number;
  onError?: (error: unknown) => void;
}): void {
  apply = options.apply;
  delayMs = options.delayMs ?? SAVE_DELAY_MS;
  if (options.onError) {
    onError = options.onError;
  }
}

/** Starts a step's session the first time; later calls keep the first snapshot. */
export function beginTargetSession(input: {
  weekStart: string;
  goalId: string;
  step: Goal;
  effectiveFrom: string;
  weekStartsOn: WeekStart;
}): void {
  const key = keyOf(input.weekStart, input.step.id);
  if (sessions.has(key)) {
    return;
  }
  const startValue = stepperFor(input.step, input.effectiveFrom, input.weekStartsOn).value;
  sessions.set(key, {
    goalId: input.goalId,
    baseline: input.step,
    effectiveFrom: input.effectiveFrom,
    weekStartsOn: input.weekStartsOn,
    startValue,
    value: startValue,
    written: targetStateOf(input.step),
    timer: null,
    saving: Promise.resolve(),
  });
  emit();
}

function save(session: StepSession): Promise<void> {
  session.saving = session.saving.then(async () => {
    const to = plannedTargetState(
      session.baseline,
      session.value,
      session.effectiveFrom,
      session.weekStartsOn,
    );
    const writes = targetWrites(session.written, to);
    if (isEmptyWrite(writes)) {
      return;
    }
    try {
      await apply(session.baseline, writes);
      session.written = to;
    } catch (error) {
      onError(error);
    }
  });
  return session.saving;
}

/** A stepper tap: shows at once, saves after the pause. */
export function setTargetValue(weekStart: string, stepId: string, value: number): void {
  const session = sessions.get(keyOf(weekStart, stepId));
  if (!session) {
    return;
  }
  session.value = value;
  if (session.timer) {
    clearTimeout(session.timer);
  }
  session.timer = setTimeout(() => {
    session.timer = null;
    void save(session);
  }, delayMs);
  emit();
}

function weekSessions(weekStart?: string): [string, StepSession][] {
  return [...sessions.entries()].filter(([key]) => !weekStart || key.startsWith(`${weekStart}|`));
}

/** Saves waiting taps now (screen loses focus, Done, Finish) and waits for every save. */
export async function flushTargets(weekStart?: string): Promise<void> {
  const pending: Promise<void>[] = [];
  for (const [, session] of weekSessions(weekStart)) {
    if (session.timer) {
      clearTimeout(session.timer);
      session.timer = null;
      pending.push(save(session));
    } else {
      pending.push(session.saving);
    }
  }
  await Promise.all(pending);
}

/** Goals with a step whose final target differs from its start-of-session target. */
export function changedTargetGoals(weekStart: string): Set<string> {
  const changed = new Set<string>();
  for (const [, session] of weekSessions(weekStart)) {
    if (session.value !== session.startValue) {
      changed.add(session.goalId);
    }
  }
  return changed;
}

/** Steps whose final target differs from the start of the session, for Wrap up's lines. */
export function targetChangesFor(weekStart: string): TargetChangeLine[] {
  const lines: TargetChangeLine[] = [];
  for (const [, session] of weekSessions(weekStart)) {
    if (session.value === session.startValue) {
      continue;
    }
    lines.push({
      goalId: session.goalId,
      stepId: session.baseline.id,
      title: session.baseline.title,
      value: session.value,
      perDay: stepperFor(session.baseline, session.effectiveFrom, session.weekStartsOn).perDay,
      unit: session.baseline.unit ?? null,
      effectiveFrom: session.effectiveFrom,
    });
  }
  return lines;
}

/** Saves what is waiting, then forgets the week (or every week). */
export function clearTargetSession(weekStart?: string): void {
  const entries = weekSessions(weekStart);
  void flushTargets(weekStart);
  for (const [key] of entries) {
    sessions.delete(key);
  }
  emit();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The value shown on a step's stepper; null before its session starts. */
export function useTargetValue(weekStart: string | null, stepId: string): number | null {
  return useSyncExternalStore(subscribe, () =>
    weekStart ? (sessions.get(keyOf(weekStart, stepId))?.value ?? null) : null,
  );
}
