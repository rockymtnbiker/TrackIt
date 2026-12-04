import { Ionicons } from '@expo/vector-icons';
import { useNavigation, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useRef, useState } from 'react';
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
import { RadioRow } from '../../components/BottomSheet';
import { useAuth } from '../../context/AuthContext';
import { useSettings } from '../../context/SettingsContext';
import { getSharesForGoal } from '../../lib/communityApi';
import {
  achieveGoal,
  applyOpenSteps,
  openStepsUnder,
  type OpenStepsChoice,
} from '../../lib/finishGoal';
import { formatAmount } from '../../lib/goalShape';
import { isAchieved } from '../../lib/goalStatus';
import {
  buildChildrenMap,
  goalStartDate,
  isRepeating,
  isTracked,
  rollupTotal,
} from '../../lib/goalTree';
import { getAllGoals, getEntries } from '../../lib/goalTreeApi';
import { parseLocalDate, todayLocal } from '../../lib/localDate';
import type { GoalsStackParamList } from '../../navigation/GoalsStackNavigator';
import { leaveGoalFlow, type LeaveTarget } from '../../navigation/leaveGoalFlow';
import { colors, fonts, radius, space, tap } from '../../theme';
import type { Goal, GoalEntry } from '../../types/goal';

type Props = NativeStackScreenProps<GoalsStackParamList, 'GoalAchieved'>;

const OPEN_STEP_CHOICES: { choice: OpenStepsChoice; label: string; sub?: string }[] = [
  { choice: 'skip', label: 'No longer needed' },
  { choice: 'achieve', label: 'Already achieved' },
  { choice: 'leave', label: 'Leave them', sub: 'Come back to them any time' },
];

function subtreeIds(rootId: string, nodes: Goal[]): string[] {
  const childrenMap = buildChildrenMap(nodes);
  const ids: string[] = [];
  const stack = [rootId];
  while (stack.length > 0) {
    const id = stack.pop();
    if (id == null || ids.includes(id)) {
      continue;
    }
    ids.push(id);
    stack.push(...(childrenMap.get(id) ?? []).map((child) => child.id));
  }
  return ids;
}

function daysBetween(start: string, end: string): number {
  return Math.max(
    0,
    Math.round((parseLocalDate(end).getTime() - parseLocalDate(start).getTime()) / 86_400_000),
  );
}

/** "14 wks" / "14 weeks" from start to finish; days under two weeks. */
function duration(
  goal: Goal,
  today: string,
): { short: string; long: string; days: number } {
  const start = goalStartDate(goal) || today;
  const end = goal.actualEndDate?.slice(0, 10) || today;
  const days = daysBetween(start, end) + 1;
  if (days < 14) {
    const word = days === 1 ? 'day' : 'days';
    return { short: `${days} ${word}`, long: `${days} ${word}`, days };
  }
  const weeks = Math.round(days / 7);
  return {
    short: `${weeks} ${weeks === 1 ? 'wk' : 'wks'}`,
    long: `${weeks} ${weeks === 1 ? 'week' : 'weeks'}`,
    days,
  };
}

function withUnit(value: number, unit: string | null): string {
  if (unit === '$') {
    return `$${formatAmount(value)}`;
  }
  return unit ? `${formatAmount(value)} ${unit}` : formatAmount(value);
}

/** "Days active": start to finish, counting both days ("1 day", "12 days"). */
function daysActive(goal: Goal, today: string): { value: string; label: string } {
  const start = goalStartDate(goal) || today;
  const end = goal.actualEndDate?.slice(0, 10) || today;
  const days = daysBetween(start, end) + 1;
  return { value: `${days} ${days === 1 ? 'day' : 'days'}`, label: 'Days active' };
}

/**
 * The second tile: a total, a count, or steps (one time); Days active when nothing was logged.
 * `progress` is true when something was logged or a step was checked (for Maya's line).
 */
function secondTile(
  goal: Goal,
  nodes: Goal[],
  entries: GoalEntry[],
  today: string,
): { value: string; label: string; progress: boolean } {
  const own = entries.filter((entry) => entry.goalId === goal.id);
  if (isTracked(goal)) {
    const total = isRepeating(goal)
      ? own.reduce((sum, entry) => sum + (entry.value ?? 0), 0)
      : (rollupTotal(goal, nodes, entries) ?? 0);
    return total > 0
      ? { value: withUnit(total, goal.unit), label: 'logged', progress: true }
      : { ...daysActive(goal, today), progress: false };
  }
  if (isRepeating(goal)) {
    return own.length > 0
      ? {
          value: `${own.length} ${own.length === 1 ? 'time' : 'times'}`,
          label: 'logged',
          progress: true,
        }
      : { ...daysActive(goal, today), progress: false };
  }
  const steps = buildChildrenMap(nodes).get(goal.id) ?? [];
  if (steps.length > 0) {
    const achieved = steps.filter(isAchieved).length;
    return { value: `${achieved} of ${steps.length}`, label: 'steps', progress: achieved > 0 };
  }
  return { ...daysActive(goal, today), progress: false };
}

/**
 * Goal achieved (16; 16b for a group goal). Saves Achieved as soon as it opens, then celebrates.
 * Any way out (Finish, Set a new goal, Share) applies the open-steps choice first.
 */
export default function GoalAchievedScreen({ route }: Props) {
  const { goalId } = route.params;
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const { user } = useAuth();
  const { settings } = useSettings();
  const insets = useSafeAreaInsets();
  const today = todayLocal();
  const [goal, setGoal] = useState<Goal | null>(null);
  const [nodes, setNodes] = useState<Goal[]>([]);
  const [entries, setEntries] = useState<GoalEntry[]>([]);
  const [openSteps, setOpenSteps] = useState<Goal[]>([]);
  const [shared, setShared] = useState(false);
  const [choice, setChoice] = useState<OpenStepsChoice>('leave');
  const [busy, setBusy] = useState(false);
  const started = useRef(false);

  useEffect(() => {
    if (started.current || !user?.id) {
      return;
    }
    started.current = true;
    void (async () => {
      try {
        const all = await getAllGoals(user.id);
        const found = all.find((item) => item.id === goalId);
        if (!found) {
          throw new Error('This goal is no longer available.');
        }
        const open = openStepsUnder(found, all);
        await achieveGoal(found, today);
        const [fresh, shares] = await Promise.all([
          getAllGoals(user.id),
          getSharesForGoal(goalId).catch(() => []),
        ]);
        const saved = fresh.find((item) => item.id === goalId) ?? found;
        const ids = subtreeIds(goalId, fresh);
        const loaded = await getEntries(ids, undefined, undefined, user.id);
        setNodes(fresh);
        setEntries(loaded);
        setOpenSteps(open);
        setShared(shares.length > 0);
        setGoal(saved);
      } catch (error) {
        Alert.alert(
          'Could not mark it achieved',
          error instanceof Error ? error.message : 'Please try again.',
        );
        navigation.goBack();
      }
    })();
  }, [goalId, navigation, today, user?.id]);

  const leave = (target: LeaveTarget) => {
    if (!goal || busy) {
      return;
    }
    setBusy(true);
    void applyOpenSteps(goal, openSteps, choice, today)
      .then(() => leaveGoalFlow(navigation, target))
      .catch((error) => {
        setBusy(false);
        Alert.alert(
          'Could not update the steps',
          error instanceof Error ? error.message : 'Please try again.',
        );
      });
  };

  if (!goal) {
    return (
      <View style={[styles.screen, styles.center]}>
        <ActivityIndicator color={colors.blue} />
      </View>
    );
  }

  const time = duration(goal, today);
  const second = secondTile(goal, nodes, entries, today);
  // Fixed template until slice 15: the follow-through line needs a week and some progress.
  const stuckWithIt = time.days >= 7 && second.progress;
  const groupGoal = goal.groupGoalId != null;
  const mayaOn = settings.mayaLevel !== 'self';
  const shareLabel = groupGoal ? 'Share with the group' : shared ? 'Share with partners' : null;

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + space.xxl, paddingBottom: insets.bottom + space.xl },
        ]}
      >
        <View style={styles.hero}>
          <View style={styles.heroIcon}>
            <Ionicons name="trophy" size={44} color={colors.green} />
          </View>
          <Text style={styles.title} accessibilityRole="header">
            Congratulations!
          </Text>
          <Text style={styles.subtitle}>You achieved: {goal.title || 'Untitled'}</Text>
        </View>

        <View style={styles.tiles}>
          <View style={styles.tile}>
            <Text
              style={[styles.tileValue, styles.tileValueGreen]}
              numberOfLines={1}
              adjustsFontSizeToFit
            >
              {time.short}
            </Text>
            <Text style={styles.tileLabel}>start to finish</Text>
          </View>
          <View style={styles.tile}>
            <Text style={styles.tileValue} numberOfLines={1} adjustsFontSizeToFit>
              {second.value}
            </Text>
            <Text style={styles.tileLabel}>{second.label}</Text>
          </View>
        </View>

        <View style={styles.mayaCard}>
          {mayaOn ? (
            <>
              <View style={styles.mayaIcon}>
                <Ionicons name="sparkles" size={16} color={colors.purpleText} />
              </View>
              <Text style={styles.mayaText}>
                <Text style={styles.mayaName}>Maya</Text>
                {stuckWithIt
                  ? ` · You stuck with it for ${time.long}. That's real follow-through.`
                  : ' · You did it. Nice work.'}
              </Text>
            </>
          ) : (
            <Text style={styles.mayaText}>
              {stuckWithIt ? `You stuck with it for ${time.long}.` : 'You did it. Nice work.'}
            </Text>
          )}
        </View>

        {openSteps.length > 0 ? (
          <View style={styles.stepsCard}>
            <Text style={styles.stepsQuestion}>
              What would you like to do with your {openSteps.length} open{' '}
              {openSteps.length === 1 ? 'step' : 'steps'}?
            </Text>
            {OPEN_STEP_CHOICES.map((row) => (
              <RadioRow
                key={row.choice}
                label={row.label}
                sub={row.sub}
                selected={choice === row.choice}
                onPress={() => setChoice(row.choice)}
              />
            ))}
          </View>
        ) : null}

        <Pressable
          onPress={() => leave('home')}
          disabled={busy}
          accessibilityRole="button"
          style={({ pressed }) => [styles.finish, pressed && styles.pressed]}
        >
          {busy ? (
            <ActivityIndicator color={colors.card} />
          ) : (
            <Text style={styles.finishText}>Finish</Text>
          )}
        </Pressable>
        <Pressable
          onPress={() => leave('create')}
          disabled={busy}
          accessibilityRole="button"
          style={({ pressed }) => [styles.link, pressed && styles.pressed]}
        >
          <Text style={styles.linkText}>Set a new goal</Text>
        </Pressable>
        {shareLabel ? (
          <Pressable
            onPress={() => leave('people')}
            disabled={busy}
            accessibilityRole="button"
            style={({ pressed }) => [styles.link, pressed && styles.pressed]}
          >
            <Text style={styles.linkText}>{shareLabel}</Text>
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
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    paddingHorizontal: space.lg,
  },
  hero: {
    alignItems: 'center',
    marginBottom: space.xl,
  },
  heroIcon: {
    width: 88,
    height: 88,
    borderRadius: radius.pill,
    backgroundColor: colors.greenTint,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: space.lg,
  },
  title: {
    fontSize: 30,
    fontWeight: fonts.bold,
    color: colors.text,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 15,
    color: colors.muted,
    textAlign: 'center',
    marginTop: space.sm,
  },
  tiles: {
    flexDirection: 'row',
    gap: space.md,
  },
  tile: {
    flex: 1,
    borderRadius: 18,
    backgroundColor: colors.card,
    padding: space.lg,
  },
  tileValue: {
    fontSize: 22,
    fontWeight: fonts.bold,
    color: colors.text,
    fontVariant: ['tabular-nums'],
  },
  tileValueGreen: {
    color: colors.greenText,
  },
  tileLabel: {
    fontSize: 12,
    color: colors.muted,
    marginTop: 2,
  },
  mayaCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.md,
    borderRadius: 18,
    backgroundColor: colors.card,
    padding: space.lg,
    marginTop: space.md,
  },
  mayaIcon: {
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    backgroundColor: colors.purpleTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mayaText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    color: colors.text,
  },
  mayaName: {
    fontWeight: fonts.bold,
    color: colors.purpleText,
  },
  stepsCard: {
    borderRadius: radius.card,
    backgroundColor: colors.card,
    padding: space.lg,
    paddingBottom: space.sm,
    marginTop: space.md,
  },
  stepsQuestion: {
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.text,
    marginBottom: space.md,
  },
  finish: {
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space.xl,
  },
  finishText: {
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.card,
  },
  link: {
    height: tap,
    alignItems: 'center',
    justifyContent: 'center',
  },
  linkText: {
    fontSize: 14,
    color: colors.blueText,
  },
  pressed: {
    opacity: 0.7,
  },
});
