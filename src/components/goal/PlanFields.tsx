import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSettings } from '../../context/SettingsContext';
import { formatPlannedDays, WEEKDAY_INITIALS, WEEKDAY_NAMES } from '../../lib/goalDetailText';
import {
  CADENCES,
  clampCount,
  COUNT_MAX,
  goalSentence,
  hasMonthlyDays,
  KINDS,
  measuresAmount,
  parseAmount,
  type Cadence,
  type GoalKind,
  type GoalShape,
} from '../../lib/goalShape';
import { weekdayOrder } from '../../lib/week';
import { colors, radius, space, tap, text } from '../../theme';
import type { Goal } from '../../types/goal';
import { Segments } from './Segments';
import { UnitSheet } from './UnitSheet';

/**
 * The type part of a goal's or step's Details, and of the Create sheet: Repeats, One time or Adds up, then how often, the
 * amount with its unit on one line, "Your goal: 4 chapters a week", and the planned days.
 */
export function PlanFields({
  goal,
  shape,
  hasSteps = false,
  connected = false,
  published = false,
  onChange,
}: {
  /** The saved goal or step; null while creating one. */
  goal: Goal | null;
  shape: GoalShape;
  /** A goal or step with steps under it can't repeat. */
  hasSteps?: boolean;
  /** Connected to a group goal: the type and unit are held until he disconnects. */
  connected?: boolean;
  /** A published group goal: only the amount can change, and not a daily count's. */
  published?: boolean;
  /** May ask about past logs first; `applied` runs once the change is made. */
  onChange: (changes: Partial<GoalShape>, applied?: () => void) => void;
}) {
  const { settings } = useSettings();
  const [unitOpen, setUnitOpen] = useState(false);
  const isStep = goal?.parentId != null;
  const amountValue = parseAmount(shape.amount);
  const counts = (next: GoalShape) => next.kind === 'repeats' && !measuresAmount(goal, next);
  const isCount = counts(shape);
  const countMax = isCount ? COUNT_MAX[shape.cadence] : null;
  const period = CADENCES.find((item) => item.value === shape.cadence)?.period ?? 'week';

  /** A count is a whole number within its limit, so what shows is what is saved. */
  const fitted = (changes: Partial<GoalShape>): Partial<GoalShape> => {
    const next = { ...shape, ...changes };
    return counts(next)
      ? { ...changes, amount: String(clampCount(parseAmount(next.amount) ?? 1, COUNT_MAX[next.cadence])) }
      : changes;
  };

  const pickKind = (kind: GoalKind) => onChange(fitted({ kind }));

  const pickCadence = (cadence: Cadence) =>
    onChange(
      fitted({
        cadence,
        // Daily holds all 7 days; they are not days he planned.
        ...(shape.cadence === 'daily' && shape.plannedDays.length === 7 ? { plannedDays: [] } : null),
      }),
    );

  const setAmount = (value: number) => {
    const floor = Math.max(1, value);
    onChange({ amount: String(countMax ? Math.min(countMax, floor) : floor) });
  };

  const toggleDay = (day: number) =>
    onChange({
      plannedDays: shape.plannedDays.includes(day)
        ? shape.plannedDays.filter((item) => item !== day)
        : [...shape.plannedDays, day],
    });

  const note =
    shape.kind === 'addsUp'
      ? 'Log any amount, any time. Your progress adds up toward the total.'
      : shape.cadence === 'daily'
        ? 'Leave it at 1 time for a simple yes or no each day.'
        : shape.cadence === 'monthly'
          ? 'Use times to count, or a unit like miles or minutes to measure.'
          : null;
  const showDays =
    shape.kind === 'repeats' &&
    (shape.cadence === 'weekly' || (shape.cadence === 'monthly' && hasMonthlyDays(goal)));
  const sentence = goalSentence(goal, shape);
  const amountLocked = published && isCount && shape.cadence === 'daily';

  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <Text style={styles.label}>Type</Text>
        {published ? (
          <LockedValue label="Type" value={KINDS.find((item) => item.value === shape.kind)?.label ?? ''} />
        ) : (
          <Segments
            options={KINDS}
            selected={shape.kind}
            onSelect={pickKind}
            disabled={(kind) =>
              (connected && kind !== shape.kind) || (hasSteps && kind === 'repeats' && shape.kind !== 'repeats')
            }
            accessibilityLabel="Type"
          />
        )}
      </View>
      {connected ? <Text style={styles.note}>Disconnect first to change the type.</Text> : null}
      {hasSteps ? (
        <Text style={styles.note}>
          {isStep ? "Steps with sub-steps can't repeat." : "Goals with steps can't repeat."}
        </Text>
      ) : null}

      {shape.kind === 'repeats' ? (
        <View style={styles.row}>
          <Text style={styles.label}>How often?</Text>
          {published ? (
            <LockedValue
              label="How often"
              value={CADENCES.find((item) => item.value === shape.cadence)?.label ?? ''}
            />
          ) : (
            <Segments
              options={CADENCES}
              selected={shape.cadence}
              onSelect={pickCadence}
              accessibilityLabel="How often?"
            />
          )}
        </View>
      ) : null}

      {shape.kind !== 'once' ? (
        <>
          <Text style={styles.question}>
            {shape.kind === 'addsUp'
              ? 'How much in total, and of what?'
              : `How many each ${period}, and of what?`}
          </Text>
          {amountLocked ? (
            <LockedValue label="Times a day" value={`${shape.amount} ${shape.amount === '1' ? 'time' : 'times'}`} />
          ) : (
            <View style={styles.amountRow}>
              <View style={styles.stepper}>
                <Pressable
                  onPress={() => setAmount(Math.round((amountValue ?? 0) - 1))}
                  accessibilityRole="button"
                  accessibilityLabel="Less"
                  style={({ pressed }) => [styles.stepButton, pressed && styles.pressed]}
                >
                  <Ionicons name="remove" size={20} color={colors.text} />
                </Pressable>
                <TextInput
                  value={shape.amount}
                  onChangeText={(amount) => onChange({ amount: amount.replace(/[^0-9.]/g, '') })}
                  onEndEditing={() => {
                    if (amountValue != null) {
                      setAmount(isCount ? Math.round(amountValue) : amountValue);
                    }
                  }}
                  keyboardType={isCount ? 'number-pad' : 'decimal-pad'}
                  style={styles.amountInput}
                  accessibilityLabel="Amount"
                  selectTextOnFocus
                />
                <Pressable
                  onPress={() => setAmount(Math.round((amountValue ?? 0) + 1))}
                  accessibilityRole="button"
                  accessibilityLabel="More"
                  style={({ pressed }) => [styles.stepButton, pressed && styles.pressed]}
                >
                  <Ionicons name="add" size={20} color={colors.text} />
                </Pressable>
              </View>
              {published ? (
                <LockedValue label="Unit" value={shape.unit.trim() || 'times'} />
              ) : (
                <Pressable
                  onPress={() => {
                    if (connected) {
                      Alert.alert('Disconnect first to change the unit.');
                      return;
                    }
                    setUnitOpen(true);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Unit, ${shape.unit.trim() || 'times'}. Tap to change.`}
                  style={({ pressed }) => [styles.unit, pressed && styles.pressed]}
                >
                  <Text style={styles.unitText} numberOfLines={1}>
                    {shape.unit.trim() || 'times'}
                  </Text>
                  <Ionicons name="chevron-down" size={16} color={colors.muted} />
                </Pressable>
              )}
            </View>
          )}
          {sentence ? <Text style={styles.sentence}>{sentence}</Text> : null}
          {note ? <Text style={styles.note}>{note}</Text> : null}
        </>
      ) : null}

      {showDays ? (
        <>
          <Text style={styles.question}>
            Planned days (optional). A plan, not a rule: log any day.
          </Text>
          {published ? (
            <LockedValue
              label="Planned days"
              value={
                shape.plannedDays.length > 0
                  ? formatPlannedDays(shape.plannedDays, settings.weekStart)
                  : 'Any day'
              }
            />
          ) : (
            <View style={styles.days}>
              {weekdayOrder(settings.weekStart).map((day) => {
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
          )}
        </>
      ) : null}

      <UnitSheet
        visible={unitOpen}
        unit={shape.unit}
        onPick={(unit) => onChange(fitted({ unit }), () => setUnitOpen(false))}
        onClose={() => setUnitOpen(false)}
      />
    </View>
  );
}

/** A value that can't be changed after publishing. */
function LockedValue({ label, value }: { label: string; value: string }) {
  return (
    <Text style={styles.lockedValue} accessibilityLabel={`${label}, ${value}, can't be changed`}>
      {value}
    </Text>
  );
}

const styles = StyleSheet.create({
  lockedValue: {
    ...text.body,
    color: colors.muted,
    flexShrink: 1,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.md,
    padding: space.md,
    gap: space.sm,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  label: {
    ...text.body,
    color: colors.muted,
    width: 80,
  },
  question: {
    ...text.body,
    color: colors.muted,
    marginTop: space.sm,
  },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bg,
    borderRadius: radius.md,
  },
  stepButton: {
    width: tap,
    height: tap,
    alignItems: 'center',
    justifyContent: 'center',
  },
  amountInput: {
    ...text.dayNumber,
    // No line height: iOS text inputs sit off center with one.
    lineHeight: undefined,
    color: colors.text,
    minWidth: 56,
    maxWidth: 96,
    minHeight: tap,
    textAlign: 'center',
  },
  unit: {
    flex: 1,
    minHeight: tap,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
    paddingHorizontal: space.md,
    backgroundColor: colors.bg,
    borderRadius: radius.md,
  },
  unitText: {
    ...text.body,
    fontSize: 16,
    color: colors.text,
    flexShrink: 1,
  },
  sentence: {
    ...text.rowTitle,
    color: colors.text,
  },
  note: {
    ...text.rowSub,
    color: colors.muted,
  },
  days: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  day: {
    flex: 1,
    marginHorizontal: 1,
    height: tap,
    borderRadius: radius.md,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  daySelected: {
    backgroundColor: colors.blue,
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
