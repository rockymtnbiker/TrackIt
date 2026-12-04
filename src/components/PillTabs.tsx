import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, radius, space, tap, text } from '../theme';

/**
 * The version 2 tab bar: a gray inset bar with the selected tab filled blue, each tab 44 tall.
 * Used by the goal screen (Summary, Progress, Steps, Details) and Past goals (All, Achieved,
 * Closed), so its look changes in one place.
 */
export function PillTabs<Key extends string>({
  tabs,
  selected,
  onSelect,
  accent,
}: {
  tabs: readonly { key: Key; label: string }[];
  selected: Key;
  onSelect: (key: Key) => void;
  /** The selected tab's color; blue unless set (purple in reflect mode). */
  accent?: string;
}) {
  return (
    <View style={styles.tabs} accessibilityRole="tablist">
      {tabs.map((item) => {
        const isSelected = selected === item.key;
        return (
          <Pressable
            key={item.key}
            onPress={() => onSelect(item.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: isSelected }}
            style={[
              styles.tab,
              isSelected && styles.tabSelected,
              isSelected && accent ? { backgroundColor: accent } : null,
            ]}
          >
            <Text style={[styles.tabText, isSelected && styles.tabTextSelected]}>{item.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  tabs: {
    flexDirection: 'row',
    marginHorizontal: space.lg,
    marginBottom: space.md,
    padding: 2,
    borderRadius: radius.md,
    backgroundColor: colors.fill,
  },
  tab: {
    flex: 1,
    minHeight: tap,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md - 2,
  },
  tabSelected: {
    backgroundColor: colors.blue,
  },
  tabText: {
    ...text.tab,
    color: colors.muted,
  },
  tabTextSelected: {
    color: colors.card,
  },
});
