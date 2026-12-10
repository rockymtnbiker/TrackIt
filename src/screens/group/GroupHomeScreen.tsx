import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GroupGearSheet } from '../../components/GroupGearSheet';
import { GroupGoalEditorSheet } from '../../components/GroupGoalsPanel';
import { useSettings } from '../../context/SettingsContext';
import { formatAmount } from '../../lib/goalDetailText';
import { groupUnreadCount } from '../../lib/groupChatApi';
import { getGroup, groupErrorMessage, type GroupDetail } from '../../lib/groupsApi';
import { countText, getGroupWeek, isOnPace, type GroupWeek } from '../../lib/groupWeekApi';
import { todayLocal } from '../../lib/localDate';
import { startOfWeek } from '../../lib/week';
import type { CommunityStackParamList } from '../../navigation/CommunityStackNavigator';
import { useFloatingTabBarHeight } from '../../navigation/FloatingTabBar';
import { colors, fonts, radius, space, tap } from '../../theme';
import { CircleButton, NavRow, PacePill, ProgressBar, parts } from './groupParts';

type Props = NativeStackScreenProps<CommunityStackParamList, 'Group'>;

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** Board Group: the group's week, its goals, and the Chat and Members rows. */
export default function GroupHomeScreen({ navigation, route }: Props) {
  const { groupId } = route.params;
  const insets = useSafeAreaInsets();
  const tabBarHeight = useFloatingTabBarHeight();
  const { settings } = useSettings();
  const [group, setGroup] = useState<GroupDetail | null>(null);
  const [week, setWeek] = useState<GroupWeek | null>(null);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [gearOpen, setGearOpen] = useState(false);
  const [adding, setAdding] = useState(false);

  const weekStart = startOfWeek(todayLocal(), settings.weekStart);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [nextGroup, nextWeek, nextUnread] = await Promise.all([
        getGroup(groupId),
        getGroupWeek(groupId, weekStart),
        groupUnreadCount(groupId).catch(() => 0),
      ]);
      setGroup(nextGroup);
      setWeek(nextWeek);
      setUnread(nextUnread);
    } catch (cause) {
      setError(groupErrorMessage(cause, 'Could not load this group.'));
    } finally {
      setLoading(false);
    }
  }, [groupId, weekStart]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const admin = group?.role === 'admin';
  const goals = week?.goals ?? [];
  const single = goals.length === 1 ? goals[0] : null;
  const pct = single ? single.pct : (week?.overallPct ?? 0);
  const memberCount = week?.memberCount ?? group?.memberCount ?? 0;
  const others = Math.max(0, memberCount - 1);

  return (
    <View style={[parts.screen, { paddingTop: insets.top + space.sm }]}>
      <View style={parts.header}>
        <CircleButton icon="chevron-back" label="Back" onPress={() => navigation.goBack()} />
        <View style={parts.headerSpacer} />
        {memberCount > 0 ? <Text style={parts.headerNote}>{plural(memberCount, 'member', 'members')}</Text> : null}
        {admin ? <CircleButton icon="settings-outline" label="Group settings" onPress={() => setGearOpen(true)} /> : null}
      </View>
      <ScrollView contentContainerStyle={[parts.content, { paddingBottom: tabBarHeight + space.xl }]}>
        <Text style={parts.title} accessibilityRole="header">
          {group?.name ?? ''}
        </Text>

        {loading && !week ? (
          <ActivityIndicator color={colors.blue} style={styles.loading} />
        ) : error && !week ? (
          <>
            <Text style={parts.error}>{error}</Text>
            <Pressable onPress={() => void load()} style={parts.retry} accessibilityRole="button">
              <Text style={parts.retryText}>Try again</Text>
            </Pressable>
          </>
        ) : (
          <>
            <View style={parts.card}>
              <Text style={parts.eyebrow}>THIS WEEK</Text>
              <View style={parts.bigRow}>
                <Text style={parts.big}>{`${pct}%`}</Text>
                {single ? <Text style={parts.bigNote}>{countText(single)}</Text> : null}
              </View>
              <ProgressBar pct={pct} />
              <View style={styles.stats}>
                <View style={styles.stat}>
                  <Text style={styles.statValue}>{`${week?.membersActive ?? 0} of ${memberCount}`}</Text>
                  <Text style={styles.statLabel}>members active</Text>
                </View>
                <View style={styles.stat}>
                  <Text style={styles.statValue}>{plural(week?.streakWeeks ?? 0, 'week', 'weeks')}</Text>
                  <Text style={styles.statLabel}>group streak</Text>
                </View>
              </View>
            </View>

            <View style={styles.sectionHead}>
              <Text style={styles.section}>GROUP GOALS</Text>
              {admin ? (
                <Pressable
                  onPress={() => setAdding(true)}
                  style={({ pressed }) => [styles.addHit, pressed && parts.pressed]}
                  accessibilityRole="button"
                  accessibilityLabel="Add goal"
                >
                  <Text style={styles.addPill}>+ Add goal</Text>
                </Pressable>
              ) : null}
            </View>
            {goals.length === 0 ? <Text style={styles.empty}>No group goals yet.</Text> : null}
            {goals.map((goal) => (
              <NavRow
                key={goal.groupGoalId}
                tall
                title={goal.title}
                subtitle={`${formatAmount(goal.totalDone)} of ${formatAmount(goal.totalTarget)} · ${goal.pct}%`}
                right={goal.totalTarget > 0 ? <PacePill onPace={isOnPace(goal, weekStart)} /> : null}
                onPress={() => navigation.navigate('GroupGoal', { groupId, groupGoalId: goal.groupGoalId })}
                label={`${goal.title}, ${countText(goal)}`}
              />
            ))}

            <View style={styles.gap} />
            <NavRow
              left={
                <View style={parts.tile}>
                  <Ionicons name="chatbubble-outline" size={20} color={colors.text} />
                </View>
              }
              title="Chat"
              subtitle={unread > 0 ? plural(unread, 'new message', 'new messages') : 'Say hello to the group'}
              onPress={() => navigation.navigate('GroupSection', { groupId, section: 'chat' })}
            />
            <NavRow
              left={
                <View style={parts.tile}>
                  <Ionicons name="people-outline" size={20} color={colors.text} />
                </View>
              }
              title="Members"
              subtitle={others === 0 ? 'Just you so far' : `You and ${plural(others, 'other', 'others')}`}
              onPress={() => navigation.navigate('GroupSection', { groupId, section: 'members' })}
            />
          </>
        )}
      </ScrollView>

      <GroupGearSheet
        group={group}
        visible={gearOpen}
        onClose={() => setGearOpen(false)}
        onChanged={(next) => {
          if (next && group) {
            setGroup({ ...group, ...next });
          }
          void load();
        }}
        onDeleted={() => navigation.goBack()}
      />
      <GroupGoalEditorSheet
        groupId={groupId}
        groupName={group?.name ?? ''}
        goal={adding ? null : undefined}
        onClose={() => setAdding(false)}
        onSaved={async () => {
          setAdding(false);
          await load();
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  loading: {
    marginTop: space.xxl,
  },
  stats: {
    flexDirection: 'row',
    marginTop: 14,
  },
  stat: {
    flex: 1,
  },
  statValue: {
    fontSize: 18,
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  statLabel: {
    fontSize: 13,
    color: colors.muted,
    marginTop: 2,
  },
  sectionHead: {
    marginTop: space.sm,
    height: tap,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  section: {
    fontSize: 13,
    fontWeight: fonts.semibold,
    letterSpacing: 0.5,
    color: colors.muted,
  },
  addHit: {
    height: tap,
    justifyContent: 'center',
    marginRight: -6,
  },
  addPill: {
    height: 32,
    lineHeight: 32,
    paddingHorizontal: 14,
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: colors.blueTint,
    color: colors.blueText,
    fontSize: 13,
    fontWeight: fonts.semibold,
  },
  empty: {
    fontSize: 14,
    color: colors.muted,
  },
  gap: {
    height: space.sm,
  },
});
