import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type {
  PlannedAmount,
  PlannedEstimate,
  PlannedItem,
  PlannedOneTime,
  PlannedRepeating,
} from '../../lib/reflect/goalReflect';
import { qty } from '../../lib/reflect/weekReflect';
import { stepDown, stepUp } from '../../lib/reflect/targetPlan';
import { setTargetValue, useTargetValue } from '../../lib/reflect/targetSession';
import { colors, fonts, radius, space, tap } from '../../theme';

/**
 * "Planned this week" in reflect mode (board ReflectGoalOff): a card per weekly step with its
 * result, bar and next week's target; a row per one-time step; the estimate and amount cards.
 * Next week's target has a stepper (slice 11b-2); changes save through targetSession.
 * readOnly is a reflected week (board ReflectPastGoal): "THAT WEEK", results only, no stepper,
 * no chevrons, and one-time steps read Done or Not done.
 */
export function ReflectPlanned({
  items,
  weekStart,
  onOpenStep,
  onUpdateEstimate,
  readOnly = false,
}: {
  items: PlannedItem[];
  readOnly?: boolean;
  /** The reflected week: the key for this session's target changes. */
  weekStart: string;
  onOpenStep: (id: string) => void;
  onUpdateEstimate: () => void;
}) {
  return (
    <View style={styles.list}>
      <Text style={styles.label}>{readOnly ? 'THAT WEEK' : 'PLANNED THIS WEEK'}</Text>
      {items.length === 0 ? (
        <Text style={styles.empty}>Nothing was planned for this week.</Text>
      ) : null}
      {items.map((item) => {
        switch (item.kind) {
          case 'repeating':
            return (
              <RepeatingCard
                key={item.id}
                item={item}
                weekStart={weekStart}
                onOpen={readOnly ? undefined : () => onOpenStep(item.id)}
              />
            );
          case 'oneTime':
            return (
              <OneTimeRow
                key={item.id}
                item={item}
                onOpen={readOnly ? undefined : () => onOpenStep(item.id)}
              />
            );
          case 'estimate':
            return (
              <EstimateCard
                key={item.id}
                item={item}
                onUpdate={readOnly ? undefined : onUpdateEstimate}
              />
            );
          case 'amount':
            return <AmountCard key={item.id} item={item} />;
        }
      })}
    </View>
  );
}

function Bar({ fraction, color }: { fraction: number; color: string }) {
  const width = `${Math.round(Math.max(0, Math.min(1, fraction)) * 100)}%` as const;
  return (
    <View style={styles.track}>
      {fraction > 0 ? <View style={[styles.fill, { width, backgroundColor: color }]} /> : null}
    </View>
  );
}

function RepeatingCard({
  item,
  weekStart,
  onOpen,
}: {
  item: PlannedRepeating;
  weekStart: string;
  /** Missing on a reflected week: results only, no stepper. */
  onOpen?: () => void;
}) {
  const { stepper } = item;
  const value = useTargetValue(weekStart, item.id) ?? stepper.value;
  const atMin = value <= stepper.min;
  const atMax = stepper.max != null && value >= stepper.max;
  const label = stepper.perDay ? "Next week's target, per day" : "Next week's target";
  return (
    <View style={styles.card}>
      <Pressable
        onPress={onOpen}
        disabled={!onOpen}
        accessibilityRole={onOpen ? 'button' : undefined}
        accessibilityLabel={`${item.title}, ${item.result}`}
        style={({ pressed }) => [styles.cardTop, pressed && styles.pressed]}
      >
        <Text style={styles.title} numberOfLines={2}>
          {item.title || 'Untitled'}
        </Text>
        <Text style={[styles.result, { color: item.met ? colors.greenText : colors.amberText }]}>
          {item.result}
        </Text>
        {onOpen ? <Ionicons name="chevron-forward" size={18} color={colors.muted} /> : null}
      </Pressable>
      <Bar fraction={item.fraction} color={item.met ? colors.green : colors.amberFill} />
      {onOpen ? (
        <View style={styles.targetRow}>
          <Text style={styles.targetLabel}>{label}</Text>
          {stepper.editable ? (
            <View style={styles.stepper}>
              <StepButton
                icon="remove"
                label="Lower next week's target"
                disabled={atMin}
                onPress={() => setTargetValue(weekStart, item.id, stepDown(value, stepper.min))}
              />
              <Text style={[styles.targetValue, styles.stepValue]} accessibilityLiveRegion="polite">
                {qty(value)}
              </Text>
              <StepButton
                icon="add"
                label="Raise next week's target"
                disabled={atMax}
                onPress={() => setTargetValue(weekStart, item.id, stepUp(value, stepper.max))}
              />
            </View>
          ) : (
            <Text style={styles.targetValue}>Every day</Text>
          )}
        </View>
      ) : (
        <View style={styles.readOnlyEnd} />
      )}
    </View>
  );
}

function StepButton({
  icon,
  label,
  disabled,
  onPress,
}: {
  icon: 'add' | 'remove';
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [
        styles.stepButton,
        disabled && styles.stepDisabled,
        pressed && styles.pressed,
      ]}
    >
      <Ionicons name={icon} size={20} color={colors.text} />
    </Pressable>
  );
}

const ONE_TIME_STATE: Record<PlannedOneTime['state'], string> = {
  done: 'Done',
  not_started: 'Not started',
  in_progress: 'In progress',
};

function OneTimeRow({ item, onOpen }: { item: PlannedOneTime; onOpen?: () => void }) {
  const done = item.state === 'done';
  // A reflected week reads Done or Not done.
  const stateText = onOpen ? ONE_TIME_STATE[item.state] : done ? 'Done' : 'Not done';
  return (
    <Pressable
      onPress={onOpen}
      disabled={!onOpen}
      accessibilityRole={onOpen ? 'button' : undefined}
      accessibilityLabel={`${item.title}, ${stateText}`}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={[styles.check, done && styles.checkOn]}>
        {done ? <Ionicons name="checkmark" size={16} color={colors.card} /> : null}
      </View>
      <Text style={styles.title} numberOfLines={1}>
        {item.title || 'Untitled'}
      </Text>
      <Text style={done ? styles.stateDone : styles.stateMuted}>{stateText}</Text>
      {onOpen ? <Ionicons name="chevron-forward" size={18} color={colors.muted} /> : null}
    </Pressable>
  );
}

function EstimateCard({ item, onUpdate }: { item: PlannedEstimate; onUpdate?: () => void }) {
  return (
    <View style={styles.card}>
      <View style={styles.cardTop}>
        <Text style={styles.title} numberOfLines={2}>
          {item.title || 'Untitled'}
        </Text>
        <Text style={[styles.result, { color: colors.text }]}>{item.pct}%</Text>
      </View>
      <Bar fraction={item.pct / 100} color={colors.green} />
      {onUpdate ? (
        <Pressable
          onPress={onUpdate}
          accessibilityRole="button"
          style={({ pressed }) => [styles.linkRow, pressed && styles.pressed]}
        >
          <Text style={styles.link}>Update estimate</Text>
        </Pressable>
      ) : (
        <View style={styles.readOnlyEnd} />
      )}
    </View>
  );
}

function AmountCard({ item }: { item: PlannedAmount }) {
  return (
    <View style={[styles.card, styles.amountCard]}>
      <View style={styles.cardTop}>
        <Text style={styles.title} numberOfLines={2}>
          {item.title || 'Untitled'}
        </Text>
        <Text style={[styles.result, { color: item.onPace ? colors.greenText : colors.amberText }]}>
          {item.result}
        </Text>
      </View>
      <Bar fraction={item.fraction} color={item.onPace ? colors.green : colors.amberFill} />
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: space.sm,
  },
  label: {
    fontSize: 13,
    fontWeight: fonts.semibold,
    color: colors.muted,
    marginTop: space.md,
    marginLeft: space.xs,
  },
  empty: {
    fontSize: 14,
    color: colors.muted,
    marginLeft: space.xs,
  },
  card: {
    borderRadius: radius.card,
    backgroundColor: colors.card,
    paddingTop: 14,
    paddingHorizontal: space.lg,
    paddingBottom: 10,
  },
  amountCard: {
    paddingBottom: space.lg,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: 28,
    marginBottom: space.sm,
  },
  title: {
    flex: 1,
    fontSize: 16,
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  result: {
    fontSize: 15,
    fontWeight: fonts.semibold,
  },
  track: {
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.fill,
    overflow: 'hidden',
  },
  fill: {
    height: 6,
    borderRadius: 3,
  },
  targetRow: {
    minHeight: tap,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: space.xs,
  },
  targetLabel: {
    fontSize: 14,
    color: colors.muted,
  },
  targetValue: {
    fontSize: 20,
    fontWeight: fonts.bold,
    color: colors.text,
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  stepValue: {
    minWidth: 44,
    textAlign: 'center',
  },
  stepButton: {
    width: tap,
    height: tap,
    borderRadius: radius.pill,
    backgroundColor: colors.fill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepDisabled: {
    opacity: 0.4,
  },
  row: {
    height: 60,
    borderRadius: radius.card,
    backgroundColor: colors.card,
    paddingHorizontal: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  check: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: colors.outline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkOn: {
    borderColor: colors.green,
    backgroundColor: colors.green,
  },
  stateDone: {
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.greenText,
  },
  stateMuted: {
    fontSize: 15,
    color: colors.muted,
  },
  /** Bottom padding of a results-only card (no stepper or link below the bar). */
  readOnlyEnd: {
    height: space.sm,
  },
  linkRow: {
    minHeight: tap,
    justifyContent: 'center',
  },
  link: {
    fontSize: 14,
    fontWeight: fonts.semibold,
    color: colors.purpleText,
  },
  pressed: {
    opacity: 0.7,
  },
});
