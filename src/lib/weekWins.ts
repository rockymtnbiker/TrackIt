import AsyncStorage from '@react-native-async-storage/async-storage';
import { getAllGoals, getEntries } from './goalTreeApi';
import { isRepeating, periodTarget, periodTotal } from './goalTree';
import { recordWeekWin, retractWeekWin } from './kudosApi';
import { todayLocal } from './localDate';
import { getActiveSettings } from './settingsApi';
import { supabase } from './supabase';
import { endOfWeek, startOfWeek } from './week';
import type { Goal } from '../types/goal';

/**
 * Slice 13a: tells partners about my weekly wins. For each weekly repeating step with no sub-steps
 * (the same definition record_week_win checks), this week only:
 * - at or over target and not recorded yet → record_week_win, remembered on this phone;
 * - recorded here and now below target (a log deleted or edited, a target raised) →
 *   retract_week_win, and the local record is cleared.
 * Last week's wins are never recorded. Runs on Home load and after every log change.
 * Achieved goals need nothing here: reopening one clears actual_end_date, which drops the win.
 */

const STORAGE_PREFIX = 'trackit.weekWins.';

/** Steps the server refused this session (not weekly any more, for example): not asked again. */
const refused = new Set<string>();

let running: Promise<void> = Promise.resolve();
let timer: ReturnType<typeof setTimeout> | null = null;

/** The app's weekly repeating step: repeat on, by the week, and no sub-steps. */
export function isWeeklyLeafStep(goal: Goal, parentIds: Set<string>): boolean {
  return isRepeating(goal) && goal.repeatPeriod === 'week' && !parentIds.has(goal.id);
}

async function readRecorded(key: string): Promise<Set<string>> {
  try {
    const raw = await AsyncStorage.getItem(key);
    const list = raw ? (JSON.parse(raw) as unknown) : [];
    return new Set(Array.isArray(list) ? list.filter((item) => typeof item === 'string') : []);
  } catch {
    return new Set();
  }
}

async function sync(): Promise<void> {
  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user.id;
  if (!userId) {
    return;
  }
  const storageKey = `${STORAGE_PREFIX}${userId}`;
  const weekStartsOn = getActiveSettings().weekStart;
  const weekStart = startOfWeek(todayLocal(), weekStartsOn);
  const weekEnd = endOfWeek(weekStart, weekStartsOn);

  const goals = await getAllGoals();
  const parentIds = new Set(
    goals.map((goal) => goal.parentId).filter((id): id is string => id != null),
  );
  const steps = goals.filter((goal) => isWeeklyLeafStep(goal, parentIds));

  // Only this week's records are kept; older ones can no longer change.
  const stored = await readRecorded(storageKey);
  const recorded = new Set([...stored].filter((item) => item.endsWith(`:${weekStart}`)));

  const entries = steps.length
    ? await getEntries(steps.map((step) => step.id), weekStart, weekEnd)
    : [];
  const stepIds = new Set(steps.map((step) => step.id));

  for (const step of steps) {
    const key = `${step.id}:${weekStart}`;
    const target = periodTarget(step, weekStart, weekStartsOn);
    const total = periodTotal(step, entries, weekStart, weekStartsOn);
    const met = target != null && target > 0 && total >= target;
    if (met && !recorded.has(key) && !refused.has(key)) {
      const result = await recordWeekWin(step.id, weekStart, total, target);
      if (result === 'missing') {
        return;
      }
      if (result === 'ok') {
        recorded.add(key);
      } else {
        refused.add(key);
      }
    } else if (!met && recorded.has(key)) {
      const result = await retractWeekWin(step.id, weekStart);
      if (result === 'missing') {
        return;
      }
      recorded.delete(key);
    }
  }

  // A recorded step that is gone (deleted, or no longer weekly) is retracted too.
  for (const key of [...recorded]) {
    const stepId = key.slice(0, key.length - weekStart.length - 1);
    if (!stepIds.has(stepId)) {
      const result = await retractWeekWin(stepId, weekStart);
      if (result === 'missing') {
        return;
      }
      recorded.delete(key);
    }
  }

  await AsyncStorage.setItem(storageKey, JSON.stringify([...recorded]));
}

/** Runs now (after any run in progress). Never throws. */
export function syncWeekWins(): Promise<void> {
  running = running.then(() => sync()).catch(() => undefined);
  return running;
}

/** After a log is saved, edited or deleted: one run once the changes settle. */
export function weekWinsAfterLogChange(): void {
  if (timer) {
    clearTimeout(timer);
  }
  timer = setTimeout(() => {
    timer = null;
    void syncWeekWins();
  }, 800);
}
