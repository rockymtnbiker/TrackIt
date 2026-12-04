import { Ionicons } from '@expo/vector-icons';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { RootTabParamList } from '../navigation/TabNavigator';
import { colors, fonts, radius, space, tap } from '../theme';

/**
 * Stand-in for the + (Create) tab route; the + itself opens the Create sheet.
 * Full screen, back arrow, no bottom bar.
 */
function Placeholder({ title, children }: { title: string; children?: ReactNode }) {
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NavigationProp<RootTabParamList>>();
  return (
    <View style={[styles.screen, { paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <Pressable
        onPress={() => navigation.goBack()}
        style={styles.back}
        accessibilityRole="button"
        accessibilityLabel="Back"
      >
        <Ionicons name="chevron-back" size={26} color={colors.text} />
      </Pressable>
      <Text style={styles.title} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

export function CreatePlaceholderScreen() {
  return <Placeholder title="Create a goal" />;
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
    paddingHorizontal: space.lg,
  },
  back: {
    width: tap,
    height: tap,
    marginLeft: -space.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    marginTop: space.sm,
    marginBottom: space.xl,
    fontWeight: fonts.bold,
    fontSize: 28,
    color: colors.text,
  },
  list: {
    backgroundColor: colors.card,
    borderRadius: radius.md,
    overflow: 'hidden',
  },
  row: {
    minHeight: tap + space.sm,
    paddingHorizontal: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  rowText: {
    fontWeight: fonts.regular,
    fontSize: 16,
    color: colors.text,
  },
  listGap: {
    marginBottom: space.lg,
  },
  rowStack: {
    flex: 1,
    paddingVertical: space.sm,
  },
  rowSub: {
    fontSize: 13,
    color: colors.muted,
    marginTop: 2,
  },
  pressed: {
    opacity: 0.7,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.line,
    marginLeft: space.lg,
  },
});
