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
  Switch,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  BottomSheet,
  SheetPrimaryButton,
  SheetSecondaryButton,
} from '../components/BottomSheet';
import { BlockedPill, BlockPersonSheet, ReportPersonSheet } from '../components/PersonSheets';
import { blockStateOf, useCommunity } from '../context/CommunityContext';
import { blockMember, unblockMember } from '../lib/blocksApi';
import { useSettings } from '../context/SettingsContext';
import {
  endPartnership,
  getGoalsSharedWithMe,
  getMySharesWith,
  shareGoal,
  unshareGoal,
} from '../lib/communityApi';
import { isFinished } from '../lib/goalStatus';
import { getAllGoals } from '../lib/goalTreeApi';
import { todayLocal } from '../lib/localDate';
import { avatarLetters, partnerName, partnersSince, partnerWeekResult } from '../lib/partners';
import type { CommunityStackParamList } from '../navigation/CommunityStackNavigator';
import { useFloatingTabBarHeight } from '../navigation/FloatingTabBar';
import { colors, fonts, radius, space, tap } from '../theme';
import type { Connection } from '../types/community';
import type { Goal, GoalEntry } from '../types/goal';

type Props = NativeStackScreenProps<CommunityStackParamList, 'Partner'>;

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
  const insets = useSafeAreaInsets();
  const tabBarHeight = useFloatingTabBarHeight();
  const { settings } = useSettings();
  const { refreshConnections, blockStates } = useCommunity();
  const [connection, setConnection] = useState<Connection | null>(null);
  const [theirGoals, setTheirGoals] = useState<Goal[]>([]);
  const [theirEntries, setTheirEntries] = useState<GoalEntry[]>([]);
  const [myGoals, setMyGoals] = useState<Goal[]>([]);
  const [sharedIds, setSharedIds] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const [endOpen, setEndOpen] = useState(false);
  const [ending, setEnding] = useState(false);
  const [savingIds, setSavingIds] = useState<Set<string>>(new Set());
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

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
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
  const mySharedRows = useMemo(
    () => myGoals.filter((goal) => goal.parentId == null && sharedIds.has(goal.id)).sort(byOrder),
    [myGoals, sharedIds],
  );
  // Personal goals only; groups are not offered here (journey 6).
  const shareable = useMemo(
    () =>
      myGoals
        .filter((goal) => goal.parentId == null && goal.groupGoalId == null && !isFinished(goal))
        .sort(byOrder),
    [myGoals],
  );

  const toggleShare = async (goalId: string, next: boolean) => {
    if (!partnerId || savingIds.has(goalId)) {
      return;
    }
    const flip = (on: boolean) =>
      setSharedIds((current) => {
        const copy = new Set(current);
        if (on) {
          copy.add(goalId);
        } else {
          copy.delete(goalId);
        }
        return copy;
      });
    setSavingIds((current) => new Set(current).add(goalId));
    flip(next);
    try {
      await (next ? shareGoal(goalId, partnerId) : unshareGoal(goalId, partnerId));
    } catch (error) {
      flip(!next);
      Alert.alert('Could not update sharing', errorMessage(error, 'Please try again.'));
    } finally {
      setSavingIds((current) => {
        const copy = new Set(current);
        copy.delete(goalId);
        return copy;
      });
    }
  };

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
      </View>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: tabBarHeight + space.xl }]}>
        <View style={styles.identity}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{avatarLetters(connection?.iconLetters, name)}</Text>
          </View>
          <View style={styles.nameRow}>
            <Text style={styles.name} accessibilityRole="header">
              {name}
            </Text>
            {blockState === 'by_me' ? <BlockedPill /> : null}
          </View>
          {since ? <Text style={styles.since}>{since}</Text> : null}
        </View>

        {paused ? (
          <>
            <View style={styles.pausedCard}>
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
            <View style={styles.buttons}>
              <Pressable
                onPress={() =>
                  navigation.navigate('Chat', {
                    connectionId,
                    otherId: partnerId,
                    otherName: connection ? partnerName(connection) : name,
                    otherLetters: connection?.iconLetters ?? null,
                    role: 'partner',
                  })
                }
                accessibilityRole="button"
                style={({ pressed }) => [styles.message, pressed && styles.pressed]}
              >
                <Text style={styles.messageText}>Message</Text>
              </Pressable>
              <PartnerSendKudosSlot />
            </View>

            {loading ? <ActivityIndicator color={colors.muted} style={styles.spinner} /> : null}
            {loadError ? <Text style={styles.empty}>{loadError}</Text> : null}

            <Text style={styles.section}>WHAT {upper} SHARES</Text>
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
                <Text style={styles.goalTitle} numberOfLines={2}>
                  {goal.title || 'Untitled'}
                </Text>
                <Text style={[styles.result, result.met && styles.resultMet]}>{result.text}</Text>
                <Ionicons name="chevron-forward" size={18} color={colors.muted} />
              </Pressable>
            ))}

            <Text style={styles.section}>WHAT YOU SHARE WITH {upper}</Text>
            {!loading && mySharedRows.length === 0 ? (
              <Text style={styles.empty}>You aren't sharing any goals with {name} yet.</Text>
            ) : null}
            {mySharedRows.map((goal) => (
              <View key={goal.id} style={styles.goalRow} accessible accessibilityLabel={`${goal.title}, shared`}>
                <Text style={styles.goalTitle} numberOfLines={2}>
                  {goal.title || 'Untitled'}
                </Text>
                <Text style={styles.shared}>Shared</Text>
              </View>
            ))}
            <Pressable
              onPress={() => setShareOpen(true)}
              accessibilityRole="button"
              style={({ pressed }) => [styles.link, pressed && styles.pressed]}
            >
              <Text style={styles.linkText}>Change what you share</Text>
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

      <BottomSheet
        visible={shareOpen}
        title={`Share with ${name}`}
        subtitle={`${name} sees only the goals you switch on.`}
        onClose={() => setShareOpen(false)}
        scroll
      >
        <View style={styles.sheetList}>
          {shareable.length === 0 ? (
            <Text style={styles.empty}>You have no active goals to share.</Text>
          ) : null}
          {shareable.map((goal) => (
            <View key={goal.id} style={styles.toggleRow}>
              <Text style={styles.goalTitle} numberOfLines={2}>
                {goal.title || 'Untitled'}
              </Text>
              <Switch
                value={sharedIds.has(goal.id)}
                disabled={savingIds.has(goal.id)}
                onValueChange={(next) => void toggleShare(goal.id, next)}
                trackColor={{ true: colors.blue, false: colors.fill }}
                accessibilityLabel={`Share ${goal.title} with ${name}`}
              />
            </View>
          ))}
        </View>
        <SheetPrimaryButton label="Done" onPress={() => setShareOpen(false)} />
      </BottomSheet>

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

/** Hidden slot: the Send kudos button (slice 13), shown only after a partner's recent win. */
function PartnerSendKudosSlot() {
  return null;
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  header: {
    paddingHorizontal: space.lg,
    flexDirection: 'row',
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
  identity: {
    alignItems: 'center',
  },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.avatar,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 24,
    fontWeight: fonts.bold,
    color: colors.text,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
    marginTop: space.sm,
  },
  name: {
    fontSize: 24,
    fontWeight: fonts.bold,
    color: colors.text,
    textAlign: 'center',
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
    fontSize: 14,
    color: colors.muted,
    marginTop: 2,
  },
  buttons: {
    flexDirection: 'row',
    gap: space.sm,
    marginTop: space.lg,
  },
  message: {
    flex: 1,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  messageText: {
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.card,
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
  sheetList: {
    marginTop: space.md,
    marginBottom: space.lg,
  },
  toggleRow: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    borderBottomWidth: 1,
    borderBottomColor: colors.line,
  },
  sheetButtons: {
    marginTop: space.lg,
    gap: space.sm,
  },
  pressed: {
    opacity: 0.7,
  },
});
