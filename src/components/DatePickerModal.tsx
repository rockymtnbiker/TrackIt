import DateTimePicker from '@react-native-community/datetimepicker';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { firstDayOfYear, rollForward as rollDateForward } from '../lib/dateRollForward';
import { parseLocalDate, todayLocal } from '../lib/localDate';

function todayAtMidnight(): Date {
  return parseLocalDate(todayLocal());
}

function clampDate(date: Date, minimumDate?: Date, maximumDate?: Date): Date {
  if (minimumDate && date.getTime() < minimumDate.getTime()) {
    return minimumDate;
  }
  if (maximumDate && date.getTime() > maximumDate.getTime()) {
    return maximumDate;
  }
  return date;
}

/**
 * The shared date wheel. With `rollForward` (target dates), minimumDate is the earliest day he
 * may pick: the year wheel starts at that year, and a month or day that lands before it moves to
 * the next year instead of snapping back (scripts/check-date-roll.mjs).
 */
export function DatePickerModal({
  title,
  value,
  minimumDate,
  maximumDate,
  rollForward = false,
  onConfirm,
  onCancel,
}: {
  title: string;
  value: Date | null;
  minimumDate?: Date;
  maximumDate?: Date;
  rollForward?: boolean;
  onConfirm: (date: Date) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState(() =>
    clampDate(value ?? todayAtMidnight(), minimumDate, maximumDate),
  );
  const rolling = rollForward && minimumDate != null;
  const wheelMinimum = rolling ? firstDayOfYear(minimumDate) : minimumDate;

  return (
    <Modal visible animationType="fade" transparent onRequestClose={onCancel}>
      <View style={styles.overlay}>
        <View style={styles.card}>
          <Text style={styles.title}>{title}</Text>
          <DateTimePicker
            value={draft}
            mode="date"
            display="spinner"
            themeVariant="light"
            textColor="#111"
            minimumDate={wheelMinimum}
            maximumDate={maximumDate}
            onChange={(_event, date) => {
              if (!date) {
                return;
              }
              setDraft(
                rolling
                  ? rollDateForward(clampDate(date, undefined, maximumDate), minimumDate)
                  : clampDate(date, minimumDate, maximumDate),
              );
            }}
            style={styles.picker}
          />
          <View style={styles.actions}>
            <Pressable onPress={onCancel} style={styles.cancelButton}>
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
            <Pressable onPress={() => onConfirm(draft)} style={styles.doneButton}>
              <Text style={styles.doneText}>Done</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 16,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: '#111',
    marginBottom: 12,
  },
  picker: {
    height: 216,
    alignSelf: 'stretch',
  },
  actions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    marginTop: 8,
  },
  cancelButton: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: '#f0f0f0',
  },
  cancelText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#555',
  },
  doneButton: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: '#007aff',
  },
  doneText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#fff',
  },
});
