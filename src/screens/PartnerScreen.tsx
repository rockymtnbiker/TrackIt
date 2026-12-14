import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  BottomSheet,
  SheetPrimaryButton,
  SheetSecondaryButton,
} from '../components/BottomSheet';
import { Toast, useKudosSender } from '../components/Kudos';
import { PartnerChatPanel } from '../components/PartnerChatPanel';
import { ScreenTabs } from '../components/ScreenTabs';
import { BlockedPill, BlockPersonSheet, ReportPersonSheet } from '../components/PersonSheets';
import { blockStateOf, useCommunity } from '../context/CommunityContext';
import { blockMember, unblockMember } from '../lib/blocksApi';
import { useSettings } from '../context/SettingsContext';
import {
  endPartnership,
  getGoalsSharedWithMe,
  getMySharesWith,
} from '../lib/communityApi';
import { getAllGoals } from '../lib/goalTreeApi';
import { recentPartnerWins, winText, type PartnerWin } from '../lib/kudosApi';
import { todayLocal } from '../lib/localDate';
import { partnerName, partnersSince, partnerWeekHero, partnerWeekResult } from '../lib/partners';
import { shareableGoals } from '../lib/sharing';
import type { CommunityStackParamList } from '../navigation/CommunityStackNavigator';
import { useFloatingTabBarHeight } from '../navigation/FloatingTabBar';
import { colors, fonts, radius, space, tap } from '../theme';
import type { Connection } from '../types/community';
import type { Goal, GoalEntry } from '../types/goal';

type Props = NativeStackScreenProps<CommunityStackParamList, 'Partner'>;

/** The Partner screen's tabs (slice 14g). Kept on the route so pushes and the tab bar can read it. */
type PartnerTab = 'overview' | 'chat';

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

const byOrder = (a: Goal, b: Goal) => a.sortOrder - b.sortOrder;

/**
 * Partner (board 19): who he is, Message, what each of you shares (read-only), a link to change
 * what I share, End partnership, and Report and Block. Send kudos (slice 13) has a slot.
 * While a block exists either way (boards PartnerBlocked, PartnerUnavailable) Message, kudos and
 * the share lists are hidden behind a "paused" card. Browse screen: the bar stays, with a back
 * arrow.
 */
export default function PartnerScreen({ navigation, route }: Props) {
  const { connectionId, name, partnerId } = route.params;
  const tab: PartnerTab = route.params.tab ?? 'overview';
  const insets = useSafeAreaInsets();
  const tabBarHeight = useFloatingTabBarHeight();
  const { settings } = useSettings();
  const { refreshConnections, blockStates, summaries } = useCommunity();
  const [connection, setConnection] = useState<Connection | null>(null);
  const [theirGoals, setTheirGoals] = useState<Goal[]>([]);
  const [theirEntries, setTheirEntries] = useState<GoalEntry[]>([]);
  const [myGoals, setMyGoals] = useState<Goal[]>([]);
  const [sharedIds, setSharedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [endOpen, setEndOpen] = useState(false);
  const [ending, setEnding] = useState(false);
  const [blockOpen, setBlockOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [blockBusy, setBlockBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (toastTimer.current) {
        clearTimeout(toastTimer.current);
      }
    },
    [],
  );

  const showToast = (text: string) => {
    if (toastTimer.current) {
      clearTimeout(toastTimer.current);
    }
    setToast(text);
    toastTimer.current = setTimeout(() => {
      setToast(null);
      toastTimer.current = null;
    }, 2200);
  };

  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: false });
  }, [navigation]);

  const load = useCallback(async () => {
    if (!partnerId) {
      setLoadError('This partner could not be opened.');
      setLoading(false);
      return;
    }
    setLoadError(null);
    const [connections, theirs, mine, shares] = await Promise.allSettled([
      refreshConnections(),
      getGoalsSharedWithMe(partnerId),
      getAllGoals(),
      getMySharesWith(partnerId),
    ]);
    if (connections.status === 'fulfilled') {
      setConnection(connections.value.find((item) => item.id === connectionId) ?? null);
    }
    if (theirs.status === 'fulfilled') {
      setTheirGoals(theirs.value.goals);
      setTheirEntries(theirs.value.entries);
    } else {
      setLoadError(errorMessage(theirs.reason, 'Could not load shared goals.'));
    }
    if (mine.status === 'fulfilled') {
      setMyGoals(mine.value);
    }
    if (shares.status === 'fulfilled') {
      setSharedIds(new Set(shares.value.map((share) => share.goalId)));
    }
    setLoading(false);
  }, [connectionId, partnerId, refreshConnections]);

  // Slice 13a: Send kudos shows while this partner has a recent unsent win (the People
  // banner's × does not hide it here).
  const [kudosWin, setKudosWin] = useState<PartnerWin | null>(null);
  const loadWin = useCallback(async () => {
    if (!partnerId) {
      setKudosWin(null);
      return;
    }
    try {
      const wins = await recentPartnerWins();
      setKudosWin(wins.find((win) => win.partnerId === partnerId) ?? null);
    } catch {
      // Keep the last state; the button is optional.
    }
  }, [partnerId]);
  const kudos = useKudosSender({
    onSent: (win) => setKudosWin((current) => (current?.key === win.key ? null : current)),
    onRefresh: () => void loadWin(),
  });

  useFocusEffect(
    useCallback(() => {
      void load();
      void loadWin();
    }, [load, loadWin]),
  );

  const today = todayLocal();
  const theirRows = useMemo(
    () =>
      theirGoals
        .filter((goal) => goal.parentId == null)
        .sort(byOrder)
        .map((goal) => ({
          goal,
          result: partnerWeekResult({
            goal,
            goals: theirGoals,
            entries: theirEntries,
            today,
            weekStartsOn: settings.weekStart,
          }),
        })),
    [theirGoals, theirEntries, today, settings.weekStart],
  );
  const hero = useMemo(
    () =>
      partnerWeekHero({ goals: theirGoals, entries: theirEntries, today, weekStartsOn: settings.weekStart }),
    [theirGoals, theirEntries, today, settings.weekStart],
  );
  // The same goals the Sharing screens and People's count use: Active or Not started.
  const mySharedRows = useMemo(
    () => shareableGoals(myGoals).filter((goal) => sharedIds.has(goal.id)),
    [myGoals, sharedIds],
  );
  const end = async () => {
    if (ending) {
      return;
    }
    setEnding(true);
    try {
      await endPartnership(connectionId, partnerId);
      setEndOpen(false);
      await refreshConnections().catch(() => []);
      navigation.goBack();
    } catch (error) {
      setEnding(false);
      Alert.alert('Could not end partnership', errorMessage(error, 'Please try again.'));
    }
  };

  const block = async () => {
    if (!partnerId || blockBusy) {
      return;
    }
    setBlockBusy(true);
    try {
      await blockMember(partnerId);
      setBlockOpen(false);
      await load();
    } catch (error) {
      Alert.alert('Could not block', errorMessage(error, 'Please try again.'));
    } finally {
      setBlockBusy(false);
    }
  };

  const unblock = async () => {
    if (!partnerId || blockBusy) {
      return;
    }
    setBlockBusy(true);
    try {
      await unblockMember(partnerId);
      await load();
    } catch (error) {
      Alert.alert('Could not unblock', errorMessage(error, 'Please try again.'));
    } finally {
      setBlockBusy(false);
    }
  };

  const blockState = connection
    ? blockStateOf(connection, blockStates)
    : (partnerId && blockStates.get(partnerId)) || 'none';
  const paused = blockState !== 'none';
  const since = connection ? partnersSince(connection, new Date()) : null;
  const upper = name.toUpperCase();

  const setTab = (next: PartnerTab) => navigation.setParams({ tab: next });
  const chatUnread = !paused && summaries.get(connectionId)?.unread === true;

  return (
    <View style={[styles.screen, { paddingTop: insets.top + space.sm }]}>
      <View style={styles.header}>
        <Pressable
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel="Back"
          style={({ pressed }) => [styles.circle, pressed && styles.pressed]}
        >
          <Ionicons name="chevron-back" size={22} color={colors.text} />
        </Pressable>
        <View style={styles.headerText}>
          <View style={styles.nameRow}>
            <Text style={styles.name} numberOfLines={1} accessibilityRole="header">
              {name}
            </Text>
            {blockState === 'by_me' ? <BlockedPill /> : null}
          </View>
          {since ? <Text style={styles.since}>{since}</Text> : null}
        </View>
      </View>
      <ScreenTabs
        tabs={[
          { key: 'overview', label: 'Overview' },
          { key: 'chat', label: 'Chat', dot: tab !== 'chat' && chatUnread },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'chat' ? (
        <PartnerChatPanel
          connectionId={connectionId}
          otherId={partnerId}
          otherName={connection ? partnerName(connection) : name}
          otherLetters={connection?.iconLetters ?? null}
          active
        />
      ) : (
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: tabBarHeight + space.xl }]}>
        {paused ? (
          <>
            <View style={[styles.pausedCard, styles.firstBlock]}>
              <Text style={styles.pausedTitle}>
                {blockState === 'by_me' ? `You blocked ${name}` : `${name} isn't available`}
              </Text>
              <Text style={styles.pausedBody}>
                Messages, kudos and shared goals are paused. You are still partners.
              </Text>
            </View>
            {blockState === 'by_me' ? (
              <Pressable
                onPress={() => void unblock()}
                disabled={blockBusy}
                accessibilityRole="button"
                accessibilityState={{ disabled: blockBusy }}
                style={({ pressed }) => [styles.unblock, (pressed || blockBusy) && styles.pressed]}
              >
                <Text style={styles.unblockText}>Unblock {name}</Text>
              </Pressable>
            ) : null}
            <Pressable
              onPress={() => setEndOpen(true)}
              accessibilityRole="button"
              style={({ pressed }) => [styles.endLink, pressed && styles.pressed]}
            >
              <Text style={styles.endText}>End partnership</Text>
            </Pressable>
            <View style={styles.safetyRow}>
              <QuietButton label="Report" onPress={() => setReportOpen(true)} />
            </View>
          </>
        ) : (
          <>
            {hero ? (
              <View style={[styles.hero, styles.firstBlock]}>
                <Text style={styles.heroEyebrow}>THIS WEEK</Text>
                <Text style={styles.heroPct}>{`${hero.pct}%`}</Text>
                <Text style={styles.heroLine}>
                  {`${hero.onTrack} of ${hero.counted} ${hero.counted === 1 ? 'goal' : 'goals'} on track`}
                </Text>
                <View style={styles.heroTrack}>
                  <View style={[styles.heroFill, { width: `${Math.max(0, Math.min(100, hero.pct))}%` }]} />
                </View>
              </View>
            ) : null}

            {kudosWin ? (
              <View style={hero ? undefined : styles.firstBlock}>
                <Pressable
                  onPress={() => kudos.open(kudosWin)}
                  accessibilityRole="button"
                  accessibilityLabel={`Send kudos. ${winText(kudosWin)}`}
                  style={({ pressed }) => [styles.kudosButton, pressed && styles.pressed]}
                >
                  <Text style={styles.kudosText}>Send kudos</Text>
                </Pressable>
                <Text style={styles.kudosWin} numberOfLines={2}>
                  {winText(kudosWin)}
                </Text>
              </View>
            ) : null}

            {loading ? <ActivityIndicator color={colors.muted} style={styles.spinner} /> : null}
            {loadError ? <Text style={styles.empty}>{loadError}</Text> : null}

            <Text style={styles.section}>{upper}'S SHARED GOALS</Text>
            {!loading && theirRows.length === 0 ? (
              <Text style={styles.empty}>{name} hasn't shared any goals yet.</Text>
            ) : null}
            {theirRows.map(({ goal, result }) => (
              <Pressable
                key={goal.id}
                onPress={() =>
                  navigation.navigate('Goal', {
                    goalId: goal.id,
                    readOnly: true,
                    ownerId: partnerId ?? undefined,
                    sharedByName: name,
                  })
                }
                accessibilityRole="button"
                accessibilityLabel={`${goal.title}, ${result.text}`}
                style={({ pressed }) => [styles.goalRow, pressed && styles.pressed]}
              >
                {goal.groupGoalId ? (
                  <Ionicons
                    name="people-outline"
                    size={15}
                    color={colors.blue}
                    accessibilityLabel="Group goal"
                  />
                ) : null}
                <Text style={styles.goalTitle} numberOfLines={2}>
                  {goal.title || 'Untitled'}
                </Text>
                <Text style={[styles.result, result.met && styles.resultMet]}>{result.text}</Text>
                <Ionicons name="chevron-forward" size={18} color={colors.muted} />
              </Pressable>
            ))}

            <Text style={styles.section}>{`WHAT YOU SHARE WITH ${upper}`}</Text>
            {!loading && mySharedRows.length === 0 ? (
              <Text style={styles.empty}>You aren't sharing any goals with {name} yet.</Text>
            ) : null}
            {mySharedRows.map((goal) => (
              <Pressable
                key={goal.id}
                onPress={() => navigation.navigate('Goal', { goalId: goal.id })}
                accessibilityRole="button"
                accessibilityLabel={`${goal.title}, shared`}
                style={({ pressed }) => [styles.goalRow, pressed && styles.pressed]}
              >
                {goal.groupGoalId ? (
                  <Ionicons
                    name="people-outline"
                    size={15}
                    color={colors.blue}
                    accessibilityLabel="Group goal"
                  />
                ) : null}
                <Text style={styles.goalTitle} numberOfLines={2}>
                  {goal.title || 'Untitled'}
                </Text>
                <Text style={styles.shared}>Shared</Text>
              </Pressable>
            ))}
            <Pressable
              onPress={() =>
                partnerId ? navigation.navigate('ShareGoals', { partnerId, name }) : undefined
              }
              accessibilityRole="button"
              style={({ pressed }) => [styles.link, pressed && styles.pressed]}
            >
              <Text style={styles.linkText}>Change</Text>
            </Pressable>

            <Pressable
              onPress={() => setEndOpen(true)}
              accessibilityRole="button"
              style={({ pressed }) => [styles.endLink, pressed && styles.pressed]}
            >
              <Text style={styles.endText}>End partnership</Text>
            </Pressable>
            <View style={styles.safetyRow}>
              <QuietButton label="Report" onPress={() => setReportOpen(true)} />
              <QuietButton label="Block" onPress={() => setBlockOpen(true)} />
            </View>
          </>
        )}
      </ScrollView>
      )}

      <BottomSheet
        visible={endOpen}
        title={`End partnership with ${name}?`}
        subtitle={`You will stop seeing each other's goals and your chat will close. ${name} won't get a notification. You can invite each other again later.`}
        onClose={() => (ending ? undefined : setEndOpen(false))}
      >
        <View style={styles.sheetButtons}>
          <SheetPrimaryButton label="Keep partnership" onPress={() => setEndOpen(false)} disabled={ending} />
          <SheetSecondaryButton label="End partnership" onPress={() => void end()} />
        </View>
      </BottomSheet>

      <BlockPersonSheet
        visible={blockOpen}
        name={name}
        busy={blockBusy}
        onBlock={() => void block()}
        onClose={() => setBlockOpen(false)}
      />
      {partnerId ? (
        <ReportPersonSheet
          visible={reportOpen}
          name={name}
          reportedId={partnerId}
          onSent={(result) => {
            setReportOpen(false);
            showToast("Thanks. We'll take a look.");
            if (result.blocked) {
              void load();
            }
          }}
          onClose={() => setReportOpen(false)}
        />
      ) : null}

      {kudos.sheet}
      <Toast text={kudos.toast} />
      {toast ? (
        <View pointerEvents="none" style={[styles.toastWrap, { bottom: tabBarHeight + space.lg }]}>
          <View style={styles.toast}>
            <Text style={styles.toastText}>{toast}</Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

/** Report and Block under End partnership: 14/600 muted, at least 88 wide and 44 high. */
function QuietButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.quietButton, pressed && styles.pressed]}
    >
      <Text style={styles.quietText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  header: {
    paddingHorizontal: space.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  headerText: {
    flex: 1,
  },
  firstBlock: {
    marginTop: space.lg,
  },
  hero: {
    borderRadius: 24,
    backgroundColor: colors.card,
    padding: space.lg,
  },
  heroEyebrow: {
    fontSize: 13,
    fontWeight: fonts.semibold,
    letterSpacing: 0.5,
    color: colors.muted,
  },
  heroPct: {
    fontSize: 40,
    lineHeight: 44,
    fontWeight: fonts.bold,
    fontVariant: ['tabular-nums'],
    color: colors.text,
    marginTop: space.sm,
  },
  heroLine: {
    fontSize: 15,
    color: colors.muted,
    marginTop: 2,
  },
  heroTrack: {
    height: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.fill,
    marginTop: space.md,
    overflow: 'hidden',
  },
  heroFill: {
    height: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.blue,
  },
  kudosButton: {
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space.md,
  },
  kudosText: {
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.card,
  },
  kudosWin: {
    fontSize: 13,
    color: colors.muted,
    textAlign: 'center',
    marginTop: 6,
  },
  circle: {
    width: tap,
    height: tap,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    paddingHorizontal: space.lg,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  name: {
    flexShrink: 1,
    fontSize: 17,
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  pausedCard: {
    marginTop: 20,
    borderRadius: 20,
    backgroundColor: colors.card,
    paddingVertical: 18,
    paddingHorizontal: space.lg,
    alignItems: 'center',
  },
  pausedTitle: {
    fontSize: 16,
    fontWeight: fonts.semibold,
    color: colors.text,
    textAlign: 'center',
  },
  pausedBody: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.muted,
    textAlign: 'center',
    marginTop: space.xs,
  },
  unblock: {
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space.lg,
  },
  unblockText: {
    fontSize: 16,
    fontWeight: fonts.semibold,
    color: colors.card,
  },
  safetyRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: space.sm,
  },
  quietButton: {
    minWidth: 88,
    height: tap,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.sm,
  },
  quietText: {
    fontSize: 14,
    fontWeight: fonts.semibold,
    color: colors.muted,
  },
  toastWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  toast: {
    borderRadius: radius.pill,
    backgroundColor: colors.text,
    paddingVertical: space.sm,
    paddingHorizontal: space.lg,
  },
  toastText: {
    fontSize: 14,
    color: colors.card,
  },
  since: {
    fontSize: 13,
    color: colors.muted,
    marginTop: 1,
  },
  spinner: {
    marginTop: space.lg,
  },
  section: {
    fontSize: 13,
    fontWeight: fonts.semibold,
    color: colors.muted,
    letterSpacing: 13 * 0.04,
    marginTop: space.lg,
    marginBottom: space.xs,
    marginLeft: space.xs,
  },
  empty: {
    fontSize: 14,
    color: colors.muted,
    marginTop: space.xs,
    marginLeft: space.xs,
  },
  goalRow: {
    minHeight: 56,
    borderRadius: radius.card,
    backgroundColor: colors.card,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    marginTop: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  goalTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  result: {
    fontSize: 14,
    fontWeight: fonts.semibold,
    color: colors.muted,
  },
  resultMet: {
    color: colors.greenText,
  },
  shared: {
    fontSize: 13,
    color: colors.muted,
  },
  link: {
    minHeight: tap,
    justifyContent: 'center',
    alignSelf: 'flex-start',
    marginLeft: space.xs,
  },
  linkText: {
    fontSize: 14,
    fontWeight: fonts.semibold,
    color: colors.blueText,
  },
  endLink: {
    minHeight: tap,
    justifyContent: 'center',
    alignSelf: 'center',
    marginTop: space.lg,
  },
  endText: {
    fontSize: 14,
    color: colors.muted,
  },
  sheetButtons: {
    marginTop: space.lg,
    gap: space.sm,
  },
  pressed: {
    opacity: 0.7,
  },
});
