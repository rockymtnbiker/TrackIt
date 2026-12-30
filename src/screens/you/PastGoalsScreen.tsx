import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useGroupGoalLabels } from '../../components/GroupGoalTag';
import { PillTabs } from '../../components/PillTabs';
import { useAuth } from '../../context/AuthContext';
import { getAllGoals } from '../../lib/goalTreeApi';
import { listMyPastGroupGoals, type PastGroupEntry } from '../../lib/groupsApi';
import { useFloatingTabBarHeight } from '../../navigation/FloatingTabBar';
import type { YouStackParamList } from '../../navigation/YouStackNavigator';
import { colors, fonts, radius, space, tap } from '../../theme';
import type { Goal } from '../../types/goal';
import { PastGoalBadge } from './PastGoalBadge';
import {
  endDay,
  isAchievedGroupCopy,
  isAchievedGroupEntry,
  isClosedGroupCopy,
  monthYear,
  pastGoals,
} from './pastGoalText';

type Props = NativeStackScreenProps<YouStackParamList, 'PastGoals'>;

type Filter = 'all' | 'achieved' | 'closed';

const TABS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'achieved', label: 'Achieved' },
  { key: 'closed', label: 'Closed' },
];

const EMPTY: Record<Filter, string> = {
  all: 'Nothing here yet.',
  achieved: 'No achieved goals yet.',
  closed: 'No closed goals yet.',
};

type Item =
  | { kind: 'goal'; goal: Goal; day: string }
  | { kind: 'group'; entry: PastGroupEntry; day: string };

/**
 * Past goals (25): every Achieved and Closed top-level goal, and (slice C) every group goal whose
 * tie ended, newest first.
 */
export default function PastGoalsScreen({ navigation }: Props) {
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  // This screen keeps the bottom bar (YouStackNavigator), so content clears it.
  const tabBarHeight = useFloatingTabBarHeight();
  const [filter, setFilter] = useState<Filter>('all');
  const [goals, setGoals] = useState<Goal[] | null>(null);
  const [entries, setEntries] = useState<PastGroupEntry[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      if (!user?.id) {
        return;
      }
      let live = true;
      void Promise.all([getAllGoals(user.id), listMyPastGroupGoals()])
        .then(([all, groupEntries]) => {
          if (live) {
            setGoals(pastGoals(all));
            setEntries(groupEntries);
            setLoadError(null);
          }
        })
        .catch((error) => {
          if (live) {
            setLoadError(error instanceof Error ? error.message : 'Could not load past goals.');
          }
        });
      return () => {
        live = false;
      };
    }, [user?.id]),
  );

  const items: Item[] = [
    ...(goals ?? []).map((goal): Item => ({ kind: 'goal', goal, day: endDay(goal) ?? '' })),
    ...entries.map((entry): Item => ({ kind: 'group', entry, day: entry.lastTo ?? '' })),
  ].sort((a, b) => b.day.localeCompare(a.day));
  const shown = items.filter((item) => {
    if (filter === 'all') {
      return true;
    }
    const achieved =
      item.kind === 'goal' ? item.goal.status === 'achieved' : isAchievedGroupEntry(item.entry);
    return filter === 'achieved' ? achieved : !achieved;
  });
  const labels = useGroupGoalLabels(
    (goals ?? []).map((goal) =>
      isClosedGroupCopy(goal) || isAchievedGroupCopy(goal) ? goal.groupGoalId : null,
    ),
  );

  return (
    <View style={[styles.screen, { paddingTop: insets.top + space.sm }]}>
      <View style={styles.topBar}>
        <Pressable
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={({ pressed }) => [styles.circle, pressed && styles.pressed]}
        >
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
      </View>
      <Text style={styles.title} accessibilityRole="header">
        Past goals
      </Text>
      <PillTabs tabs={TABS} selected={filter} onSelect={setFilter} />
      {goals == null ? (
        <View style={styles.center}>
          {loadError ? (
            <Text style={styles.empty}>{loadError}</Text>
          ) : (
            <ActivityIndicator color={colors.blue} />
          )}
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[styles.list, { paddingBottom: tabBarHeight + space.xl }]}
        >
          {shown.length === 0 ? <Text style={styles.empty}>{EMPTY[filter]}</Text> : null}
          {shown.map((item) => {
            if (item.kind === 'group') {
              const { entry } = item;
              const achieved = isAchievedGroupEntry(entry);
              const entryGroup = entry.groupName?.trim();
              return (
                <Pressable
                  key={`group-${entry.id}`}
                  onPress={() => navigation.navigate('PastGroupGoal', { entryId: entry.id })}
                  accessibilityRole="button"
                  accessibilityLabel={`${entry.title || 'Untitled'}, ${achieved ? 'Achieved' : 'Closed'}, group goal${entryGroup ? `, ${entryGroup}` : ''}`}
                  style={({ pressed }) => [styles.card, pressed && styles.pressed]}
                >
                  <View style={styles.cardText}>
                    <View style={styles.titleLine}>
                      <Ionicons name="people-outline" size={15} color={colors.blue} />
                      <Text style={[styles.cardTitle, styles.titleShrink]} numberOfLines={1}>
                        {entry.title || 'Untitled'}
                      </Text>
                    </View>
                    <Text style={styles.cardSub}>{monthYear(entry.lastTo)}</Text>
                    {entryGroup ? (
                      <View style={styles.tagRow}>
                        <Text style={styles.tag} numberOfLines={1}>{`Group goal · ${entryGroup}`}</Text>
                      </View>
                    ) : null}
                  </View>
                  <PastGoalBadge achieved={achieved} />
                </Pressable>
              );
            }
            const { goal } = item;
            const group = goal.groupGoalId ? labels.get(goal.groupGoalId) : undefined;
            // Closed: only when the admin closed the group goal. Achieved: always (slice 14f).
            const groupName =
              group && ((group.closed && isClosedGroupCopy(goal)) || isAchievedGroupCopy(goal))
                ? group.name
                : null;
            return (
            <Pressable
              key={goal.id}
              onPress={() => navigation.navigate('PastGoal', { goalId: goal.id })}
              accessibilityRole="button"
              accessibilityLabel={`${goal.title || 'Untitled'}, ${goal.status === 'achieved' ? 'Achieved' : 'Closed'}${groupName ? `, group goal, ${groupName}` : ''}`}
              style={({ pressed }) => [styles.card, pressed && styles.pressed]}
            >
              <View style={styles.cardText}>
                <Text style={styles.cardTitle} numberOfLines={1}>
                  {goal.title || 'Untitled'}
                </Text>
                <Text style={styles.cardSub}>{monthYear(endDay(goal))}</Text>
                {groupName ? (
                  <View style={styles.tagRow}>
                    <Text style={styles.tag} numberOfLines={1}>{`Group goal · ${groupName}`}</Text>
                  </View>
                ) : null}
              </View>
              <PastGoalBadge goal={goal} />
            </Pressable>
            );
          })}
        </ScrollView>
      )}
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
  title: {
    fontSize: 28,
    fontWeight: fonts.bold,
    color: colors.text,
    paddingHorizontal: space.lg,
    marginBottom: space.md,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  list: {
    paddingHorizontal: space.lg,
    gap: space.sm,
  },
  card: {
    minHeight: 64,
    paddingVertical: space.md,
    borderRadius: radius.card,
    backgroundColor: colors.card,
    paddingHorizontal: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  cardText: {
    flex: 1,
  },
  titleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
  },
  titleShrink: {
    flexShrink: 1,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  cardSub: {
    fontSize: 12,
    color: colors.muted,
    marginTop: 2,
  },
  tagRow: {
    flexDirection: 'row',
    marginTop: 6,
  },
  tag: {
    height: 24,
    lineHeight: 24,
    paddingHorizontal: 10,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: colors.blueTint,
    color: colors.blueText,
    fontSize: 12,
    fontWeight: fonts.semibold,
    flexShrink: 1,
  },
  empty: {
    fontSize: 14,
    color: colors.muted,
    textAlign: 'center',
    marginTop: space.xl,
  },
  pressed: {
    opacity: 0.7,
  },
});
