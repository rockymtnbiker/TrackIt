import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatTargetDate } from '../../lib/goalShape';
import { parseLocalDate, toLocalDateString, todayLocal } from '../../lib/localDate';
import { colors, radius, space, tap, text } from '../../theme';
import { DatePickerModal } from '../DatePickerModal';

/** The Create sheet's target date row with the date wheel (board 42). Also in Ava's goal summary. */
export function TargetDateField({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  const [picking, setPicking] = useState(false);
  return (
    <>
      <View style={styles.dateRow}>
        <Pressable
          onPress={() => setPicking(true)}
          accessibilityRole="button"
          accessibilityLabel={
            value ? `Target date (optional), ${formatTargetDate(value)}` : 'Target date (optional)'
          }
          style={({ pressed }) => [styles.dateButton, pressed && styles.pressed]}
        >
          <Ionicons name="calendar-outline" size={18} color={colors.muted} />
          <Text style={styles.dateLabel}>Target date (optional)</Text>
          {value ? <Text style={styles.dateValue}>{formatTargetDate(value)}</Text> : null}
        </Pressable>
        {value ? (
          <Pressable
            onPress={() => onChange(null)}
            accessibilityRole="button"
            accessibilityLabel="Clear target date"
            style={({ pressed }) => [styles.clearButton, pressed && styles.pressed]}
          >
            <Ionicons name="close-circle" size={20} color={colors.muted} />
          </Pressable>
        ) : null}
      </View>

      {picking ? (
        <DatePickerModal
          title="Target date"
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
