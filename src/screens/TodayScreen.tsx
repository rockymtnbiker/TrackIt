import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { CommonActions, useFocusEffect, useNavigation, useRoute } from '@react-navigation/native';
import type { RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ViewInstance,
  type ListRenderItemInfo,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { LegacyScrollView as ScrollView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { GoalSetupChoiceSheet } from '../components/GoalSetupChoiceSheet';
import { KudosChip, KudosWeekSheet } from '../components/Kudos';
import { receivedKudos, type ReceivedKudos } from '../lib/kudosApi';
import { useGroupGoalLabels } from '../components/GroupGoalTag';
import { KeyboardSafe } from '../components/KeyboardSafe';
import { DatePickerModal } from '../components/DatePickerModal';
import { NEXT_STEP_MESSAGE, NextStepActions } from '../components/NextStepPrompt';
import { MayaDailyCard, MayaNudgeSheet, MayaToast } from '../components/MayaDailyUi';
import { useFloatingTabBarHeight } from '../navigation/FloatingTabBar';
import { nearestDropIndex } from '../lib/nearestDropIndex';
import { DraggableItem } from '../components/DraggableItem';
import { EmptyHome } from '../components/EmptyHome';
import ProgressSheet from '../components/ProgressSheet';
import { showActionSheet } from '../components/showActionSheet';
import { AREA_ICONS } from '../constants/areaIcons';
import { useAuth } from '../context/AuthContext';
import {
  getGoalSetupChoice,
  saveGoalSetupChoice,
  type GoalSetupChoice,
} from '../lib/goalSetupChoice';
import { useSettings } from '../context/SettingsContext';
import {
  createGoal,
  deleteEntry,
  deleteEntryById,
  getAllGoals,
  getEntries,
  insertEntry,
  reorderGoals,
  saveGoalProgress,
  setGoalStatus,
  updateGoal,
  type UpsertedEntry,
} from '../lib/goalTreeApi';
import {
  entriesOnOrBefore,
  oneTimeOnDate,
  startedOnOrBefore,
  type OneTimeOnDate,
} from '../lib/asOfDate';
import { helperPhrase } from '../constants/maya/daily';
import { mayaDailyLine } from '../lib/mayaDaily';
import { planMayaReaction } from '../lib/mayaReact';
import {
  dismissMayaDaily,
  getMayaDailyDismissed,
  getMayaHelper,
  markMayaNudgeShown,
} from '../lib/mayaHelper';
import { getDisplayName } from '../lib/profileApi';
import {
  watchBadgeCelebrationDismissed,
  watchBadgeCelebrations,
} from '../lib/badgeCelebration';
import { goalStartDate } from '../lib/metrics';
import {
  buildChildrenMap,
  isDaily,
  isLeaf,
  needsNextStep,
  completionDates,
  dayFill,
  dayProgress,
  daySessionMark,
  dayTotal,
  isDayComplete,
  isPeriodTargetMet,
  isRepeating,
  isTracked,
  latestDayEntry,
  periodTarget,
  periodTotal,
  rollupTotal,
  timesPerDay,
  weekTargetFor,
  yesNoLogAction,
} from '../lib/goalTree';
import type { WeekStart } from '../lib/settingsApi';
import { pastDueStatus } from '../lib/statusMessages';
import { STATUS_COLORS } from '../constants';
import { TIP_DO_LOG, TIP_DO_OPEN_GOAL, dismissTip, getDismissedTips } from '../lib/tips';
import { endOfWeek, startOfWeek, weekDays, weekdayLabels } from '../lib/week';
import { syncWeekWins } from '../lib/weekWins';
import {
  ensureNotificationPermission,
  markEveningPromptAsked,
  NOTIFICATION_DENIED_MESSAGE,
  rebuildReminders,
  shouldOfferEveningPrompt,
} from '../lib/reminders';
import type { TodayStackParamList } from '../navigation/GoalsStackNavigator';
import type { GoalEntry, Goal, GoalStatus } from '../types/goal';
import { parseLocalDate, toLocalDateString, todayLocal } from '../lib/localDate';
import {
  addDays,
  formatDate,
  formatShortDate,
  getWeekday,
  isFutureDate,
  isPastDate,
  WEEKDAY_SHORT_LABELS,
} from '../utils/date';
import { calculateStreak, STREAK_LOOKBACK_DAYS } from '../utils/streak';
import { colors, fonts, radius, space, tap, text } from '../theme';
import { isFinished } from '../lib/goalStatus';
import { achievedInWeekOf, isAchievedGoal, nodesForWeek } from '../lib/homeWeek';
import { CloseGoalSheet, isStuckReason } from './goal/StatusSheets';
import { closeGoal, progressAtClose } from '../lib/finishGoal';
import { periodsOnTarget } from './goal/goalSummary';
import { useAfterDismiss } from '../lib/useAfterDismiss';
import type { CloseReason } from '../types/goal';
import { PastGoalBadge } from './you/PastGoalBadge';
import {
  TargetDateBanner,
  TargetDateSheet,
  targetDateReached,
} from '../components/TargetDateNudge';
import { useDragAutoScroll } from '../lib/useDragAutoScroll';
import { trackGoalSave, waitForGoalSaves } from '../lib/pendingGoalSaves';

// Left circle on Home rows: drawn at 36 inside a 44pt tap target.
const RING_SIZE = 36;
const RING_CENTER = 18;
const RING_RADIUS = 15;
const RING_STROKE = 3.5;
const SEGMENT_GAP = 3;

/**
 * Home week range: "Nov 15 – Nov 21". The year shows only when the week crosses into another
 * year ("Dec 28, 2026 – Jan 3, 2027") or is in a year other than today's ("Nov 15 – Nov 21, 2025").
 */
function formatWeekRange(start: string, end: string, today: string): string {
  const startYear = start.slice(0, 4);
  const endYear = end.slice(0, 4);
  if (startYear !== endYear) {
    return `${formatDate(start)} – ${formatDate(end)}`;
  }
  if (startYear !== today.slice(0, 4)) {
    return `${formatShortDate(start)} – ${formatDate(end)}`;
  }
  return `${formatShortDate(start)} – ${formatShortDate(end)}`;
}

type RepeatingRow = {
  id: string;
  title: string;
  tracked: boolean;
  isComplete: boolean;
  isInteractive: boolean;
  met: boolean;
  streak: number;
  periodCount: number;
  periodWord: string;
  progressRatio: number;
};

type ControlAction = 'toggle' | 'status' | 'log' | 'progress';

type StepControl =
  | { type: 'empty'; action: ControlAction }
  | { type: 'complete'; action: ControlAction }
  | {
      type: 'segmented';
      total: number;
      filled: number;
      loggedOnDay: boolean;
      action: 'toggle';
    }
  | { type: 'continuous'; progress: number; action: 'log' }
  | { type: 'percent'; pct: number; action: 'progress' };

type DoEntry =
  | { kind: 'step'; step: Goal }
  | { kind: 'next'; goal: Goal }
  /** An Achieved top-level goal in the week it was achieved: header row and badge only. */
  | { kind: 'achieved'; goal: Goal };

type StepGroup = {
  id: string;
  label: string | null;
  category: string | null;
  rows: DoEntry[];
};

function formatAmount(value: number): string {
  if (Number.isInteger(value)) {
    return String(value);
  }
  return String(Math.round(value * 100) / 100);
}

function localEntry(goalId: string, date: string, value: number | null): GoalEntry {
  return {
    id: `local-${goalId}-${date}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    goalId,
    entryDate: date.slice(0, 10),
    value,
    createdAt: new Date().toISOString(),
  };
}

function withoutEntry(
  entries: GoalEntry[],
  goalId: string,
  date: string,
): GoalEntry[] {
  return entries.filter(
    (entry) => !(entry.goalId === goalId && entry.entryDate === date),
  );
}

function progressRatio(total: number, target: number | null): number {
  if (target == null || target <= 0) {
    return 0;
  }
  return Math.max(0, Math.min(1, total / target));
}

function topLevelAncestor(
  node: Goal,
  byId: Map<string, Goal>,
): Goal | null {
  let current: Goal | undefined = node;
  let top: Goal | null = null;
  const seen = new Set<string>();
  while (current && !seen.has(current.id)) {
    seen.add(current.id);
    top = current;
    current = current.parentId ? byId.get(current.parentId) : undefined;
  }
  return top;
}

/** Parent title only when the parent is not the top-level goal (depth 2+). */
function parentRowTitle(
  node: Goal,
  byId: Map<string, Goal>,
): string | undefined {
  if (node.parentId == null) {
    return undefined;
  }
  const parent = byId.get(node.parentId);
  if (!parent) {
    return undefined;
  }
  const top = topLevelAncestor(node, byId);
  if (!top || parent.id === top.id) {
    return undefined;
  }
  return parent.title;
}

/** Actionable steps, plus a next-step prompt where a finished parent sits in Plan order. */
function doEntriesInPlanOrder(
  nodes: Goal[],
  childrenMap: Map<string | null, Goal[]>,
  selectedDate: string,
  today: string,
  weekStartsOn: WeekStart,
): DoEntry[] {
  const steps = actionableInPlanOrder(
    nodes,
    childrenMap,
    selectedDate,
    today,
    weekStartsOn,
  );
  const included = new Set(steps.map((step) => step.id));
  const showNext = selectedDate === today;
  const entries: DoEntry[] = [];
  const seen = new Set<string>();

  const walk = (node: Goal) => {
    seen.add(node.id);
    if (isAchievedGoal(node)) {
      if (achievedInWeekOf(node, selectedDate, weekStartsOn)) {
        entries.push({ kind: 'achieved', goal: node });
      }
      return;
    }
    if (included.has(node.id)) {
      entries.push({ kind: 'step', step: node });
    }
    if (showNext && needsNextStep(node, nodes)) {
      entries.push({ kind: 'next', goal: node });
    }
    for (const child of childrenMap.get(node.id) ?? []) {
      walk(child);
    }
  };

  for (const root of childrenMap.get(null) ?? []) {
    walk(root);
  }

  for (const step of steps) {
    if (!seen.has(step.id)) {
      entries.push({ kind: 'step', step });
    }
  }
  return entries;
}

function groupDoEntries(entries: DoEntry[], byId: Map<string, Goal>): StepGroup[] {
  const groups: StepGroup[] = [];
  const indexById = new Map<string, number>();

  for (const entry of entries) {
    const node = entry.kind === 'step' ? entry.step : entry.goal;
    const top = topLevelAncestor(node, byId) ?? node;
    let index = indexById.get(top.id);
    if (index == null) {
      index = groups.length;
      indexById.set(top.id, index);
      groups.push({ id: top.id, label: null, category: null, rows: [] });
    }
    groups[index]?.rows.push(entry);
  }

  for (const group of groups) {
    const hasStructure = group.rows.some(
      (entry) => entry.kind === 'next' || (entry.kind === 'step' && entry.step.id !== group.id),
    );
    if (hasStructure) {
      const topGoal = byId.get(group.id);
      group.label = topGoal?.title ?? null;
      group.category = topGoal?.category ?? null;
    }
  }

  return groups;
}

function buildStepControl(
  step: Goal,
  row: RepeatingRow | undefined,
  nodes: Goal[],
  entries: GoalEntry[],
  oneTimeDone: boolean,
  asOf: string,
  weekStartsOn: WeekStart,
): StepControl {
  if (!row) {
    if (oneTimeDone) {
      return { type: 'complete', action: 'status' };
    }
    if (isTracked(step)) {
      const total = rollupTotal(step, nodes, entries) ?? 0;
      const progress = progressRatio(total, step.targetAmount);
      if (progress >= 1) {
        return { type: 'complete', action: 'log' };
      }
      return { type: 'continuous', progress, action: 'log' };
    }
    if (!isRepeating(step)) {
      const pct = step.progressPct ?? 0;
      if (pct >= 1) {
        return { type: 'percent', pct: Math.min(100, pct), action: 'progress' };
      }
      return { type: 'empty', action: 'progress' };
    }
    return { type: 'empty', action: 'status' };
  }

  const tracked = isTracked(step);
  const month = step.repeatPeriod === 'month';
  const periodAmount = periodTarget(step, asOf, weekStartsOn);
  const amountTarget = periodAmount != null && periodAmount > 7;
  if (tracked && isDaily(step) && periodAmount != null) {
    // Daily amount: the arc is today's total toward today's share of the weekly target.
    const progress = progressRatio(dayTotal(entries, step.id, asOf), periodAmount / 7);
    return { type: 'continuous', progress, action: 'log' };
  }
  if (tracked || month || amountTarget) {
    const progress = progressRatio(row.periodCount, periodAmount);
    return { type: 'continuous', progress, action: 'log' };
  }

  if (dayProgress(step, entries, asOf).needed > 1) {
    const progress = dayProgress(step, entries, asOf);
    return {
      type: 'segmented',
      total: progress.needed,
      filled: Math.min(progress.needed, progress.count),
      loggedOnDay: isDayComplete(step, entries, asOf),
      action: 'toggle',
    };
  }

  if (isDaily(step)) {
    // Daily, once a day: one yes/no circle, not a 7-slice ring. Tapping still toggles as before.
    return isDayComplete(step, entries, asOf)
      ? { type: 'complete', action: 'toggle' }
      : { type: 'empty', action: 'toggle' };
  }

  const target = periodAmount;
  if (target != null && target > 0 && target <= 7) {
    const total = Math.max(1, Math.round(target));
    const filled = Math.min(total, Math.max(0, Math.round(row.periodCount)));
    return {
      type: 'segmented',
      total,
      filled,
      loggedOnDay: row.isComplete,
      action: 'toggle',
    };
  }

  if (row.isComplete) {
    return { type: 'complete', action: 'toggle' };
  }
  return { type: 'empty', action: 'toggle' };
}

function isRowDone(row: RepeatingRow | undefined, oneTimeDone: boolean): boolean {
  if (!row) {
    return oneTimeDone;
  }
  return row.isComplete;
}

function periodPhrase(step: Goal): string {
  if (step.repeatPeriod === 'month') {
    return 'this month';
  }
  return 'this week';
}

function detailSubtitle(
  step: Goal,
  row: RepeatingRow | undefined,
  entries: GoalEntry[],
  nodes: Goal[],
  done: boolean,
  asOf: string,
  weekStartsOn: WeekStart,
): { text: string; overdue: boolean } | null {
  const dayWord = asOf === todayLocal() ? 'today' : `on ${formatShortDate(asOf)}`;

  if (isTracked(step)) {
    const unit = step.unit ?? '';
    const amountTarget = periodTarget(step, asOf, weekStartsOn);
    if (row && isDaily(step) && amountTarget != null) {
      // "5 of 10 pages today"
      const today = dayTotal(entries, step.id, asOf);
      return {
        text: `${formatAmount(today)} of ${formatAmount(amountTarget / 7)} ${unit} ${dayWord}`,
        overdue: false,
      };
    }
    const total = row
      ? row.periodCount
      : (rollupTotal(step, nodes, entries) ?? 0);
    const target = amountTarget != null ? formatAmount(amountTarget) : '—';
    // "12 of 50 km this week", or "32 of 50 km" for an Adds up goal.
    const amount = `${formatAmount(total)} of ${target} ${unit}`.trim();
    return {
      text: row ? `${amount} ${periodPhrase(step)}` : amount,
      overdue: false,
    };
  }

  if (row && dayProgress(step, entries, asOf).needed > 1) {
    const progress = dayProgress(step, entries, asOf);
    return { text: `${progress.count} of ${progress.needed} ${dayWord}`, overdue: false };
  }

  if (row && isDaily(step)) {
    // Daily yes/no goals show their streak, as on the Home board: "6 day streak".
    return row.streak > 0 ? { text: `${row.streak} day streak`, overdue: false } : null;
  }

  if (row) {
    const target = periodTarget(step, asOf, weekStartsOn);
    const count = formatAmount(row.periodCount);
    const text =
      target != null
        ? `${count} of ${formatAmount(target)} ${row.periodWord}`
        : `${count} ${row.periodWord}`;
    return { text, overdue: false };
  }

  if (step.targetEndDate) {
    const overdue = !done && isPastDate(step.targetEndDate, asOf);
    if (overdue) {
      return {
        text: pastDueStatus().message,
        overdue: true,
      };
    }
    return { text: `Due ${formatShortDate(step.targetEndDate)}`, overdue: false };
  }

  return null;
}

/** Repeating steps stay on Today until they are marked done. */
function listedAsRepeating(node: Goal): boolean {
  return (
    (isRepeating(node) || node.repeatPeriod != null) && !isFinished(node)
  );
}

/**
 * One-time steps done this week stay on every day of that week.
 * A later week uses today's visibility, so a finished step drops off.
 */
function oneTimeForDo(
  node: Goal,
  selectedDate: string,
  today: string,
  weekStartsOn: WeekStart,
): OneTimeOnDate {
  const completed = node.actualEndDate?.slice(0, 10) || null;
  if (
    node.status === 'achieved' &&
    completed != null &&
    !isRepeating(node) &&
    node.repeatPeriod == null &&
    startedOnOrBefore(node, selectedDate)
  ) {
    const completedWeek = startOfWeek(completed, weekStartsOn);
    const selectedWeek = startOfWeek(selectedDate, weekStartsOn);
    if (selectedWeek === completedWeek) {
      return 'done';
    }
    if (selectedWeek > completedWeek) {
      return oneTimeOnDate(node, today);
    }
  }
  return oneTimeOnDate(node, selectedDate);
}

/** Last day of the selected week that still counts. Never past today. */
function weekProgressThrough(
  selectedDate: string,
  today: string,
  weekStartsOn: WeekStart,
): string {
  const weekEnd = endOfWeek(selectedDate, weekStartsOn);
  return weekEnd < today ? weekEnd : today;
}

/** True when a descendant is already the row for this branch on D. */
function workLivesOnDescendant(
  node: Goal,
  selectedDate: string,
  today: string,
  weekStartsOn: WeekStart,
  childrenMap: Map<string | null, Goal[]>,
): boolean {
  const stack = [...(childrenMap.get(node.id) ?? [])];
  const seen = new Set<string>();

  while (stack.length > 0) {
    const child = stack.pop();
    if (!child || seen.has(child.id)) {
      continue;
    }
    seen.add(child.id);
    if (listedAsRepeating(child) && startedOnOrBefore(child, selectedDate)) {
      return true;
    }
    if (oneTimeForDo(child, selectedDate, today, weekStartsOn) !== 'hidden') {
      return true;
    }
    for (const grandchild of childrenMap.get(child.id) ?? []) {
      stack.push(grandchild);
    }
  }

  return false;
}

function showsInProgress(
  node: Goal,
  selectedDate: string,
  today: string,
  weekStartsOn: WeekStart,
  childrenMap: Map<string | null, Goal[]>,
): boolean {
  const appearance = oneTimeForDo(node, selectedDate, today, weekStartsOn);
  if (appearance === 'hidden') {
    return false;
  }
  if (workLivesOnDescendant(node, selectedDate, today, weekStartsOn, childrenMap)) {
    return false;
  }
  return isLeaf(node, childrenMap) || appearance === 'open';
}

/**
 * Steps that already qualify for Today, in the same order as the Plan list:
 * top-level goals by sort order, then each goal's steps depth-first.
 */
function actionableInPlanOrder(
  nodes: Goal[],
  childrenMap: Map<string | null, Goal[]>,
  selectedDate: string,
  today: string,
  weekStartsOn: WeekStart,
): Goal[] {
  const included = new Set(
    nodes
      .filter(
        (node) =>
          !isAchievedGoal(node) &&
          ((listedAsRepeating(node) && startedOnOrBefore(node, selectedDate)) ||
            showsInProgress(node, selectedDate, today, weekStartsOn, childrenMap)),
      )
      .map((node) => node.id),
  );
  const ordered: Goal[] = [];
  const seen = new Set<string>();

  const walk = (node: Goal) => {
    seen.add(node.id);
    if (included.has(node.id)) {
      ordered.push(node);
    }
    for (const child of childrenMap.get(node.id) ?? []) {
      walk(child);
    }
  };

  for (const root of childrenMap.get(null) ?? []) {
    walk(root);
  }

  const leftovers = nodes
    .filter((node) => included.has(node.id) && !seen.has(node.id))
    .sort(
      (a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title),
    );
  return [...ordered, ...leftovers];
}

/** Weeks rendered on each side of the initially focused week. */
const INITIAL_SIDE_WEEKS = 12;
/** Extend the window when the user is this many pages from an edge. */
const EXTEND_THRESHOLD = 4;
/** How many weeks to append/prepend when extending. */
const EXTEND_BATCH = 12;
/** Max weeks kept in the window (trim the far side). */
const MAX_WINDOW_WEEKS = 40;

function buildWeekWindow(centerWeekStart: string, sideWeeks: number): string[] {
  const weeks: string[] = [];
  for (let offset = -sideWeeks; offset <= sideWeeks; offset += 1) {
    weeks.push(addDays(centerWeekStart, offset * 7));
  }
  return weeks;
}

function prependWeeks(weekStarts: string[], count: number): string[] {
  const first = weekStarts[0];
  if (!first) {
    return weekStarts;
  }

  const prepended: string[] = [];
  for (let i = count; i >= 1; i -= 1) {
    prepended.push(addDays(first, -i * 7));
  }
  return [...prepended, ...weekStarts];
}

function appendWeeks(weekStarts: string[], count: number): string[] {
  const last = weekStarts[weekStarts.length - 1];
  if (!last) {
    return weekStarts;
  }

  const appended: string[] = [];
  for (let i = 1; i <= count; i += 1) {
    appended.push(addDays(last, i * 7));
  }
  return [...weekStarts, ...appended];
}

function boundedWeekWindow(
  focusWeekStart: string,
  minWeekStart: string,
  maxWeekStart: string,
  sideWeeks: number,
): { weeks: string[]; index: number } {
  const focus =
    focusWeekStart < minWeekStart
      ? minWeekStart
      : focusWeekStart > maxWeekStart
        ? maxWeekStart
        : focusWeekStart;
  const weeks = buildWeekWindow(focus, sideWeeks).filter(
    (week) => week >= minWeekStart && week <= maxWeekStart,
  );
  const safeWeeks = weeks.length > 0 ? weeks : [focus];
  return { weeks: safeWeeks, index: Math.max(0, safeWeeks.indexOf(focus)) };
}

function trimWeekWindow(
  weekStarts: string[],
  focusedIndex: number,
): { weeks: string[]; index: number } {
  if (weekStarts.length <= MAX_WINDOW_WEEKS) {
    return { weeks: weekStarts, index: focusedIndex };
  }

  const keepRadius = Math.floor(MAX_WINDOW_WEEKS / 2);
  let start = Math.max(0, focusedIndex - keepRadius);
  let end = start + MAX_WINDOW_WEEKS;
  if (end > weekStarts.length) {
    end = weekStarts.length;
    start = Math.max(0, end - MAX_WINDOW_WEEKS);
  }

  return {
    weeks: weekStarts.slice(start, end),
    index: focusedIndex - start,
  };
}

function ContinuousRing({ progress }: { progress: number }) {
  const circumference = 2 * Math.PI * RING_RADIUS;
  const clamped = Math.max(0, Math.min(1, progress));

  return (
    <Svg width={RING_SIZE} height={RING_SIZE} viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}>
      <Circle
        cx={RING_CENTER}
        cy={RING_CENTER}
        r={RING_RADIUS}
        stroke={colors.fill}
        strokeWidth={RING_STROKE}
        fill="none"
      />
      {clamped > 0 ? (
        <Circle
          cx={RING_CENTER}
          cy={RING_CENTER}
          r={RING_RADIUS}
          stroke={colors.green}
          strokeWidth={RING_STROKE}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={`${circumference * clamped} ${circumference}`}
          rotation={-90}
          origin={`${RING_CENTER}, ${RING_CENTER}`}
        />
      ) : null}
    </Svg>
  );
}

function segmentArcPath(index: number, count: number): string {
  const gap = SEGMENT_GAP / RING_RADIUS;
  const sweep = (2 * Math.PI - count * gap) / count;
  const start = -Math.PI / 2 + index * (sweep + gap);
  const end = start + sweep;
  const x1 = RING_CENTER + RING_RADIUS * Math.cos(start);
  const y1 = RING_CENTER + RING_RADIUS * Math.sin(start);
  const x2 = RING_CENTER + RING_RADIUS * Math.cos(end);
  const y2 = RING_CENTER + RING_RADIUS * Math.sin(end);
  const large = sweep > Math.PI ? 1 : 0;
  return `M ${x1} ${y1} A ${RING_RADIUS} ${RING_RADIUS} 0 ${large} 1 ${x2} ${y2}`;
}

function SegmentedRing({ total, filled }: { total: number; filled: number }) {
  const count = Math.max(1, Math.round(total));
  const done = Math.max(0, Math.min(count, Math.round(filled)));
  return (
    <Svg width={RING_SIZE} height={RING_SIZE} viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}>
      {Array.from({ length: count }, (_, index) => (
        <Path
          key={index}
          d={segmentArcPath(index, count)}
          stroke={index < done ? colors.green : colors.fill}
          strokeWidth={RING_STROKE}
          fill="none"
        />
      ))}
    </Svg>
  );
}

function StepControlGraphic({ control }: { control: StepControl }) {
  if (control.type === 'complete') {
    return (
      <View style={styles.graphic}>
        <Svg width={RING_SIZE} height={RING_SIZE} viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}>
          <Circle
            cx={RING_CENTER}
            cy={RING_CENTER}
            r={RING_RADIUS + RING_STROKE / 2}
            fill={colors.green}
          />
        </Svg>
        <View style={styles.graphicOverlay} pointerEvents="none">
          <Ionicons name="checkmark" size={20} color={colors.card} />
        </View>
      </View>
    );
  }

  if (control.type === 'percent') {
    return (
      <View style={styles.graphic}>
        <ContinuousRing progress={control.pct / 100} />
        <View style={styles.graphicOverlay} pointerEvents="none">
          <Text style={styles.percentLabel}>{`${Math.round(control.pct)}%`}</Text>
        </View>
      </View>
    );
  }

  if (control.type === 'empty') {
    return (
      <Svg width={RING_SIZE} height={RING_SIZE} viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}>
        <Circle
          cx={RING_CENTER}
          cy={RING_CENTER}
          r={RING_RADIUS}
          stroke={colors.line}
          strokeWidth={RING_STROKE}
          fill="none"
        />
      </Svg>
    );
  }

  if (control.type === 'segmented') {
    return (
      <View style={styles.graphic}>
        <SegmentedRing total={control.total} filled={control.filled} />
        {control.loggedOnDay ? (
          <View style={styles.graphicOverlay} pointerEvents="none">
            <Ionicons name="checkmark" size={14} color={colors.green} />
          </View>
        ) : null}
      </View>
    );
  }

  return (
    <View style={styles.graphic}>
      <ContinuousRing progress={control.progress} />
      <View style={styles.graphicOverlay} pointerEvents="none">
        <Ionicons name="add" size={18} color={colors.blue} />
      </View>
    </View>
  );
}

/** The muted line under a goal's title. Streaks arrive here as "6 day streak" on daily goals. */
function DetailLine({
  parentTitle,
  detail,
  overdue,
  chip,
}: {
  parentTitle?: string;
  detail?: string;
  overdue: boolean;
  /** Slice 13b: the kudos chip, on the detail line. */
  chip?: ReactNode;
}) {
  return (
    <>
      {parentTitle ? (
        <Text style={styles.subtitle} numberOfLines={1}>
          {parentTitle}
        </Text>
      ) : null}
      {detail && !chip ? (
        <Text style={[styles.subtitle, overdue && styles.subtitleOverdue]}>{detail}</Text>
      ) : null}
      {chip ? (
        <View style={styles.detailChipLine}>
          {detail ? (
            <Text style={[styles.subtitle, styles.detailChipText, overdue && styles.subtitleOverdue]}>
              {detail}
            </Text>
          ) : null}
          {chip}
        </View>
      ) : null}
    </>
  );
}

function WeekPage({
  days,
  today,
  selectedDate,
  onSelectDate,
  width,
}: {
  days: { dateString: string; label: string; dayNumber: number }[];
  today: string;
  selectedDate: string;
  onSelectDate: (dateString: string) => void;
  width: number;
}) {
  return (
    <View style={[styles.weekStrip, { width }]}>
      {days.map((day) => {
        const isToday = day.dateString === today;
        const isSelected = day.dateString === selectedDate;

        return (
          <Pressable
            key={day.dateString}
            onPress={() => onSelectDate(day.dateString)}
            style={({ pressed }) => [
              styles.weekDayCell,
              isSelected && styles.weekDayCellSelected,
              pressed && styles.pressed,
            ]}
            accessibilityRole="button"
            accessibilityState={{ selected: isSelected }}
            accessibilityLabel={`${day.label} ${day.dayNumber}${isToday ? ', today' : ''}`}
          >
            <Text
              style={[
                styles.weekDayAbbrev,
                isToday && styles.weekDayTextToday,
                isSelected && styles.weekDayTextSelected,
              ]}
            >
              {day.label}
            </Text>
            <Text
              style={[
                styles.weekDayNumber,
                isToday && styles.weekDayTextToday,
                isSelected && styles.weekDayTextSelected,
              ]}
            >
              {day.dayNumber}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function InfiniteWeekPager({
  today,
  selectedDate,
  onSelectDate,
  onVisibleWeekChange,
  listRef,
  weekStarts,
  setWeekStarts,
  pageIndex,
  setPageIndex,
  minWeekStart,
  maxWeekStart,
  pinnedSelectionRef,
  weekStartsOn,
}: {
  today: string;
  selectedDate: string;
  onSelectDate: (dateString: string) => void;
  onVisibleWeekChange: (weekStart: string) => void;
  listRef: React.RefObject<FlatList<string> | null>;
  weekStarts: string[];
  setWeekStarts: React.Dispatch<React.SetStateAction<string[]>>;
  pageIndex: number;
  setPageIndex: React.Dispatch<React.SetStateAction<number>>;
  minWeekStart: string;
  maxWeekStart: string;
  pinnedSelectionRef: { current: string | null };
  weekStartsOn: WeekStart;
}) {
  const [pageWidth, setPageWidth] = useState(0);
  const isAdjustingRef = useRef(false);
  const pageIndexRef = useRef(pageIndex);
  const selectedDateRef = useRef(selectedDate);
  const weekStartsRef = useRef(weekStarts);
  const minWeekRef = useRef(minWeekStart);
  const maxWeekRef = useRef(maxWeekStart);
  pageIndexRef.current = pageIndex;
  selectedDateRef.current = selectedDate;
  weekStartsRef.current = weekStarts;
  minWeekRef.current = minWeekStart;
  maxWeekRef.current = maxWeekStart;

  const scrollToIndexSafe = useCallback(
    (index: number, animated: boolean) => {
      requestAnimationFrame(() => {
        listRef.current?.scrollToIndex({ index, animated });
        requestAnimationFrame(() => {
          isAdjustingRef.current = false;
        });
      });
    },
    [listRef],
  );

  const ensureWindowCapacity = useCallback(
    (index: number) => {
      const current = weekStartsRef.current;
      let next = current;
      let nextIndex = index;
      let needsScrollAdjust = false;

      if (index < EXTEND_THRESHOLD && current[0] > minWeekRef.current) {
        const extended = prependWeeks(next, EXTEND_BATCH).filter(
          (week) => week >= minWeekRef.current,
        );
        const added = extended.length - next.length;
        next = extended;
        nextIndex = index + added;
        needsScrollAdjust = added > 0;
      } else if (
        index > current.length - 1 - EXTEND_THRESHOLD &&
        current[current.length - 1] < maxWeekRef.current
      ) {
        next = appendWeeks(next, EXTEND_BATCH).filter(
          (week) => week <= maxWeekRef.current,
        );
      }

      const trimmed = trimWeekWindow(next, nextIndex);
      if (trimmed.index !== nextIndex) {
        needsScrollAdjust = true;
      }

      const weeksChanged =
        trimmed.weeks.length !== current.length ||
        trimmed.weeks[0] !== current[0] ||
        trimmed.weeks[trimmed.weeks.length - 1] !==
          current[current.length - 1];

      if (!weeksChanged && trimmed.index === index) {
        return;
      }

      if (needsScrollAdjust) {
        isAdjustingRef.current = true;
      }

      weekStartsRef.current = trimmed.weeks;
      pageIndexRef.current = trimmed.index;
      setWeekStarts(trimmed.weeks);
      setPageIndex(trimmed.index);

      if (needsScrollAdjust) {
        scrollToIndexSafe(trimmed.index, false);
      }
    },
    [scrollToIndexSafe, setPageIndex, setWeekStarts],
  );

  const handleWeekSettled = useCallback(
    (index: number) => {
      if (isAdjustingRef.current) {
        return;
      }

      const weekStart = weekStartsRef.current[index];
      if (!weekStart) {
        return;
      }

      const currentSelected = selectedDateRef.current;
      const selectedOffset = Math.max(
        0,
        Math.min(
          6,
          weekDays(currentSelected, weekStartsOn).indexOf(currentSelected),
        ),
      );

      pageIndexRef.current = index;
      setPageIndex(index);
      onVisibleWeekChange(weekStart);
      const pinned = pinnedSelectionRef.current;
      if (pinned && startOfWeek(pinned, weekStartsOn) === weekStart) {
        pinnedSelectionRef.current = null;
        onSelectDate(pinned);
      } else {
        pinnedSelectionRef.current = null;
        onSelectDate(addDays(weekStart, selectedOffset));
      }
      ensureWindowCapacity(index);
    },
    [
      ensureWindowCapacity,
      onSelectDate,
      onVisibleWeekChange,
      pinnedSelectionRef,
      setPageIndex,
      weekStartsOn,
    ],
  );

  const onMomentumScrollEnd = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      if (!pageWidth || isAdjustingRef.current) {
        return;
      }

      const index = Math.round(event.nativeEvent.contentOffset.x / pageWidth);
      const clamped = Math.max(
        0,
        Math.min(weekStartsRef.current.length - 1, index),
      );

      if (clamped === pageIndexRef.current) {
        ensureWindowCapacity(clamped);
        return;
      }

      handleWeekSettled(clamped);
    },
    [ensureWindowCapacity, handleWeekSettled, pageWidth],
  );

  const renderItem = useCallback(
    ({ item: weekStart }: ListRenderItemInfo<string>) => (
      <WeekPage
        days={weekDays(weekStart, weekStartsOn).map((dateString, index) => ({
          dateString,
          label: weekdayLabels(weekStartsOn)[index] ?? '',
          dayNumber: parseLocalDate(dateString).getDate(),
        }))}
        today={today}
        selectedDate={selectedDate}
        onSelectDate={onSelectDate}
        width={pageWidth}
      />
    ),
    [onSelectDate, pageWidth, selectedDate, today],
  );

  const getItemLayout = useCallback(
    (_: ArrayLike<string> | null | undefined, index: number) => ({
      length: pageWidth,
      offset: pageWidth * index,
      index,
    }),
    [pageWidth],
  );

  return (
    <View
      style={styles.weekPager}
      onLayout={(event) => {
        const width = event.nativeEvent.layout.width;
        if (width > 0 && width !== pageWidth) {
          setPageWidth(width);
        }
      }}
    >
      {pageWidth > 0 ? (
        <FlatList
          ref={listRef}
          data={weekStarts}
          keyExtractor={(item) => item}
          horizontal
          pagingEnabled
          nestedScrollEnabled
          showsHorizontalScrollIndicator={false}
          initialScrollIndex={pageIndex}
          getItemLayout={getItemLayout}
          renderItem={renderItem}
          onMomentumScrollEnd={onMomentumScrollEnd}
          onScrollToIndexFailed={({ index }) => {
            listRef.current?.scrollToOffset({
              offset: index * pageWidth,
              animated: false,
            });
          }}
          windowSize={5}
          maxToRenderPerBatch={3}
          initialNumToRender={3}
          removeClippedSubviews
        />
      ) : null}
    </View>
  );
}

function controlLabel(
  step: Goal,
  control: StepControl,
  loggedOnDay: boolean,
): string {
  if (timesPerDay(step) > 1 && control.action === 'toggle') {
    return loggedOnDay ? 'Done today. Tap to undo' : 'Log a dose';
  }
  if (control.action === 'toggle' && !isDaily(step) && loggedOnDay) {
    return 'Logged. Tap for options';
  }
  if (control.action === 'log') {
    return 'Log an amount';
  }
  if (control.action === 'progress') {
    return 'Set progress';
  }
  if (control.action === 'status') {
    return `Status ${step.status}. Tap to change.`;
  }
  return loggedOnDay || control.type === 'complete'
    ? 'Mark habit incomplete'
    : 'Mark habit complete';
}

function dateKey(date: Date): string {
  return toLocalDateString(date);
}

/**
 * The week as 7 dots, in two rows (4 above 3). Display only.
 * green = done, half green = part of today logged, gray = past day missed, hollow = day ahead,
 * faded = a day that does not count. A weekly goal's planned days get a green outline instead
 * of the gray one; the selected day gets a dark ring.
 */
function WeekDots({
  goal,
  entries,
  selectedDate,
  today,
  weekStartsOn,
}: {
  goal: Goal;
  entries: GoalEntry[];
  selectedDate: string;
  today: string;
  weekStartsOn: WeekStart;
}) {
  const days = weekDays(selectedDate, weekStartsOn);
  const labels = weekdayLabels(weekStartsOn);
  const start = goalStartDate(goal);
  const startWeek = startOfWeek(start, weekStartsOn);
  const through = weekProgressThrough(selectedDate, today, weekStartsOn);
  const available = new Set(
    weekTargetFor(goal, selectedDate, weekStartsOn).availableDays.map(dateKey),
  );
  // Planned days are outlined on weekly goals only; daily goals plan every day.
  const planned =
    !isDaily(goal) && goal.plannedDays != null && goal.plannedDays.length > 0
      ? new Set(goal.plannedDays)
      : null;
  const doneNames = days
    .filter((day) => day <= through && day >= start && dayFill(goal, entries, day) === 'complete')
    .map((day) => labels[days.indexOf(day)] ?? '');
  const label =
    doneNames.length > 0 ? `Done ${doneNames.join(', ')}` : 'No days done';

  const renderDot = (day: string) => {
    if (startOfWeek(day, weekStartsOn) < startWeek) {
      return <View key={day} style={styles.weekDotSlot} />;
    }
    if (!available.has(day)) {
      return (
        <View key={day} style={styles.weekDotSlot}>
          <View style={[styles.weekDot, styles.weekDotDisabled]} />
        </View>
      );
    }
    const selected = day === selectedDate;
    const after = day > through;
    const fill = after ? 'none' : dayFill(goal, entries, day);
    const isPlanned = planned?.has(parseLocalDate(day).getDay()) ?? false;
    const sessions = after ? null : daySessionMark(goal, entries, day);
    return (
      <View key={day} style={styles.weekDotSlot}>
        {selected ? <View style={styles.weekDotRing} /> : null}
        {fill === 'complete' ? (
          <View style={[styles.weekDot, styles.weekDotDone]} />
        ) : fill === 'partial' ? (
          <View style={[styles.weekDot, styles.weekDotPartial, isPlanned && styles.weekDotPlanned]}>
            <View style={styles.weekDotPartialFill} />
          </View>
        ) : (
          <View
            style={[
              styles.weekDot,
              after ? styles.weekDotHollow : styles.weekDotMissed,
              isPlanned && styles.weekDotPlanned,
            ]}
          />
        )}
        {sessions != null ? (
          <Text style={styles.weekDotSessions}>{`×${sessions}`}</Text>
        ) : null}
      </View>
    );
  };

  return (
    <View accessible accessibilityLabel={label} pointerEvents="none" style={styles.weekDots}>
      <View style={styles.weekDotsRow}>{days.slice(0, 4).map(renderDot)}</View>
      <View style={styles.weekDotsRow}>{days.slice(4).map(renderDot)}</View>
    </View>
  );
}

function DoRow({
  title,
  groupName,
  parentTitle,
  detail,
  overdue,
  done,
  fresh = false,
  control,
  controlDisabled,
  controlLabelText,
  loggedOnDay,
  trailing,
  kudosChip,
  onOpen,
  onControl,
}: {
  title: string;
  groupName?: string | null;
  parentTitle?: string;
  detail?: string;
  overdue: boolean;
  done: boolean;
  fresh?: boolean;
  control: StepControl;
  controlDisabled: boolean;
  controlLabelText: string;
  loggedOnDay: boolean;
  trailing?: ReactNode;
  kudosChip?: ReactNode;
  onOpen: () => void;
  onControl: () => void;
}) {
  return (
    <Pressable
      onPress={onOpen}
      style={({ pressed }) => [
        styles.doRow,
        fresh && styles.doRowFresh,
        pressed && styles.pressed,
      ]}
    >
      <Pressable
        onPress={onControl}
        disabled={controlDisabled}
        hitSlop={4}
        style={({ pressed }) => [
          styles.controlHit,
          controlDisabled && styles.controlDisabled,
          pressed && !controlDisabled && styles.pressed,
        ]}
        accessibilityRole={control.action === 'toggle' ? 'checkbox' : 'button'}
        accessibilityState={{
          disabled: controlDisabled,
          checked:
            control.action === 'toggle'
              ? loggedOnDay || control.type === 'complete'
              : undefined,
        }}
        accessibilityLabel={controlLabelText}
      >
        <StepControlGraphic control={control} />
      </Pressable>
      <View style={styles.checklistContent}>
        <View style={styles.titleLine}>
          {groupName ? (
            <Ionicons
              name="people-outline"
              size={15}
              color={colors.blue}
              accessibilityLabel={`Group goal: ${groupName}`}
            />
          ) : null}
          <Text style={[styles.checklistTitle, done && styles.checklistTitleDone]}>
            {title}
          </Text>
          {fresh ? (
            <View style={styles.newPill}>
              <Text style={styles.newPillText}>New</Text>
            </View>
          ) : null}
        </View>
        <DetailLine
          parentTitle={parentTitle}
          detail={detail}
          overdue={overdue}
          chip={kudosChip}
        />
      </View>
      {trailing}
    </Pressable>
  );
}

const DO_TIPS = [
  {
    id: TIP_DO_LOG,
    text: 'Tap the circle to log progress or mark a step done.',
  },
  {
    id: TIP_DO_OPEN_GOAL,
    text: "Tap a goal's name to see its progress, streaks, and details.",
  },
] as const;


function getChecklistHeading(selectedDate: string, today: string): string {
  if (selectedDate === today) {
    return 'Today';
  }

  return formatDate(selectedDate);
}

export default function TodayScreen() {
  const navigation =
    useNavigation<NativeStackNavigationProp<TodayStackParamList>>();
  const route = useRoute<RouteProp<TodayStackParamList, 'TodayMain'>>();
  const focusToday = route.params?.focusToday;
  const freshGoalId = route.params?.freshGoalId;
  const { user } = useAuth();
  const { settings } = useSettings();
  const tabBarHeight = useFloatingTabBarHeight();
  const weekStartsOn = settings.weekStart;
  const today = todayLocal();
  const todayWeekStart = startOfWeek(today, weekStartsOn);

  const [selectedDate, setSelectedDate] = useState(today);
  const [visibleWeekStart, setVisibleWeekStart] = useState(todayWeekStart);
  const [goalsLoaded, setGoalsLoaded] = useState(false);
  const [weekStarts, setWeekStarts] = useState(() =>
    boundedWeekWindow(
      todayWeekStart,
      addDays(todayWeekStart, -INITIAL_SIDE_WEEKS * 7),
      todayWeekStart,
      INITIAL_SIDE_WEEKS,
    ).weeks,
  );
  const [pageIndex, setPageIndex] = useState(INITIAL_SIDE_WEEKS);
  const pinnedSelectionRef = useRef<string | null>(null);
  const selectedDateRef = useRef(selectedDate);
  selectedDateRef.current = selectedDate;
  const listRef = useRef<FlatList<string> | null>(null);
  const insets = useSafeAreaInsets();
  const scrollHostRef = useRef<ViewInstance>(null);
  const scrollOffset = useRef(0);
  const getScrollOffset = useCallback(() => scrollOffset.current, []);
  const rowRefs = useRef(new Map<string, ViewInstance>());
  const scrolledFresh = useRef<string | null>(null);
  const handledFresh = useRef<string | null>(null);
  const highlightRef = useRef<string | null>(null);

  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [cardGoalId, setCardGoalId] = useState<string | null>(null);
  const [cardMode, setCardMode] = useState<'prompt' | 'simple' | null>(null);
  // Dragging a goal card near the top, or near the floating bar, scrolls the list.
  const { scrollRef, autoScroll, onContentHeight } = useDragAutoScroll({
    hostRef: scrollHostRef,
    getOffset: getScrollOffset,
    bottomInset: tabBarHeight,
  });
  const cardGoalRef = useRef<string | null>(null);
  highlightRef.current = highlightId;
  cardGoalRef.current = cardGoalId;

  /** Every goal as saved. Home draws `nodes`, the view of them for the selected week. */
  const [baseNodes, setNodes] = useState<Goal[]>([]);
  const nodes = useMemo(
    () => nodesForWeek(baseNodes, selectedDate, weekStartsOn),
    [baseNodes, selectedDate, weekStartsOn],
  );
  const groupLabels = useGroupGoalLabels(nodes.map((node) => node.groupGoalId));
  const [entries, setEntries] = useState<GoalEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [logStepId, setLogStepId] = useState<string | null>(null);
  const [progressStepId, setProgressStepId] = useState<string | null>(null);
  const [nextTitleGoalId, setNextTitleGoalId] = useState<string | null>(null);
  const [nextTitle, setNextTitle] = useState('');
  const [addingNext, setAddingNext] = useState(false);
  const [donePromptGoalId, setDonePromptGoalId] = useState<string | null>(null);
  /**
   * The circle on a top-level one-time goal with no steps opens the progress sheet; its
   * "Mark as closed" opens the close-reason sheet (once the progress sheet has gone).
   */
  const [closeGoalId, setCloseGoalId] = useState<string | null>(null);
  const [closingGoal, setClosingGoal] = useState(false);
  const afterProgressSheet = useAfterDismiss();
  /** Sheet 55 and its "Not yet" date wheel, for the goal on the target-date banner. */
  const [targetSheetId, setTargetSheetId] = useState<string | null>(null);
  const [targetWheelId, setTargetWheelId] = useState<string | null>(null);
  const [logAmount, setLogAmount] = useState('');
  const [logError, setLogError] = useState<string | null>(null);
  const [dismissedTips, setDismissedTips] = useState<ReadonlySet<string> | null>(null);
  const [mayaDismissedOn, setMayaDismissedOn] = useState<string | null>(null);
  const [mayaName, setMayaName] = useState('');
  const [mayaToast, setMayaToast] = useState<string | null>(null);
  const [mayaNudge, setMayaNudge] = useState<{ goalId: string; text: string } | null>(null);
  const [choiceOpen, setChoiceOpen] = useState(false);
  const [setupChoice, setSetupChoice] = useState<GoalSetupChoice | null>(null);
  const tipsLoadGen = useRef(0);
  const lotsToastIndex = useRef(0);
  const mayaPromptGen = useRef(0);
  const badgeOpen = useRef(false);
  const badgeEvents = useRef(0);
  const badgeWaiters = useRef<Array<() => void>>([]);
  const mayaLineRef = useRef<{ habitId: string } | null>(null);
  const dismissedDuringLoad = useRef(new Set<string>());
  const pendingTogglesRef = useRef<Set<string>>(new Set());
  const visibleWeekStartRef = useRef(visibleWeekStart);
  const nodesRef = useRef(baseNodes);
  const entriesRef = useRef(entries);
  const requestedWeekRef = useRef(visibleWeekStart);
  visibleWeekStartRef.current = visibleWeekStart;
  nodesRef.current = baseNodes;
  entriesRef.current = entries;

  const loadEntryLogs = useCallback(
    async (nodeList: Goal[], weekStart: string) => {
      const ids = nodeList
        .filter((node) => isRepeating(node) || isTracked(node))
        .map((node) => node.id);
      if (ids.length === 0) {
        return [];
      }
      const weekEnd = endOfWeek(weekStart, weekStartsOn);
      const today = todayLocal();
      const through = weekEnd < today ? today : weekEnd;
      const monthStart = `${weekStart.slice(0, 7)}-01`;
      const lookbackStart = addDays(weekStart, -STREAK_LOOKBACK_DAYS);
      return getEntries(
        ids,
        lookbackStart < monthStart ? lookbackStart : monthStart,
        through,
      );
    },
    [weekStartsOn],
  );

  /** Counts card reorders, so a load that started before one doesn't bring back the old order. */
  const orderVersion = useRef(0);
  const loadTodayData = useCallback(
    async (weekStart: string) => {
      setLoadError(null);
      try {
        // Back from a goal: its Details save lands first, so the new name shows at once.
        await waitForGoalSaves();
        const version = orderVersion.current;
        let nextNodes = await getAllGoals();
        if (orderVersion.current !== version) {
          await waitForGoalSaves();
          nextNodes = await getAllGoals();
        }
        setNodes(nextNodes);
        setGoalsLoaded(true);
        requestedWeekRef.current = weekStart;
        const nextEntries = await loadEntryLogs(nextNodes, weekStart);
        if (requestedWeekRef.current === weekStart) {
          setEntries(nextEntries);
        }
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Failed to load today.';
        setLoadError(message);
      } finally {
        setLoading(false);
      }
    },
    [loadEntryLogs],
  );

  useFocusEffect(
    useCallback(() => {
      void loadTodayData(visibleWeekStartRef.current);
    }, [loadTodayData]),
  );

  // Slice 13a: this week's wins for partners' kudos (again once the week start setting loads).
  const winsWeekStart = settings.weekStart;
  useFocusEffect(
    useCallback(() => {
      if (user?.id) {
        void syncWeekWins();
      }
    }, [user?.id, winsWeekStart]),
  );

  // Slice 13b: kudos received, as a chip on the goal or step in the week they arrived.
  const [homeKudos, setHomeKudos] = useState<ReceivedKudos[]>([]);
  const [kudosWeekSheet, setKudosWeekSheet] = useState<{
    line: string;
    items: ReceivedKudos[];
    /** Kudos id → step title, for kudos shown on the goal's card instead of the step's row. */
    notes: Record<string, string>;
  } | null>(null);
  useFocusEffect(
    useCallback(() => {
      if (!user?.id) {
        setHomeKudos([]);
        return;
      }
      let cancelled = false;
      void receivedKudos()
        .then((items) => {
          if (!cancelled) {
            setHomeKudos(items);
          }
        })
        .catch(() => undefined);
      return () => {
        cancelled = true;
      };
    }, [user?.id]),
  );
  const kudosByWeekGoal = useMemo(() => {
    const map = new Map<string, ReceivedKudos[]>();
    for (const item of homeKudos) {
      const received = new Date(item.createdAt);
      if (!Number.isFinite(received.getTime())) {
        continue;
      }
      const key = `${startOfWeek(toLocalDateString(received), weekStartsOn)}|${item.goalId}`;
      const list = map.get(key) ?? [];
      list.push(item);
      map.set(key, list);
    }
    return map;
  }, [homeKudos, weekStartsOn]);

  const dismissDoTip = useCallback(
    (tipId: string) => {
      dismissedDuringLoad.current.add(tipId);
      setDismissedTips((current) => {
        if (current == null || current.has(tipId)) {
          return current;
        }
        const next = new Set(current);
        next.add(tipId);
        return next;
      });
      const userId = user?.id;
      if (!userId) {
        return;
      }
      void dismissTip(userId, tipId);
    },
    [user?.id],
  );

  useFocusEffect(
    useCallback(() => {
      const userId = user?.id;
      if (!userId) {
        setDismissedTips(null);
        return;
      }
      const gen = ++tipsLoadGen.current;
      dismissedDuringLoad.current = new Set();
      let cancelled = false;
      void getDismissedTips(userId).then((ids) => {
        if (cancelled || gen !== tipsLoadGen.current) {
          return;
        }
        if (ids == null) {
          setDismissedTips(null);
          return;
        }
        const next = new Set(ids);
        for (const id of dismissedDuringLoad.current) {
          next.add(id);
        }
        setDismissedTips(next);
      });
      return () => {
        cancelled = true;
      };
    }, [user?.id]),
  );

  useFocusEffect(
    useCallback(() => {
      const userId = user?.id;
      if (!userId) {
        setMayaDismissedOn(null);
        setMayaName('');
        return;
      }
      let cancelled = false;
      void Promise.all([getMayaDailyDismissed(userId), getDisplayName()])
        .then(([dismissed, name]) => {
          if (cancelled) {
            return;
          }
          setMayaDismissedOn(dismissed);
          setMayaName(name);
        })
        .catch(() => {
          // The Do list still works without Maya's line.
        });
      return () => {
        cancelled = true;
      };
    }, [user?.id]),
  );

  useEffect(() => {
    const unsubOpen = watchBadgeCelebrations(() => {
      badgeOpen.current = true;
      badgeEvents.current += 1;
      setMayaToast(null);
    });
    const unsubClose = watchBadgeCelebrationDismissed(() => {
      badgeOpen.current = false;
      const waiting = badgeWaiters.current;
      badgeWaiters.current = [];
      for (const resolve of waiting) {
        resolve();
      }
    });
    return () => {
      unsubOpen();
      unsubClose();
    };
  }, []);

  const handleVisibleWeekChange = useCallback(
    (weekStart: string) => {
      setVisibleWeekStart(weekStart);
      requestedWeekRef.current = weekStart;
      void (async () => {
        try {
          const nextEntries = await loadEntryLogs(nodesRef.current, weekStart);
          if (requestedWeekRef.current === weekStart) {
            setEntries(nextEntries);
          }
        } catch (error) {
          console.warn('Failed to refresh completions for week', error);
        }
      })();
    },
    [loadEntryLogs],
  );

  const visibleDays = useMemo(
    () =>
      weekDays(visibleWeekStart, weekStartsOn).map((dateString, index) => ({
        dateString,
        label: weekdayLabels(weekStartsOn)[index] ?? '',
        dayNumber: parseLocalDate(dateString).getDate(),
      })),
    [visibleWeekStart, weekStartsOn],
  );
  const isViewingCurrentWeek = visibleWeekStart === todayWeekStart;
  const earliestWeekStart = useMemo(() => {
    const fallback = addDays(todayWeekStart, -INITIAL_SIDE_WEEKS * 7);
    if (!goalsLoaded) {
      return fallback;
    }
    if (nodes.length === 0) {
      return todayWeekStart;
    }
    let earliest = today;
    for (const node of nodes) {
      const start = goalStartDate(node);
      if (start < earliest) {
        earliest = start;
      }
    }
    const week = startOfWeek(earliest, weekStartsOn);
    return week > todayWeekStart ? todayWeekStart : week;
  }, [goalsLoaded, nodes, today, todayWeekStart, weekStartsOn]);
  const canGoPrevious = visibleWeekStart > earliestWeekStart;
  const canGoNext = visibleWeekStart < todayWeekStart;

  const showWeek = useCallback(
    (weekStart: string, nextDate: string) => {
      const target =
        weekStart < earliestWeekStart
          ? earliestWeekStart
          : weekStart > todayWeekStart
            ? todayWeekStart
            : weekStart;
      const offset = weekDays(nextDate, weekStartsOn).indexOf(nextDate);
      const date =
        startOfWeek(nextDate, weekStartsOn) === target
          ? nextDate
          : addDays(target, offset < 0 ? 0 : offset);
      pinnedSelectionRef.current = date;
      setSelectedDate(date);
      setVisibleWeekStart(target);
      requestedWeekRef.current = target;

      const existingIndex = weekStarts.indexOf(target);
      if (existingIndex >= 0) {
        setPageIndex(existingIndex);
        requestAnimationFrame(() => {
          listRef.current?.scrollToIndex({ index: existingIndex, animated: true });
        });
      } else {
        const window = boundedWeekWindow(
          target,
          earliestWeekStart,
          todayWeekStart,
          INITIAL_SIDE_WEEKS,
        );
        setWeekStarts(window.weeks);
        setPageIndex(window.index);
        requestAnimationFrame(() => {
          listRef.current?.scrollToIndex({ index: window.index, animated: false });
        });
      }

      void (async () => {
        try {
          const nextEntries = await loadEntryLogs(nodesRef.current, target);
          if (requestedWeekRef.current === target) {
            setEntries(nextEntries);
          }
        } catch (error) {
          console.warn('Failed to refresh completions for week', error);
        }
      })();
    },
    [earliestWeekStart, loadEntryLogs, todayWeekStart, weekStarts, weekStartsOn],
  );

  const showWeekRef = useRef(showWeek);
  showWeekRef.current = showWeek;
  useEffect(() => {
    if (focusToday == null) {
      return;
    }
    const day = todayLocal();
    showWeekRef.current(startOfWeek(day, weekStartsOn), day);
  }, [focusToday, weekStartsOn]);

  useEffect(() => {
    if (!freshGoalId || handledFresh.current === freshGoalId) {
      return;
    }
    handledFresh.current = freshGoalId;
    scrolledFresh.current = null;
    cardGoalRef.current = freshGoalId;
    setHighlightId(freshGoalId);
    setCardGoalId(freshGoalId);
    setCardMode(null);
    navigation.setParams({ freshGoalId: undefined });
    const userId = user?.id;
    if (!userId) {
      setCardMode('simple');
      return;
    }
    void shouldOfferEveningPrompt(userId).then((offer) => {
      if (handledFresh.current !== freshGoalId || cardGoalRef.current !== freshGoalId) {
        return;
      }
      setCardMode(offer ? 'prompt' : 'simple');
    });
  }, [freshGoalId, navigation, user?.id]);

  useEffect(() => {
    if (!highlightId) {
      return;
    }
    const timer = setTimeout(() => setHighlightId(null), 5000);
    return () => clearTimeout(timer);
  }, [highlightId]);

  useEffect(() => {
    if (cardMode !== 'simple') {
      return;
    }
    const timer = setTimeout(() => setCardMode(null), 5000);
    return () => clearTimeout(timer);
  }, [cardMode, cardGoalId]);

  const dismissCreatedCard = () => {
    cardGoalRef.current = null;
    setCardGoalId(null);
    setCardMode(null);
  };

  const declineNudge = () => {
    if (user?.id) {
      void markEveningPromptAsked(user.id);
    }
    dismissCreatedCard();
  };

  const acceptNudge = () => {
    void (async () => {
      if (user?.id) {
        await markEveningPromptAsked(user.id);
      }
      const granted = await ensureNotificationPermission();
      dismissCreatedCard();
      if (!granted) {
        Alert.alert('Notifications', NOTIFICATION_DENIED_MESSAGE);
        return;
      }
      await rebuildReminders();
    })();
  };

  const scrollFreshRow = (goalId: string) => {
    if (scrolledFresh.current === goalId) {
      return;
    }
    const row = rowRefs.current.get(goalId);
    const scroll = scrollRef.current;
    const host = scrollHostRef.current;
    if (!row || !scroll || !host) {
      return;
    }
    row.measureInWindow((_rowX, rowY) => {
      host.measureInWindow((_scrollX, scrollTop) => {
        if (scrolledFresh.current === goalId) {
          return;
        }
        scrolledFresh.current = goalId;
        scroll.scrollTo({
          y: Math.max(0, scrollOffset.current + (rowY - scrollTop) - 16),
          animated: true,
        });
      });
    });
  };

  const clearHighlightOnTouch = () => {
    if (highlightRef.current) {
      setHighlightId(null);
    }
    return false;
  };

  const appliedWeekStart = useRef(weekStartsOn);
  useEffect(() => {
    if (!goalsLoaded) {
      return;
    }
    const settingChanged = appliedWeekStart.current !== weekStartsOn;
    appliedWeekStart.current = weekStartsOn;
    const anchor = settingChanged
      ? selectedDateRef.current
      : visibleWeekStartRef.current;
    const focus = startOfWeek(anchor, weekStartsOn);
    const window = boundedWeekWindow(
      focus,
      earliestWeekStart,
      todayWeekStart,
      INITIAL_SIDE_WEEKS,
    );
    const nextWeek = window.weeks[window.index] ?? todayWeekStart;
    setWeekStarts(window.weeks);
    setPageIndex(window.index);
    if (nextWeek !== visibleWeekStartRef.current) {
      const selected = selectedDateRef.current;
      const inWeek = weekDays(nextWeek, weekStartsOn).includes(selected);
      const offset = weekDays(selected, weekStartsOn).indexOf(selected);
      const nextDate = inWeek ? selected : addDays(nextWeek, offset < 0 ? 0 : offset);
      pinnedSelectionRef.current = nextDate;
      setSelectedDate(nextDate);
      setVisibleWeekStart(nextWeek);
      requestedWeekRef.current = nextWeek;
      void loadEntryLogs(nodesRef.current, nextWeek)
        .then((nextEntries) => {
          if (requestedWeekRef.current === nextWeek) {
            setEntries(nextEntries);
          }
        })
        .catch((error) => {
          console.warn('Failed to refresh completions for week', error);
        });
    }
    requestAnimationFrame(() => {
      listRef.current?.scrollToIndex({ index: window.index, animated: false });
    });
  }, [earliestWeekStart, goalsLoaded, loadEntryLogs, todayWeekStart, weekStartsOn]);

  const nodesById = useMemo(
    () => new Map(nodes.map((node) => [node.id, node])),
    [nodes],
  );
  const childrenMap = useMemo(() => buildChildrenMap(nodes), [nodes]);

  const repeatingRows = useMemo(() => {
    const future = isFutureDate(selectedDate, today);
    const through = weekProgressThrough(selectedDate, today, weekStartsOn);
    const weekEntries = entriesOnOrBefore(entries, through);
    const streakEntries = entriesOnOrBefore(entries, today);
    return nodes
      .filter((node) => listedAsRepeating(node))
      .map((node): RepeatingRow => {
        const tracked = isTracked(node);
        const total = periodTotal(node, weekEntries, selectedDate, weekStartsOn);
        const period = periodPhrase(node);
        return {
          id: node.id,
          title: node.title,
          tracked,
          isComplete: isDayComplete(node, entries, selectedDate),
          isInteractive: !future,
          met: isPeriodTargetMet(node, weekEntries, selectedDate, weekStartsOn),
          streak: calculateStreak(
            completionDates(node, streakEntries),
            today,
            goalStartDate(node),
          ),
          periodCount: total,
          periodWord: period,
          progressRatio: progressRatio(total, periodTarget(node, selectedDate, weekStartsOn)),
        };
      });
  }, [entries, nodes, selectedDate, today, weekStartsOn]);

  const doEntries = useMemo(
    () => doEntriesInPlanOrder(nodes, childrenMap, selectedDate, today, weekStartsOn),
    [childrenMap, nodes, selectedDate, today, weekStartsOn],
  );
  const stepGroups = useMemo(
    () => groupDoEntries(doEntries, nodesById),
    [doEntries, nodesById],
  );

  /**
   * Slice 13b/13c: where each kudos received in the visible week shows. On its own row
   * ('row:<id>') when Home shows that goal or step; otherwise (a weekly step marked Achieved, a
   * finished parent step, a late arrival) on its goal's card header ('header:<goal id>'), or on
   * the goal's own row when that card has no header. Kudos with nowhere to go show no chip.
   */
  const kudosPlacement = useMemo(() => {
    const rowIds = new Set<string>();
    const headers = new Set<string>();
    for (const group of stepGroups) {
      if (group.label) {
        headers.add(group.id);
      }
      for (const entry of group.rows) {
        if (entry.kind === 'step') {
          rowIds.add(entry.step.id);
        } else if (entry.kind === 'achieved') {
          rowIds.add(entry.goal.id);
        }
      }
    }
    const allById = new Map(baseNodes.map((node) => [node.id, node]));
    const places = new Map<string, { items: ReceivedKudos[]; notes: Record<string, string> }>();
    const add = (place: string, items: ReceivedKudos[], note: boolean) => {
      const current = places.get(place) ?? { items: [], notes: {} };
      current.items.push(...items);
      if (note) {
        for (const item of items) {
          current.notes[item.id] = item.goalTitle;
        }
      }
      places.set(place, current);
    };
    for (const [key, items] of kudosByWeekGoal) {
      const [week, goalId] = key.split('|');
      if (week !== visibleWeekStart || !goalId) {
        continue;
      }
      if (rowIds.has(goalId)) {
        add(`row:${goalId}`, items, false);
        continue;
      }
      const node = allById.get(goalId);
      const root = node ? topLevelAncestor(node, allById) : null;
      if (!root || root.id === goalId) {
        continue;
      }
      if (headers.has(root.id)) {
        add(`header:${root.id}`, items, true);
      } else if (rowIds.has(root.id)) {
        add(`row:${root.id}`, items, true);
      }
    }
    for (const place of places.values()) {
      place.items.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
    }
    return places;
  }, [baseNodes, kudosByWeekGoal, stepGroups, visibleWeekStart]);

  const kudosChipAt = (place: string, title: string): ReactNode => {
    const found = kudosPlacement.get(place);
    if (!found?.items.length) {
      return undefined;
    }
    const name = title || 'Untitled';
    const line =
      visibleWeekStart === todayWeekStart
        ? `${name}, this week`
        : `${name}, ${formatWeekRange(visibleWeekStart, endOfWeek(visibleWeekStart, weekStartsOn), today)}`;
    return (
      <KudosChip
        items={found.items}
        onPress={unlessDragging(() =>
          setKudosWeekSheet({ line, items: found.items, notes: found.notes }),
        )}
      />
    );
  };
  /** Board 54: one banner at a time, the earliest target date first. */
  const targetBannerGoal = useMemo(
    () => targetDateReached(nodesForWeek(baseNodes, today, weekStartsOn), today)[0] ?? null,
    [baseNodes, today, weekStartsOn],
  );
  const targetSheetGoal = baseNodes.find((node) => node.id === targetSheetId) ?? null;
  const targetWheelGoal = baseNodes.find((node) => node.id === targetWheelId) ?? null;
  const activeTip =
    dismissedTips == null
      ? undefined
      : DO_TIPS.find((tip) => !dismissedTips.has(tip.id));
  const repeatingById = useMemo(
    () => new Map(repeatingRows.map((row) => [row.id, row])),
    [repeatingRows],
  );

  // Long-press a goal card to reorder. Nothing here sets state until the card is dropped.
  const cardHeights = useRef(new Map<string, number>());
  const draggingCard = useRef(false);
  const dragReleaseTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const orderSave = useRef<Promise<void>>(Promise.resolve());

  const startCardDrag = () => {
    if (dragReleaseTimer.current) {
      clearTimeout(dragReleaseTimer.current);
      dragReleaseTimer.current = null;
    }
    draggingCard.current = true;
  };

  /** Letting go of a dragged card must not also open the goal or log it. */
  const unlessDragging = (action: () => void) => () => {
    if (!draggingCard.current) {
      action();
    }
  };

  /** True when the card lands in a new place. */
  const dropCard = (groupId: string, dy: number): boolean => {
    dragReleaseTimer.current = setTimeout(() => {
      draggingCard.current = false;
    }, 150);
    const from = stepGroups.findIndex((group) => group.id === groupId);
    if (from < 0) {
      return false;
    }
    const heights = stepGroups.map(
      (group) => (cardHeights.current.get(group.id) ?? 0) + space.sm,
    );
    const to = nearestDropIndex(from, dy, heights);
    if (to === from) {
      return false;
    }
    const roots = baseNodes
      .filter((node) => node.parentId == null)
      .sort((a, b) => a.sortOrder - b.sortOrder);
    const rootIds = new Set(roots.map((node) => node.id));
    const moved = stepGroups.map((group) => group.id);
    moved.splice(to, 0, ...moved.splice(from, 1));
    const shown = moved.filter((id) => rootIds.has(id));
    const shownIds = new Set(shown);
    // Goals not on Home this day keep their places; the shown ones fill the other places.
    let next = 0;
    const orderedIds = roots.map((node) => (shownIds.has(node.id) ? shown[next++] : node.id));
    const orderById = new Map(orderedIds.map((id, index) => [id, index]));
    setNodes((current) =>
      current.map((node) => {
        const sortOrder = orderById.get(node.id);
        return sortOrder == null ? node : { ...node, sortOrder };
      }),
    );
    orderVersion.current += 1;
    // One save at a time, so two quick drags can't mix; loads wait for it (trackGoalSave).
    const save = orderSave.current.then(() => reorderGoals(orderedIds));
    orderSave.current = save.catch(() => undefined);
    trackGoalSave(save).catch((error) => {
      console.warn('Failed to persist goal order', error);
      void loadTodayData(visibleWeekStartRef.current);
    });
    return true;
  };

  const jumpToToday = () => {
    showWeek(todayWeekStart, today);
  };

  const waitForBadgeToClose = () => {
    if (!badgeOpen.current) {
      return Promise.resolve();
    }
    return new Promise<void>((resolve) => {
      badgeWaiters.current.push(resolve);
    });
  };

  const respondToMaya = (
    stepId: string,
    kind: 'log' | 'done',
    before: GoalEntry[],
    after: GoalEntry[],
  ) => {
    const userId = user?.id;
    if (!userId) {
      return;
    }
    const gen = ++mayaPromptGen.current;
    const eventsAtStart = badgeEvents.current;
    const openAtStart = badgeOpen.current;
    void (async () => {
      try {
        const reaction = await planMayaReaction({
          userId,
          stepId,
          kind,
          nodes: nodesRef.current,
          before,
          after,
          today,
          weekStartsOn,
          level: settings.mayaLevel,
          lotsIndex: lotsToastIndex.current,
        });
        if (gen !== mayaPromptGen.current) {
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, 1200));
        if (gen !== mayaPromptGen.current) {
          return;
        }
        const badgeShown =
          openAtStart || badgeOpen.current || badgeEvents.current !== eventsAtStart;
        if (!badgeShown && reaction.toast) {
          if (settings.mayaLevel === 'lots') {
            lotsToastIndex.current += 1;
          }
          setMayaToast(reaction.toast);
          await new Promise((resolve) => setTimeout(resolve, 2000));
          if (gen !== mayaPromptGen.current) {
            return;
          }
          setMayaToast(null);
        }
        if (badgeOpen.current) {
          await waitForBadgeToClose();
        }
        if (gen !== mayaPromptGen.current || !reaction.nudgeText || !reaction.goalId) {
          return;
        }
        setMayaNudge({ goalId: reaction.goalId, text: reaction.nudgeText });
        void markMayaNudgeShown(userId);
      } catch (error) {
        console.warn('Maya prompt failed', error);
      }
    })();
  };

  const handleOneTime = (step: Goal, appearance: OneTimeOnDate) => {
    if (appearance === 'hidden' || isFutureDate(selectedDate, today)) {
      return;
    }
    dismissDoTip(TIP_DO_LOG);

    const markingDone = appearance === 'open';
    if (
      markingDone &&
      step.parentId == null &&
      !nodes.some((node) => node.parentId === step.id)
    ) {
      openProgress(step.id);
      return;
    }
    const next: GoalStatus = markingDone ? 'achieved' : 'active';
    const previous = baseNodes.find((node) => node.id === step.id) ?? step;

    setNodes((current) =>
      current.map((node) => {
        if (node.id !== step.id) {
          return node;
        }
        if (markingDone) {
          return {
            ...node,
            status: 'achieved',
            actualEndDate: selectedDate,
            progressPct: 100,
          };
        }
        return {
          ...node,
          status: next,
          actualEndDate: null,
        };
      }),
    );

    const loggedEntries = entriesRef.current;
    void setGoalStatus(step.id, next, markingDone ? selectedDate : undefined)
      .then((updated) => {
        setNodes((current) =>
          current.map((node) => (node.id === updated.id ? updated : node)),
        );
        if (markingDone) {
          respondToMaya(step.id, 'done', loggedEntries, loggedEntries);
        }
      })
      .catch((error) => {
        console.warn('Failed to update step status', error);
        setNodes((current) =>
          current.map((node) => (node.id === step.id ? previous : node)),
        );
      });
  };

  const applySavedGoals = (goals: Goal[]) => {
    if (goals.length === 0) {
      return;
    }
    const byId = new Map(goals.map((goal) => [goal.id, goal]));
    setNodes((current) => current.map((item) => byId.get(item.id) ?? item));
  };

  const openProgress = (goalId: string) => {
    setProgressStepId(goalId);
  };

  const closeProgress = () => {
    setProgressStepId(null);
  };

  const saveProgress = (pct: number) => {
    const step = nodes.find((node) => node.id === progressStepId);
    if (!step) {
      closeProgress();
      return;
    }
    closeProgress();
    dismissDoTip(TIP_DO_LOG);
    const previous = baseNodes;
    // Built from the saved goal: in an earlier week an Achieved goal reads as Active on Home.
    const saved = baseNodes.find((node) => node.id === step.id) ?? step;
    const activating = pct > 0 && saved.status === 'pending';
    const optimistic: Goal = {
      ...saved,
      progressPct: pct,
      status: activating ? 'active' : saved.status,
      actualStartDate:
        activating && saved.actualStartDate == null ? today : saved.actualStartDate,
    };
    setNodes((current) => current.map((node) => (node.id === step.id ? optimistic : node)));
    void saveGoalProgress(step.id, pct)
      .then((goals) => {
        applySavedGoals(goals);
      })
      .catch((error) => {
        console.warn('Failed to save progress', error);
        setNodes(previous);
        Alert.alert(
          'Could not save',
          error instanceof Error ? error.message : 'Progress was not saved.',
        );
      });
  };

  const markProgressDone = () => {
    const step = nodes.find((node) => node.id === progressStepId);
    closeProgress();
    if (!step || isFutureDate(selectedDate, today)) {
      return;
    }
    if (step.parentId == null) {
      navigation.navigate('GoalAchieved', { goalId: step.id });
      return;
    }
    handleOneTime(step, oneTimeOnDate(step, selectedDate));
  };

  // The progress sheet's goal is a top-level one-time goal with no steps that is still open
  // (judged on the saved goal: an earlier week shows an Achieved goal as Active).
  const progressSaved = baseNodes.find((node) => node.id === progressStepId) ?? null;
  const progressGoalIsOneTime =
    progressSaved != null &&
    progressSaved.parentId == null &&
    !isRepeating(progressSaved) &&
    !isTracked(progressSaved) &&
    !isFinished(progressSaved) &&
    !baseNodes.some((node) => node.parentId === progressSaved.id);

  // Mark as closed from Home: the same close as the goal screen, then GoalClosed when it
  // applies, else stay on Home.
  const confirmHomeClose = (reason: CloseReason) => {
    const goal = baseNodes.find((node) => node.id === closeGoalId);
    if (!goal || closingGoal) {
      return;
    }
    setClosingGoal(true);
    const pct = progressAtClose(
      goal,
      baseNodes,
      entries,
      periodsOnTarget(goal, entries, today, weekStartsOn),
    );
    void closeGoal(goal, reason, pct, today)
      .then(() => {
        setCloseGoalId(null);
        if (isStuckReason(reason) && settings.mayaLevel !== 'self') {
          navigation.navigate('GoalClosed', { goalId: goal.id, title: goal.title });
        } else {
          void loadTodayData(visibleWeekStartRef.current);
        }
      })
      .catch((error: unknown) => {
        Alert.alert(
          'Could not close the goal',
          error instanceof Error ? error.message : 'Please try again.',
        );
      })
      .finally(() => setClosingGoal(false));
  };

  const createNextStep = (goalId: string) => {
    const trimmed = nextTitle.trim();
    if (!trimmed || addingNext) {
      return;
    }
    setAddingNext(true);
    void createGoal({
      title: trimmed,
      parentId: goalId,
      status: 'active',
      actualStartDate: today,
    })
      .then((created) => {
        setNodes((current) => [...current, created]);
        setNextTitle('');
        setNextTitleGoalId(null);
      })
      .catch((error) => {
        console.warn('Failed to add step', error);
        Alert.alert(
          'Could not add step',
          error instanceof Error ? error.message : 'Could not add a step.',
        );
      })
      .finally(() => {
        setAddingNext(false);
      });
  };

  const confirmGoalDone = (date: Date) => {
    const goal = nodes.find((node) => node.id === donePromptGoalId);
    if (!goal) {
      setDonePromptGoalId(null);
      return;
    }
    const picked = toLocalDateString(date);
    const day = picked > today ? today : picked;
    const start = goal.actualStartDate?.slice(0, 10) ?? '';
    if (start && day < start) {
      Alert.alert("The end date can't be before the actual start.");
      return;
    }
    setDonePromptGoalId(null);
    const previous = baseNodes;
    setNodes((current) =>
      current.map((node) =>
        node.id === goal.id
          ? { ...node, status: 'achieved', actualEndDate: day, progressPct: 100 }
          : node,
      ),
    );
    void setGoalStatus(goal.id, 'achieved', day)
      .then((updated) => {
        applySavedGoals([updated]);
      })
      .catch((error) => {
        console.warn('Failed to mark goal done', error);
        setNodes(previous);
        Alert.alert(
          'Could not update',
          error instanceof Error ? error.message : 'Could not mark this goal done.',
        );
      });
  };

  const donePromptGoal = nodes.find((node) => node.id === donePromptGoalId) ?? null;

  const openLog = (goalId: string) => {
    if (isFutureDate(selectedDate, today)) {
      return;
    }
    setLogAmount('');
    setLogError(null);
    setLogStepId(goalId);
  };

  const closeLog = () => {
    setLogStepId(null);
    setLogAmount('');
    setLogError(null);
  };

  const applyEntryChange = (
    goalId: string,
    date: string,
    nextEntries: GoalEntry[],
    persist: Promise<UpsertedEntry | void>,
    localId?: string,
  ) => {
    const previous = entriesRef.current;
    const toggleKey = `${goalId}:${date}`;
    if (pendingTogglesRef.current.has(toggleKey)) {
      return;
    }
    dismissDoTip(TIP_DO_LOG);
    setEntries(nextEntries);
    pendingTogglesRef.current.add(toggleKey);
    void persist
      .then((saved) => {
        if (!saved) {
          return;
        }
        applySavedGoals(saved.goals);
        setEntries((current) =>
          current.map((entry) => (entry.id === localId ? saved.entry : entry)),
        );
      })
      .catch((error) => {
        console.warn('Failed to update log', error);
        setEntries(previous);
        Alert.alert(
          'Could not log',
          error instanceof Error ? error.message : 'Could not save this log.',
        );
      })
      .finally(() => {
        pendingTogglesRef.current.delete(toggleKey);
      });
  };

  const insertLog = (goalId: string, date: string, value: number | null) => {
    const toggleKey = `${goalId}:${date}`;
    if (pendingTogglesRef.current.has(toggleKey)) {
      return;
    }
    const before = entriesRef.current;
    const hideLine = date === today && mayaLineRef.current?.habitId === goalId;
    const previousDismissed = mayaDismissedOn;
    const userId = user?.id;
    if (hideLine) {
      setMayaDismissedOn(today);
    }
    const local = localEntry(goalId, date, value);
    const after = [...before, local];
    applyEntryChange(
      goalId,
      date,
      after,
      insertEntry(goalId, date, value)
        .then((saved) => {
          if (saved) {
            if (hideLine && userId) {
              void dismissMayaDaily(userId, today);
            }
            respondToMaya(goalId, 'log', before, after);
          }
          return saved;
        })
        .catch((error: unknown) => {
          if (hideLine) {
            setMayaDismissedOn(previousDismissed);
          }
          throw error;
        }),
      local.id,
    );
  };

  const undoLastLog = (goalId: string, date: string) => {
    const latest = latestDayEntry(entriesRef.current, goalId, date);
    if (!latest) {
      return;
    }
    const next = entriesRef.current.filter((entry) => entry.id !== latest.id);
    const persist = latest.id.startsWith('local-')
      ? Promise.resolve()
      : deleteEntryById(latest.id).then(() => undefined);
    applyEntryChange(goalId, date, next, persist);
  };

  const clearDayLogs = (goalId: string, date: string) => {
    applyEntryChange(
      goalId,
      date,
      withoutEntry(entriesRef.current, goalId, date),
      deleteEntry(goalId, date).then(() => undefined),
    );
  };

  const handleYesNo = (step: Goal) => {
    if (isFutureDate(selectedDate, today) || isTracked(step)) {
      return;
    }
    const action = yesNoLogAction(step, entriesRef.current, selectedDate);
    if (action === 'insert') {
      insertLog(step.id, selectedDate, null);
      return;
    }
    if (action === 'remove-day') {
      clearDayLogs(step.id, selectedDate);
      return;
    }
    if (action === 'full-sheet') {
      showActionSheet('Today', ['Undo one', 'Clear today'], (index) => {
        if (index === 0) {
          undoLastLog(step.id, selectedDate);
        } else if (index === 1) {
          clearDayLogs(step.id, selectedDate);
        }
      });
      return;
    }
    showActionSheet('Today', ['Log another', 'Undo last'], (index) => {
      if (index === 0) {
        insertLog(step.id, selectedDate, null);
      } else if (index === 1) {
        undoLastLog(step.id, selectedDate);
      }
    });
  };

  const handleAddAmount = () => {
    if (!logStepId) {
      return;
    }
    const trimmed = logAmount.trim();
    const amount = Number(trimmed);
    if (!trimmed || !Number.isFinite(amount) || amount <= 0) {
      setLogError('Enter a number greater than zero.');
      return;
    }
    const goalId = logStepId;
    closeLog();
    insertLog(goalId, selectedDate, amount);
  };

  const handleUndoLastAmount = () => {
    if (!logStepId) {
      return;
    }
    undoLastLog(logStepId, selectedDate);
  };

  const handleClearDay = () => {
    if (!logStepId) {
      return;
    }
    const goalId = logStepId;
    Alert.alert(
      'Clear this day?',
      'This removes the amount logged for this day.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear',
          style: 'destructive',
          onPress: () => {
            closeLog();
            clearDayLogs(goalId, selectedDate);
          },
        },
      ],
    );
  };

  const logStep = logStepId
    ? nodes.find((node) => node.id === logStepId) ?? null
    : null;

  useEffect(() => {
    const userId = user?.id;
    if (!userId) {
      return;
    }
    let cancelled = false;
    void getGoalSetupChoice(userId).then((choice) => {
      if (!cancelled) {
        setSetupChoice(choice);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  // The floating + is gone from Home; the bottom bar's + replaces this in slice 7.
  // Goals can still be created from Plan (version 1) meanwhile.
  const openCreate = () => {
    setChoiceOpen(true);
  };

  const pickSetup = (choice: GoalSetupChoice) => {
    const userId = user?.id;
    if (userId) {
      void saveGoalSetupChoice(userId, choice);
    }
    setSetupChoice(choice);
    setChoiceOpen(false);
    if (choice === 'maya') {
      navigation.navigate('Maya');
      return;
    }
    navigation.navigate('GoalSetup');
  };

  const setupSheet = (
    <GoalSetupChoiceSheet
      visible={choiceOpen}
      selected={setupChoice}
      onMaya={() => pickSetup('maya')}
      onOwn={() => pickSetup('own')}
      onCancel={() => setChoiceOpen(false)}
    />
  );

  const mayaLine = useMemo(
    () =>
      selectedDate === today
        ? mayaDailyLine({
            level: settings.mayaLevel,
            name: mayaName,
            hour: new Date().getHours(),
            today,
            dismissedOn: mayaDismissedOn,
            weekStartsOn,
            nodes,
            entries,
          })
        : null,
    [
      entries,
      mayaDismissedOn,
      mayaName,
      nodes,
      selectedDate,
      settings.mayaLevel,
      today,
      weekStartsOn,
    ],
  );
  mayaLineRef.current = mayaLine;

  if (loading && nodes.length === 0) {
    return (
      <View style={styles.container}>
        <View style={{ height: insets.top }} />
        <View style={styles.loadingState}>
          <ActivityIndicator color={colors.blue} />
        </View>
        {setupSheet}
      </View>
    );
  }

  if (loadError && nodes.length === 0) {
    return (
      <View style={styles.container}>
        <View style={{ height: insets.top }} />
        <View style={styles.loadingState}>
          <Text style={styles.errorText}>{loadError}</Text>
          <Pressable
            onPress={() => void loadTodayData(visibleWeekStart)}
            style={({ pressed }) => [
              styles.retryButton,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.retryButtonText}>Retry</Text>
          </Pressable>
        </View>
        {setupSheet}
      </View>
    );
  }

  // Board EmptyHome: no goals at all yet (for example after skipping the first goal).
  if (!loading && !loadError && baseNodes.length === 0) {
    return (
      <View style={styles.container}>
        <EmptyHome />
        {setupSheet}
      </View>
    );
  }

  return (
    <View
      style={styles.container}
      onStartShouldSetResponderCapture={clearHighlightOnTouch}
    >
    <View style={{ height: insets.top }} />
    {mayaLine ? (
      <MayaDailyCard
        text={mayaLine.text}
        onDismiss={() => {
          setMayaDismissedOn(today);
          const userId = user?.id;
          if (userId) {
            void dismissMayaDaily(userId, today);
          }
        }}
      />
    ) : null}
    <View ref={scrollHostRef} style={styles.container}>
    <ScrollView
      ref={scrollRef}
      onContentSizeChange={onContentHeight}
      onScroll={(event) => {
        scrollOffset.current = event.nativeEvent.contentOffset.y;
      }}
      scrollEventThrottle={16}
      // The gesture-handler scroll view, as on Plan: lets a long-press drag take over.
      disallowInterruption={false}
      style={styles.container}
      contentContainerStyle={[
        styles.content,
        cardMode ? styles.contentWithCard : null,
        {
          paddingBottom:
            (cardMode ? 150 : 24) + tabBarHeight,
        },
      ]}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            void loadTodayData(visibleWeekStartRef.current).finally(() => setRefreshing(false));
          }}
          tintColor={colors.blue}
        />
      }
    >
      <View style={styles.headerBlock}>
      <View style={styles.weekHeader}>
        <View style={styles.weekRange}>
          <Pressable
            onPress={() =>
              showWeek(
                addDays(visibleWeekStart, -7),
                addDays(selectedDate, -7),
              )
            }
            disabled={!canGoPrevious}
            accessibilityRole="button"
            accessibilityLabel="Previous week"
            accessibilityState={{ disabled: !canGoPrevious }}
            style={({ pressed }) => [
              styles.weekNavButton,
              pressed && canGoPrevious && styles.pressed,
            ]}
          >
            <Ionicons
              name="chevron-back"
              size={22}
              color={canGoPrevious ? colors.text : colors.line}
            />
          </Pressable>
          {/* Shrinks slightly instead of truncating, so a cross-year range fits beside the
              Today pill and the sparkle on a 390pt screen. */}
          <Text
            style={styles.weekLabel}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.75}
          >
            {formatWeekRange(
              visibleDays[0]?.dateString ?? visibleWeekStart,
              visibleDays[6]?.dateString ?? visibleWeekStart,
              today,
            )}
          </Text>
          <Pressable
            onPress={() =>
              showWeek(addDays(visibleWeekStart, 7), addDays(selectedDate, 7))
            }
            disabled={!canGoNext}
            accessibilityRole="button"
            accessibilityLabel="Next week"
            accessibilityState={{ disabled: !canGoNext }}
            style={({ pressed }) => [
              styles.weekNavButton,
              pressed && canGoNext && styles.pressed,
            ]}
          >
            <Ionicons
              name="chevron-forward"
              size={22}
              color={canGoNext ? colors.text : colors.line}
            />
          </Pressable>
        </View>
        {!isViewingCurrentWeek ? (
          <Pressable
            onPress={jumpToToday}
            style={({ pressed }) => [
              styles.todayButton,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.todayButtonText}>Today</Text>
          </Pressable>
        ) : null}
        {/* Ask Ava. Not built yet, so it says so. */}
        <Pressable
          onPress={() =>
            Alert.alert('Coming soon', 'Asking Ava anything comes in a later update.')
          }
          style={({ pressed }) => [styles.sparkleButton, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel="Ask Ava"
        >
          <Ionicons name="sparkles" size={20} color={colors.purpleText} />
        </Pressable>
      </View>

      <InfiniteWeekPager
        today={today}
        selectedDate={selectedDate}
        onSelectDate={setSelectedDate}
        onVisibleWeekChange={handleVisibleWeekChange}
        listRef={listRef}
        weekStarts={weekStarts}
        setWeekStarts={setWeekStarts}
        pageIndex={pageIndex}
        setPageIndex={setPageIndex}
        minWeekStart={earliestWeekStart}
        maxWeekStart={todayWeekStart}
        pinnedSelectionRef={pinnedSelectionRef}
        weekStartsOn={weekStartsOn}
      />

      </View>

      {targetBannerGoal ? (
        <TargetDateBanner
          goal={targetBannerGoal}
          onReview={() => setTargetSheetId(targetBannerGoal.id)}
        />
      ) : null}
      {stepGroups.length > 0 ? (
        <>
        {stepGroups.map((group, groupIndex) => (
          <DraggableItem
            key={group.id}
            index={groupIndex}
            flat
            // Not while its step name field is open.
            enabled={
              stepGroups.length > 1 &&
              !group.rows.some(
                (entry) => entry.kind === 'next' && entry.goal.id === nextTitleGoalId,
              )
            }
            onDragStart={startCardDrag}
            onDragMove={() => {}}
            onDragEnd={(_from, _to, dy) => dropCard(group.id, dy)}
            autoScroll={autoScroll}
            style={groupIndex > 0 ? styles.groupSpaced : undefined}
          >
            <View
              style={styles.checklistCard}
              onLayout={(event) => {
                cardHeights.current.set(group.id, event.nativeEvent.layout.height);
              }}
            >
              {group.label ? (
                <>
                  <Pressable
                    onPress={unlessDragging(() => {
                      dismissDoTip(TIP_DO_OPEN_GOAL);
                      navigation.navigate('Goal', { goalId: group.id });
                    })}
                    style={({ pressed }) => [
                      styles.cardHeader,
                      pressed && styles.pressed,
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={group.label}
                  >
                    {group.category && AREA_ICONS[group.category] ? (
                      <MaterialCommunityIcons
                        name={AREA_ICONS[group.category]}
                        size={15}
                        color={colors.muted}
                      />
                    ) : null}
                    <Text style={styles.cardHeaderTitle} numberOfLines={1}>
                      {group.label}
                    </Text>
                    {kudosChipAt(`header:${group.id}`, group.label)}
                    <Ionicons name="chevron-forward" size={15} color={colors.muted} />
                  </Pressable>
                  <View style={styles.headerDivider} />
                </>
              ) : null}
              {group.rows.map((entry, rowIndex) => {
                if (entry.kind === 'achieved') {
                  const goal = entry.goal;
                  return (
                    <Pressable
                      key={`achieved-${goal.id}`}
                      onPress={unlessDragging(() =>
                        navigation.navigate('Goal', { goalId: goal.id }),
                      )}
                      style={({ pressed }) => [styles.achievedHeader, pressed && styles.pressed]}
                      accessibilityRole="button"
                      accessibilityLabel={`${goal.title || 'Untitled'}, Achieved`}
                    >
                      {goal.category && AREA_ICONS[goal.category] ? (
                        <MaterialCommunityIcons
                          name={AREA_ICONS[goal.category]}
                          size={15}
                          color={colors.muted}
                        />
                      ) : null}
                      <Text style={styles.cardHeaderTitle} numberOfLines={1}>
                        {goal.title || 'Untitled'}
                      </Text>
                      <PastGoalBadge goal={goal} />
                      {kudosChipAt(`row:${goal.id}`, goal.title)}
                      <Ionicons name="chevron-forward" size={15} color={colors.muted} />
                    </Pressable>
                  );
                }
                if (entry.kind === 'next') {
                  const goal = entry.goal;
                  const adding = nextTitleGoalId === goal.id;
                  return (
                    <View key={`next-${goal.id}`}>
                      {rowIndex > 0 ? <View style={styles.hairline} /> : null}
                      <View style={styles.nextRow}>
                        <View style={styles.controlHit}>
                          <MaterialCommunityIcons
                            name="check-circle"
                            size={22}
                            color={colors.green}
                          />
                        </View>
                        <View style={styles.nextCopy}>
                          <Text style={styles.nextMessage}>{NEXT_STEP_MESSAGE}</Text>
                          {adding ? (
                            <TextInput
                              value={nextTitle}
                              onChangeText={setNextTitle}
                              placeholder="Step name"
                              placeholderTextColor={colors.muted}
                              style={styles.nextInput}
                              returnKeyType="done"
                              autoFocus
                              editable={!addingNext}
                              onSubmitEditing={() => createNextStep(goal.id)}
                              accessibilityLabel="New step name"
                            />
                          ) : (
                            <NextStepActions
                              onAddStep={unlessDragging(() => {
                                setNextTitle('');
                                setNextTitleGoalId(goal.id);
                              })}
                              onMarkDone={unlessDragging(() =>
                                navigation.navigate('GoalAchieved', { goalId: goal.id }),
                              )}
                            />
                          )}
                        </View>
                      </View>
                    </View>
                  );
                }
                const step = entry.step;
                const row = repeatingById.get(step.id);
                const futureDay = isFutureDate(selectedDate, today);
                const appearance = oneTimeForDo(step, selectedDate, today, weekStartsOn);
                const oneTimeDone = appearance === 'done';
                const through = weekProgressThrough(selectedDate, today, weekStartsOn);
                const control = buildStepControl(
                  step,
                  row,
                  nodes,
                  entriesOnOrBefore(entries, through),
                  oneTimeDone,
                  selectedDate,
                  weekStartsOn,
                );
                const done = isRowDone(row, oneTimeDone);
                const detail = detailSubtitle(
                  step,
                  row,
                  entriesOnOrBefore(entries, through),
                  nodes,
                  done,
                  selectedDate,
                  weekStartsOn,
                );
                const loggedOnDay = row?.isComplete ?? false;
                const onControl = () => {
                  if (futureDay) {
                    return;
                  }
                  const createdRow = step.id === cardGoalId;
                  if (control.action === 'progress') {
                    openProgress(step.id);
                    if (createdRow) {
                      dismissCreatedCard();
                    }
                    return;
                  }
                  if (control.action === 'log') {
                    openLog(step.id);
                    if (createdRow) {
                      dismissCreatedCard();
                    }
                    return;
                  }
                  if (!row) {
                    handleOneTime(step, appearance);
                    if (createdRow) {
                      dismissCreatedCard();
                    }
                    return;
                  }
                  if (control.action === 'toggle') {
                    handleYesNo(step);
                    if (createdRow) {
                      dismissCreatedCard();
                    }
                  }
                };

                return (
                  <View
                    key={step.id}
                    ref={(node) => {
                      if (node) {
                        rowRefs.current.set(step.id, node);
                      } else {
                        rowRefs.current.delete(step.id);
                      }
                    }}
                    onLayout={
                      highlightId === step.id
                        ? () => scrollFreshRow(step.id)
                        : undefined
                    }
                  >
                    {rowIndex > 0 ? <View style={styles.hairline} /> : null}
                    <DoRow
                      title={step.title}
                      groupName={
                        step.groupGoalId ? groupLabels.get(step.groupGoalId)?.name : null
                      }
                      parentTitle={parentRowTitle(step, nodesById)}
                      detail={detail?.text}
                      overdue={detail?.overdue ?? false}
                      done={done}
                      control={control}
                      controlDisabled={futureDay}
                      controlLabelText={controlLabel(step, control, loggedOnDay)}
                      loggedOnDay={loggedOnDay}
                      fresh={highlightId === step.id}
                      kudosChip={kudosChipAt(`row:${step.id}`, step.title)}
                      trailing={
                        row ? (
                          <WeekDots
                            goal={step}
                            entries={entries}
                            selectedDate={selectedDate}
                            today={today}
                            weekStartsOn={weekStartsOn}
                          />
                        ) : undefined
                      }
                      onOpen={unlessDragging(() => {
                        dismissDoTip(TIP_DO_OPEN_GOAL);
                        navigation.navigate('Goal', { goalId: step.id });
                      })}
                      onControl={unlessDragging(onControl)}
                    />
                  </View>
                );
              })}
            </View>
          </DraggableItem>
        ))}
        </>
      ) : (
        <View style={styles.emptyCard}>
          {nodes.length === 0 ? (
            <>
              <Text style={styles.emptyTitle}>Add your first goal</Text>
              <Text style={styles.emptyText}>Tap the + below to get started.</Text>
            </>
          ) : (
            <Text style={styles.emptyText}>Nothing scheduled for this day.</Text>
          )}
        </View>
      )}
    </ScrollView>
      {setupSheet}
      {cardMode ? (
        <View style={[styles.createdCard, { bottom: tabBarHeight + space.sm }]}>
          <View style={styles.createdCardHeader}>
            <Text style={styles.createdCardTitle}>
              Goal created. Tap the ring to log it.
            </Text>
            {cardMode === 'simple' ? (
              <Pressable
                onPress={dismissCreatedCard}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel="Close"
              >
                <Ionicons name="close" size={20} color="#666" />
              </Pressable>
            ) : null}
          </View>
          {cardMode === 'prompt' ? (
            <>
              <Text style={styles.createdCardBody}>
                Want a nudge at 7 PM if something's left for the day?
              </Text>
              <View style={styles.createdCardActions}>
                <Pressable
                  onPress={declineNudge}
                  style={({ pressed }) => [
                    styles.createdCardSecondary,
                    pressed && styles.pressed,
                  ]}
                  accessibilityRole="button"
                >
                  <Text style={styles.createdCardSecondaryText}>Not now</Text>
                </Pressable>
                <Pressable
                  onPress={acceptNudge}
                  style={({ pressed }) => [
                    styles.createdCardPrimary,
                    pressed && styles.pressed,
                  ]}
                  accessibilityRole="button"
                >
                  <Text style={styles.createdCardPrimaryText}>Yes, remind me</Text>
                </Pressable>
              </View>
            </>
          ) : null}
        </View>
      ) : null}
    </View>

      <Modal
        visible={logStep != null}
        animationType="fade"
        transparent
        onRequestClose={closeLog}
      >
        <KeyboardSafe style={styles.modalOverlay} keyboardVerticalOffset={0}>
          <Pressable style={styles.modalBackdrop} onPress={closeLog}>
            <Pressable style={styles.logCard} onPress={() => {}}>
              <Text style={styles.logTitle}>
                {logStep?.title || 'Log amount'}
              </Text>
              <Text style={styles.logDate}>
                {getChecklistHeading(selectedDate, today)}
                {': '}
                {formatAmount(
                  logStep ? dayTotal(entries, logStep.id, selectedDate) : 0,
                )}{' '}
                {logStep?.unit ?? ''}
              </Text>
              <View style={styles.logInputRow}>
                <TextInput
                  style={styles.logInput}
                  value={logAmount}
                  onChangeText={(value) => {
                    setLogAmount(value);
                    setLogError(null);
                  }}
                  placeholder="0"
                  keyboardType="decimal-pad"
                  returnKeyType="done"
                  onSubmitEditing={handleAddAmount}
                  autoFocus
                />
                <Text style={styles.logUnit}>{logStep?.unit ?? ''}</Text>
                <Pressable
                  onPress={handleAddAmount}
                  style={({ pressed }) => [
                    styles.logAddAction,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text style={styles.logAddActionText}>Add</Text>
                </Pressable>
              </View>
              {logError ? (
                <Text style={styles.logError}>{logError}</Text>
              ) : null}
              <Pressable
                onPress={handleUndoLastAmount}
                style={({ pressed }) => [
                  styles.logClearButton,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.logClearText}>Undo last</Text>
              </Pressable>
              <Pressable
                onPress={handleClearDay}
                style={({ pressed }) => [
                  styles.logClearButton,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.logClearText}>Clear</Text>
              </Pressable>
            </Pressable>
          </Pressable>
        </KeyboardSafe>
      </Modal>
      <KudosWeekSheet
        visible={kudosWeekSheet != null}
        line={kudosWeekSheet?.line ?? ''}
        items={kudosWeekSheet?.items ?? []}
        notes={kudosWeekSheet?.notes}
        onDone={() => setKudosWeekSheet(null)}
      />
      <ProgressSheet
        visible={progressStepId != null}
        title={nodes.find((node) => node.id === progressStepId)?.title ?? ''}
        initialPct={nodes.find((node) => node.id === progressStepId)?.progressPct ?? 0}
        onSave={saveProgress}
        markLabel={
          nodes.find((node) => node.id === progressStepId)?.parentId != null
            ? 'Check off this step'
            : 'Mark as achieved'
        }
        onMarkDone={markProgressDone}
        onCancel={closeProgress}
        oneTimeGoal={progressGoalIsOneTime}
        onMarkClosed={() => {
          const goalId = progressStepId;
          closeProgress();
          if (goalId) {
            afterProgressSheet.queue(() => setCloseGoalId(goalId));
          }
        }}
        onDismiss={afterProgressSheet.onDismiss}
      />
      <CloseGoalSheet
        visible={closeGoalId != null}
        busy={closingGoal}
        onConfirm={confirmHomeClose}
        onClose={() => setCloseGoalId(null)}
      />
      <TargetDateSheet
        goal={targetSheetGoal}
        onClose={() => setTargetSheetId(null)}
        onAchieved={() => {
          const goalId = targetSheetId;
          setTargetSheetId(null);
          if (goalId) {
            navigation.navigate('GoalAchieved', { goalId });
          }
        }}
        onNotYet={() => {
          const goalId = targetSheetId;
          setTargetSheetId(null);
          // Let the sheet finish closing before the wheel's own modal opens (iOS shows one at a time).
          setTimeout(() => setTargetWheelId(goalId), 350);
        }}
      />
      {targetWheelGoal ? (
        <DatePickerModal
          title="New target date"
          value={parseLocalDate(addDays(today, 7))}
          minimumDate={parseLocalDate(addDays(today, 1))}
          rollForward
          onCancel={() => setTargetWheelId(null)}
          onConfirm={(date) => {
            const goalId = targetWheelGoal.id;
            setTargetWheelId(null);
            void updateGoal(goalId, { targetEndDate: toLocalDateString(date) })
              .then(() => loadTodayData(visibleWeekStartRef.current))
              .catch((error) => {
                Alert.alert(
                  'Could not save the new date',
                  error instanceof Error ? error.message : 'Please try again.',
                );
              });
          }}
        />
      ) : null}
      {donePromptGoal ? (
        <DatePickerModal
          title="Actual end"
          value={parseLocalDate(today)}
          minimumDate={
            donePromptGoal.actualStartDate &&
            donePromptGoal.actualStartDate.slice(0, 10) <= today
              ? parseLocalDate(donePromptGoal.actualStartDate.slice(0, 10))
              : undefined
          }
          maximumDate={parseLocalDate(today)}
          onCancel={() => setDonePromptGoalId(null)}
          onConfirm={confirmGoalDone}
        />
      ) : null}
      {mayaToast ? (
        <MayaToast text={mayaToast} bottom={tabBarHeight + 16} />
      ) : null}
      {mayaNudge ? (
        <MayaNudgeSheet
          text={mayaNudge.text}
          onClose={() => setMayaNudge(null)}
          onInvite={() => {
            const goalId = mayaNudge.goalId;
            const goalTitle = nodes.find((node) => node.id === goalId)?.title.trim() ?? '';
            const userId = user?.id;
            setMayaNudge(null);
            void (async () => {
              const stored = userId ? await getMayaHelper(userId, goalId) : null;
              navigation.getParent()?.dispatch(
                CommonActions.navigate({
                  name: 'Community',
                  params: {
                    screen: 'CommunityMain',
                    params: {
                      openCodeInvite: {
                        goalId,
                        goalTitle,
                        title: `Invite ${helperPhrase(stored)}`,
                      },
                    },
                  },
                }),
              );
            })();
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    paddingTop: space.sm,
    paddingBottom: space.xl,
  },
  contentWithCard: {
    paddingBottom: 150,
  },
  doRowFresh: {
    borderWidth: 2,
    borderColor: colors.blue,
    borderRadius: radius.md,
    marginHorizontal: space.xs,
    marginVertical: space.xs,
  },
  titleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  newPill: {
    backgroundColor: '#007aff',
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  newPillText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '700',
  },
  createdCard: {
    position: 'absolute',
    left: 12,
    right: 12,
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 14,
    gap: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 6,
  },
  createdCardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  createdCardTitle: {
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
    color: '#111',
  },
  createdCardBody: {
    fontSize: 15,
    color: '#333',
    lineHeight: 20,
  },
  createdCardActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
  },
  createdCardSecondary: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  createdCardSecondaryText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#555',
  },
  createdCardPrimary: {
    backgroundColor: '#007aff',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  createdCardPrimaryText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#fff',
  },
  headerBlock: {
    paddingHorizontal: space.lg,
  },
  loadingState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    backgroundColor: '#f4f4f6',
    padding: 24,
  },
  errorText: {
    fontSize: 15,
    color: '#c62828',
    textAlign: 'center',
  },
  retryButton: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: '#007aff',
  },
  retryButtonText: {
    color: '#fff',
    fontWeight: '600',
    fontSize: 14,
  },
  weekHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginBottom: space.sm,
    minHeight: tap,
  },
  weekRange: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: -space.md,
  },
  weekNavButton: {
    width: tap,
    height: tap,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekLabel: {
    ...text.rowTitle,
    flexShrink: 1,
    color: colors.text,
  },
  todayButton: {
    minHeight: 32,
    justifyContent: 'center',
    backgroundColor: colors.blueTint,
    borderRadius: radius.pill,
    paddingHorizontal: space.md,
  },
  todayButtonText: {
    ...text.label,
    fontWeight: fonts.semibold,
    color: colors.blueText,
  },
  sparkleButton: {
    width: tap,
    height: tap,
    borderRadius: radius.pill,
    backgroundColor: colors.purpleTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekPager: {
    marginBottom: space.md,
    minHeight: 52,
  },
  weekStrip: {
    flexDirection: 'row',
    gap: 6,
  },
  weekDayCell: {
    flex: 1,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.tile,
    backgroundColor: colors.card,
  },
  weekDayCellSelected: {
    backgroundColor: colors.blue,
  },
  weekDayAbbrev: {
    ...text.label,
    color: colors.muted,
  },
  weekDayNumber: {
    ...text.dayNumber,
    color: colors.text,
  },
  weekDayTextToday: {
    color: colors.blueText,
  },
  weekDayTextSelected: {
    color: colors.card,
  },
  groupSpaced: {
    marginTop: space.sm,
  },
  checklistCard: {
    backgroundColor: colors.card,
    borderRadius: radius.card,
    marginHorizontal: space.lg,
    overflow: 'hidden',
  },
  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 48,
    paddingLeft: space.lg,
    paddingRight: space.lg,
  },
  /** The Achieved card's only row (board 1 header row plus the badge). */
  achievedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 56,
    paddingLeft: space.lg,
    paddingRight: space.lg,
  },
  cardHeaderTitle: {
    ...text.rowTitle,
    fontWeight: fonts.bold,
    flex: 1,
    color: colors.text,
  },
  headerDivider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.line,
    marginHorizontal: space.lg,
  },
  hairline: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.line,
    marginLeft: space.md + tap + space.md,
    marginRight: space.lg,
  },
  doRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 68,
    paddingVertical: space.md,
    paddingLeft: space.md,
    paddingRight: space.lg,
    gap: space.md,
  },
  controlHit: {
    width: tap,
    height: tap,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nextRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingVertical: space.md,
    paddingLeft: space.md,
    paddingRight: space.lg,
    gap: space.md,
  },
  nextCopy: {
    flex: 1,
    gap: 8,
    paddingTop: 6,
  },
  nextMessage: {
    ...text.body,
    color: colors.text,
  },
  nextInput: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radius.sm,
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
    fontWeight: fonts.regular,
    fontSize: 17,
    minHeight: tap,
    color: colors.text,
  },
  controlDisabled: {
    opacity: 0.4,
  },
  weekDots: {
    gap: space.sm,
    flexShrink: 0,
  },
  weekDotsRow: {
    flexDirection: 'row',
    gap: space.sm,
  },
  weekDotSlot: {
    width: 12,
    height: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekDotSessions: {
    position: 'absolute',
    top: 12,
    fontWeight: fonts.semibold,
    fontSize: 8,
    lineHeight: 9,
    color: colors.greenText,
  },
  weekDot: {
    width: 12,
    height: 12,
    borderRadius: radius.pill,
  },
  weekDotDone: {
    backgroundColor: colors.green,
  },
  weekDotPartial: {
    backgroundColor: colors.fill,
    borderWidth: 1.5,
    borderColor: colors.green,
    overflow: 'hidden',
  },
  weekDotPartialFill: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '50%',
    backgroundColor: colors.green,
  },
  weekDotMissed: {
    backgroundColor: colors.line,
  },
  weekDotDisabled: {
    backgroundColor: colors.fill,
    opacity: 0.5,
  },
  weekDotHollow: {
    backgroundColor: colors.card,
    borderWidth: 1.5,
    borderColor: colors.line,
  },
  weekDotPlanned: {
    borderWidth: 1.5,
    borderColor: colors.green,
  },
  weekDotRing: {
    position: 'absolute',
    top: -3,
    right: -3,
    bottom: -3,
    left: -3,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.text,
  },
  graphic: {
    width: RING_SIZE,
    height: RING_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  percentLabel: {
    fontWeight: fonts.bold,
    fontSize: 11,
    color: colors.greenText,
  },
  graphicOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checklistContent: {
    flex: 1,
    gap: 2,
  },
  checklistTitle: {
    ...text.rowTitle,
    flexShrink: 1,
    color: colors.text,
  },
  checklistTitleDone: {
    color: colors.muted,
  },
  subtitle: {
    ...text.rowSub,
    color: colors.muted,
  },
  detailChipLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  detailChipText: {
    flexShrink: 1,
  },
  subtitleOverdue: {
    fontWeight: fonts.medium,
    color: colors.amberText,
  },
  emptyCard: {
    backgroundColor: colors.card,
    borderRadius: radius.card,
    marginHorizontal: space.lg,
    padding: space.xl,
    gap: space.xs,
  },
  emptyTitle: {
    ...text.rowTitle,
    color: colors.text,
    textAlign: 'center',
  },
  emptyText: {
    ...text.rowSub,
    color: colors.muted,
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.7,
  },
  modalOverlay: {
    flex: 1,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    padding: 24,
  },
  logCard: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 16,
    gap: 8,
  },
  logTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#111',
  },
  logDate: {
    fontSize: 15,
    color: '#555',
  },
  logInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  logInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 17,
    minHeight: 44,
  },
  logUnit: {
    fontSize: 15,
    color: '#555',
  },
  logAddAction: {
    backgroundColor: '#007aff',
    borderRadius: 8,
    paddingHorizontal: 14,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logAddActionText: {
    color: '#fff',
    fontWeight: '600',
    fontSize: 15,
  },
  logError: {
    fontSize: 13,
    color: '#c62828',
  },
  logClearButton: {
    alignSelf: 'flex-start',
    minHeight: 44,
    justifyContent: 'center',
  },
  logClearText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#c62828',
  },
});
