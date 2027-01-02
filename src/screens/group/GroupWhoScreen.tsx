import { useCallback, useEffect, useState } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../context/AuthContext';
import { useSettings } from '../../context/SettingsContext';
import { formatAmount } from '../../lib/goalDetailText';
import { getGroup, groupErrorMessage } from '../../lib/groupsApi';
import {
  countText,
  daysText,
  memberDoneText,
  getGroupWeek,
  initials,
  weekRangeText,
  type GroupWeek,
  type GroupWeekMember,
} from '../../lib/groupWeekApi';
import { todayLocal } from '../../lib/localDate';
import { startOfWeek } from '../../lib/week';
import type { CommunityStackParamList } from '../../navigation/CommunityStackNavigator';
import { useFloatingTabBarHeight } from '../../navigation/FloatingTabBar';
import { addDays } from '../../utils/date';
import { colors, fonts, radius, space, tap, text } from '../../theme';
import { CircleButton, Initial, parts } from './groupParts';

type Props = NativeStackScreenProps<CommunityStackParamList, 'GroupWho'>;

/** One segment per counted target up to 7; above that, one continuous bar. */
function MemberBar({ member }: { member: GroupWeekMember }) {
  const target = member.target ?? 0;
  if (target > 0 && target <= 7 && Number.isInteger(target)) {
    const filled = Math.min(target, Math.floor(member.done));
    return (
      <View style={styles.segments}>
        {Array.from({ length: target }, (_, index) => (
          <View key={index} style={[styles.segment, index < filled ? styles.segmentOn : styles.segmentOff]} />
        ))}
      </View>
    );
  }
  return (
    <View style={[styles.segments, styles.segmentOff, styles.bar]}>
      <View style={[styles.barFill, { width: `${Math.max(0, Math.min(100, member.pct))}%` }]} />
    </View>
  );
}

/** Boards GroupWho and GroupWhoPrivate: each member's week on one group goal. */
export default function GroupWhoScreen({ navigation, route }: Props) {
  const { groupId } = route.params;
  const insets = useSafeAreaInsets();
  const tabBarHeight = useFloatingTabBarHeight();
  const { user } = useAuth();
  const { settings } = useSettings();
  const currentWeek = startOfWeek(todayLocal(), settings.weekStart);
  const [goalId, setGoalId] = useState(route.params.groupGoalId);
  const [weekStart, setWeekStart] = useState(currentWeek);
  const [groupName, setGroupName] = useState('');
  const [week, setWeek] = useState<GroupWeek | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [group, nextWeek] = await Promise.all([getGroup(groupId), getGroupWeek(groupId, weekStart)]);
      setGroupName(group.name);
      setWeek(nextWeek);
    } catch (cause) {
      setError(groupErrorMessage(cause, 'Could not load this week.'));
    } finally {
      setLoading(false);
    }
  }, [groupId, weekStart]);

  useEffect(() => {
    void load();
  }, [load]);

  const goals = week?.goals ?? [];
  const goal = goals.find((entry) => entry.groupGoalId === goalId) ?? goals[0] ?? null;
  const isCurrent = weekStart >= currentWeek;
  const canGoBack = goal != null && goal.firstWeek !== '' && weekStart > goal.firstWeek;
  const privateView = week != null && !week.showMemberProgress;
  const members = goal?.members ?? [];
  // One time (slice 14f): done or not, with no weeks to page through; always as of now.
  const once = goal?.kind === 'once';
  // Adds up: each person's total so far, also with no weeks.
  const addsUp = goal?.kind === 'addsUp';
  const noWeeks = once || addsUp;

  useEffect(() => {
    if (noWeeks && weekStart !== currentWeek) {
      setWeekStart(currentWeek);
    }
  }, [noWeeks, weekStart, currentWeek]);

  return (
    <View style={[parts.screen, { paddingTop: insets.top + space.sm }]}>
      <View style={parts.header}>
        <CircleButton icon="chevron-back" label="Back" onPress={() => navigation.goBack()} />
      </View>
      <ScrollView contentContainerStyle={[parts.content, { paddingBottom: tabBarHeight + space.xl }]}>
        <Text style={parts.title} accessibilityRole="header">
          Who did what
        </Text>
        {goal ? <Text style={parts.subtitle}>{`${goal.title} · ${groupName}`}</Text> : null}

        {goals.length > 1 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.picker}>
            {goals.map((entry) => {
              const on = entry.groupGoalId === goal?.groupGoalId;
              return (
                <Pressable
                  key={entry.groupGoalId}
                  onPress={() => setGoalId(entry.groupGoalId)}
                  style={({ pressed }) => [styles.choice, on && styles.choiceOn, pressed && parts.pressed]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={entry.title}
                >
                  <Text style={[styles.choiceText, on && styles.choiceTextOn]} numberOfLines={1}>
                    {entry.title}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}

        {noWeeks ? null : (
        <View style={styles.weekRow}>
          <Pressable
            onPress={() => setWeekStart((value) => addDays(value, -7))}
            disabled={!canGoBack || loading}
            style={[styles.arrow, !canGoBack && styles.arrowOff]}
            accessibilityRole="button"
            accessibilityLabel="Earlier week"
            accessibilityState={{ disabled: !canGoBack }}
          >
            <Ionicons name="chevron-back" size={20} color={colors.text} />
          </Pressable>
          <Text style={styles.weekLabel}>
            {`${weekRangeText(weekStart)}${isCurrent ? ' · this week' : ''}`}
          </Text>
          <Pressable
            onPress={() => setWeekStart((value) => addDays(value, 7))}
            disabled={isCurrent || loading}
            style={[styles.arrow, isCurrent && styles.arrowOff]}
            accessibilityRole="button"
            accessibilityLabel="Later week"
            accessibilityState={{ disabled: isCurrent }}
          >
            <Ionicons name="chevron-forward" size={20} color={colors.text} />
          </Pressable>
        </View>
        )}

        {loading && !week ? (
          <ActivityIndicator color={colors.blue} style={styles.loading} />
        ) : error ? (
          <>
            <Text style={parts.error}>{error}</Text>
            <Pressable onPress={() => void load()} style={parts.retry} accessibilityRole="button">
              <Text style={parts.retryText}>Try again</Text>
            </Pressable>
          </>
        ) : goal ? (
          <>
            <View style={styles.groupRow}>
              <Text style={styles.groupLabel}>{addsUp ? 'Group so far' : 'Group'}</Text>
              <Text style={styles.groupCount}>{countText(goal)}</Text>
            </View>

            {members.length > 0 ? (
              <View style={styles.list}>
                {members.map((member, index) => {
                  const me = member.userId === user?.id;
                  return (
                    <View
                      key={member.userId}
                      style={[styles.member, me && styles.memberMe, index < members.length - 1 && styles.memberLine]}
                    >
                      <Initial letters={initials(member)} />
                      <View style={styles.memberBody}>
                        <View style={styles.memberHead}>
                          <Text style={styles.memberName} numberOfLines={1}>
                            {me ? 'You' : member.screenName}
                          </Text>
                          {once ? (
                            <Text style={member.hit ? styles.done : styles.count}>
                              {member.hit ? memberDoneText(member) : 'Not done yet'}
                            </Text>
                          ) : member.hit && !addsUp ? (
                            <Text style={styles.done}>Done</Text>
                          ) : (
                            <Text style={member.hit ? styles.done : styles.count}>
                              {member.target != null
                                ? `${formatAmount(member.done)} of ${formatAmount(member.target)}`
                                : formatAmount(member.done)}
                            </Text>
                          )}
                        </View>
                        {once ? null : (
                          <>
                            {addsUp && member.target == null ? null : <MemberBar member={member} />}
                            {addsUp ? null : (
                              <Text style={styles.days}>{daysText(member.days, isCurrent)}</Text>
                            )}
                          </>
                        )}
                      </View>
                    </View>
                  );
                })}
              </View>
            ) : null}

            {privateView ? (
              <>
                <View style={styles.note}>
                  <Text style={styles.noteText}>
                    Individual progress is turned off for this group. You see your own progress and the group total.
                  </Text>
                </View>
                <Text style={styles.noteSub}>The group admin sets this.</Text>
              </>
            ) : null}
          </>
        ) : (
          <Text style={parts.error}>This group goal is no longer here.</Text>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  loading: {
    marginTop: space.xxl,
  },
  picker: {
    marginTop: space.md,
    gap: space.sm,
  },
  choice: {
    minHeight: 36,
    paddingHorizontal: 14,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    justifyContent: 'center',
    maxWidth: 220,
  },
  choiceOn: {
    backgroundColor: colors.blueTint,
  },
  choiceText: {
    fontSize: 13,
    fontWeight: fonts.semibold,
    color: colors.muted,
  },
  choiceTextOn: {
    color: colors.blueText,
  },
  weekRow: {
    marginTop: space.sm,
    height: tap,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  arrow: {
    width: tap,
    height: tap,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arrowOff: {
    opacity: 0.25,
  },
  weekLabel: {
    ...text.rowTitle,
    color: colors.text,
  },
  groupRow: {
    borderRadius: radius.card,
    backgroundColor: colors.card,
    paddingVertical: space.md,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  groupLabel: {
    fontSize: 15,
    fontWeight: fonts.bold,
    color: colors.text,
  },
  groupCount: {
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.greenText,
  },
  list: {
    marginTop: space.sm,
    borderRadius: radius.card,
    overflow: 'hidden',
    backgroundColor: colors.card,
  },
  member: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: 10,
    paddingHorizontal: 14,
    backgroundColor: colors.card,
  },
  memberMe: {
    backgroundColor: colors.youTint,
  },
  memberLine: {
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  memberBody: {
    flex: 1,
    minWidth: 0,
  },
  memberHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.sm,
  },
  memberName: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  done: {
    fontSize: 12,
    fontWeight: fonts.semibold,
    color: colors.greenText,
  },
  count: {
    fontSize: 13,
    fontWeight: fonts.semibold,
    color: colors.muted,
  },
  segments: {
    marginTop: 6,
    height: 10,
    flexDirection: 'row',
    gap: space.xs,
  },
  segment: {
    flex: 1,
    height: 10,
    borderRadius: 5,
  },
  segmentOn: {
    backgroundColor: colors.green,
  },
  segmentOff: {
    backgroundColor: colors.fill,
  },
  bar: {
    borderRadius: 5,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: 5,
    backgroundColor: colors.green,
  },
  days: {
    fontSize: 12,
    color: colors.muted,
    marginTop: 5,
  },
  note: {
    marginTop: space.md,
    borderRadius: radius.card,
    backgroundColor: colors.blueTint,
    paddingVertical: space.md,
    paddingHorizontal: 14,
  },
  noteText: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.text,
  },
  noteSub: {
    fontSize: 12,
    lineHeight: 18,
    color: colors.muted,
    marginTop: space.md,
  },
});
