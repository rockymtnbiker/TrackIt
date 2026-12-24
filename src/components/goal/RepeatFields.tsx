import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { WEEKDAY_INITIALS, WEEKDAY_NAMES } from '../../lib/goalDetailText';
import {
  ALL_DAYS,
  CADENCES,
  COUNT_MAX,
  isCountUnit,
  parseAmount,
  type GoalShape,
} from '../../lib/goalShape';
import { colors, radius, space, tap, text } from '../../theme';

/**
 * The Create sheet's How often chips, amount stepper with unit, and planned days.
 * Shared by the Create sheet and the goal's Details tab (Repeats editor).
 */
export function RepeatFields({
  shape,
  onChange,
  showPlannedDays = true,
}: {
  shape: GoalShape;
  onChange: (changes: Partial<GoalShape>) => void;
  /** False on Ava's review card: her goals have no planned days. */
  showPlannedDays?: boolean;
}) {
  const count = isCountUnit(shape.unit);
  const showsAmount = shape.kind !== 'once';
  const countMax = shape.kind === 'repeats' && count ? COUNT_MAX[shape.cadence] : null;
  const amountValue = parseAmount(shape.amount);

  const setAmount = (value: number) => {
    const floor = Math.max(1, value);
    onChange({ amount: String(countMax ? Math.min(countMax, floor) : floor) });
  };

  const step = (delta: number) => {
    setAmount(Math.round((amountValue ?? 0) + delta));
  };

  const toggleDay = (day: number) => {
    onChange({
      plannedDays: shape.plannedDays.includes(day)
        ? shape.plannedDays.filter((d) => d !== day)
        : [...shape.plannedDays, day],
    });
  };

  const period = CADENCES.find((c) => c.value === shape.cadence)?.period ?? 'week';
  const amountLabel = shape.kind === 'addsUp' ? 'How much in total?' : `How much each ${period}?`;
  const amountNote =
    shape.kind === 'addsUp'
      ? 'Log any amount, any time. Your progress adds up toward the total.'
      : shape.cadence === 'daily'
        ? 'Leave it at 1 time for a simple yes or no each day.'
        : shape.cadence === 'monthly'
          ? 'Use times to count, or a unit like miles or minutes to measure.'
          : null;

  return (
    <>
      {shape.kind === 'repeats' ? (
        <>
          <Text style={styles.label}>How often?</Text>
          <View style={styles.chips} accessibilityRole="radiogroup">
            {CADENCES.map((cadence) => {
              const selected = shape.cadence === cadence.value;
              return (
                <Pressable
                  key={cadence.value}
                  onPress={() => {
                    const max = COUNT_MAX[cadence.value];
                    onChange(
                      count && amountValue != null && amountValue > max
                        ? { cadence: cadence.value, amount: String(max) }
                        : { cadence: cadence.value },
                    );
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
              value={shape.amount}
              onChangeText={(amount) => onChange({ amount: amount.replace(/[^0-9.]/g, '') })}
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
              value={shape.unit}
              onChangeText={(unit) => onChange({ unit })}
              placeholder="times"
              placeholderTextColor={colors.muted}
              style={styles.unitInput}
              autoCapitalize="none"
              accessibilityLabel="Unit"
              selectTextOnFocus
            />
          </View>
          {amountNote ? <Text style={styles.note}>{amountNote}</Text> : null}
        </>
      ) : null}

      {showPlannedDays && shape.kind === 'repeats' && shape.cadence === 'weekly' ? (
        <>
          <Text style={styles.label}>Planned days (optional). A plan, not a rule: log any day.</Text>
          <View style={styles.days}>
            {ALL_DAYS.map((day) => {
              const selected = shape.plannedDays.includes(day);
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
    </>
  );
}

const styles = StyleSheet.create({
  label: {
    ...text.label,
    color: colors.muted,
    marginTop: space.lg,
    marginBottom: space.sm,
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
    ...text.body,
    fontSize: 16,
    flex: 1,
    color: colors.text,
    backgroundColor: colors.card,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    minHeight: tap,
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
  pressed: {
    opacity: 0.7,
  },
});
