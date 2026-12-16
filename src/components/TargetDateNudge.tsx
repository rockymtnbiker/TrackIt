import { Pressable, StyleSheet, Text, View } from 'react-native';
import { formatShortDate } from '../utils/date';
import { colors, fonts, space } from '../theme';
import type { Goal } from '../types/goal';
import { BottomSheet, SheetPrimaryButton, SheetSecondaryButton } from './BottomSheet';

/**
 * Active top-level goals whose target date has been reached, earliest target date first.
 * Group copies are left out (slice 14f): only the admin changes a group goal's date, so "Not yet"
 * could not set a new one. A member's own goal connected to a group keeps the banner.
 * Home shows a banner for the first one only; the next shows once that one is answered
 * (achieved, or given a new date through "Not yet").
 */
export function targetDateReached(nodes: Goal[], today: string): Goal[] {
  return nodes
    .filter((goal) => {
      const target = goal.targetEndDate?.slice(0, 10);
      const groupCopy = goal.groupGoalId != null && goal.groupLink !== 'connected';
      return (
        goal.parentId == null &&
        goal.status === 'active' &&
        !groupCopy &&
        target != null &&
        target <= today
      );
    })
    .sort(
      (a, b) =>
        (a.targetEndDate ?? '').localeCompare(b.targetEndDate ?? '') ||
        a.sortOrder - b.sortOrder,
    );
}

/** Board 54: "{goal}: target date reached" with a blue Review pill. The whole pill is the tap. */
export function TargetDateBanner({ goal, onReview }: { goal: Goal; onReview: () => void }) {
  const title = goal.title || 'Untitled';
  return (
    <Pressable
      onPress={onReview}
      accessibilityRole="button"
      accessibilityLabel={`${title}: target date reached. Review`}
      style={({ pressed }) => [styles.banner, pressed && styles.pressed]}
    >
      <Text style={styles.bannerText} numberOfLines={1}>
        {title}: target date reached
      </Text>
      <View style={styles.review}>
        <Text style={styles.reviewText}>Review</Text>
      </View>
    </Pressable>
  );
}

/** Sheet 55: "Did you achieve your goal?" */
export function TargetDateSheet({
  goal,
  onAchieved,
  onNotYet,
  onClose,
}: {
  goal: Goal | null;
  onAchieved: () => void;
  onNotYet: () => void;
  onClose: () => void;
}) {
  const target = goal?.targetEndDate?.slice(0, 10);
  return (
    <BottomSheet
      visible={goal != null}
      title="Did you achieve your goal?"
      subtitle={
        goal
          ? `Your target date for ${goal.title || 'Untitled'} was ${target ? formatShortDate(target) : 'reached'}.`
          : undefined
      }
      onClose={onClose}
      scrimOpacity={0.45}
    >
      <SheetPrimaryButton label="Yes, I achieved it" onPress={onAchieved} large />
      <SheetSecondaryButton label="Not yet" onPress={onNotYet} />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  banner: {
    height: 56,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
    marginHorizontal: space.lg,
    // Same space above and below as the reflection banner.
    marginTop: 10,
    marginBottom: space.md,
    paddingTop: 8,
    paddingBottom: 8,
    paddingRight: 12,
    paddingLeft: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  bannerText: {
    flex: 1,
    fontSize: 14,
    fontWeight: fonts.medium,
    color: colors.text,
  },
  review: {
    height: 40,
    borderRadius: 20,
    paddingHorizontal: space.lg,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reviewText: {
    fontSize: 14,
    fontWeight: fonts.semibold,
    color: colors.card,
  },
  pressed: {
    opacity: 0.7,
  },
});
