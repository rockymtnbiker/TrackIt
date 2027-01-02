import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { formatTargetDate } from '../../lib/goalShape';
import { parseLocalDate, toLocalDateString, todayLocal } from '../../lib/localDate';
import { colors, radius, space, tap, text } from '../../theme';
import { DatePickerModal } from '../DatePickerModal';

/**
 * A target date row with the date wheel (board 42), in Ava's goal summary. With labelLeft it is the
 * Create sheet's Target end, which looks like the same row on Details.
 */
export function TargetDateField({
  value,
  onChange,
  label = 'Target date (optional)',
  style,
  labelLeft = false,
  locked = false,
}: {
  value: string | null;
  onChange: (value: string | null) => void;
  label?: string;
  style?: StyleProp<ViewStyle>;
  labelLeft?: boolean;
  /** Shown but can't be changed (a published group goal). */
  locked?: boolean;
}) {
  const [picking, setPicking] = useState(false);
  return (
    <>
      <View style={[styles.dateRow, labelLeft && styles.noMargin, style]}>
        {labelLeft ? <Text style={styles.leftLabel}>{label}</Text> : null}
        <Pressable
          onPress={() => setPicking(true)}
          disabled={locked}
          accessibilityState={{ disabled: locked }}
          accessibilityRole="button"
          accessibilityLabel={
            value ? `${label}, ${formatTargetDate(value)}` : label
          }
          style={({ pressed }) => [styles.dateButton, pressed && styles.pressed]}
        >
          {labelLeft ? (
            <>
              <Text style={[styles.dateLabel, (!value || locked) && styles.muted]}>
                {value ? formatTargetDate(value) : locked ? 'None' : 'Pick a date'}
              </Text>
              {value || locked ? null : (
                <Ionicons name="calendar-outline" size={18} color={colors.muted} />
              )}
            </>
          ) : (
            <>
              <Ionicons name="calendar-outline" size={18} color={colors.muted} />
              <Text style={styles.dateLabel}>{label}</Text>
              {value ? <Text style={styles.dateValue}>{formatTargetDate(value)}</Text> : null}
            </>
          )}
        </Pressable>
        {value && !locked ? (
          <Pressable
            onPress={() => onChange(null)}
            accessibilityRole="button"
            accessibilityLabel={labelLeft ? `Clear ${label.toLowerCase()}` : 'Clear target date'}
            style={({ pressed }) => [styles.clearButton, pressed && styles.pressed]}
          >
            <Ionicons name="close-circle" size={20} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>

      {picking ? (
        <DatePickerModal
          title={labelLeft ? label : 'Target date'}
          value={value ? parseLocalDate(value) : null}
          minimumDate={parseLocalDate(todayLocal())}
          rollForward
          onConfirm={(date) => {
            onChange(toLocalDateString(date));
            setPicking(false);
          }}
          onCancel={() => setPicking(false)}
        />
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: space.xl,
    backgroundColor: colors.card,
    borderRadius: radius.md,
  },
  noMargin: {
    marginTop: 0,
  },
  leftLabel: {
    ...text.body,
    color: colors.muted,
    width: 104,
    paddingLeft: space.md,
  },
  muted: {
    color: colors.muted,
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
  pressed: {
    opacity: 0.7,
  },
});
