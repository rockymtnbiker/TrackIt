import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { DatePickerModal } from '../../components/DatePickerModal';
import { RepeatFields } from '../../components/goal/RepeatFields';
import { useGroupGoalLabels } from '../../components/GroupGoalTag';
import { KeyboardSafe } from '../../components/KeyboardSafe';
import { TimePickerModal } from '../../components/TimePickerModal';
import { useSettings } from '../../context/SettingsContext';
import { clockFromDate, dateAtClock, normalizeClock } from '../../lib/clock';
import {
  formatTargetDate,
  repeatFieldsFor,
  shapeFromGoal,
  type GoalShape,
} from '../../lib/goalShape';
import { updateGoal, type GoalUpdates } from '../../lib/goalTreeApi';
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
  targetDate: string | null;
  remindOn: boolean;
  reminderTime: string;
};

function draftFromGoal(goal: Goal): Draft {
  return {
    title: goal.title,
    why: goal.why ?? '',
    shape: shapeFromGoal(goal),
    targetDate: goal.targetEndDate ? goal.targetEndDate.slice(0, 10) : null,
    remindOn: goal.reminderTime != null,
    reminderTime: goal.reminderTime ?? DEFAULT_REMINDER,
  };
}

const STATUS_WORD: Record<GoalStatus, string> = {
  pending: 'Pending',
  active: 'Active',
  achieved: 'Achieved',
  closed: 'Closed',
};

/**
 * Details tab (boards 9 and 57): Status, Name, Why, Repeats, Target date, Reminder, Shared with
 * and Group goal. Edits wait for Save and go through the version 1 save (updateGoal).
 */
export function GoalDetailsTab({
  goal,
  sharedNames,
  bottomInset,
  onChangeStatus,
  onChangeSharing,
  onSaved,
}: {
  goal: Goal;
  sharedNames: string[];
  bottomInset: number;
  onChangeStatus: () => void;
  onChangeSharing: () => void;
  onSaved: () => void;
}) {
  const { settings } = useSettings();
  const [draft, setDraft] = useState<Draft>(() => draftFromGoal(goal));
  const [dirty, setDirty] = useState(false);
  const [shapeDirty, setShapeDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pickingDate, setPickingDate] = useState(false);
  const [pickingTime, setPickingTime] = useState(false);
  const labels = useGroupGoalLabels([goal.groupGoalId]);
  const groupLabel = goal.groupGoalId ? labels.get(goal.groupGoalId) : undefined;

  // A group goal's plan comes from the group (version 1 rule); a group copy's name and why too.
  const planLocked = goal.groupGoalId != null;
  const nameLocked = goal.groupLink === 'copy';
  const reminderLocked = settings.reminderMode !== 'per_goal';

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

  const setReminder = async (on: boolean) => {
    if (!on) {
      update({ remindOn: false });
      return;
    }
    const granted = await ensureNotificationPermission();
    if (!granted) {
      Alert.alert('Notifications', NOTIFICATION_DENIED_MESSAGE);
    }
    update({ remindOn: true });
  };

  const save = async () => {
    const title = draft.title.trim();
    if (!title) {
      Alert.alert('Add a name', 'A goal needs a name.');
      return;
    }
    const updates: GoalUpdates = {};
    if (!nameLocked) {
      if (title !== goal.title) {
        updates.title = title;
      }
      const why = draft.why.trim() || null;
      if (why !== (goal.why ?? null)) {
        updates.why = why;
      }
    }
    if (!planLocked) {
      if (draft.targetDate !== (goal.targetEndDate?.slice(0, 10) ?? null)) {
        updates.targetEndDate = draft.targetDate;
      }
      if (shapeDirty) {
        Object.assign(updates, repeatFieldsFor(draft.shape));
      }
    }
    const reminderTime = draft.remindOn
      ? (normalizeClock(draft.reminderTime) ?? DEFAULT_REMINDER)
      : null;
    if (!reminderLocked && reminderTime !== (goal.reminderTime ?? null)) {
      updates.reminderTime = reminderTime;
    }
    if (Object.keys(updates).length === 0) {
      setDirty(false);
      setShapeDirty(false);
      return;
    }
    setSaving(true);
    try {
      await updateGoal(goal.id, updates);
      setDirty(false);
      setShapeDirty(false);
      onSaved();
    } catch (error) {
      Alert.alert('Could not save', error instanceof Error ? error.message : 'Please try again.');
    } finally {
      setSaving(false);
    }
  };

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
        <TextInput
          value={draft.title}
          onChangeText={(title) => update({ title })}
          editable={!nameLocked}
          style={[styles.input, nameLocked && styles.inputLocked]}
          accessibilityLabel="Name"
        />

        <Text style={styles.label}>Why</Text>
        <TextInput
          value={draft.why}
          onChangeText={(why) => update({ why })}
          editable={!nameLocked}
          placeholder="I want this so that I can…"
          placeholderTextColor={colors.muted}
          style={[styles.input, styles.multiline, nameLocked && styles.inputLocked]}
          multiline
          accessibilityLabel="Why"
        />
        {nameLocked ? <Text style={styles.note}>Set by the group goal.</Text> : null}

        <Text style={styles.label}>Repeats</Text>
        {planLocked ? (
          <Text style={styles.note}>Set by the group goal.</Text>
        ) : draft.shape.kind === 'once' ? (
          <View style={styles.row}>
            <Text style={styles.rowValue}>One time</Text>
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
          {draft.remindOn ? (
            <Pressable
              onPress={() => setPickingTime(true)}
              disabled={reminderLocked}
              accessibilityRole="button"
              accessibilityLabel="Reminder time"
              style={({ pressed }) => [styles.rowPress, pressed && styles.pressed]}
            >
              <Text style={[styles.rowValue, styles.flex]}>
                {formatTime(dateAtClock(draft.reminderTime, 9, 0))}
              </Text>
            </Pressable>
          ) : (
            <Text style={[styles.rowValue, styles.flex, styles.rowPadded]}>Off</Text>
          )}
          <Switch
            value={draft.remindOn}
            onValueChange={(on) => void setReminder(on)}
            disabled={reminderLocked}
            trackColor={{ false: colors.fill, true: colors.green }}
            accessibilityLabel="Reminder"
            style={styles.switch}
          />
        </View>
        {reminderLocked ? (
          <Text style={styles.note}>You're on one daily check-in. Change in Settings.</Text>
        ) : null}

        <Text style={styles.label}>Shared with</Text>
        <View style={styles.row}>
          <Text style={[styles.rowValue, styles.flex, styles.rowPadded]} numberOfLines={3}>
            {sharedNames.length > 0 ? sharedNames.join(', ') : 'No one'}
          </Text>
          <Pressable
            onPress={onChangeSharing}
            accessibilityRole="button"
            accessibilityLabel="Change who can see this goal"
            style={({ pressed }) => [styles.linkButton, pressed && styles.pressed]}
          >
            <Text style={styles.link}>Change</Text>
          </Pressable>
        </View>

        {goal.groupGoalId ? (
          <>
            <Text style={styles.label}>Group goal</Text>
            <View style={styles.row}>
              <Text style={[styles.rowValue, styles.flex, styles.rowPadded]} numberOfLines={2}>
                {groupLabel?.name ?? 'Group goal'}
                {goal.groupLink === 'connected' ? ' · Connected' : ''}
              </Text>
            </View>
          </>
        ) : null}

        <Pressable
          onPress={() => void save()}
          disabled={!dirty || saving}
          accessibilityRole="button"
          accessibilityState={{ disabled: !dirty || saving }}
          style={({ pressed }) => [
            styles.saveButton,
            (!dirty || saving) && styles.saveButtonDisabled,
            pressed && dirty && styles.pressed,
          ]}
        >
          {saving ? (
            <ActivityIndicator color={colors.card} />
          ) : (
            <Text style={styles.saveText}>Save</Text>
          )}
        </Pressable>
      </ScrollView>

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
      {pickingTime ? (
        <TimePickerModal
          title="Reminder"
          value={dateAtClock(draft.reminderTime, 9, 0)}
          onConfirm={(date) => {
            setPickingTime(false);
            update({ reminderTime: clockFromDate(date), remindOn: true });
          }}
          onCancel={() => setPickingTime(false)}
        />
      ) : null}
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
  switch: {
    marginRight: space.md,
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
  pressed: {
    opacity: 0.7,
  },
});
