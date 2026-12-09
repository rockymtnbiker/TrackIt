import DateTimePicker from '@react-native-community/datetimepicker';
import { useEffect, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { clockFromDate, dateAtClock } from '../lib/clock';
import { colors, space } from '../theme';
import { BottomSheet, SheetPrimaryButton, SheetQuietButton } from './BottomSheet';

/**
 * A time-wheel sheet (board 9d, ReminderTime): title, a muted line, the wheel, an optional
 * "Remove reminder" link and Done. `children` sit above the wheel (the reflection day chips).
 */
export function TimeWheelSheet({
  visible,
  title,
  subtitle,
  value,
  fallbackHour,
  onDone,
  onClose,
  onRemove,
  children,
}: {
  visible: boolean;
  title: string;
  subtitle?: string;
  /** `HH:MM:SS`, or null to start at the fallback hour. */
  value: string | null;
  fallbackHour: number;
  onDone: (clock: string) => void;
  onClose: () => void;
  onRemove?: () => void;
  children?: ReactNode;
}) {
  const [draft, setDraft] = useState(() => dateAtClock(value ?? '', fallbackHour, 0));

  useEffect(() => {
    if (visible) {
      setDraft(dateAtClock(value ?? '', fallbackHour, 0));
    }
  }, [visible, value, fallbackHour]);

  return (
    <BottomSheet visible={visible} title={title} subtitle={subtitle} onClose={onClose}>
      {children}
      <View style={styles.wheel}>
        <DateTimePicker
          value={draft}
          mode="time"
          display="spinner"
          minuteInterval={5}
          textColor={colors.text}
          onChange={(_event, date) => {
            if (date) {
              setDraft(date);
            }
          }}
        />
      </View>
      {onRemove ? <SheetQuietButton label="Remove reminder" onPress={onRemove} /> : null}
      <View style={styles.done}>
        <SheetPrimaryButton label="Done" large onPress={() => onDone(clockFromDate(draft))} />
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  wheel: {
    marginTop: space.lg,
    alignItems: 'center',
  },
  done: {
    marginTop: space.sm,
  },
});
