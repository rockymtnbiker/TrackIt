import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, radius, space, tap } from '../theme';

export type ScreenTab<Key extends string> = {
  key: Key;
  label: string;
  /** Unread messages: a blue dot, with the count when one is given (0 hides it). */
  dot?: boolean;
  count?: number;
};

/**
 * Slice 14g: the tabs under the header on the Group and Partner screens. Tap only, no swipe, so
 * they never fight the back swipe or the app's sliding pages.
 */
export function ScreenTabs<Key extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: ScreenTab<Key>[];
  value: Key;
  onChange: (key: Key) => void;
}) {
  return (
    <View style={styles.strip} accessibilityRole="tablist">
      {tabs.map((tab) => {
        const on = tab.key === value;
        const count = tab.count ?? 0;
        const showDot = count > 0 || (tab.count == null && tab.dot === true);
        return (
          <Pressable
            key={tab.key}
            onPress={() => onChange(tab.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={
              count > 0
                ? `${tab.label}, ${count} new ${count === 1 ? 'message' : 'messages'}`
                : showDot
                  ? `${tab.label}, new messages`
                  : tab.label
            }
            style={styles.tab}
          >
            <View style={styles.labelRow}>
              <Text style={[styles.label, on && styles.labelOn]} numberOfLines={1}>
                {tab.label}
              </Text>
              {count > 0 ? (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{count > 99 ? '99+' : String(count)}</Text>
                </View>
              ) : showDot ? (
                <View style={styles.dot} />
              ) : null}
            </View>
            <View style={[styles.underline, on && styles.underlineOn]} />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  strip: {
    flexDirection: 'row',
    marginHorizontal: space.lg + space.xs,
    marginTop: space.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  tab: {
    flex: 1,
    minHeight: tap,
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingBottom: space.sm,
  },
  label: {
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.muted,
  },
  labelOn: {
    color: colors.text,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.blue,
  },
  badge: {
    minWidth: 18,
    height: 18,
    paddingHorizontal: 5,
    borderRadius: radius.pill,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    fontSize: 11,
    fontWeight: fonts.bold,
    color: colors.card,
  },
  underline: {
    alignSelf: 'stretch',
    height: 2,
    borderRadius: radius.pill,
    backgroundColor: 'transparent',
  },
  underlineOn: {
    backgroundColor: colors.blue,
  },
});
