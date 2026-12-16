import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { progressLineStatus, type WeekProgress } from '../lib/reflect/weekReflect';
import { colors, fonts, space, tap } from '../theme';
import { ProgressRing } from './ProgressRing';

/**
 * Home's week line, under the week strip when neither banner shows: a small ring,
 * "This week: 31% · On track" and a chevron. No card; the row is the tap.
 */
export function WeekProgressLine({ progress, onPress }: { progress: WeekProgress; onPress: () => void }) {
  const status = progressLineStatus(progress.status);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`This week: ${progress.percent}%, ${status}`}
      style={({ pressed }) => [styles.line, pressed && styles.pressed]}
    >
      <ProgressRing percent={progress.percent} size={18} stroke={3} />
      <Text style={styles.lineText} numberOfLines={1}>
        {`This week: ${progress.percent}% · `}
        <Text style={styles.lineStatus}>{status}</Text>
      </Text>
      <Ionicons name="chevron-forward" size={16} color={colors.muted} />
    </Pressable>
  );
}

/**
 * Home's reflection banner (board Main): "Last week's reflection is waiting" with a blue Start
 * pill. The whole row is the tap. It shares the slot with the target-date banner and goes first.
 */
export function ReflectionBanner({ onStart }: { onStart: () => void }) {
  return (
    <Pressable
      onPress={onStart}
      accessibilityRole="button"
      accessibilityLabel="Last week's reflection is waiting. Start"
      style={({ pressed }) => [styles.banner, pressed && styles.pressed]}
    >
      <Text style={styles.text} numberOfLines={1}>
        {"Last week's reflection is waiting"}
      </Text>
      <View style={styles.start}>
        <Text style={styles.startText}>Start</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: {
    height: 56,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
    paddingLeft: 18,
    paddingRight: space.sm,
    marginTop: 10,
    marginBottom: space.md,
    marginHorizontal: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  text: {
    flex: 1,
    fontSize: 14,
    fontWeight: fonts.medium,
    color: colors.text,
  },
  start: {
    height: 40,
    borderRadius: 20,
    paddingHorizontal: 18,
    backgroundColor: colors.blue,
    justifyContent: 'center',
  },
  startText: {
    fontSize: 14,
    fontWeight: fonts.semibold,
    color: colors.card,
  },
  line: {
    minHeight: tap,
    marginTop: space.xs,
    marginBottom: space.xs,
    alignSelf: 'center',
    paddingHorizontal: space.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  lineText: {
    fontSize: 14,
    fontWeight: fonts.medium,
    color: colors.text,
  },
  lineStatus: {
    color: colors.greenText,
  },
  pressed: {
    opacity: 0.7,
  },
});
