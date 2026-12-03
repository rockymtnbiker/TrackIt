import { Ionicons } from '@expo/vector-icons';
import { useNavigation, type NavigationProp } from '@react-navigation/native';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { RootTabParamList } from '../navigation/TabNavigator';
import { colors, fonts, radius, space, tap } from '../theme';

/**
 * Stand-ins for the + (Create) and J (You) buttons until their own slices are built.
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

export function YouPlaceholderScreen() {
  const navigation = useNavigation<NavigationProp<RootTabParamList>>();
  return (
    <Placeholder title="You">
      {/* TEMP: remove when replaced. Version 1's Plan and Reflect, until version 2 replaces them. */}
      <View style={styles.list}>
        <TempRow label="Plan (version 1)" onPress={() => navigation.navigate('Goals')} />
        <View style={styles.divider} />
        <TempRow label="Reflect (version 1)" onPress={() => navigation.navigate('Dashboard')} />
      </View>
    </Placeholder>
  );
}

// TEMP: remove when replaced.
function TempRow({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={styles.row} accessibilityRole="button" accessibilityLabel={label}>
      <Text style={styles.rowText}>{label}</Text>
      <Ionicons name="chevron-forward" size={18} color={colors.muted} />
    </Pressable>
  );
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
    fontFamily: fonts.display.bold,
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
    fontFamily: fonts.body.regular,
    fontSize: 16,
    color: colors.text,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.line,
    marginLeft: space.lg,
  },
});
