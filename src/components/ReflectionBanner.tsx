import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, space } from '../theme';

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
  pressed: {
    opacity: 0.7,
  },
});
