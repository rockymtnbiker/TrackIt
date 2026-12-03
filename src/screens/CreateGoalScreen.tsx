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
import { showGoalAddedToast } from '../lib/goalAddedToast';
import { WEEKDAY_INITIALS, WEEKDAY_NAMES } from '../lib/goalDetailText';
import { createGoal, type GoalInput } from '../lib/goalTreeApi';
import { parseLocalDate, toLocalDateString, todayLocal } from '../lib/localDate';
import { captureStatusDates } from '../lib/statusDates';
import type { TodayStackParamList } from '../navigation/GoalsStackNavigator';
import { colors, radius, space, tap, text } from '../theme';
import type { RepeatPeriod } from '../types/goal';

type Props = NativeStackScreenProps<TodayStackParamList, 'CreateGoal'>;

type Kind = 'repeats' | 'once' | 'addsUp';
type Cadence = 'daily' | 'weekly' | 'monthly';

const KINDS: { value: Kind; label: string }[] = [
  { value: 'repeats', label: 'Repeats' },
  { value: 'once', label: 'One time' },
  { value: 'addsUp', label: 'Adds up' },
];

const CADENCES: { value: Cadence; label: string; period: string }[] = [
  { value: 'daily', label: 'Daily', period: 'day' },
  { value: 'weekly', label: 'Weekly', period: 'week' },
  { value: 'monthly', label: 'Monthly', period: 'month' },
];

/** Version 1 limits for counts: 1–12 a day, 1–21 a week, 1–60 a month. */
const COUNT_MAX: Record<Cadence, number> = {
  daily: 12,
  weekly: 21,
  monthly: 60,
};

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

/** The Why field starts with this; the person finishes the sentence. */
const WHY_START = 'I want this so that I can ';

/** A unit of "times" (or none) counts; any other unit measures an amount. */
function isCountUnit(unit: string): boolean {
  const trimmed = unit.trim().toLowerCase();
  return trimmed === '' || trimmed === 'time' || trimmed === 'times';
}

function clampCount(value: number, max: number): number {
  const rounded = Math.round(value);
  if (!Number.isFinite(rounded) || rounded < 1) {
    return 1;
  }
  return Math.min(max, rounded);
}

function parseAmount(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  const amount = Number(trimmed);
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

function formatTargetDate(value: string): string {
  return parseLocalDate(value).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

type Draft = {
  title: string;
  why: string;
  kind: Kind;
  cadence: Cadence;
  amount: string;
  unit: string;
  plannedDays: number[];
  targetDate: string | null;
};

/**
 * Turns the sheet into the stored goal, the version 1 way (see docs/goal-types.md, Storage note):
 * Daily is a week goal planned on all 7 days, and a daily amount is saved as the weekly total.
 */
function fieldsFor(draft: Draft): GoalInput {
  const count = isCountUnit(draft.unit);
  // The amount is optional. A blank count is 1 (a simple yes or no); a blank amount has no
  // target, as in version 1.
  const entered = parseAmount(draft.amount);
  const amount = entered ?? 1;
  const target = entered;
  const unitText = draft.unit.trim();

  let repeatPeriod: RepeatPeriod | null = null;
  let plannedDays: number[] | null = null;
  let unit: string | null = null;
  let targetAmount: number | null = null;
  let timesPerDay = 1;

  if (draft.kind === 'repeats') {
    if (draft.cadence === 'daily') {
      repeatPeriod = 'week';
      plannedDays = [...ALL_DAYS];
      if (count) {
        timesPerDay = clampCount(amount, COUNT_MAX.daily);
      } else {
        unit = unitText;
        targetAmount = target == null ? null : target * 7;
      }
    } else if (draft.cadence === 'weekly') {
      repeatPeriod = 'week';
      plannedDays = [...draft.plannedDays].sort((a, b) => a - b);
      if (count) {
        targetAmount = clampCount(amount, COUNT_MAX.weekly);
      } else {
        unit = unitText;
        targetAmount = target;
      }
    } else {
      repeatPeriod = 'month';
      plannedDays = [];
      if (count) {
        targetAmount = clampCount(amount, COUNT_MAX.monthly);
      } else {
        unit = unitText;
        targetAmount = target;
      }
    }
  } else if (draft.kind === 'addsUp') {
    unit = unitText || 'times';
    targetAmount = target;
  }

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
    unit,
    targetAmount,
    repeatPeriod,
    plannedDays,
    timesPerDay,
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

export default function CreateGoalScreen({ navigation }: Props) {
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

  const count = isCountUnit(draft.unit);
  const showsAmount = draft.kind !== 'once';
  const countMax = draft.kind === 'repeats' && count ? COUNT_MAX[draft.cadence] : null;
  const amountValue = parseAmount(draft.amount);
  // Only the name is required; everything else is optional.
  const canSave = draft.title.trim().length > 0 && !saving;
  const keyboardOverlap = useKeyboardOverlap(sheetRef);

  const setAmount = (value: number) => {
    const floor = Math.max(1, value);
    update({ amount: String(countMax ? Math.min(countMax, floor) : floor) });
  };

  const step = (delta: number) => {
    setAmount(Math.round((amountValue ?? 0) + delta));
  };

  const toggleDay = (day: number) => {
    update({
      plannedDays: draft.plannedDays.includes(day)
        ? draft.plannedDays.filter((d) => d !== day)
        : [...draft.plannedDays, day],
    });
  };

  const save = async (openDetails: boolean) => {
    if (!canSave) {
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const goal = await createGoal(fieldsFor(draft));
      navigation.goBack();
      if (openDetails) {
        navigation.navigate('Goal', { goalId: goal.id });
      } else {
        showGoalAddedToast(goal.id);
      }
    } catch (e) {
      setSaving(false);
      setError(e instanceof Error ? e.message : "Couldn't save the goal. Try again.");
    }
  };

  const period = CADENCES.find((c) => c.value === draft.cadence)?.period ?? 'week';
  const amountLabel = draft.kind === 'addsUp' ? 'How much in total?' : `How much each ${period}?`;
  const amountNote =
    draft.kind === 'addsUp'
      ? 'Log any amount, any time. Your progress adds up toward the total.'
      : draft.cadence === 'daily'
        ? 'Leave it at 1 time for a simple yes or no each day.'
        : draft.cadence === 'monthly'
          ? 'Use times to count, or a unit like miles or minutes to measure.'
          : null;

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

        {draft.kind === 'repeats' ? (
          <>
            <Text style={styles.label}>How often?</Text>
            <View style={styles.chips} accessibilityRole="radiogroup">
              {CADENCES.map((cadence) => {
                const selected = draft.cadence === cadence.value;
                return (
                  <Pressable
                    key={cadence.value}
                    onPress={() => {
                      update({ cadence: cadence.value });
                      if (count && amountValue != null && amountValue > COUNT_MAX[cadence.value]) {
                        update({ amount: String(COUNT_MAX[cadence.value]) });
                      }
                    }}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    style={[styles.chip, selected && styles.chipSelected]}
                  >
                    <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                      {cadence.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </>
        ) : null}

        {showsAmount ? (
          <>
            <Text style={styles.label}>{amountLabel}</Text>
            <View style={styles.amountRow}>
              <Pressable
                onPress={() => step(-1)}
                accessibilityRole="button"
                accessibilityLabel="Less"
                style={({ pressed }) => [styles.stepButton, pressed && styles.pressed]}
              >
                <Ionicons name="remove" size={22} color={colors.text} />
              </Pressable>
              <TextInput
                value={draft.amount}
                onChangeText={(amount) => update({ amount: amount.replace(/[^0-9.]/g, '') })}
                onEndEditing={() => {
                  if (amountValue != null) {
                    setAmount(count ? Math.round(amountValue) : amountValue);
                  }
                }}
                keyboardType={count ? 'number-pad' : 'decimal-pad'}
                style={styles.amountInput}
                accessibilityLabel="Amount"
                selectTextOnFocus
              />
              <Pressable
                onPress={() => step(1)}
                accessibilityRole="button"
                accessibilityLabel="More"
                style={({ pressed }) => [styles.stepButton, pressed && styles.pressed]}
              >
                <Ionicons name="add" size={22} color={colors.text} />
              </Pressable>
              <TextInput
                value={draft.unit}
                onChangeText={(unit) => update({ unit })}
                placeholder="times"
                placeholderTextColor={colors.muted}
                style={[styles.input, styles.unitInput]}
                autoCapitalize="none"
                accessibilityLabel="Unit"
                selectTextOnFocus
              />
            </View>
            {amountNote ? <Text style={styles.note}>{amountNote}</Text> : null}
          </>
        ) : null}

        {draft.kind === 'repeats' && draft.cadence === 'weekly' ? (
          <>
            <Text style={styles.label}>
              Planned days (optional). A plan, not a rule: log any day.
            </Text>
            <View style={styles.days}>
              {ALL_DAYS.map((day) => {
                const selected = draft.plannedDays.includes(day);
                return (
                  <Pressable
                    key={day}
                    onPress={() => toggleDay(day)}
                    accessibilityRole="checkbox"
                    accessibilityLabel={WEEKDAY_NAMES[day]}
                    accessibilityState={{ checked: selected }}
                    style={[styles.day, selected && styles.daySelected]}
                  >
                    <Text style={[styles.dayText, selected && styles.dayTextSelected]}>
                      {WEEKDAY_INITIALS[day]}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </>
        ) : null}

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
  chips: {
    flexDirection: 'row',
    gap: space.sm,
  },
  chip: {
    minHeight: tap,
    paddingHorizontal: space.lg,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
  },
  chipSelected: {
    backgroundColor: colors.blue,
    borderColor: colors.blue,
  },
  chipText: {
    ...text.pill,
    color: colors.text,
  },
  chipTextSelected: {
    color: colors.card,
  },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  stepButton: {
    width: tap,
    height: tap,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  amountInput: {
    ...text.dayNumber,
    color: colors.text,
    backgroundColor: colors.card,
    borderRadius: radius.md,
    minWidth: 64,
    minHeight: tap,
    paddingHorizontal: space.sm,
    textAlign: 'center',
  },
  unitInput: {
    flex: 1,
  },
  note: {
    ...text.rowSub,
    color: colors.muted,
    marginTop: space.sm,
  },
  days: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  day: {
    width: tap,
    height: tap,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    alignItems: 'center',
    justifyContent: 'center',
  },
  daySelected: {
    backgroundColor: colors.blue,
    borderColor: colors.blue,
  },
  dayText: {
    ...text.rowTitle,
    color: colors.text,
  },
  dayTextSelected: {
    color: colors.card,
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
