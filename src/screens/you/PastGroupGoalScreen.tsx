import { Ionicons } from '@expo/vector-icons';
import {
  useFocusEffect,
  useNavigation,
  type NavigationProp,
  type ParamListBase,
} from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Fragment, useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { listMyPastGroupGoals, type PastGroupEntry } from '../../lib/groupsApi';
import { todayLocal } from '../../lib/localDate';
import { openGoalDetailsOnHome } from '../../navigation/leaveGoalFlow';
import { useFloatingTabBarHeight } from '../../navigation/FloatingTabBar';
import type { YouStackParamList } from '../../navigation/YouStackNavigator';
import { colors, fonts, radius, space, tap } from '../../theme';
import { PastGoalBadge } from './PastGoalBadge';
import {
  groupEntryCounted,
  groupEntryDates,
  groupEntryLine,
  isAchievedGroupEntry,
} from './pastGoalText';

type Props = NativeStackScreenProps<YouStackParamList, 'PastGroupGoal'>;

const FINISHED = new Set(['closed', 'achieved', 'done']);

/**
 * Slice C: a group goal in Past goals, read-only. How the tie ended, the dates and the member's
 * own runs, and a row to their own goal while it exists. Never Reopen: the goal it came from is
 * already the member's own goal (active, in Past goals, or deleted).
 */
export default function PastGroupGoalScreen({ route }: Props) {
  const { entryId } = route.params;
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const insets = useSafeAreaInsets();
  const tabBarHeight = useFloatingTabBarHeight();
  const today = todayLocal();
  const [entry, setEntry] = useState<PastGroupEntry | null>(null);
  const [missing, setMissing] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let live = true;
      void listMyPastGroupGoals().then((entries) => {
        if (!live) {
          return;
        }
        const found = entries.find((item) => item.id === entryId) ?? null;
        setEntry(found);
        setMissing(found == null);
      });
      return () => {
        live = false;
      };
    }, [entryId]),
  );

  const back = (
    <Pressable
      onPress={() => navigation.goBack()}
      accessibilityRole="button"
      accessibilityLabel="Back"
      style={({ pressed }) => [styles.circle, pressed && styles.pressed]}
    >
      <Ionicons name="chevron-back" size={22} color={colors.text} />
    </Pressable>
  );

  if (!entry) {
    return (
      <View style={[styles.screen, { paddingTop: insets.top + space.sm }]}>
        <View style={styles.topBar}>{back}</View>
        <View style={styles.center}>
          {missing ? (
            <Text style={styles.muted}>This goal is no longer available.</Text>
          ) : (
            <ActivityIndicator color={colors.blue} />
          )}
        </View>
      </View>
    );
  }

  const rows: { label: string; value: string }[] = [
    { label: 'Dates', value: groupEntryDates(entry, today) },
    { label: entry.once ? 'Your result' : 'You counted', value: groupEntryCounted(entry) },
  ];

  const openSource = () => {
    if (!entry.sourceGoalId) {
      return;
    }
    if (entry.sourceStatus && FINISHED.has(entry.sourceStatus)) {
      navigation.navigate('PastGoal', { goalId: entry.sourceGoalId });
      return;
    }
    openGoalDetailsOnHome(navigation, entry.sourceGoalId);
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top + space.sm }]}>
      <View style={styles.topBar}>{back}</View>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: tabBarHeight + space.xl }]}
      >
        <View style={styles.titleRow}>
          <Ionicons
            name="people-outline"
            size={22}
            color={colors.blue}
            accessibilityLabel="Group goal"
          />
          <Text style={styles.title} accessibilityRole="header">
            {entry.title || 'Untitled'}
          </Text>
          <PastGoalBadge achieved={isAchievedGroupEntry(entry)} />
        </View>
        <Text style={styles.ended}>{groupEntryLine(entry, today)}</Text>

        <View style={styles.card}>
          {rows.map((row, index) => (
            <Fragment key={row.label}>
              {index > 0 ? <View style={styles.divider} /> : null}
              <View style={styles.row}>
                <Text style={styles.rowLabel}>{row.label}</Text>
                <Text style={styles.rowValue} numberOfLines={2}>
                  {row.value}
                </Text>
              </View>
            </Fragment>
          ))}
        </View>
        <Text style={styles.caption}>Only your own progress is shown.</Text>

        {entry.sourceGoalId ? (
          <Pressable
            onPress={openSource}
            accessibilityRole="button"
            accessibilityLabel={`Your goal: ${entry.sourceTitle || 'Untitled'}`}
            style={({ pressed }) => [styles.card, styles.sourceRow, pressed && styles.pressed]}
          >
            <Text style={styles.rowLabel}>Your goal</Text>
            <Text style={styles.rowValue} numberOfLines={2}>
              {entry.sourceTitle || 'Untitled'}
            </Text>
            <Ionicons name="chevron-forward" size={18} color={colors.muted} />
          </Pressable>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  topBar: {
    paddingHorizontal: space.lg,
    paddingBottom: space.sm,
  },
  circle: {
    width: tap,
    height: tap,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  muted: {
    fontSize: 14,
    color: colors.muted,
  },
  content: {
    paddingHorizontal: space.lg,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: space.sm,
  },
  title: {
    flexShrink: 1,
    fontSize: 28,
    fontWeight: fonts.bold,
    color: colors.text,
  },
  ended: {
    fontSize: 14,
    color: colors.muted,
    marginTop: space.xs,
    marginBottom: space.lg,
  },
  card: {
    borderRadius: radius.card,
    backgroundColor: colors.card,
    paddingHorizontal: space.lg,
  },
  row: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.sm,
  },
  rowLabel: {
    fontSize: 14,
    color: colors.muted,
  },
  rowValue: {
    flex: 1,
    fontSize: 15,
    color: colors.text,
    textAlign: 'right',
  },
  divider: {
    height: 1,
    backgroundColor: colors.line,
  },
  caption: {
    fontSize: 13,
    color: colors.muted,
    marginTop: space.sm,
  },
  sourceRow: {
    minHeight: 52,
    marginTop: space.xl,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.sm,
  },
  pressed: {
    opacity: 0.7,
  },
});
