import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useRef, useState, type ComponentRef, type RefObject } from 'react';
import {
  ActivityIndicator,
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DatePickerModal } from '../components/DatePickerModal';
import { RepeatFields } from '../components/goal/RepeatFields';
import { showGoalAddedToast } from '../lib/goalAddedToast';
import { createGoal, type GoalInput } from '../lib/goalTreeApi';
import { recordWrapChange } from '../lib/reflect/wrapChanges';
import { parseLocalDate, toLocalDateString, todayLocal } from '../lib/localDate';
import { captureStatusDates } from '../lib/statusDates';
import { formatTargetDate, KINDS, repeatFieldsFor, type GoalShape } from '../lib/goalShape';
import type { TodayStackParamList } from '../navigation/GoalsStackNavigator';
import { colors, radius, space, tap, text } from '../theme';

type Props = NativeStackScreenProps<TodayStackParamList, 'CreateGoal'>;

/** The Why field starts with this; the person finishes the sentence. */
const WHY_START = 'I want this so that I can ';

type Draft = GoalShape & {
  title: string;
  why: string;
  targetDate: string | null;
};

/**
 * Turns the sheet into the stored goal, the version 1 way (see docs/goal-types.md, Storage note):
 * Daily is a week goal planned on all 7 days, and a daily amount is saved as the weekly total.
 */
function fieldsFor(draft: Draft): GoalInput {
  const fields = repeatFieldsFor(draft);
  const dates = captureStatusDates(
    'active',
    { actual_start_date: null, actual_end_date: null },
    todayLocal(),
  );

  return {
    title: draft.title.trim(),
    parentId: null,
    category: null,
    // The whole sentence is the why; the untouched starting text counts as no why.
    why: draft.why.trim() && draft.why.trim() !== WHY_START.trim() ? draft.why.trim() : null,
    ...fields,
    targetEndDate: draft.targetDate,
    status: 'active',
    actualStartDate: dates.actual_start_date,
    actualEndDate: dates.actual_end_date,
  };
}

/**
 * How far the keyboard covers the sheet, in points. KeyboardAvoidingView measures itself inside
 * the page sheet but the keyboard in screen terms, so in a sheet it lifts too little and the
 * bottom of the sheet ends up behind the keyboard. Measuring in window terms avoids that.
 */
function useKeyboardOverlap(ref: RefObject<ComponentRef<typeof View> | null>): number {
  const [overlap, setOverlap] = useState(0);
  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillChangeFrame' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvent, (event) => {
      const keyboardTop = event.endCoordinates.screenY;
      ref.current?.measureInWindow((_x, y, _width, height) => {
        setOverlap(Math.max(0, y + height - keyboardTop));
      });
    });
    const hide = Keyboard.addListener(hideEvent, () => setOverlap(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, [ref]);
  return overlap;
}

export default function CreateGoalScreen({ navigation, route }: Props) {
  const fromWrapUp = route.params?.fromWrapUp ?? null;
  const insets = useSafeAreaInsets();
  const [draft, setDraft] = useState<Draft>({
    title: '',
    why: WHY_START,
    kind: 'repeats',
    cadence: 'weekly',
    amount: '1',
    unit: 'times',
    plannedDays: [],
    targetDate: null,
  });
  const sheetRef = useRef<ComponentRef<typeof View>>(null);
  const [pickingDate, setPickingDate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const update = (changes: Partial<Draft>) => setDraft((current) => ({ ...current, ...changes }));

  // Only the name is required; everything else is optional.
  const canSave = draft.title.trim().length > 0 && !saving;
  const keyboardOverlap = useKeyboardOverlap(sheetRef);

  const save = async (openDetails: boolean) => {
    if (!canSave) {
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const goal = await createGoal(fieldsFor(draft));
      if (fromWrapUp) {
        // Opened from Wrap up: back to Wrap up (not Home), where the goal shows as "New goal".
        recordWrapChange(fromWrapUp, { kind: 'newGoal', goalId: goal.id, title: goal.title });
      }
      navigation.goBack();
      if (openDetails) {
        navigation.navigate('Goal', { goalId: goal.id });
      } else if (!fromWrapUp) {
        showGoalAddedToast(goal.id);
      }
    } catch (e) {
      setSaving(false);
      setError(e instanceof Error ? e.message : "Couldn't save the goal. Try again.");
    }
  };

  return (
    <View ref={sheetRef} style={[styles.sheet, { paddingBottom: keyboardOverlap }]}>
      <View style={styles.header}>
        <Pressable
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          hitSlop={space.sm}
          style={({ pressed }) => [styles.headerButton, pressed && styles.pressed]}
        >
          <Text style={styles.cancel}>Cancel</Text>
        </Pressable>
        <Text style={styles.headerTitle} accessibilityRole="header">
          New goal
        </Text>
        <View style={styles.headerButton} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        <Text style={styles.label}>What do you want to do?</Text>
        <TextInput
          value={draft.title}
          onChangeText={(title) => update({ title })}
          placeholder="Run 4 times a week"
          placeholderTextColor={colors.muted}
          style={styles.input}
          returnKeyType="next"
          autoFocus
        />

        <Text style={styles.label}>Why does this matter? Finish this sentence</Text>
        <TextInput
          value={draft.why}
          onChangeText={(why) => update({ why })}
          style={[styles.input, styles.multiline]}
          multiline
        />

        <Text style={styles.label}>What kind of goal?</Text>
        <View style={styles.segments} accessibilityRole="radiogroup">
          {KINDS.map((kind) => {
            const selected = draft.kind === kind.value;
            return (
              <Pressable
                key={kind.value}
                onPress={() => update({ kind: kind.value })}
                accessibilityRole="radio"
                accessibilityState={{ selected }}
                style={[styles.segment, selected && styles.segmentSelected]}
              >
                <Text style={[styles.segmentText, selected && styles.segmentTextSelected]}>
                  {kind.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <RepeatFields shape={draft} onChange={update} />

        <View style={styles.dateRow}>
          <Pressable
            onPress={() => setPickingDate(true)}
            accessibilityRole="button"
            accessibilityLabel={
              draft.targetDate
                ? `Target date (optional), ${formatTargetDate(draft.targetDate)}`
                : 'Target date (optional)'
            }
            style={({ pressed }) => [styles.dateButton, pressed && styles.pressed]}
          >
            <Ionicons name="calendar-outline" size={18} color={colors.muted} />
            <Text style={styles.dateLabel}>Target date (optional)</Text>
            {draft.targetDate ? (
              <Text style={styles.dateValue}>{formatTargetDate(draft.targetDate)}</Text>
            ) : null}
          </Pressable>
          {draft.targetDate ? (
            <Pressable
              onPress={() => update({ targetDate: null })}
              accessibilityRole="button"
              accessibilityLabel="Clear target date"
              style={({ pressed }) => [styles.clearButton, pressed && styles.pressed]}
            >
              <Ionicons name="close-circle" size={20} color={colors.muted} />
            </Pressable>
          ) : null}
        </View>
      </ScrollView>

      {/* Pinned below the form and above the keyboard, so both buttons are always reachable. */}
      <View
        style={[
          styles.footer,
          {
            paddingBottom: keyboardOverlap > 0 ? space.sm : insets.bottom + space.sm,
          },
        ]}
      >
        {error ? <Text style={styles.error}>{error}</Text> : null}

        <Pressable
          onPress={() => save(false)}
          disabled={!canSave}
          accessibilityRole="button"
          accessibilityState={{ disabled: !canSave }}
          style={({ pressed }) => [
            styles.createButton,
            !canSave && styles.createButtonDisabled,
            pressed && canSave && styles.pressed,
          ]}
        >
          {saving ? (
            <ActivityIndicator color={colors.card} />
          ) : (
            <Text style={styles.createText}>Create goal</Text>
          )}
        </Pressable>

        <Pressable
          onPress={() => save(true)}
          disabled={!canSave}
          accessibilityRole="button"
          accessibilityState={{ disabled: !canSave }}
          style={({ pressed }) => [styles.detailsButton, pressed && canSave && styles.pressed]}
        >
          <Text style={[styles.detailsText, !canSave && styles.detailsTextDisabled]}>
            Add more details
          </Text>
        </Pressable>
      </View>

      {pickingDate ? (
        <DatePickerModal
          title="Target date"
          value={draft.targetDate ? parseLocalDate(draft.targetDate) : null}
          minimumDate={parseLocalDate(todayLocal())}
          rollForward
          onConfirm={(date) => {
            update({ targetDate: toLocalDateString(date) });
            setPickingDate(false);
          }}
          onCancel={() => setPickingDate(false)}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    minHeight: tap + space.md,
  },
  headerButton: {
    minWidth: 64,
    minHeight: tap,
    justifyContent: 'center',
  },
  cancel: {
    ...text.body,
    fontSize: 16,
    color: colors.blueText,
  },
  headerTitle: {
    ...text.screenTitle,
    fontSize: 24,
    lineHeight: 30,
    color: colors.text,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    paddingBottom: space.xl,
  },
  footer: {
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    backgroundColor: colors.bg,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  label: {
    ...text.label,
    color: colors.muted,
    marginTop: space.lg,
    marginBottom: space.sm,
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
  multiline: {
    minHeight: 72,
    textAlignVertical: 'top',
  },
  segments: {
    flexDirection: 'row',
    backgroundColor: colors.fill,
    borderRadius: radius.md,
    padding: 2,
  },
  segment: {
    flex: 1,
    minHeight: tap,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md - 2,
  },
  segmentSelected: {
    backgroundColor: colors.card,
  },
  segmentText: {
    ...text.pill,
    color: colors.muted,
  },
  segmentTextSelected: {
    color: colors.text,
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: space.xl,
    backgroundColor: colors.card,
    borderRadius: radius.md,
  },
  dateButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: tap,
    paddingHorizontal: space.md,
  },
  dateLabel: {
    ...text.body,
    color: colors.text,
    flex: 1,
  },
  dateValue: {
    ...text.body,
    color: colors.blueText,
  },
  clearButton: {
    width: tap,
    height: tap,
    alignItems: 'center',
    justifyContent: 'center',
  },
  error: {
    ...text.rowSub,
    color: colors.amberText,
    marginBottom: space.sm,
  },
  createButton: {
    minHeight: 52,
    borderRadius: radius.pill,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  createButtonDisabled: {
    backgroundColor: colors.blueBorder,
  },
  createText: {
    ...text.button,
    color: colors.card,
  },
  detailsButton: {
    minHeight: tap,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space.sm,
  },
  detailsText: {
    ...text.button,
    color: colors.blueText,
  },
  detailsTextDisabled: {
    color: colors.muted,
  },
  pressed: {
    opacity: 0.7,
  },
});
