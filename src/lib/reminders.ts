import AsyncStorage from '@react-native-async-storage/async-storage';
import { CommonActions } from '@react-navigation/native';
import * as Notifications from 'expo-notifications';
import { entriesOnOrBefore, periodTotalAsOf, startedOnOrBefore } from './asOfDate';
import { clockParts } from './clock';
import { getAllGoals, getEntries } from './goalTreeApi';
import {
  buildChildrenMap,
  isDayComplete,
  isDoneForDay,
  isLeaf,
  isRepeating,
  weekTargetFor,
} from './goalTree';
import { getNotificationPrefs } from './notificationPrefsApi';
import { chatKey, groupChatKey, isChatOpen } from './openChat';
import {
  isQuestionnaireSubmitted,
  QUESTIONNAIRE_ID_PREFIX,
  questionnaireDayZero,
  questionnaireNotes,
  saveQuestionnaireSubmitted,
} from './questionnaire';
import { getSettings } from './settingsApi';
import type { WeekStart } from './settingsApi';
import { supabase } from './supabase';
import type { Goal, GoalEntry } from '../types/goal';
import { navigationRef } from '../navigation/navigationRef';
import { normalizeDateOnly, parseLocalDate, todayLocal } from './localDate';
import { reflectionDateInWeek } from './week';
import { addDays } from '../utils/date';
import { isFinished, liveNodes } from './goalStatus';

export const DEFAULT_CHECKIN = '20:00:00';
export const DEFAULT_REMINDER = '09:00:00';
export const NOTIFICATION_DENIED_MESSAGE =
  'Turn on notifications for this app in iPhone Settings to get reminders.';

/** Per account: the evening reminder is a per-account setting, so the "asked" mark is too. */
function promptKey(userId: string): string {
  return `trackit.evening-checkin-prompted.${userId}`;
}
const HANDLED_RESPONSE_KEY = 'trackit.last-reminder-response';
const HORIZON_DAYS = 14;
const PER_GOAL_HORIZON = 7;
const MAX_PENDING = 60;
/** iOS keeps 64 scheduled notifications. The questionnaire only uses what the others leave. */
const IOS_PENDING_LIMIT = 64;
const LOOKBACK_DAYS = 62;
/** Gentle nudges (journey 10): every 8 days without opening the app, at most 5. */
const NUDGE_EVERY_DAYS = 8;
const NUDGE_COUNT = 5;
const NUDGE_FALLBACK_TIME = '20:00:00';

/** What a server push carries in `data` (claim_due_pushes, slice 17b). */
type PushData = {
  open?: unknown;
  connectionId?: unknown;
  otherId?: unknown;
  otherName?: unknown;
  groupId?: unknown;
  /** 'home': open the group home, not its chat (slice 14d, "<group> has an updated goal"). */
  show?: unknown;
};

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}

/** The chat a push is about, to hide it while that chat is on screen. */
function chatKeyFor(data: PushData | undefined): string | null {
  if (!data) {
    return null;
  }
  const connectionId = text(data.connectionId);
  if (data.open === 'chat' && connectionId) {
    return chatKey(connectionId);
  }
  const groupId = text(data.groupId);
  if (data.open === 'group' && groupId && data.show !== 'home') {
    return groupChatKey(groupId);
  }
  return null;
}

Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const data = notification.request.content.data as PushData | undefined;
    const hidden =
      isChatOpen(chatKeyFor(data)) || (data?.open === 'questionnaire' && onQuestionnaire());
    return {
      shouldShowBanner: !hidden,
      shouldShowList: !hidden,
      shouldPlaySound: !hidden,
      shouldSetBadge: false,
    };
  },
});

type Permission = 'granted' | 'denied' | 'undetermined';

type Note = {
  at: number;
  /** Empty: iOS shows the app name above the body. */
  title: string;
  body: string;
  identifier?: string;
  open?: 'do' | 'reflect' | 'questionnaire';
};

let ticket = 0;

function iosStatus(
  settings: Notifications.NotificationPermissionsStatus,
): Notifications.IosAuthorizationStatus | null {
  return settings.ios?.status ?? null;
}

function permissionFrom(
  settings: Notifications.NotificationPermissionsStatus,
): Permission {
  const ios = iosStatus(settings);
  if (ios != null) {
    if (ios === Notifications.IosAuthorizationStatus.NOT_DETERMINED) {
      return 'undetermined';
    }
    if (
      ios === Notifications.IosAuthorizationStatus.AUTHORIZED ||
      ios === Notifications.IosAuthorizationStatus.PROVISIONAL ||
      ios === Notifications.IosAuthorizationStatus.EPHEMERAL
    ) {
      return 'granted';
    }
    return 'denied';
  }
  if (settings.granted || settings.status === 'granted') {
    return 'granted';
  }
  if (settings.status === 'undetermined') {
    return 'undetermined';
  }
  return 'denied';
}

export async function notificationPermission(): Promise<Permission> {
  return permissionFrom(await Notifications.getPermissionsAsync());
}

/** Asks iOS when the choice is still open. Returns whether reminders may be scheduled. */
export async function ensureNotificationPermission(): Promise<boolean> {
  const current = await notificationPermission();
  if (current === 'granted') {
    return true;
  }
  if (current === 'denied') {
    return false;
  }
  const next = permissionFrom(
    await Notifications.requestPermissionsAsync({
      ios: { allowAlert: true, allowBadge: false, allowSound: true },
    }),
  );
  return next === 'granted';
}

/** Home's nudge card after a new goal. Never decides the onboarding Notification ask. */
export async function shouldOfferEveningPrompt(userId: string): Promise<boolean> {
  const seen = await AsyncStorage.getItem(promptKey(userId));
  if (seen) {
    return false;
  }
  const status = await notificationPermission();
  if (status !== 'undetermined') {
    await AsyncStorage.setItem(promptKey(userId), '1');
    return false;
  }
  return true;
}

export async function markEveningPromptAsked(userId: string): Promise<void> {
  await AsyncStorage.setItem(promptKey(userId), '1');
}

export async function cancelReminders(): Promise<void> {
  ticket += 1;
  questionnaireTapped = false;
  await Notifications.cancelAllScheduledNotificationsAsync();
  await dismissQuestionnaireReminders();
}

/** A questionnaire reminder opened the app, and the tabs are not on screen yet. */
let questionnaireTapped = false;

function onQuestionnaire(): boolean {
  return navigationRef.isReady() && navigationRef.getCurrentRoute()?.name === 'TesterQuestionnaire';
}

/** The form over You, so Done lands on You. Waits for the tabs when the tap started the app. */
function openQuestionnaire(): void {
  if (!navigationRef.isReady() || !navigationRef.getRootState()?.routeNames?.includes('You')) {
    questionnaireTapped = true;
    return;
  }
  questionnaireTapped = false;
  navigationRef.dispatch(
    CommonActions.navigate({
      name: 'You',
      params: { screen: 'TesterQuestionnaire', initial: false },
    }),
  );
}

/** Once the tabs are on screen: the form, if a questionnaire reminder is what opened the app. */
export function openTappedQuestionnaire(): void {
  if (questionnaireTapped) {
    openQuestionnaire();
  }
}

/** Takes questionnaire reminders already delivered out of Notification Center. */
async function dismissQuestionnaireReminders(): Promise<void> {
  try {
    const shown = await Notifications.getPresentedNotificationsAsync();
    for (const { request } of shown) {
      if (request.identifier.startsWith(QUESTIONNAIRE_ID_PREFIX)) {
        await Notifications.dismissNotificationAsync(request.identifier);
      }
    }
  } catch (error) {
    console.warn('Failed to dismiss questionnaire reminders', error);
  }
}

/** The form was submitted: its reminders go now and are never scheduled for this account again. */
export async function finishQuestionnaire(userId: string): Promise<void> {
  try {
    await saveQuestionnaireSubmitted(userId);
  } catch (error) {
    console.warn('Failed to save the questionnaire as submitted', error);
  }
  await dismissQuestionnaireReminders();
  // Cancels everything scheduled, stops a rebuild in progress, and puts the other reminders back.
  await rebuildReminders();
}

/**
 * The reflection reminder's tap: the reflect screen over the Progress tab (its default week: the
 * waiting week, else this week), so Back lands on Progress.
 */
export function openReflect(): void {
  if (!navigationRef.isReady()) {
    return;
  }
  navigationRef.dispatch(
    CommonActions.navigate({
      name: 'Progress',
      params: { screen: 'ReflectHub', initial: false },
    }),
  );
}

export function openDoToday(freshGoalId?: string): void {
  if (!navigationRef.isReady()) {
    return;
  }
  navigationRef.dispatch(
    CommonActions.navigate({
      name: 'Today',
      params: {
        screen: 'TodayMain',
        params: {
          focusToday: Date.now(),
          ...(freshGoalId ? { freshGoalId } : {}),
        },
      },
    }),
  );
}

/** A server push's tap (slice 17b): the chat, the Partner screen or the group, inside People. */
function openFromPush(data: PushData): void {
  if (!navigationRef.isReady()) {
    return;
  }
  const connectionId = text(data.connectionId);
  const otherId = text(data.otherId);
  const otherName = text(data.otherName) ?? 'Your partner';
  const groupId = text(data.groupId);
  let params: object = { screen: 'CommunityMain' };
  // Slice 14g: messages open the Chat tab, everything else the Overview tab. The push data is
  // unchanged, so app versions from before the tabs still open their own screens.
  if (data.open === 'chat' && connectionId) {
    params = {
      screen: 'Partner',
      initial: false,
      params: { connectionId, name: otherName, partnerId: otherId, tab: 'chat' },
    };
  } else if (data.open === 'partner' && connectionId) {
    params = {
      screen: 'Partner',
      initial: false,
      params: { connectionId, name: otherName, partnerId: otherId, tab: 'overview' },
    };
  } else if (data.open === 'group' && groupId && data.show === 'home') {
    params = { screen: 'Group', initial: false, params: { groupId, tab: 'overview' } };
  } else if (data.open === 'group' && groupId) {
    params = { screen: 'Group', initial: false, params: { groupId, tab: 'chat' } };
  }
  navigationRef.dispatch(CommonActions.navigate({ name: 'Community', params }));
}

const PUSH_OPENS = new Set(['chat', 'partner', 'group', 'people']);

export async function handleReminderResponse(
  response: Notifications.NotificationResponse | null,
): Promise<void> {
  const data = response?.notification.request.content.data as PushData | undefined;
  const open = data?.open;
  const isPush = typeof open === 'string' && PUSH_OPENS.has(open);
  if (!response || (!isPush && open !== 'do' && open !== 'reflect' && open !== 'questionnaire')) {
    return;
  }
  const id = response.notification.request.identifier;
  const seen = await AsyncStorage.getItem(HANDLED_RESPONSE_KEY);
  if (seen === id) {
    return;
  }
  await AsyncStorage.setItem(HANDLED_RESPONSE_KEY, id);
  if (isPush && data) {
    openFromPush(data);
    return;
  }
  if (open === 'reflect') {
    openReflect();
    return;
  }
  if (open === 'questionnaire') {
    if (await signedInUserId()) {
      openQuestionnaire();
    }
    return;
  }
  openDoToday();
}

function reflectionReminderId(day: string): string {
  return `reflection-${day}`;
}

/** Drops the reflection reminder for the week that contains today. The save flow will call this. */
export async function cancelThisWeeksReflectionReminder(): Promise<void> {
  try {
    const settings = await getSettings();
    const day = reflectionDateInWeek(todayLocal(), settings.weekStart, settings.reflectionDay);
    await Notifications.cancelScheduledNotificationAsync(reflectionReminderId(day));
  } catch (error) {
    console.warn('Failed to cancel reflection reminder', error);
  }
}

function atLocal(day: string, clock: string): Date | null {
  const parts = clockParts(clock);
  if (!parts) {
    return null;
  }
  const date = parseLocalDate(day);
  date.setHours(parts.hour, parts.minute, 0, 0);
  return date;
}

function plannedOn(goal: Goal, day: string): boolean {
  const weekday = parseLocalDate(day).getDay();
  return (goal.plannedDays ?? []).includes(weekday);
}

function monthTarget(goal: Goal): number | null {
  if (goal.targetAmount != null && goal.targetAmount > 0) {
    return goal.targetAmount;
  }
  const planned = goal.plannedDays?.length ?? 0;
  return planned > 0 ? planned : null;
}

function periodMet(
  goal: Goal,
  entries: GoalEntry[],
  day: string,
  weekStartsOn: WeekStart,
): boolean {
  const total = periodTotalAsOf(goal, entries, day, weekStartsOn);
  if (goal.repeatPeriod === 'month') {
    const target = monthTarget(goal);
    return target != null && total >= target;
  }
  const target = weekTargetFor(goal, day, weekStartsOn).target;
  return target != null && target > 0 && total >= target;
}

function repeatingStillLeft(
  goal: Goal,
  entries: GoalEntry[],
  day: string,
  weekStartsOn: WeekStart,
): boolean {
  return (
    isRepeating(goal) &&
    !isFinished(goal) &&
    startedOnOrBefore(goal, day) &&
    plannedOn(goal, day) &&
    !isDayComplete(goal, entries, day) &&
    !periodMet(goal, entries, day, weekStartsOn)
  );
}

function oneTimeOpen(goal: Goal, day: string, due: 'on-or-before' | 'on'): boolean {
  if (isRepeating(goal) || isFinished(goal) || !startedOnOrBefore(goal, day)) {
    return false;
  }
  const end = normalizeDateOnly(goal.targetEndDate);
  if (!end) {
    return false;
  }
  return due === 'on' ? end === day : end <= day;
}

/** Journey 11 wording. */
export function checkInText(count: number): string {
  return count === 1
    ? '1 thing left today. Got a minute?'
    : `${count} things left today. Got a minute?`;
}

function actionable(
  nodes: Goal[],
  childrenMap: Map<string | null, Goal[]>,
): Goal[] {
  const leaves = nodes.filter(
    (goal) => !isFinished(goal) && isLeaf(goal, childrenMap),
  );
  const ids = new Set(leaves.map((goal) => goal.id));
  const ordered: Goal[] = [];
  const seen = new Set<string>();
  const walk = (goal: Goal) => {
    seen.add(goal.id);
    if (ids.has(goal.id)) {
      ordered.push(goal);
    }
    for (const child of childrenMap.get(goal.id) ?? []) {
      walk(child);
    }
  };
  for (const root of childrenMap.get(null) ?? []) {
    walk(root);
  }
  for (const goal of leaves) {
    if (!seen.has(goal.id)) {
      ordered.push(goal);
    }
  }
  return ordered;
}

function goalReminderIdentifier(goalId: string, day: string): string {
  return `goal-${goalId}-${day}`;
}

/** One notification on each upcoming reflection weekday, at the reflection time. */
function reflectionNotes(
  reflectionTime: string,
  reflectionDay: number,
  today: string,
): Note[] {
  const notes: Note[] = [];
  for (let offset = 0; offset < HORIZON_DAYS; offset += 1) {
    const day = addDays(today, offset);
    if (parseLocalDate(day).getDay() !== reflectionDay) {
      continue;
    }
    const when = atLocal(day, reflectionTime);
    if (!when || when.getTime() <= Date.now()) {
      continue;
    }
    notes.push({
      at: when.getTime(),
      title: '',
      body: 'Your week is ready to look back on.',
      identifier: reflectionReminderId(day),
      open: 'reflect',
    });
  }
  return notes;
}

/** Repeating steps with planned days fire only then. Everything else fires every day. */
function remindOnDay(goal: Goal, day: string): boolean {
  if (!isRepeating(goal)) {
    return true;
  }
  return (goal.plannedDays ?? []).includes(parseLocalDate(day).getDay());
}

function perGoalNotes(
  nodes: Goal[],
  loaded: GoalEntry[],
  today: string,
  days: number,
  weekStartsOn: WeekStart,
): Note[] {
  const notes: Note[] = [];
  for (let offset = 0; offset < days; offset += 1) {
    const day = addDays(today, offset);
    for (const goal of nodes) {
      if (!goal.reminderTime || isFinished(goal)) {
        continue;
      }
      if (!remindOnDay(goal, day)) {
        continue;
      }
      if (day === today && isDoneForDay(goal, loaded, day, nodes, weekStartsOn)) {
        continue;
      }
      const when = atLocal(day, goal.reminderTime);
      if (!when || when.getTime() <= Date.now()) {
        continue;
      }
      notes.push({
        at: when.getTime(),
        title: '',
        body: `Time for: ${goal.title.trim() || 'Untitled'}`,
        identifier: goalReminderIdentifier(goal.id, day),
      });
    }
  }
  notes.sort((a, b) => a.at - b.at);
  return notes;
}

/** Fewer days, then a hard cap, so the pending list stays within room. */
function cappedPerGoalNotes(
  nodes: Goal[],
  loaded: GoalEntry[],
  today: string,
  weekStartsOn: WeekStart,
  room: number,
): Note[] {
  let days = PER_GOAL_HORIZON;
  let notes = perGoalNotes(nodes, loaded, today, days, weekStartsOn);
  while (notes.length > room && days > 1) {
    days -= 1;
    notes = perGoalNotes(nodes, loaded, today, days, weekStartsOn);
  }
  return notes.slice(0, room);
}

function nudgeId(index: number): string {
  return `nudge-${index}`;
}

/**
 * Gentle nudges: 8, 16, 24, 32 and 40 days from now. Every rebuild (each time the app opens)
 * pushes them back, so they only fire after a real lapse and stop after 5.
 */
function nudgeNotes(clock: string, today: string): Note[] {
  const notes: Note[] = [];
  for (let index = 1; index <= NUDGE_COUNT; index += 1) {
    const when = atLocal(addDays(today, NUDGE_EVERY_DAYS * index), clock);
    if (!when) {
      continue;
    }
    notes.push({
      at: when.getTime(),
      title: '',
      body: 'No rush. Your goals are right where you left them.',
      identifier: nudgeId(index),
    });
  }
  return notes;
}

/** From the session saved on the phone, so it works with no connection. */
async function signedInUserId(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? null;
}

async function collectNotes(): Promise<Note[]> {
  const { data } = await supabase.auth.getUser();
  if (!data.user) {
    return [];
  }
  const settings = await getSettings();
  const prefs = await getNotificationPrefs();
  const nodes = liveNodes(await getAllGoals());
  const today = todayLocal();
  const ids = nodes.map((goal) => goal.id);
  const loaded =
    ids.length > 0 ? await getEntries(ids, addDays(today, -LOOKBACK_DAYS), today) : [];

  const reflection = prefs.reflectionOn
    ? reflectionNotes(settings.reflectionTime, settings.reflectionDay, today)
    : [];
  const checkinOn = settings.reminderMode === 'daily' && settings.checkinTime != null;
  const hasOpenGoals = nodes.some((goal) => !isFinished(goal));
  const nudges =
    prefs.nudgesOn && hasOpenGoals
      ? nudgeNotes(checkinOn ? (settings.checkinTime ?? NUDGE_FALLBACK_TIME) : NUDGE_FALLBACK_TIME, today)
      : [];
  if (settings.reminderMode === 'per_goal') {
    const room = Math.max(0, MAX_PENDING - reflection.length - nudges.length);
    const goalNotes = cappedPerGoalNotes(nodes, loaded, today, settings.weekStart, room);
    return [...goalNotes, ...reflection, ...nudges].sort((a, b) => a.at - b.at);
  }

  const childrenMap = buildChildrenMap(nodes);
  const steps = actionable(nodes, childrenMap);
  const notes: Note[] = [];

  for (let offset = 0; offset < HORIZON_DAYS; offset += 1) {
    const day = addDays(today, offset);
    const entries = entriesOnOrBefore(loaded, day);
    if (settings.checkinTime) {
      const left = steps.filter(
        (goal) =>
          repeatingStillLeft(goal, entries, day, settings.weekStart) ||
          oneTimeOpen(goal, day, 'on-or-before'),
      );
      const when = atLocal(day, settings.checkinTime);
      if (left.length > 0 && when && when.getTime() > Date.now()) {
        notes.push({
          at: when.getTime(),
          title: '',
          body: checkInText(left.length),
        });
      }
    }
  }

  notes.push(...reflection);
  notes.sort((a, b) => a.at - b.at);
  return [...notes.slice(0, MAX_PENDING - nudges.length), ...nudges];
}

export async function rebuildReminders(): Promise<void> {
  const mine = ++ticket;
  try {
    // Day 0 starts at the first login, whether or not notifications are allowed yet.
    const userId = await signedInUserId();
    const dayZero = userId ? await questionnaireDayZero(userId) : null;
    const permitted = (await notificationPermission()) === 'granted';
    if (mine !== ticket) {
      return;
    }
    await Notifications.cancelAllScheduledNotificationsAsync();
    if (mine !== ticket || !permitted) {
      return;
    }
    const notes = await collectNotes().catch((error: unknown) => {
      console.warn('Failed to collect reminders', error);
      return [] as Note[];
    });
    if (userId && dayZero != null && !(await isQuestionnaireSubmitted(userId))) {
      const room = IOS_PENDING_LIMIT - notes.length;
      for (const note of questionnaireNotes(userId, dayZero, Date.now(), room, __DEV__)) {
        notes.push({ ...note, title: '', open: 'questionnaire' });
      }
    }
    if (mine !== ticket) {
      return;
    }
    for (const note of notes) {
      if (mine !== ticket) {
        return;
      }
      await Notifications.scheduleNotificationAsync({
        ...(note.identifier ? { identifier: note.identifier } : {}),
        content: {
          ...(note.title ? { title: note.title } : {}),
          body: note.body,
          data: { open: note.open ?? 'do' },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: new Date(note.at),
        },
      });
    }
  } catch (error) {
    console.warn('Failed to rebuild reminders', error);
  }
}

/** Drop today's per-goal notification for this goal and its ancestors once the day is done. */
export async function cancelTodayIfDone(goalId: string): Promise<void> {
  try {
    const settings = await getSettings();
    if (settings.reminderMode !== 'per_goal') {
      return;
    }
    const nodes = await getAllGoals();
    const byId = new Map(nodes.map((goal) => [goal.id, goal]));
    const chain: Goal[] = [];
    const seen = new Set<string>();
    let currentId: string | null = goalId;
    while (currentId && !seen.has(currentId)) {
      seen.add(currentId);
      const goal = byId.get(currentId);
      if (!goal) {
        break;
      }
      chain.push(goal);
      currentId = goal.parentId;
    }
    if (chain.length === 0) {
      return;
    }

    const today = todayLocal();
    const ids = new Set<string>();
    const childrenMap = buildChildrenMap(nodes);
    const collect = (id: string) => {
      if (ids.has(id)) {
        return;
      }
      ids.add(id);
      for (const child of childrenMap.get(id) ?? []) {
        collect(child.id);
      }
    };
    for (const goal of chain) {
      collect(goal.id);
    }
    const entries = await getEntries([...ids], addDays(today, -LOOKBACK_DAYS), today);
    for (const goal of chain) {
      if (!isDoneForDay(goal, entries, today, nodes, settings.weekStart)) {
        continue;
      }
      await Notifications.cancelScheduledNotificationAsync(
        goalReminderIdentifier(goal.id, today),
      );
    }
  } catch (error) {
    console.warn('Failed to cancel done reminders', error);
  }
}
