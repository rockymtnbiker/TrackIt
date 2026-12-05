import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useLayoutEffect, useMemo, useState } from 'react';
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
import { useCommunity } from '../context/CommunityContext';
import { useSettings } from '../context/SettingsContext';
import {
  endPartnership,
  getGoalsSharedWithMe,
  getIconLetters,
  getMySharesWith,
  shareGoal,
  unshareGoal,
} from '../lib/communityApi';
import { isFinished } from '../lib/goalStatus';
import { getAllGoals } from '../lib/goalTreeApi';
import { todayLocal } from '../lib/localDate';
import { avatarLetters, partnersSince, partnerWeekResult } from '../lib/partners';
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
 * what I share, and End partnership. Send kudos (slice 13) has a slot; Report and Block come in
 * 12e. Browse screen: the bar stays, with a back arrow.
 */
export default function PartnerScreen({ navigation, route }: Props) {
  const { connectionId, name, partnerId } = route.params;
  const insets = useSafeAreaInsets();
  const tabBarHeight = useFloatingTabBarHeight();
  const { settings } = useSettings();
  const { refreshConnections } = useCommunity();
  const [connection, setConnection] = useState<Connection | null>(null);
  const [letters, setLetters] = useState<string | null>(null);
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
    const [connections, theirs, mine, shares, iconLetters] = await Promise.allSettled([
      refreshConnections(),
      getGoalsSharedWithMe(partnerId),
      getAllGoals(),
      getMySharesWith(partnerId),
      getIconLetters([partnerId]),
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
    if (iconLetters.status === 'fulfilled') {
      setLetters(iconLetters.value.get(partnerId) ?? null);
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
            <Text style={styles.avatarText}>{avatarLetters(letters, name)}</Text>
          </View>
          <Text style={styles.name} accessibilityRole="header">
            {name}
          </Text>
          {since ? <Text style={styles.since}>{since}</Text> : null}
        </View>

        <View style={styles.buttons}>
          <Pressable
            onPress={() =>
              navigation.navigate('Chat', {
                connectionId,
                otherId: partnerId,
                otherName: name,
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
    </View>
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
  name: {
    fontSize: 24,
    fontWeight: fonts.bold,
    color: colors.text,
    marginTop: space.sm,
    textAlign: 'center',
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
