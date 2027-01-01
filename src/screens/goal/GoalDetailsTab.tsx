import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { DatePickerModal } from '../../components/DatePickerModal';
import { GoalNameInput } from '../../components/goal/GoalNameInput';
import { RepeatFields } from '../../components/goal/RepeatFields';
import { GoalGroupLink } from '../../components/GoalGroupLink';
import { KeyboardSafe } from '../../components/KeyboardSafe';
import { TimeWheelSheet } from '../../components/TimeWheelSheet';
import { dateAtClock, normalizeClock } from '../../lib/clock';
import {
  formatTargetDate,
  shapeFromGoal,
  updatedRepeatFields,
  type GoalShape,
} from '../../lib/goalShape';
import { DETAIL_LABELS } from '../../lib/goalDetailText';
import { updateGoal, type GoalUpdates } from '../../lib/goalTreeApi';
import { unitChanged } from '../../lib/groupGoalShape';
import { WHY_LABEL } from '../../lib/newGoal';
import { trackGoalSave } from '../../lib/pendingGoalSaves';
import { parseLocalDate, toLocalDateString, todayLocal } from '../../lib/localDate';
import {
  DEFAULT_REMINDER,
  ensureNotificationPermission,
  NOTIFICATION_DENIED_MESSAGE,
} from '../../lib/reminders';
import { colors, radius, space, tap, text } from '../../theme';
import type { Goal, GoalStatus } from '../../types/goal';
import { formatTime } from '../../utils/formatTime';

type Draft = {
  title: string;
  why: string;
  shape: GoalShape;
  /** Null while the goal has none; the row then shows the created date, which is not saved. */
  startedDate: string | null;
  targetDate: string | null;
  remindOn: boolean;
  reminderTime: string;
};

function draftFromGoal(goal: Goal): Draft {
  return {
    title: goal.title,
    why: goal.why ?? '',
    shape: shapeFromGoal(goal),
    startedDate: goal.actualStartDate ? goal.actualStartDate.slice(0, 10) : null,
    targetDate: goal.targetEndDate ? goal.targetEndDate.slice(0, 10) : null,
    remindOn: goal.reminderTime != null,
    reminderTime: goal.reminderTime ?? DEFAULT_REMINDER,
  };
}

export const STATUS_WORD: Record<GoalStatus, string> = {
  pending: 'Pending',
  active: 'Active',
  achieved: 'Achieved',
  closed: 'Closed',
};

/** As GoalEditForm: Started cannot be after today, or after the end date when that is set. */
function startedMaximum(goal: Goal): string {
  const today = todayLocal();
  const end = goal.actualEndDate?.slice(0, 10);
  return end && end < today ? end : today;
}

/** Locks from the group link (see the comments where they are used). */
export function locksFor(goal: Goal) {
  const connected = goal.groupGoalId != null && goal.groupLink === 'connected';
  const nameLocked = goal.groupLink === 'copy';
  return {
    connected,
    planLocked: goal.groupGoalId != null && !connected,
    nameLocked,
    titleLocked: nameLocked || connected,
  };
}

/**
 * What changed between the draft and the saved goal. A blank name keeps the old name; a unit
 * change on a connected goal is held back (unitBlocked) while the rest still saves.
 */
function changesFor(
  goal: Goal,
  draft: Draft,
  shapeDirty: boolean,
): { updates: GoalUpdates; blankTitle: boolean; unitBlocked: boolean } {
  const { connected, planLocked, nameLocked, titleLocked } = locksFor(goal);
  const updates: GoalUpdates = {};
  const title = draft.title.trim();
  if (!titleLocked && title && title !== goal.title) {
    updates.title = title;
  }
  if (!nameLocked) {
    const why = draft.why.trim() || null;
    if (why !== (goal.why ?? null)) {
      updates.why = why;
    }
  }
  // Started is the member's own, also on a group goal (as GoalEditForm).
  if (draft.startedDate) {
    const today = todayLocal();
    const started = draft.startedDate > today ? today : draft.startedDate;
    if (started !== (goal.actualStartDate?.slice(0, 10) ?? null)) {
      updates.actualStartDate = started;
    }
  }
  let unitBlocked = false;
  if (!planLocked) {
    if (draft.targetDate !== (goal.targetEndDate?.slice(0, 10) ?? null)) {
      updates.targetEndDate = draft.targetDate;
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

/** One updateGoal call; a failure says so and offers to try again. */
export function sendUpdates(goalId: string, updates: GoalUpdates, onSaved: () => void) {
  trackGoalSave(updateGoal(goalId, updates))
    .then(onSaved)
    .catch((error: unknown) => {
      Alert.alert(
        'Could not save your changes',
        error instanceof Error ? error.message : 'Please try again.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Try again', onPress: () => sendUpdates(goalId, updates, onSaved) },
        ],
      );
    });
}

/**
 * Details tab while reflecting on a week; otherwise the goal and step screens use ItemDetailsTab.
 * (Boards 9 and 57): Status, Name, Why, Repeats, Started, Target date, Reminder,
 * sharing and Group goal. Normal mode saves nothing while he is on the tab: leaving it (another tab, Back,
 * another screen, the app going to the background) saves every change in one updateGoal call,
 * and Delete sits at the bottom. The same while reflecting (Dec 16: one goal page).
 */
export function GoalDetailsTab({
  goal,
  shareCard,
  bottomInset,
  onChangeStatus,
  onSaved,
  onDelete,
}: {
  goal: Goal;
  /** The share card (GoalShareRow). */
  shareCard?: ReactNode;
  bottomInset: number;
  onChangeStatus: () => void;
  onSaved: () => void;
  /** The delete confirm. `confirmed` runs once he taps Delete, `failed` if it fails. */
  onDelete?: (hooks: { confirmed: () => void; failed: () => void }) => void;
}) {
  const [draft, setDraft] = useState<Draft>(() => draftFromGoal(goal));
  const [dirty, setDirty] = useState(false);
  const [shapeDirty, setShapeDirty] = useState(false);
  const [pickingStarted, setPickingStarted] = useState(false);
  const [pickingDate, setPickingDate] = useState(false);
  const [pickingTime, setPickingTime] = useState(false);
  // A group copy's plan, name and why come from the group. Slice 14e: a connected goal's plan
  // stays the member's own (only its unit is held while it is connected).
  // Slice B: while connected, the name is the group goal's name.
  const { connected, planLocked, nameLocked, titleLocked } = locksFor(goal);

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

  const startedShown = draft.startedDate ?? (goal.createdDate.slice(0, 10) || null);

  const statusDone = goal.status === 'achieved';
  const statusClosed = goal.status === 'closed';

  return (
    <KeyboardSafe style={styles.flex} keyboardVerticalOffset={0}>
      <ScrollView
        style={styles.flex}
        contentContainerStyle={[styles.content, { paddingBottom: bottomInset + space.xl }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        <View style={styles.row}>
          <Text style={styles.rowLabel}>Status</Text>
          <Pressable
            onPress={onChangeStatus}
            accessibilityRole="button"
            accessibilityLabel={`Status ${STATUS_WORD[goal.status]}. Tap to change.`}
            style={({ pressed }) => [
              styles.statusPill,
              statusDone && styles.statusPillAchieved,
              statusClosed && styles.statusPillClosed,
              pressed && styles.pressed,
            ]}
          >
            <Text
              style={[
                styles.statusText,
                statusDone && styles.statusTextAchieved,
                statusClosed && styles.statusTextClosed,
              ]}
            >
              {STATUS_WORD[goal.status]}
            </Text>
          </Pressable>
        </View>

        <Text style={styles.label}>Name</Text>
        <GoalNameInput
          value={draft.title}
          onChangeText={(title) => update({ title })}
          editable={!titleLocked}
          style={[styles.input, titleLocked && styles.inputLocked]}
          accessibilityLabel="Name"
        />
        {connected ? <Text style={styles.note}>Disconnect to rename.</Text> : null}

        <Text style={styles.label}>{WHY_LABEL}</Text>
        <TextInput
          value={draft.why}
          onChangeText={(why) => update({ why })}
          editable={!nameLocked}
          style={[styles.input, styles.multiline, nameLocked && styles.inputLocked]}
          multiline
          accessibilityLabel={WHY_LABEL}
        />
        {nameLocked ? <Text style={styles.note}>Set by the group goal.</Text> : null}

        <Text style={styles.label}>Repeats</Text>
        {planLocked ? (
          <Text style={styles.note}>Set by the group goal.</Text>
        ) : draft.shape.kind === 'once' ? (
          <View style={styles.row}>
            <Text style={[styles.rowValue, styles.rowInset]}>One time</Text>
          </View>
        ) : (
          <View style={styles.repeatBox}>
            <RepeatFields
              shape={draft.shape}
              onChange={(changes) => {
                update({ shape: { ...draft.shape, ...changes } });
                setShapeDirty(true);
              }}
            />
          </View>
        )}

        <Text style={styles.label}>{DETAIL_LABELS.started}</Text>
        <View style={styles.row}>
          <Pressable
            onPress={() => setPickingStarted(true)}
            accessibilityRole="button"
            accessibilityLabel={
              startedShown
                ? `${DETAIL_LABELS.started}, ${formatTargetDate(startedShown)}`
                : `${DETAIL_LABELS.started}, none`
            }
            style={({ pressed }) => [styles.rowPress, pressed && styles.pressed]}
          >
            <Ionicons name="calendar-outline" size={18} color={colors.muted} />
            <Text style={[styles.rowValue, styles.flex]}>
              {startedShown ? formatTargetDate(startedShown) : 'None'}
            </Text>
          </Pressable>
        </View>

        <Text style={styles.label}>Target date</Text>
        <View style={styles.row}>
          <Pressable
            onPress={() => setPickingDate(true)}
            disabled={planLocked}
            accessibilityRole="button"
            accessibilityLabel={
              draft.targetDate
                ? `Target date, ${formatTargetDate(draft.targetDate)}`
                : 'Target date, none'
            }
            style={({ pressed }) => [styles.rowPress, pressed && styles.pressed]}
          >
            <Ionicons name="calendar-outline" size={18} color={colors.muted} />
            <Text style={[styles.rowValue, styles.flex]}>
              {draft.targetDate ? formatTargetDate(draft.targetDate) : 'None'}
            </Text>
          </Pressable>
          {draft.targetDate && !planLocked ? (
            <Pressable
              onPress={() => update({ targetDate: null })}
              accessibilityRole="button"
              accessibilityLabel="Clear target date"
              style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}
            >
              <Ionicons name="close-circle" size={20} color={colors.muted} />
            </Pressable>
          ) : null}
        </View>

        <Text style={styles.label}>Reminder</Text>
        <View style={styles.row}>
          <Pressable
            onPress={() => setPickingTime(true)}
            accessibilityRole="button"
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

        {shareCard ? <View style={styles.shareCard}>{shareCard}</View> : null}

        <GoalGroupLink goal={goal} onChanged={onSaved} />

        {onDelete ? (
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
            <Text style={styles.deleteText}>
              {goal.parentId != null ? 'Delete step' : 'Delete goal'}
            </Text>
          </Pressable>
        ) : null}
      </ScrollView>

      {pickingStarted ? (
        <DatePickerModal
          title={DETAIL_LABELS.started}
          value={startedShown ? parseLocalDate(startedShown) : null}
          maximumDate={parseLocalDate(startedMaximum(goal))}
          onConfirm={(date) => {
            setPickingStarted(false);
            const started = toLocalDateString(date);
            if (started > startedMaximum(goal)) {
              Alert.alert("Actual start can't be after the end date.");
              return;
            }
            update({ startedDate: started });
          }}
          onCancel={() => setPickingStarted(false)}
        />
      ) : null}
      {pickingDate ? (
        <DatePickerModal
          title="Target date"
          value={draft.targetDate ? parseLocalDate(draft.targetDate) : null}
          minimumDate={parseLocalDate(todayLocal())}
          rollForward
          onConfirm={(date) => {
            setPickingDate(false);
            update({ targetDate: toLocalDateString(date) });
          }}
          onCancel={() => setPickingDate(false)}
        />
      ) : null}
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

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  content: {
    paddingHorizontal: space.lg,
  },
  label: {
    ...text.label,
    color: colors.muted,
    marginTop: space.lg,
    marginBottom: space.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.card,
    borderRadius: radius.md,
    minHeight: tap,
  },
  rowLabel: {
    ...text.rowTitle,
    color: colors.text,
    flex: 1,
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
  // The same inset as the text in the other cards (rowPress).
  rowInset: {
    paddingHorizontal: space.md,
  },
  rowPadded: {
    paddingHorizontal: space.md,
    paddingVertical: space.sm,
  },
  rowValue: {
    ...text.body,
    color: colors.text,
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
    marginRight: space.sm,
    marginVertical: space.sm,
    borderRadius: radius.pill,
    backgroundColor: colors.blueTint,
    justifyContent: 'center',
  },
  statusPillAchieved: {
    backgroundColor: colors.green,
  },
  statusText: {
    ...text.pill,
    color: colors.blueText,
  },
  statusTextAchieved: {
    color: colors.card,
  },
  // Closed: the Past goals badge colors (gray, muted text).
  statusPillClosed: {
    backgroundColor: colors.line,
  },
  statusTextClosed: {
    color: colors.muted,
  },
  input: {
    ...text.body,
    fontSize: 16,
    color: colors.text,
    backgroundColor: colors.card,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    minHeight: tap,
  },
  inputLocked: {
    color: colors.muted,
  },
  multiline: {
    minHeight: 72,
    textAlignVertical: 'top',
  },
  repeatBox: {
    marginTop: -space.lg,
  },
  note: {
    ...text.rowSub,
    color: colors.muted,
    marginTop: space.sm,
  },
  linkButton: {
    minHeight: tap,
    minWidth: tap,
    paddingHorizontal: space.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  link: {
    ...text.pill,
    color: colors.blueText,
  },
  saveButton: {
    marginTop: space.xl,
    minHeight: 52,
    borderRadius: radius.pill,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveButtonDisabled: {
    backgroundColor: colors.blueBorder,
  },
  saveText: {
    ...text.button,
    color: colors.card,
  },
  shareCard: {
    marginTop: space.lg,
  },
  // As "Delete account" on Settings.
  deleteLink: {
    height: tap,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space.xl,
  },
  deleteText: {
    fontSize: 14,
    color: colors.muted,
  },
  pressed: {
    opacity: 0.7,
  },
});
