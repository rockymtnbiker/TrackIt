import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  Alert,
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type ScrollViewInstance,
} from 'react-native';
import { DatePickerModal } from '../../components/DatePickerModal';
import { GoalNameInput } from '../../components/goal/GoalNameInput';
import { PlanFields } from '../../components/goal/PlanFields';
import { GoalGroupLink } from '../../components/GoalGroupLink';
import { KeyboardSafe } from '../../components/KeyboardSafe';
import { MessageAboutGoal } from '../../components/MessageAboutGoal';
import { TimeWheelSheet } from '../../components/TimeWheelSheet';
import { useSettings } from '../../context/SettingsContext';
import { dateAtClock, normalizeClock } from '../../lib/clock';
import { DETAIL_LABELS } from '../../lib/goalDetailText';
import {
  formatTargetDate,
  shapeFromGoal,
  updatedRepeatFields,
  type GoalShape,
} from '../../lib/goalShape';
import type { GoalUpdates } from '../../lib/goalTreeApi';
import { unitChanged } from '../../lib/groupGoalShape';
import { parseLocalDate, toLocalDateString, todayLocal } from '../../lib/localDate';
import { WHY_HEADING, WHY_SUB, WHY_SUB_STEP } from '../../lib/newGoal';
import { pastLogsWarning } from '../../lib/pastLogsWarning';
import {
  DEFAULT_REMINDER,
  ensureNotificationPermission,
  NOTIFICATION_DENIED_MESSAGE,
} from '../../lib/reminders';
import { STEP_STATUS_LABEL, stepStatusOf } from '../../lib/stepStatus';
import { colors, radius, space, tap, text } from '../../theme';
import type { Goal, GoalEntry } from '../../types/goal';
import { formatTime } from '../../utils/formatTime';
import { locksFor, sendUpdates, STATUS_WORD } from './GoalDetailsTab';

type Draft = {
  title: string;
  why: string;
  notes: string;
  shape: GoalShape;
  /** Null while there is none; the row may then show the created date, which is not saved. */
  actualStart: string | null;
  actualEnd: string | null;
  targetStart: string | null;
  targetEnd: string | null;
  remindOn: boolean;
  reminderTime: string;
};

type DateField = 'actualStart' | 'actualEnd' | 'targetStart' | 'targetEnd';

const day = (value: string | null | undefined): string | null => value?.slice(0, 10) || null;

function draftFromGoal(goal: Goal): Draft {
  return {
    title: goal.title,
    why: goal.why ?? '',
    notes: goal.description ?? '',
    shape: shapeFromGoal(goal),
    actualStart: day(goal.actualStartDate),
    actualEnd: day(goal.actualEndDate),
    targetStart: day(goal.targetStartDate),
    targetEnd: day(goal.targetEndDate),
    remindOn: goal.reminderTime != null,
    reminderTime: goal.reminderTime ?? DEFAULT_REMINDER,
  };
}

/** Achieved, so its end date can be changed. A step marked No longer needed is not. */
function isAchievedNow(goal: Goal): boolean {
  return goal.status === 'achieved' && goal.skippedOn == null;
}

/** As GoalEditForm: no later than today, or the actual end when that is earlier. */
function actualStartMaximum(goal: Goal, draft: Draft): string {
  const today = todayLocal();
  const end = isAchievedNow(goal) ? draft.actualEnd : day(goal.actualEndDate);
  return end && end < today ? end : today;
}

/** What changed since the goal was loaded. A blank name keeps the old one. */
function changesFor(
  goal: Goal,
  draft: Draft,
  shapeDirty: boolean,
): { updates: GoalUpdates; blankTitle: boolean; unitBlocked: boolean } {
  const { connected, planLocked, nameLocked, titleLocked } = locksFor(goal);
  const today = todayLocal();
  const updates: GoalUpdates = {};
  const title = draft.title.trim();
  if (!titleLocked && title && title !== goal.title) {
    updates.title = title;
  }
  const why = draft.why.trim() || null;
  if (!nameLocked && why !== (goal.why ?? null)) {
    updates.why = why;
  }
  // Only steps show Notes here.
  const notes = draft.notes.trim() || null;
  if (goal.parentId != null && notes !== (goal.description?.trim() || null)) {
    updates.description = notes;
  }
  const capped = (value: string) => (value > today ? today : value);
  if (draft.actualStart && capped(draft.actualStart) !== day(goal.actualStartDate)) {
    updates.actualStartDate = capped(draft.actualStart);
  }
  if (isAchievedNow(goal) && draft.actualEnd && capped(draft.actualEnd) !== day(goal.actualEndDate)) {
    updates.actualEndDate = capped(draft.actualEnd);
  }
  if (draft.targetStart !== day(goal.targetStartDate)) {
    updates.targetStartDate = draft.targetStart;
  }
  let unitBlocked = false;
  if (!planLocked) {
    if (draft.targetEnd !== day(goal.targetEndDate)) {
      updates.targetEndDate = draft.targetEnd;
    }
    if (shapeDirty) {
      const fields = updatedRepeatFields(goal, draft.shape);
      if (connected && unitChanged(goal.unit, fields.unit)) {
        unitBlocked = true;
      } else {
        Object.assign(updates, fields);
      }
    }
  }
  const reminderTime = draft.remindOn
    ? (normalizeClock(draft.reminderTime) ?? DEFAULT_REMINDER)
    : null;
  if (reminderTime !== (goal.reminderTime ?? null)) {
    updates.reminderTime = reminderTime;
  }
  return { updates, blankTitle: !title, unitBlocked };
}

/**
 * Details for a goal and for a step: Name, Why, one card with the status and dates, the type, the
 * reminder, then (goals) sharing and the group goal, or (steps) Notes. Nothing is saved while he
 * is on the tab: leaving it (another tab, Back, another screen, the app going to the background)
 * saves every change in one updateGoal call.
 */
export function ItemDetailsTab({
  goal,
  nodes,
  entries,
  shareCard,
  bottomInset,
  showReminder = false,
  onChangeStatus,
  onSaved,
  onDelete,
}: {
  goal: Goal;
  nodes: Goal[];
  /** This goal's logs and those of the steps under it. */
  entries: GoalEntry[];
  /** The share card (GoalShareRow), on goals. */
  shareCard?: ReactNode;
  bottomInset: number;
  /** Opened from Settings to set the reminder: scroll to it. */
  showReminder?: boolean;
  onChangeStatus: () => void;
  onSaved: () => void;
  /** The delete confirm. `confirmed` runs once he taps Delete, `failed` if it fails. */
  onDelete: (hooks: { confirmed: () => void; failed: () => void }) => void;
}) {
  const { settings } = useSettings();
  const isStep = goal.parentId != null;
  const [draft, setDraft] = useState<Draft>(() => draftFromGoal(goal));
  const [dirty, setDirty] = useState(false);
  const [shapeDirty, setShapeDirty] = useState(false);
  const [picking, setPicking] = useState<DateField | null>(null);
  const [pickingTime, setPickingTime] = useState(false);
  const { connected, planLocked, nameLocked, titleLocked } = locksFor(goal);
  const hasSteps = nodes.some((item) => item.parentId === goal.id);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const reminderShown = useRef(false);

  // The latest values for the leave-time save, which runs from cleanups.
  const latest = useRef({ goal, draft, dirty, shapeDirty, onSaved });
  latest.current = { goal, draft, dirty, shapeDirty, onSaved };
  const deleting = useRef(false);
  const mounted = useRef(true);

  const flush = useCallback(() => {
    const current = latest.current;
    if (deleting.current || !current.dirty) {
      return;
    }
    // Clear first, so a second trigger (blur and unmount on Back) writes nothing.
    latest.current = { ...current, dirty: false, shapeDirty: false };
    const { updates, blankTitle, unitBlocked } = changesFor(
      current.goal,
      current.draft,
      current.shapeDirty,
    );
    if (unitBlocked) {
      Alert.alert('Disconnect first to change the unit.');
    }
    if (mounted.current) {
      setDirty(false);
      setShapeDirty(false);
      if (blankTitle || unitBlocked) {
        const saved = draftFromGoal(current.goal);
        setDraft((draftNow) => ({
          ...draftNow,
          title: blankTitle ? saved.title : draftNow.title,
          shape: unitBlocked ? saved.shape : draftNow.shape,
        }));
      }
    }
    if (Object.keys(updates).length > 0) {
      sendUpdates(current.goal.id, updates, current.onSaved);
    }
  }, []);

  // Leaving the tab (it unmounts) or the screen (Back unmounts, another screen blurs).
  useEffect(() => {
    mounted.current = true;
    return () => {
      flush();
      mounted.current = false;
    };
  }, [flush]);
  useFocusEffect(useCallback(() => () => flush(), [flush]));
  // The app going to the background.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'background') {
        flush();
      }
    });
    return () => subscription.remove();
  }, [flush]);

  useEffect(() => {
    if (!dirty) {
      setDraft(draftFromGoal(goal));
    }
    // Only follow the saved goal while there are no unsaved edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [goal]);

  const update = (changes: Partial<Draft>) => {
    setDraft((current) => ({ ...current, ...changes }));
    setDirty(true);
  };

  // A new type or unit changes how past logs read, so it asks first (once for the same effect).
  const changeShape = (changes: Partial<GoalShape>, applied?: () => void) => {
    const next = { ...draft.shape, ...changes };
    const apply = () => {
      setDraft((current) => ({ ...current, shape: { ...current.shape, ...changes } }));
      setDirty(true);
      setShapeDirty(true);
      applied?.();
    };
    const asks =
      next.kind !== draft.shape.kind || next.unit.trim() !== draft.shape.unit.trim();
    const warning = asks ? pastLogsWarning(goal, next, nodes, entries) : null;
    const already = warning ? pastLogsWarning(goal, draft.shape, nodes, entries) : null;
    const sameEffect =
      warning?.message === already?.message ||
      (warning?.key === already?.key && (warning?.key === 'zero' || warning?.key === 'hidden'));
    if (!warning || sameEffect) {
      apply();
      return;
    }
    Alert.alert(warning.title, warning.message, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Change', onPress: apply },
    ]);
  };

  const setReminder = async (clock: string | null) => {
    setPickingTime(false);
    if (clock == null) {
      update({ remindOn: false });
      return;
    }
    update({ remindOn: true, reminderTime: clock });
    const granted = await ensureNotificationPermission();
    if (!granted) {
      Alert.alert('Notifications', NOTIFICATION_DENIED_MESSAGE);
    }
  };

  const today = todayLocal();
  const stepStatus = stepStatusOf(goal);
  const statusWord = isStep ? STEP_STATUS_LABEL[stepStatus] : STATUS_WORD[goal.status];
  const statusAchieved = isStep ? stepStatus === 'achieved' : goal.status === 'achieved';
  const statusMuted = isStep
    ? stepStatus === 'pending' || stepStatus === 'skipped'
    : goal.status === 'closed';
  const achieved = isAchievedNow(goal);
  const shownStart =
    draft.actualStart ?? (goal.status === 'pending' ? null : day(goal.createdDate));
  const shownEnd = achieved ? draft.actualEnd : goal.status === 'closed' ? day(goal.actualEndDate) : null;
  // Steps follow the version 1 step screen: the time is set only when reminders are Per goal.
  const reminderLocked = isStep && settings.reminderMode !== 'per_goal';
  const whySub = isStep ? WHY_SUB_STEP : WHY_SUB;

  const dateRow = (
    field: DateField,
    label: string,
    value: string | null,
    options: { disabled?: boolean; clear?: boolean } = {},
  ) => (
    <View style={[styles.row, styles.divided]}>
      <Text style={styles.rowLabel}>{label}</Text>
      <Pressable
        onPress={() => setPicking(field)}
        disabled={options.disabled}
        accessibilityRole="button"
        accessibilityLabel={`${label}, ${value ? formatTargetDate(value) : 'none'}`}
        accessibilityState={{ disabled: options.disabled === true }}
        style={({ pressed }) => [styles.rowPress, pressed && styles.pressed]}
      >
        <Text style={[styles.rowValue, styles.flex, !value && styles.muted]}>
          {value ? formatTargetDate(value) : options.disabled ? 'None' : 'Pick a date'}
        </Text>
        {value && options.clear && !options.disabled ? null : (
          <Ionicons name="calendar-outline" size={18} color={colors.muted} />
        )}
      </Pressable>
      {value && options.clear && !options.disabled ? (
        <Pressable
          onPress={() => update({ [field]: null })}
          accessibilityRole="button"
          accessibilityLabel={`Clear ${label.toLowerCase()}`}
          style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
        >
          <Ionicons name="close-circle" size={20} color={colors.muted} />
        </Pressable>
      ) : null}
    </View>
  );

  const confirmDate = (field: DateField, date: Date) => {
    setPicking(null);
    const picked = toLocalDateString(date);
    if (field === 'actualStart' && picked > actualStartMaximum(goal, draft)) {
      Alert.alert("Actual start can't be after the end date.");
      return;
    }
    if (field === 'actualEnd' && draft.actualStart && picked < draft.actualStart) {
      Alert.alert("The end date can't be before the actual start.");
      return;
    }
    update({ [field]: picked });
  };

  const picker = () => {
    if (!picking) {
      return null;
    }
    const value = picking === 'actualStart' ? shownStart : draft[picking];
    const labels: Record<DateField, string> = {
      actualStart: DETAIL_LABELS.started,
      actualEnd: DETAIL_LABELS.actualEnd,
      targetStart: DETAIL_LABELS.targetStart,
      targetEnd: DETAIL_LABELS.targetEnd,
    };
    const minimum =
      picking === 'targetEnd'
        ? today
        : picking === 'actualEnd' && draft.actualStart && draft.actualStart <= today
          ? draft.actualStart
          : null;
    const maximum =
      picking === 'actualStart'
        ? actualStartMaximum(goal, draft)
        : picking === 'actualEnd'
          ? today
          : null;
    return (
      <DatePickerModal
        title={labels[picking]}
        value={value ? parseLocalDate(value) : null}
        minimumDate={minimum ? parseLocalDate(minimum) : undefined}
        maximumDate={maximum ? parseLocalDate(maximum) : undefined}
        rollForward={picking === 'targetEnd'}
        onConfirm={(date) => confirmDate(picking, date)}
        onCancel={() => setPicking(null)}
      />
    );
  };

  return (
    <KeyboardSafe style={styles.flex} keyboardVerticalOffset={0}>
      <ScrollView
        ref={scrollRef}
        style={styles.flex}
        contentContainerStyle={[styles.content, { paddingBottom: bottomInset + space.xl }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        <View style={styles.card}>
          <View style={styles.row}>
            <Text style={styles.nameLabel}>Name</Text>
            <GoalNameInput
              value={draft.title}
              onChangeText={(title) => update({ title })}
              editable={!titleLocked}
              style={[styles.nameInput, titleLocked && styles.muted]}
              accessibilityLabel="Name"
            />
          </View>
        </View>
        {connected ? <Text style={styles.note}>Disconnect to rename.</Text> : null}

        <View>
          <Text style={styles.whyHeading}>{WHY_HEADING}</Text>
          <Text style={styles.whySub}>{whySub}</Text>
          <TextInput
            value={draft.why}
            onChangeText={(why) => update({ why })}
            editable={!nameLocked}
            style={[styles.box, nameLocked && styles.muted]}
            multiline
            accessibilityLabel={`${WHY_HEADING} ${whySub}`}
          />
        </View>
        {nameLocked ? <Text style={styles.note}>Set by the group goal.</Text> : null}

        <View style={styles.card}>
          <View style={styles.row}>
            <Text style={styles.rowLabel}>{DETAIL_LABELS.status}</Text>
            <Pressable
              onPress={() => {
                // Save the edits first: a status change reloads the goal.
                flush();
                onChangeStatus();
              }}
              accessibilityRole="button"
              accessibilityLabel={`Status ${statusWord}. Tap to change.`}
              style={({ pressed }) => [styles.rowPress, pressed && styles.pressed]}
            >
              <View
                style={[
                  styles.statusPill,
                  statusAchieved && styles.statusPillAchieved,
                  statusMuted && styles.statusPillMuted,
                ]}
              >
                <Text
                  style={[
                    styles.statusText,
                    statusAchieved && styles.statusTextAchieved,
                    statusMuted && styles.muted,
                  ]}
                >
                  {statusWord}
                </Text>
              </View>
            </Pressable>
          </View>
          {dateRow('actualStart', DETAIL_LABELS.started, shownStart)}
          {achieved ? (
            dateRow('actualEnd', DETAIL_LABELS.actualEnd, shownEnd)
          ) : (
            <View style={[styles.row, styles.divided]}>
              <Text style={styles.rowLabel}>{DETAIL_LABELS.actualEnd}</Text>
              <Text style={[styles.rowValue, styles.rowInset, !shownEnd && styles.muted]}>
                {shownEnd ? formatTargetDate(shownEnd) : 'Set when marked done'}
              </Text>
            </View>
          )}
          {dateRow('targetStart', DETAIL_LABELS.targetStart, draft.targetStart, { clear: true })}
          {dateRow('targetEnd', DETAIL_LABELS.targetEnd, draft.targetEnd, {
            clear: true,
            disabled: planLocked,
          })}
        </View>

        {planLocked ? (
          <View style={styles.card}>
            <View style={styles.row}>
              <Text style={styles.rowLabel}>Type</Text>
              <Text style={[styles.rowValue, styles.rowInset, styles.muted]}>
                Set by the group goal.
              </Text>
            </View>
          </View>
        ) : (
          <PlanFields
            goal={goal}
            shape={draft.shape}
            hasSteps={hasSteps}
            connected={connected}
            onChange={changeShape}
          />
        )}

        <View
          onLayout={(event) => {
            if (showReminder && !reminderShown.current) {
              reminderShown.current = true;
              const { y } = event.nativeEvent.layout;
              scrollRef.current?.scrollTo({ y: Math.max(0, y - space.md), animated: true });
            }
          }}
        >
          <View style={[styles.card, reminderLocked && styles.locked]}>
            <View style={styles.row}>
              <Text style={styles.rowLabel}>Reminder</Text>
              <Pressable
                onPress={() => setPickingTime(true)}
                disabled={reminderLocked}
                accessibilityRole="button"
                accessibilityState={{ disabled: reminderLocked }}
                accessibilityLabel={
                  draft.remindOn
                    ? `Reminder, ${formatTime(dateAtClock(draft.reminderTime, 9, 0))}`
                    : 'Reminder, off'
                }
                style={({ pressed }) => [styles.rowPress, pressed && styles.pressed]}
              >
                <Text style={[styles.rowValue, styles.flex]}>
                  {draft.remindOn ? formatTime(dateAtClock(draft.reminderTime, 9, 0)) : 'Off'}
                </Text>
                <Ionicons name="chevron-forward" size={16} color={colors.muted} />
              </Pressable>
            </View>
          </View>
          {reminderLocked ? (
            <Text style={[styles.note, styles.noteGap]}>
              {"You're on one daily check-in. Change in Settings."}
            </Text>
          ) : null}
        </View>

        {isStep ? (
          <>
            <View style={styles.card}>
              <View style={[styles.row, styles.rowTop]}>
                <Text style={[styles.rowLabel, styles.topLabel]}>{DETAIL_LABELS.notes}</Text>
                <TextInput
                  value={draft.notes}
                  onChangeText={(notes) => update({ notes })}
                  placeholder="Optional"
                  placeholderTextColor={colors.muted}
                  multiline
                  style={styles.notesInput}
                  accessibilityLabel="Notes"
                />
              </View>
            </View>
            <MessageAboutGoal goalId={goal.id} isStep />
          </>
        ) : (
          <>
            {shareCard}
            <GoalGroupLink goal={goal} onChanged={onSaved} labelLeft />
          </>
        )}

        <Pressable
          onPress={() =>
            onDelete({
              confirmed: () => {
                deleting.current = true;
              },
              failed: () => {
                deleting.current = false;
              },
            })
          }
          accessibilityRole="button"
          style={({ pressed }) => [styles.deleteLink, pressed && styles.pressed]}
        >
          <Text style={styles.deleteText}>{isStep ? 'Delete step' : 'Delete goal'}</Text>
        </Pressable>
      </ScrollView>

      {picker()}
      <TimeWheelSheet
        visible={pickingTime}
        title="Reminder time"
        subtitle="Used when reminders are set to Per goal."
        value={draft.remindOn ? draft.reminderTime : null}
        fallbackHour={9}
        onClose={() => setPickingTime(false)}
        onRemove={draft.remindOn ? () => void setReminder(null) : undefined}
        onDone={(clock) => void setReminder(clock)}
      />
    </KeyboardSafe>
  );
}

const LABEL_WIDTH = 104;

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  content: {
    paddingHorizontal: space.lg,
    gap: space.md,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: tap,
  },
  rowTop: {
    alignItems: 'flex-start',
  },
  divided: {
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  rowLabel: {
    ...text.body,
    color: colors.muted,
    width: LABEL_WIDTH,
    paddingLeft: space.md,
  },
  topLabel: {
    paddingTop: space.md,
  },
  nameLabel: {
    ...text.body,
    color: colors.muted,
    paddingLeft: space.md,
  },
  nameInput: {
    flex: 1,
    fontSize: 16,
    color: colors.text,
    minHeight: tap,
    paddingHorizontal: space.md,
  },
  rowPress: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: tap,
    paddingHorizontal: space.md,
  },
  rowInset: {
    flex: 1,
    paddingHorizontal: space.md,
  },
  rowValue: {
    ...text.body,
    color: colors.text,
  },
  muted: {
    color: colors.muted,
  },
  iconButton: {
    width: tap,
    height: tap,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statusPill: {
    minHeight: 32,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    backgroundColor: colors.blueTint,
    justifyContent: 'center',
  },
  statusPillAchieved: {
    backgroundColor: colors.green,
  },
  statusPillMuted: {
    backgroundColor: colors.line,
  },
  statusText: {
    ...text.pill,
    color: colors.blueText,
  },
  statusTextAchieved: {
    color: colors.card,
  },
  whyHeading: {
    ...text.rowTitle,
    color: colors.text,
  },
  whySub: {
    ...text.rowSub,
    color: colors.muted,
    marginBottom: space.sm,
  },
  box: {
    fontSize: 16,
    color: colors.text,
    backgroundColor: colors.card,
    borderRadius: radius.md,
    padding: space.md,
    minHeight: 72,
    textAlignVertical: 'top',
  },
  notesInput: {
    flex: 1,
    fontSize: 16,
    color: colors.text,
    minHeight: 72,
    paddingHorizontal: space.md,
    paddingTop: space.md,
    paddingBottom: space.md,
    textAlignVertical: 'top',
  },
  note: {
    ...text.rowSub,
    color: colors.muted,
  },
  noteGap: {
    marginTop: space.sm,
  },
  locked: {
    opacity: 0.5,
  },
  // As "Delete account" on Settings.
  deleteLink: {
    height: tap,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space.md,
  },
  deleteText: {
    fontSize: 14,
    color: colors.muted,
  },
  pressed: {
    opacity: 0.7,
  },
});
