import { useCallback, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useSettings } from '../../context/SettingsContext';
import { GroupChatPanel } from '../../components/GroupChatPanel';
import { ScreenTabs } from '../../components/ScreenTabs';
import { listBlockedMembers } from '../../lib/blocksApi';
import { formatAmount } from '../../lib/goalDetailText';
import { groupUnreadCount } from '../../lib/groupChatApi';
import {
  getGroup,
  groupErrorMessage,
  listGroupMembers,
  listMyGroupGoalDrafts,
  type GroupDetail,
  type GroupGoalTemplate,
  type GroupMember,
} from '../../lib/groupsApi';
import { countText, doneCountText, getGroupWeek, isOnPace, type GroupWeek } from '../../lib/groupWeekApi';
import { todayLocal } from '../../lib/localDate';
import { groupChatKey, markChatOpen } from '../../lib/openChat';
import { startOfWeek } from '../../lib/week';
import type { CommunityStackParamList } from '../../navigation/CommunityStackNavigator';
import { useFloatingTabBarHeight } from '../../navigation/FloatingTabBar';
import { colors, fonts, radius, space, tap } from '../../theme';
import { GroupMembersPanel } from './GroupMembersScreen';
import { CircleButton, DraftPill, NavRow, Pace, ProgressBar, parts } from './groupParts';

type Props = NativeStackScreenProps<CommunityStackParamList, 'Group'>;

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** The Group screen's tabs (slice 14g). Kept on the route so pushes and the tab bar can read it. */
export type GroupTab = 'overview' | 'chat' | 'members';

/**
 * Board Group (slice 14g): the header, then Overview (the group's week and its goals), Chat
 * (the group chat) and Members. The chat stays mounted on the other tabs, so its unread count
 * keeps updating; it is only marked read while its tab is showing.
 */
export default function GroupHomeScreen({ navigation, route }: Props) {
  const { groupId } = route.params;
  const tab: GroupTab = route.params.tab ?? 'overview';
  const insets = useSafeAreaInsets();
  const tabBarHeight = useFloatingTabBarHeight();
  const { settings } = useSettings();
  const [group, setGroup] = useState<GroupDetail | null>(null);
  const [week, setWeek] = useState<GroupWeek | null>(null);
  const [drafts, setDrafts] = useState<GroupGoalTemplate[]>([]);
  const [unread, setUnread] = useState(0);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [blockedIds, setBlockedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const weekStart = startOfWeek(todayLocal(), settings.weekStart);

  const load = useCallback(async () => {
    setError(null);
    try {
      const [nextGroup, nextWeek, nextUnread, nextDrafts] = await Promise.all([
        getGroup(groupId),
        getGroupWeek(groupId, weekStart),
        groupUnreadCount(groupId).catch(() => 0),
        // My own drafts; the server returns nobody else's. A failed load keeps what is showing.
        listMyGroupGoalDrafts(groupId).catch(() => null),
      ]);
      setGroup(nextGroup);
      setWeek(nextWeek);
      setUnread(nextUnread);
      if (nextDrafts) {
        setDrafts(nextDrafts);
      }
    } catch (cause) {
      setError(groupErrorMessage(cause, 'Could not load this group.'));
    } finally {
      setLoading(false);
    }
    // The chat's names, the admin delete and hidden posts from people I blocked.
    const [nextMembers, nextBlocked] = await Promise.all([
      listGroupMembers(groupId).catch(() => null),
      listBlockedMembers().catch(() => null),
    ]);
    if (nextMembers) {
      setMembers(nextMembers);
    }
    if (nextBlocked) {
      setBlockedIds(nextBlocked.map((member) => member.userId));
    }
  }, [groupId, weekStart]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  // Slice 17b: no push banner for this group's chat while the Chat tab is on screen.
  useFocusEffect(
    useCallback(
      () => (tab === 'chat' ? markChatOpen(groupChatKey(groupId)) : undefined),
      [tab, groupId],
    ),
  );

  const setTab = (next: GroupTab) => navigation.setParams({ tab: next });

  const admin = group?.role === 'admin';
  const goals = week?.goals ?? [];
  // Only One time and Adds up goals: no weekly percent or streak, just the goal rows.
  const noWeekly = goals.length > 0 && goals.every((goal) => goal.kind !== 'repeats');
  const single = goals.length === 1 ? goals[0] : null;
  const pct = single ? single.pct : (week?.overallPct ?? 0);
  const memberCount = week?.memberCount ?? group?.memberCount ?? 0;
  // Overview and Members sit above the main tab bar. It hides on the Chat tab (TabNavigator
  // reads the tab), so the chat gets no bar height.
  const bottomPad = tabBarHeight + space.xl;

  return (
    <View style={[parts.screen, { paddingTop: insets.top + space.sm }]}>
      <View style={parts.header}>
        <CircleButton icon="chevron-back" label="Back" onPress={() => navigation.goBack()} />
        <Text style={styles.headerTitle} numberOfLines={1} accessibilityRole="header">
          {group?.name ?? ''}
        </Text>
        {admin ? (
          <CircleButton
            icon="settings-outline"
            label="Group settings"
            tint={colors.blue}
            onPress={() => navigation.navigate('GroupSettings', { groupId })}
          />
        ) : null}
      </View>
      <ScreenTabs
        tabs={[
          { key: 'overview', label: 'Overview' },
          { key: 'chat', label: 'Chat', count: tab === 'chat' ? 0 : unread },
          { key: 'members', label: 'Members' },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'overview' ? (
        <ScrollView contentContainerStyle={[parts.content, { paddingBottom: bottomPad }]}>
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
              {noWeekly ? null : (
                <View style={[parts.card, styles.firstCard]}>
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
              )}

              <View style={styles.sectionHead}>
                <Text style={styles.section}>GROUP GOALS</Text>
                {admin ? (
                  <Pressable
                    onPress={() =>
                      navigation.navigate('GroupGoalForm', { groupId, groupName: group?.name ?? '' })
                    }
                    style={({ pressed }) => [styles.addHit, pressed && parts.pressed]}
                    accessibilityRole="button"
                    accessibilityLabel="Add goal"
                  >
                    <Text style={styles.addPill}>+ Add goal</Text>
                  </Pressable>
                ) : null}
              </View>
              {goals.length === 0 && drafts.length === 0 ? <Text style={styles.empty}>No group goals yet.</Text> : null}
              {goals.map((goal) => (
                <NavRow
                  key={goal.groupGoalId}
                  tall
                  title={goal.title}
                  subtitle={
                    goal.kind === 'once'
                      ? doneCountText(goal)
                      : goal.kind === 'addsUp'
                        ? `${countText(goal)} so far${goal.totalTarget > 0 ? ` · ${goal.pct}%` : ''}`
                        : `${formatAmount(goal.totalDone)} of ${formatAmount(goal.totalTarget)} · ${goal.pct}%`
                  }
                  right={<Pace onPace={isOnPace(goal, weekStart)} />}
                  onPress={() => navigation.navigate('GroupGoal', { groupId, groupGoalId: goal.groupGoalId })}
                  label={`${goal.title}, ${countText(goal)}`}
                />
              ))}
              {drafts.map((draft) => (
                <NavRow
                  key={draft.id}
                  tall
                  title={draft.title}
                  subtitle="Only you can see this"
                  right={<DraftPill />}
                  onPress={() =>
                    navigation.navigate('GroupGoalForm', {
                      groupId,
                      groupName: group?.name ?? '',
                      draftId: draft.id,
                    })
                  }
                  label={`${draft.title}, draft, only you can see this`}
                />
              ))}
            </>
          )}
        </ScrollView>
      ) : null}

      <View style={[styles.chat, tab !== 'chat' && styles.hidden]}>
        <GroupChatPanel
          groupId={groupId}
          members={members}
          active={tab === 'chat'}
          tabBarHeight={0}
          onUnreadCount={setUnread}
          viewerIsAdmin={admin}
          blockedIds={blockedIds}
          onBlocked={(userId) =>
            setBlockedIds((current) => (current.includes(userId) ? current : [...current, userId]))
          }
        />
      </View>

      {tab === 'members' ? <GroupMembersPanel groupId={groupId} bottomPad={bottomPad} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  headerTitle: {
    flex: 1,
    fontSize: 17,
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  firstCard: {
    marginTop: space.lg,
  },
  chat: {
    flex: 1,
  },
  hidden: {
    display: 'none',
  },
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
});
