import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts, space } from '../../theme';
import type { Goal } from '../../types/goal';

/** Past goals badge (25, 25a): Achieved = green with white text; Closed = gray with muted text. */
export function PastGoalBadge({ goal, achieved: given }: { goal?: Goal; achieved?: boolean }) {
  const achieved = given ?? goal?.status === 'achieved';
  return (
    <View style={[styles.badge, achieved ? styles.achieved : styles.closed]}>
      <Text style={[styles.text, achieved ? styles.achievedText : styles.closedText]}>
        {achieved ? 'Achieved' : 'Closed'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    height: 28,
    borderRadius: 14,
    paddingHorizontal: space.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  achieved: {
    backgroundColor: colors.greenText,
  },
  closed: {
    backgroundColor: colors.line,
  },
  text: {
    fontSize: 12,
    fontWeight: fonts.semibold,
  },
  achievedText: {
    color: colors.card,
  },
  closedText: {
    color: colors.muted,
  },
});
