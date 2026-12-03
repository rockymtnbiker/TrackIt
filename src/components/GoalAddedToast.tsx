import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { hideGoalAddedToast, useGoalAddedToast } from '../lib/goalAddedToast';
import { useFloatingTabBarHeight } from '../navigation/FloatingTabBar';
import { colors, radius, space, tap, text } from '../theme';

/** "Goal added" with View, just above the bottom bar, for 4 seconds after the Create sheet saves. */
export function GoalAddedToast({ onView }: { onView: (goalId: string) => void }) {
  const goalId = useGoalAddedToast();
  const barHeight = useFloatingTabBarHeight();

  if (!goalId) {
    return null;
  }

  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrap, { bottom: barHeight + space.sm }]}
      accessibilityLiveRegion="polite"
    >
      <View style={styles.toast}>
        <Ionicons name="checkmark-circle" size={20} color={colors.green} />
        <Text style={styles.message}>Goal added</Text>
        <Pressable
          onPress={() => {
            hideGoalAddedToast();
            onView(goalId);
          }}
          accessibilityRole="button"
          accessibilityLabel="View the new goal"
          style={({ pressed }) => [styles.view, pressed && styles.pressed]}
        >
          <Text style={styles.viewText}>View</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: space.lg,
    right: space.lg,
    alignItems: 'center',
  },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    alignSelf: 'stretch',
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    paddingLeft: space.lg,
    paddingRight: space.xs,
    shadowColor: colors.text,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 4,
  },
  message: {
    ...text.rowTitle,
    color: colors.text,
    flex: 1,
  },
  view: {
    minWidth: tap,
    minHeight: tap,
    paddingHorizontal: space.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  viewText: {
    ...text.pill,
    color: colors.blueText,
  },
  pressed: {
    opacity: 0.7,
  },
});
