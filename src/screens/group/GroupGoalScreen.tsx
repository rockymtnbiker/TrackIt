import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../context/AuthContext';
import { useSettings } from '../../context/SettingsContext';
import { formatAmount } from '../../lib/goalDetailText';
import { formatTargetDate } from '../../lib/goalShape';
import {
  addGroupGoalToMyGoals,
  getGroup,
  groupErrorMessage,
  listGroupGoals,
  type GroupDetail,
  type GroupGoalTemplate,
} from '../../lib/groupsApi';
import {
  countText,
  doneCountText,
  getGroupGoalWeeks,
  getGroupWeek,
  initials,
  isOnPace,
  memberDoneText,
  perPersonText,
  shortDate,
  unitWord,
  type GroupGoalWeekBar,
  type GroupWeek,
} from '../../lib/groupWeekApi';
import { todayLocal } from '../../lib/localDate';
import { startOfWeek } from '../../lib/week';
import type { CommunityStackParamList } from '../../navigation/CommunityStackNavigator';
import { useFloatingTabBarHeight } from '../../navigation/FloatingTabBar';
import { colors, fonts, radius, space, tap } from '../../theme';
import { CircleButton, Initial, NavRow, Pace, ProgressBar, parts } from './groupParts';

type Props = NativeStackScreenProps<CommunityStackParamList, 'GroupGoal'>;

const BAR_MAX = 64;

/** Board GroupGoal: one group goal's week, the last weeks as bars, Who did what and your copy. */
export default function GroupGoalScreen({ navigation, route }: Props) {
  const { groupId, groupGoalId } = route.params;
  const insets = useSafeAreaInsets();
  const tabBarHeight = useFloatingTabBarHeight();
  const { user } = useAuth();
  const { settings } = useSettings();
  const [group, setGroup] = useState<GroupDetail | null>(null);
  const [week, setWeek] = useState<GroupWeek | null>(null);
  const [bars, setBars] = useState<GroupGoalWeekBar[]>([]);
  const [template, setTemplate] = useState<GroupGoalTemplate | null>(null);
  const [adding, setAdding] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const weekStart = startOfWeek(todayLocal(), settings.weekStart);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [nextGroup, nextWeek, nextBars] = await Promise.all([
        getGroup(groupId),
        getGroupWeek(groupId, weekStart),
        getGroupGoalWeeks(groupGoalId, 4),
      ]);
      setGroup(nextGroup);
      setWeek(nextWeek);
      setBars(nextBars);
      if (nextGroup.role === 'admin') {
        const templates = await listGroupGoals(groupId).catch(() => [] as GroupGoalTemplate[]);
        setTemplate(templates.find((entry) => entry.id === groupGoalId) ?? null);
      } else {
        setTemplate(null);
      }
    } catch (cause) {
      setError(groupErrorMessage(cause, 'Could not load this group goal.'));
    } finally {
      setLoading(false);
    }
  }, [groupId, groupGoalId, weekStart]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const goal = week?.goals.find((entry) => entry.groupGoalId === groupGoalId) ?? null;
  const mine = goal?.members.find((member) => member.userId === user?.id) ?? null;
  const faces = (goal?.members ?? []).slice(0, 4);
  const aim = goal ? perPersonText(goal) : null;
  const currentTarget = goal?.totalTarget ?? 0;
  // One time (slice 14f): a Done card instead of the week, and bars of people finished by week.
  const once = goal?.kind === 'once';

  const addMine = async () => {
    if (adding) {
      return;
    }
    setAdding(true);
    try {
      await addGroupGoalToMyGoals(groupGoalId);
      await load();
    } catch (cause) {
      Alert.alert('Could not add', groupErrorMessage(cause, 'The group goal was not added.'));
    } finally {
      setAdding(false);
    }
  };

  return (
    <View style={[parts.screen, { paddingTop: insets.top + space.sm }]}>
      <View style={parts.header}>
        <CircleButton icon="chevron-back" label="Back" onPress={() => navigation.goBack()} />
      </View>
      <ScrollView contentContainerStyle={[parts.content, { paddingBottom: tabBarHeight + space.xl }]}>
        {loading && !week ? (
          <ActivityIndicator color={colors.blue} style={styles.loading} />
        ) : !goal ? (
          <>
            <Text style={parts.error}>{error ?? 'This group goal is no longer here.'}</Text>
            {error ? (
              <Pressable onPress={() => void load()} style={parts.retry} accessibilityRole="button">
                <Text style={parts.retryText}>Try again</Text>
              </Pressable>
            ) : null}
          </>
        ) : (
          <>
            <View style={styles.tagRow}>
              <Text style={styles.tag} numberOfLines={1}>{`Group goal · ${group?.name ?? ''}`}</Text>
            </View>
            <Text style={[parts.title, styles.title]} accessibilityRole="header">
              {goal.title}
            </Text>
            {aim ? <Text style={parts.subtitle}>{aim}</Text> : null}
            {once && goal.targetEndDate ? (
              <Text style={parts.subtitle}>{`Target date ${formatTargetDate(goal.targetEndDate)}`}</Text>
            ) : null}

            {once ? (
              <View style={[parts.card, styles.firstCard]}>
                <Text style={parts.eyebrow}>DONE</Text>
                <View style={parts.bigRow}>
                  <Text style={parts.big} numberOfLines={1} adjustsFontSizeToFit>
                    {doneCountText(goal)}
                  </Text>
                </View>
                <ProgressBar pct={goal.pct} />
              </View>
            ) : (
            <View style={[parts.card, styles.firstCard]}>
              <View style={parts.cardHead}>
                <Text style={parts.eyebrow}>THIS WEEK</Text>
                <Pace onPace={isOnPace(goal, weekStart)} />
              </View>
              <View style={parts.bigRow}>
                <Text style={parts.big}>{`${goal.pct}%`}</Text>
                <Text style={parts.bigNote}>{countText(goal)}</Text>
              </View>
              <ProgressBar pct={goal.pct} />
            </View>
            )}

            <View style={parts.card}>
              <Text style={parts.eyebrow}>
                {once
                  ? `FINISHED BY WEEK, OUT OF ${formatAmount(currentTarget)}`
                  : `${unitWord(goal).toUpperCase()} PER WEEK, OUT OF ${formatAmount(currentTarget)}`}
              </Text>
              <View style={styles.chart}>
                {bars.map((bar, index) => {
                  const current = index === bars.length - 1;
                  const target = bar.totalTarget > 0 ? bar.totalTarget : currentTarget;
                  const height = target > 0 ? Math.min(1, bar.totalDone / target) * BAR_MAX : 0;
                  return (
                    <View
                      key={bar.weekStart}
                      style={styles.barCol}
                      accessible
                      accessibilityLabel={`${current ? 'This week' : shortDate(bar.weekStart)}, ${formatAmount(bar.totalDone)}`}
                    >
                      <Text style={styles.barValue}>{bar.beforeStart ? '' : formatAmount(bar.totalDone)}</Text>
                      <View
                        style={[
                          styles.bar,
                          { height: Math.max(bar.totalDone > 0 ? 4 : 0, height) },
                          current ? styles.barNow : styles.barPast,
                        ]}
                      />
                      <Text style={styles.barLabel}>{current ? 'This wk' : shortDate(bar.weekStart)}</Text>
                    </View>
                  );
                })}
              </View>
            </View>

            <View style={styles.rowsGap} />
            <NavRow
              tall
              left={
                <View style={styles.faces}>
                  {faces.map((member, index) => (
                    <View key={member.userId} style={[styles.face, index > 0 && styles.faceOverlap]}>
                      <Initial letters={initials(member)} size={28} />
                    </View>
                  ))}
                </View>
              }
              title="Who did what"
              subtitle="Day by day, by person"
              onPress={() => navigation.navigate('GroupWho', { groupId, groupGoalId })}
            />
            {mine && mine.goalId ? (
              <NavRow
                tall
                left={<Initial letters={initials(mine)} size={40} />}
                title="Your copy"
                subtitle={
                  once
                    ? memberDoneText(mine)
                    : `${formatAmount(mine.done)} of ${formatAmount(mine.target ?? 0)} this week`
                }
                onPress={() => navigation.navigate('Goal', { goalId: mine.goalId })}
              />
            ) : (
              <NavRow
                tall
                title="Add to my goals"
                subtitle="Get your own copy of this goal"
                onPress={() => void addMine()}
              />
            )}
            {template ? (
              <Pressable
                onPress={() =>
                  navigation.navigate('GroupGoalForm', {
                    groupId,
                    groupName: group?.name ?? '',
                    groupGoalId,
                  })
                }
                style={({ pressed }) => [styles.edit, pressed && parts.pressed]}
                accessibilityRole="button"
                accessibilityLabel="Edit group goal"
              >
                <Text style={styles.editText}>Edit group goal</Text>
              </Pressable>
            ) : null}
          </>
        )}
      </ScrollView>

    </View>
  );
}

const styles = StyleSheet.create({
  loading: {
    marginTop: space.xxl,
  },
  tagRow: {
    marginTop: space.sm,
    flexDirection: 'row',
  },
  tag: {
    height: 28,
    lineHeight: 28,
    paddingHorizontal: space.md,
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: colors.blueTint,
    color: colors.blueText,
    fontSize: 12,
    fontWeight: fonts.semibold,
  },
  title: {
    marginTop: 10,
  },
  firstCard: {
    marginTop: space.lg,
  },
  chart: {
    marginTop: 10,
    height: 100,
    flexDirection: 'row',
    alignItems: 'flex-end',
  },
  barCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: space.xs,
  },
  barValue: {
    fontSize: 12,
    fontWeight: fonts.semibold,
    color: colors.muted,
    fontVariant: ['tabular-nums'],
  },
  bar: {
    width: 36,
    borderRadius: radius.sm,
  },
  barPast: {
    backgroundColor: colors.green,
  },
  barNow: {
    backgroundColor: colors.blue,
  },
  barLabel: {
    fontSize: 11,
    color: colors.muted,
  },
  rowsGap: {
    height: space.xs,
  },
  faces: {
    flexDirection: 'row',
  },
  face: {
    borderRadius: 16,
    borderWidth: 2,
    borderColor: colors.card,
  },
  faceOverlap: {
    marginLeft: -8,
  },
  edit: {
    marginTop: space.xs,
    minHeight: tap,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editText: {
    fontSize: 14,
    fontWeight: fonts.semibold,
    color: colors.blueText,
  },
});
