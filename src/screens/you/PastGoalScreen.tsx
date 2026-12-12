import { Ionicons } from '@expo/vector-icons';
import {
  useFocusEffect,
  useNavigation,
  type NavigationProp,
  type ParamListBase,
} from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { Fragment, useCallback, useState } from 'react';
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
import { useAuth } from '../../context/AuthContext';
import { useSettings } from '../../context/SettingsContext';
import { openStepsUnder, reopenGoal } from '../../lib/finishGoal';
import { buildChildrenMap } from '../../lib/goalTree';
import { getAllGoals, getEntries } from '../../lib/goalTreeApi';
import { todayLocal } from '../../lib/localDate';
import { openGoalDetailsOnHome } from '../../navigation/leaveGoalFlow';
import { useFloatingTabBarHeight } from '../../navigation/FloatingTabBar';
import type { YouStackParamList } from '../../navigation/YouStackNavigator';
import { colors, fonts, radius, space, tap } from '../../theme';
import type { Goal, GoalEntry } from '../../types/goal';
import { useGroupGoalLabels } from '../../components/GroupGoalTag';
import { PastGoalBadge } from './PastGoalBadge';
import {
  achievedProgress,
  endedLine,
  groupClosedLine,
  isClosedGroupCopy,
  reasonText,
} from './pastGoalText';

type Props = NativeStackScreenProps<YouStackParamList, 'PastGoal'>;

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

/**
 * A past goal, read-only. Closed (25a): why, progress at close, the private reason, open steps
 * and Reopen goal. Achieved (no board): the same layout with a Progress row and no reason, and
 * Reopen goal too (decided Dec 4). No Maya and no celebration here.
 */
export default function PastGoalScreen({ route }: Props) {
  const { goalId } = route.params;
  const navigation = useNavigation<NavigationProp<ParamListBase>>();
  const { user } = useAuth();
  const { settings } = useSettings();
  const insets = useSafeAreaInsets();
  // This screen keeps the bottom bar (YouStackNavigator), so content clears it.
  const tabBarHeight = useFloatingTabBarHeight();
  const today = todayLocal();
  const [goal, setGoal] = useState<Goal | null>(null);
  const [nodes, setNodes] = useState<Goal[]>([]);
  const [entries, setEntries] = useState<GoalEntry[]>([]);
  const [missing, setMissing] = useState(false);
  const [busy, setBusy] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (!user?.id) {
        return;
      }
      let live = true;
      void (async () => {
        try {
          const all = await getAllGoals(user.id);
          const found = all.find((item) => item.id === goalId) ?? null;
          const loaded = found
            ? await getEntries(subtreeIds(found.id, all), undefined, undefined, user.id)
            : [];
          if (!live) {
            return;
          }
          setNodes(all);
          setEntries(loaded);
          setGoal(found);
          setMissing(found == null);
        } catch {
          if (live) {
            setMissing(true);
          }
        }
      })();
      return () => {
        live = false;
      };
    }, [goalId, user?.id]),
  );

  // A copy of a group goal the admin closed (slice 14d). With no readable label the member has
  // left the group: the line drops the group's name.
  const labels = useGroupGoalLabels([goal && isClosedGroupCopy(goal) ? goal.groupGoalId : null]);
  const label = goal?.groupGoalId ? labels.get(goal.groupGoalId) : undefined;
  const groupCopy = goal != null && isClosedGroupCopy(goal) && (label == null || label.closed);
  const groupName = label?.closed ? label.name : null;

  const reopen = () => {
    if (!goal || busy) {
      return;
    }
    setBusy(true);
    void reopenGoal(goal)
      .then(() => openGoalDetailsOnHome(navigation, goal.id))
      .catch((error) => {
        setBusy(false);
        Alert.alert(
          'Could not reopen the goal',
          error instanceof Error ? error.message : 'Please try again.',
        );
      });
  };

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

  if (!goal) {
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

  const closed = goal.status === 'closed';
  const openSteps = openStepsUnder(goal, nodes);
  const rows: { label: string; value: string }[] = [
    { label: 'Why', value: goal.why?.trim() || '—' },
    closed
      ? {
          label: 'Progress at close',
          value: goal.progressAtClose != null ? `${goal.progressAtClose}%` : '—',
        }
      : {
          label: 'Progress',
          value: achievedProgress(goal, nodes, entries, today, settings.weekStart),
        },
  ];
  if (closed) {
    rows.push({ label: 'Reason, only you see this', value: reasonText(goal) });
  }

  return (
    <View style={[styles.screen, { paddingTop: insets.top + space.sm }]}>
      <View style={styles.topBar}>{back}</View>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: tabBarHeight + space.xl }]}
      >
        <View style={styles.titleRow}>
          <Text style={styles.title} accessibilityRole="header">
            {goal.title || 'Untitled'}
          </Text>
          <PastGoalBadge goal={goal} />
        </View>
        <Text style={styles.ended}>
          {groupCopy ? groupClosedLine(goal, today, groupName) : endedLine(goal, today)}
        </Text>

        <View style={styles.card}>
          {rows.map((row, index) => (
            <Fragment key={row.label}>
              {index > 0 ? <View style={styles.divider} /> : null}
              <View style={styles.row}>
                <Text style={styles.rowLabel}>{row.label}</Text>
                <Text style={styles.rowValue} numberOfLines={3}>
                  {row.value}
                </Text>
              </View>
            </Fragment>
          ))}
        </View>

        {openSteps.length > 0 ? (
          <>
            <Text style={styles.sectionLabel}>
              {openSteps.length} OPEN {openSteps.length === 1 ? 'STEP' : 'STEPS'}
            </Text>
            <View style={styles.card}>
              {openSteps.map((step, index) => (
                <Fragment key={step.id}>
                  {index > 0 ? <View style={styles.divider} /> : null}
                  <View style={styles.stepRow}>
                    <View style={styles.ring} />
                    <Text style={styles.stepTitle} numberOfLines={2}>
                      {step.title || 'Untitled'}
                    </Text>
                  </View>
                </Fragment>
              ))}
            </View>
          </>
        ) : null}

        <Pressable
          onPress={reopen}
          disabled={busy}
          accessibilityRole="button"
          style={({ pressed }) => [styles.primary, pressed && styles.pressed]}
        >
          {busy ? (
            <ActivityIndicator color={colors.card} />
          ) : (
            <Text style={styles.primaryText}>Reopen goal</Text>
          )}
        </Pressable>
        <Text style={styles.caption}>
          {groupCopy
            ? groupName
              ? `It comes back as your own goal, no longer part of ${groupName}.`
              : 'It comes back as your own goal.'
            : 'It comes back as Active with your steps as you left them.'}
        </Text>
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
  sectionLabel: {
    fontSize: 13,
    fontWeight: fonts.semibold,
    color: colors.muted,
    marginTop: space.xl,
    marginBottom: space.sm,
  },
  stepRow: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.sm,
  },
  ring: {
    width: 22,
    height: 22,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: colors.outline,
  },
  stepTitle: {
    flex: 1,
    fontSize: 15,
    color: colors.muted,
  },
  primary: {
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space.xl,
  },
  primaryText: {
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.card,
  },
  caption: {
    fontSize: 13,
    color: colors.muted,
    textAlign: 'center',
    marginTop: space.sm,
  },
  pressed: {
    opacity: 0.7,
  },
});
