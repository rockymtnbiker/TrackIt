import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useLayoutEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { PillTabs } from '../../components/PillTabs';
import { KeyboardSafe } from '../../components/KeyboardSafe';
import { MessageGoalLink } from '../../components/MessageAboutGoal';
import {
  GoalShareRow,
  GoalShareSheet,
  useInviteFromSheet,
  useSharing,
} from '../../components/ShareSheets';
import ProgressSheet from '../../components/ProgressSheet';
import { showActionSheet } from '../../components/showActionSheet';
import { useAuth } from '../../context/AuthContext';
import { useSettings } from '../../context/SettingsContext';
import { formatAmount } from '../../lib/goalShape';
import { isFinished } from '../../lib/goalStatus';
import { shareKey } from '../../lib/sharing';
import {
  buildChildrenMap,
  dayTotal,
  isRepeating,
  isTracked,
  latestDayEntry,
  yesNoLogAction,
} from '../../lib/goalTree';
import { useAfterDismiss } from '../../lib/useAfterDismiss';
import {
  deleteEntry,
  deleteEntryById,
  deleteGoal,
  getAllGoals,
  getEntries,
  insertEntry,
  saveGoalProgress,
  setGoalStatus,
} from '../../lib/goalTreeApi';
import { parseLocalDate, todayLocal } from '../../lib/localDate';
import { useFloatingTabBarHeight } from '../../navigation/FloatingTabBar';
import type { GoalsStackParamList } from '../../navigation/GoalsStackNavigator';
import { colors, fonts, radius, space, tap, text } from '../../theme';
import { startOfWeek } from '../../lib/week';
import type { CloseReason, Goal, GoalEntry, GoalStatus } from '../../types/goal';
import GoalScreen from '../GoalScreen';
import { GoalDetailsTab } from './GoalDetailsTab';
import { GoalProgressTab } from './GoalProgressTab';
import { GoalStepsTab } from './GoalStepsTab';
import { CloseGoalSheet, isStuckReason, StatusSheet } from './StatusSheets';
import { closeGoal, progressAtClose } from '../../lib/finishGoal';
import { getGoalReflection } from '../../lib/reflect/goalReflect';
import { markGoalReflected } from '../../lib/reflect/reflectSession';
import { recordWrapChange } from '../../lib/reflect/wrapChanges';
import { decidedRows, savedLine, type DecidedRow } from '../../lib/reflect/pastReflect';
import { shortDayLabel } from '../../lib/reflect/weekReflect';
import {
  beginTargetSession,
  configureTargetSaver,
  flushTargets,
} from '../../lib/reflect/targetSession';
import { applyTargetWrites } from '../../lib/goalTreeApi';
import { ReflectComment } from '../reflect/ReflectComment';
import { ReflectPlanned } from '../reflect/ReflectPlanned';
import { leaveGoalFlow } from '../../navigation/leaveGoalFlow';
import { periodsOnTarget, summaryFor, type RingModel } from './goalSummary';
import { disconnectGoal } from '../../lib/groupsApi';
import { waitForGoalSaves } from '../../lib/pendingGoalSaves';

type Props = NativeStackScreenProps<GoalsStackParamList, 'Goal'>;

// Reflect mode's target stepper saves to goal_targets (slice 11b-2).
configureTargetSaver({
  apply: (baseline, writes) => applyTargetWrites(baseline, writes),
  onError: (error) =>
    Alert.alert(
      'Could not save the target',
      error instanceof Error ? error.message : 'Please try again.',
    ),
});

type TabKey = 'summary' | 'progress' | 'steps' | 'details';

/** Reflect mode (current and past weeks) keeps its four tabs. */
const REFLECT_TABS: { key: TabKey; label: string }[] = [
  { key: 'summary', label: 'Summary' },
  { key: 'progress', label: 'Progress' },
  { key: 'steps', label: 'Steps' },
  { key: 'details', label: 'Details' },
];

/** The normal goal screen: no Summary tab; it opens on Details. */
const NORMAL_TABS: { key: TabKey; label: string }[] = [
  { key: 'details', label: 'Details' },
  { key: 'progress', label: 'Progress' },
  { key: 'steps', label: 'Steps' },
];

const LOG_BUTTON_HEIGHT = 56;
/** Reflect mode: "Done with this goal" over a fade (board ReflectGoalOff). */
const DONE_HEIGHT = 56;
const DONE_FADE = 116;

/** "Today", or "Mon, Nov 30" for a day picked on the Progress calendar. */
function dayLabel(date: string, today: string): string {
  if (date === today) {
    return 'Today';
  }
  return parseLocalDate(date).toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });
}

/**
 * The Goal route. Version 2's goal screen (slice 8a) is for the person's own top-level goals;
 * reflect mode, a partner's shared goal, coming back to a reflection, and steps stay on the
 * version 1 screen for now.
 */
export default function GoalRoute(props: Props) {
  const { readOnly, reflect, fromReflection } = props.route.params;
  if (readOnly || reflect || fromReflection) {
    return <GoalScreen {...props} />;
  }
  return <GoalShell {...props} />;
}

/** Room for the pinned "Saved … Past weeks are read-only." line. */
const PAST_FOOTER = 32;

/** "WHAT YOU DECIDED" on a reflected week (board ReflectPastGoal). */
function PastDecided({ rows }: { rows: DecidedRow[] }) {
  if (rows.length === 0) {
    return null;
  }
  return (
    <>
      <Text style={styles.sectionLabel}>WHAT YOU DECIDED</Text>
      <View style={styles.decidedCard}>
        {rows.map((row, index) => (
          <View key={row.id} style={[styles.decidedRow, index > 0 && styles.decidedDivider]}>
            <Text style={styles.decidedTitle} numberOfLines={2}>
              {row.title}
            </Text>
            {row.lines.map((line) => (
              <Text key={line} style={styles.decidedLine}>
                {line}
              </Text>
            ))}
          </View>
        ))}
      </View>
    </>
  );
}

function subtreeIds(rootId: string, nodes: Goal[]): string[] {
  const children = buildChildrenMap(nodes);
  const ids: string[] = [];
  const stack = [rootId];
  while (stack.length > 0) {
    const id = stack.pop();
    if (id == null || ids.includes(id)) {
      continue;
    }
    ids.push(id);
    for (const child of children.get(id) ?? []) {
      stack.push(child.id);
    }
  }
  return ids;
}

function GoalShell({ navigation, route }: Props) {
  const { goalId } = route.params;
  const { user } = useAuth();
  const { settings } = useSettings();
  const weekStartsOn = settings.weekStart;
  const insets = useSafeAreaInsets();
  const tabBarHeight = useFloatingTabBarHeight();
  const today = todayLocal();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [node, setNode] = useState<Goal | null>(null);
  const [nodes, setNodes] = useState<Goal[]>([]);
  const [entries, setEntries] = useState<GoalEntry[]>([]);
  // Reflect mode opens on Summary (Details when asked); the normal screen always on Details.
  const inReflect = route.params.reflectWeek != null || route.params.pastWeek != null;
  const [tab, setTab] = useState<TabKey>(
    !inReflect || route.params.editReminder || route.params.openTab === 'details'
      ? 'details'
      : 'summary',
  );
  const [busy, setBusy] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [logDate, setLogDate] = useState(today);
  const [logAmount, setLogAmount] = useState('');
  const [logError, setLogError] = useState<string | null>(null);
  const [estimateOpen, setEstimateOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  // One source for the Summary row, the Details row and the share sheet (12c data).
  const sharing = useSharing();
  // "+ Invite a partner" in the sheet: back from Invite a partner, the sheet opens again.
  const markInvite = useInviteFromSheet(() => setShareOpen(true));
  const [statusOpen, setStatusOpen] = useState(false);
  const [closeOpen, setCloseOpen] = useState(false);
  // "Mark as closed" on the progress sheet opens the close sheet once it has gone.
  const afterSheet = useAfterDismiss();
  // Reflect mode (11b): the week being reflected, from the hub.
  const reflectWeek = route.params.reflectWeek ?? null;
  // A reflected week (11d): the same tinted screen, read-only Summary for that week.
  const pastWeek = reflectWeek ? null : (route.params.pastWeek ?? null);
  const isPast = pastWeek != null;
  // Progress opens past weeks that were never reflected too: those show only the week.
  const pastReflected = isPast && route.params.pastSavedOn != null;
  const pastSavedOn = route.params.pastSavedOn ?? null;
  const pastChanges = route.params.pastChanges ?? null;

  const load = useCallback(async () => {
    if (!user?.id) {
      return;
    }
    setLoadError(null);
    try {
      // A Details save still on its way lands first (Back from a step, or leaving Details).
      await waitForGoalSaves();
      const all = await getAllGoals(user.id);
      const found = all.find((item) => item.id === goalId) ?? null;
      const ids = found ? subtreeIds(found.id, all) : [];
      const nextEntries =
        ids.length > 0 ? await getEntries(ids, undefined, undefined, user.id) : [];
      setNodes(all);
      setNode(found);
      setEntries(nextEntries);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Failed to load goal.');
    } finally {
      setLoading(false);
    }
  }, [goalId, user?.id]);

  // Partners who see this goal (a partner I blocked is paused, so not counted), by name.
  const seenBy = useMemo(
    () =>
      sharing.data.partners.filter(
        (partner) => !partner.blockedByMe && sharing.data.shared.has(shareKey(goalId, partner.id)),
      ),
    [goalId, sharing.data],
  );
  const sharedNames = useMemo(() => seenBy.map((partner) => partner.name), [seenBy]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  // Steps keep the version 1 screen (with its own header) until slice 8b.
  const isStep = node != null && node.parentId != null;

  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: isStep, title: '' });
  }, [navigation, isStep]);

  const reflection = useMemo(
    () =>
      node && (reflectWeek ?? pastWeek) && !isStep
        ? getGoalReflection({
            goal: node,
            goals: nodes,
            entries,
            weekStart: (reflectWeek ?? pastWeek) as string,
            today,
            weekStartsOn,
            savedOn: pastSavedOn,
            past: isPast,
          })
        : null,
    [node, nodes, entries, reflectWeek, pastWeek, pastSavedOn, isPast, isStep, today, weekStartsOn],
  );
  const decided = useMemo(
    () =>
      reflection && node && pastReflected
        ? decidedRows({
            goalId: node.id,
            goalTitle: node.title,
            planned: reflection.planned,
            changes: pastChanges,
          })
        : null,
    [reflection, node, pastReflected, pastChanges],
  );
  const plannedIds = useMemo(() => new Set(reflection?.plannedIds ?? []), [reflection]);

  // Next week's target: each weekly step's session keeps the step as it was when first opened.
  useEffect(() => {
    if (!reflection || !node || isPast) {
      return;
    }
    for (const item of reflection.planned) {
      const step = nodes.find((candidate) => candidate.id === item.id);
      if (item.kind === 'repeating' && item.stepper.editable && step) {
        beginTargetSession({
          weekStart: reflection.weekStart,
          goalId: node.id,
          step,
          effectiveFrom: reflection.nextWeek,
          weekStartsOn,
        });
      }
    }
  }, [reflection, node, nodes, weekStartsOn, isPast]);

  // Leaving the screen (Done, back, a step) saves a target still waiting for its pause.
  const reflectKey = reflection?.weekStart ?? null;
  useFocusEffect(
    useCallback(
      () => () => {
        if (reflectKey) {
          void flushTargets(reflectKey);
        }
      },
      [reflectKey],
    ),
  );

  if (isStep) {
    return <GoalScreen navigation={navigation} route={route} />;
  }

  const switchTab = (next: TabKey) => {
    setTab(next);
    if (next === 'summary' || next === 'details') {
      void load();
    }
  };

  const run = async (work: () => Promise<unknown>, failTitle: string): Promise<boolean> => {
    if (busy) {
      return false;
    }
    setBusy(true);
    try {
      await work();
      await load();
      return true;
    } catch (error) {
      Alert.alert(failTitle, error instanceof Error ? error.message : 'Please try again.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  // Status sheet (62): Active saves here; Achieved opens the celebration (16); Closed opens the
  // reasons sheet (11).
  const pickStatus = (goal: Goal, next: Exclude<GoalStatus, 'pending'>) => {
    setStatusOpen(false);
    if (next === goal.status) {
      return;
    }
    if (next === 'active') {
      void run(() => setGoalStatus(goal.id, 'active'), 'Could not change the status');
    } else if (next === 'achieved') {
      navigation.navigate('GoalAchieved', { goalId: goal.id });
    } else {
      setCloseOpen(true);
    }
  };

  const confirmClose = (goal: Goal, reason: CloseReason) => {
    const pct = progressAtClose(
      goal,
      nodes,
      entries,
      periodsOnTarget(goal, entries, today, weekStartsOn),
    );
    void run(() => closeGoal(goal, reason, pct, today), 'Could not close the goal').then(
      (saved) => {
        if (!saved) {
          return;
        }
        setCloseOpen(false);
        if (isStuckReason(reason) && settings.mayaLevel !== 'self') {
          navigation.navigate('GoalClosed', { goalId: goal.id, title: goal.title });
        } else {
          leaveGoalFlow(navigation, 'pastGoals');
        }
      },
    );
  };

  // Details' Delete: `confirmed` stops its leave-time save, `failed` lets it save again.
  const confirmDelete = (
    goal: Goal,
    hooks: { confirmed: () => void; failed: () => void },
  ) => {
    Alert.alert(goal.parentId != null ? 'Delete this step?' : 'Delete this goal?', "This can't be undone.", [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        onPress: () => {
          hooks.confirmed();
          // Slice 14e: a connected goal disconnects first, so what it counted stays in the
          // group totals. Slice C: the group goal goes to Past goals as deleted.
          void (goal.groupGoalId != null && goal.groupLink === 'connected'
            ? disconnectGoal(goal.id, 'deleted')
            : Promise.resolve()
          )
            .then(() => deleteGoal(goal.id))
            .then(() => navigation.goBack())
            .catch((error) => {
              hooks.failed();
              Alert.alert(
                'Could not delete the goal',
                error instanceof Error ? error.message : 'Please try again.',
              );
            });
        },
      },
    ]);
  };

  const header = (
    <View style={[styles.topBar, { paddingTop: insets.top + space.sm }]}>
      <Pressable
        onPress={() => navigation.goBack()}
        accessibilityRole="button"
        accessibilityLabel="Back"
        style={({ pressed }) => [styles.circle, pressed && styles.pressed]}
      >
        <Ionicons name="chevron-back" size={22} color={colors.text} />
      </Pressable>
      {reflection ? (
        <View style={styles.band}>
          <Text style={styles.bandText} numberOfLines={1}>
            {isPast
              ? pastReflected
                ? `${reflection.rangeLabel} · Reflected`
                : reflection.rangeLabel
              : `Reflecting on ${reflection.rangeLabel}`}
          </Text>
        </View>
      ) : null}
      {isPast ? (
        // A past week has no More: an empty spacer keeps the band centered.
        <View style={styles.headerSpacer} />
      ) : node && reflection ? (
        <Pressable
          // Reflect mode: More opens the Details tab (board ReflectGoalOff). The normal screen
          // has no More: Status on Details covers it.
          onPress={() => switchTab('details')}
          accessibilityRole="button"
          accessibilityLabel="More"
          style={({ pressed }) => [styles.circle, pressed && styles.pressed]}
        >
          <Ionicons name="ellipsis-horizontal" size={22} color={colors.text} />
        </Pressable>
      ) : null}
    </View>
  );

  if (!node) {
    return (
      <View style={styles.screen}>
        {header}
        <View style={styles.center}>
          {loading ? (
            <ActivityIndicator color={colors.blue} />
          ) : (
            <Text style={styles.missing}>{loadError ?? 'This goal is no longer available.'}</Text>
          )}
        </View>
      </View>
    );
  }

  const summary = summaryFor(node, nodes, entries, today, weekStartsOn);

  // A count goal logs one at a time; tapping a day again offers Undo (Progress calendar too).
  const logTap = (date: string = today) => {
    const action = yesNoLogAction(node, entries, date);
    const label = dayLabel(date, today);
    const undoLast = () => {
      const latest = latestDayEntry(entries, node.id, date);
      if (latest) {
        void run(() => deleteEntryById(latest.id), 'Could not undo');
      }
    };
    const clearToday = () => void run(() => deleteEntry(node.id, date), 'Could not undo');
    const logOne = () => void run(() => insertEntry(node.id, date, null), 'Could not log');
    if (action === 'insert') {
      logOne();
    } else if (action === 'remove-day') {
      clearToday();
    } else if (action === 'full-sheet') {
      showActionSheet(
        label,
        ['Undo one', date === today ? 'Clear today' : 'Clear this day'],
        (index) => {
          if (index === 0) {
            undoLast();
          } else {
            clearToday();
          }
        },
        [],
      );
    } else {
      showActionSheet(
        label,
        ['Log another', 'Undo last'],
        (index) => {
          if (index === 0) {
            logOne();
          } else {
            undoLast();
          }
        },
        [],
      );
    }
  };

  const openLogSheet = (date: string) => {
    setLogDate(date);
    setLogAmount('');
    setLogError(null);
    setLogOpen(true);
  };

  const logProgress = () => {
    if (summary.log === 'tap') {
      logTap();
    } else if (summary.log === 'amount') {
      openLogSheet(today);
    } else {
      setEstimateOpen(true);
    }
  };

  // A day on the Progress calendar (future days can't be tapped).
  const logDay = (date: string) => {
    if (date > today) {
      return;
    }
    if (summary.log === 'tap') {
      logTap(date);
    } else if (summary.log === 'amount') {
      openLogSheet(date);
    }
  };

  const saveLog = () => {
    const amount = Number(logAmount.trim());
    if (!logAmount.trim() || !Number.isFinite(amount) || amount <= 0) {
      setLogError('Enter a number greater than zero.');
      return;
    }
    setLogOpen(false);
    void run(() => insertEntry(node.id, logDate, amount), 'Could not log');
  };

  const loggedOnDay = dayTotal(entries, node.id, logDate);
  const why = node.why?.trim();
  // In reflect mode the bar is hidden and "Done with this goal" sits at the bottom instead.
  const doneSpace = DONE_HEIGHT + insets.bottom + space.lg;
  const pastSpace = insets.bottom + space.lg;
  const bottomSpace = isPast ? pastSpace : reflection ? doneSpace : tabBarHeight;
  const finishGoal = () => {
    if (reflectWeek) {
      markGoalReflected(reflectWeek, node.id);
    }
    navigation.goBack();
  };

  return (
    <View style={[styles.screen, reflection && styles.reflectScreen]}>
      {header}
      <View style={styles.titleBlock}>
        <Text style={styles.title} accessibilityRole="header">
          {node.title || 'Untitled'}
        </Text>
        {why ? <Text style={styles.why}>{why}</Text> : null}
      </View>
      <PillTabs
        tabs={inReflect ? REFLECT_TABS : NORMAL_TABS}
        selected={tab}
        onSelect={switchTab}
        accent={reflection ? colors.purpleText : undefined}
      />

      {tab === 'summary' && reflection && isPast ? (
        <ScrollView
          style={styles.flex}
          contentContainerStyle={[
            styles.summaryContent,
            { paddingBottom: pastSpace + PAST_FOOTER + space.lg },
          ]}
        >
          <ReflectComment label="That week" text={reflection.comment} bordered />
          <ReflectPlanned
            items={reflection.planned}
            weekStart={reflection.weekStart}
            onOpenStep={() => {}}
            onUpdateEstimate={() => {}}
            readOnly
          />
          {decided ? <PastDecided rows={decided} /> : null}
        </ScrollView>
      ) : null}

      {tab === 'summary' && reflection && !isPast ? (
        <ScrollView
          style={styles.flex}
          contentContainerStyle={[
            styles.summaryContent,
            { paddingBottom: Math.max(DONE_FADE, doneSpace) + space.lg },
          ]}
        >
          <ReflectComment label={reflection.cardLabel} text={reflection.comment} bordered />
          <ReflectPlanned
            items={reflection.planned}
            weekStart={reflection.weekStart}
            onOpenStep={(id) =>
              id === node.id ? switchTab('details') : navigation.push('Goal', { goalId: id })
            }
            onUpdateEstimate={() => setEstimateOpen(true)}
          />
        </ScrollView>
      ) : null}

      {tab === 'progress' ? (
        <GoalProgressTab
          goal={node}
          nodes={nodes}
          entries={entries}
          today={today}
          weekStartsOn={weekStartsOn}
          bottomInset={
            isPast
              ? pastSpace
              : reflection
                ? Math.max(DONE_FADE, doneSpace)
                : tabBarHeight + space.xl
          }
          onDayPress={logDay}
          top={
            reflection ? undefined : (
              <>
                <Pressable
                  // The ring does what "Log progress" did.
                  onPress={logProgress}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityHint="Logs progress"
                  style={({ pressed }) => [styles.ringCard, pressed && styles.pressed]}
                >
                  <BigRing ring={summary.ring} />
                  {busy ? (
                    <ActivityIndicator style={styles.tapHint} color={colors.muted} />
                  ) : (
                    <Text style={styles.tapHint}>Tap to log</Text>
                  )}
                </Pressable>
                <View style={[styles.tiles, styles.tilesBelow]}>
                  {summary.tiles.map((tile) => (
                    <View key={tile.label} style={styles.tile}>
                      <Text style={styles.tileValue} numberOfLines={1} adjustsFontSizeToFit>
                        {tile.value}
                      </Text>
                      <Text style={styles.tileLabel} numberOfLines={2}>
                        {tile.label}
                      </Text>
                    </View>
                  ))}
                </View>
              </>
            )
          }
        />
      ) : null}

      {tab === 'steps' ? (
        <GoalStepsTab
          goal={node}
          nodes={nodes}
          today={today}
          entries={entries}
          weekStart={
            (isPast ? null : reflection?.weekStart) ?? startOfWeek(today, weekStartsOn)
          }
          weekStartsOn={weekStartsOn}
          bottomInset={bottomSpace + space.xl}
          fadeBottom={bottomSpace}
          onOpenStep={(id) => navigation.push('Goal', { goalId: id })}
          onRun={run}
          onAchieve={() => navigation.navigate('GoalAchieved', { goalId: node.id })}
          plannedIds={reflection && !isPast ? plannedIds : undefined}
          reflectWeek={isPast ? undefined : reflection?.weekStart}
          accent={reflection ? colors.purpleText : undefined}
        />
      ) : null}

      {tab === 'details' ? (
        <GoalDetailsTab
          goal={node}
          mode={reflection ? 'reflect' : 'normal'}
          sharedNames={sharedNames}
          shareCard={
            // Board Goal: own top-level goals that are Active or Not started.
            node.parentId == null && !isFinished(node) && node.userId === user?.id ? (
              <GoalShareRow
                partners={seenBy}
                onOpen={() => setShareOpen(true)}
                messageLink={(style) => (
                  <MessageGoalLink
                    goalId={goalId}
                    buttonStyle={style.button}
                    textStyle={style.text}
                  />
                )}
              />
            ) : null
          }
          bottomInset={bottomSpace}
          onChangeStatus={() => setStatusOpen(true)}
          onChangeSharing={() => setShareOpen(true)}
          onSaved={() => void load()}
          onDelete={(hooks) => confirmDelete(node, hooks)}
        />
      ) : null}

      {pastReflected && tab === 'summary' ? (
        <View style={[styles.pastFooter, { paddingBottom: pastSpace }]} pointerEvents="none">
          <Text style={styles.pastFooterText}>
            {savedLine(pastSavedOn ? shortDayLabel(pastSavedOn) : null)}
          </Text>
        </View>
      ) : null}

      {reflection && !isPast ? (
        <View
          style={[styles.doneArea, { height: Math.max(DONE_FADE, doneSpace) }]}
          pointerEvents="box-none"
        >
          <Svg
            width="100%"
            height={DONE_FADE}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          >
            <Defs>
              <LinearGradient id="reflectDoneFade" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={colors.reflectBg} stopOpacity={0} />
                <Stop offset="0.45" stopColor={colors.reflectBg} stopOpacity={1} />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height={DONE_FADE} fill="url(#reflectDoneFade)" />
          </Svg>
          <View style={[styles.doneButtonWrap, { paddingBottom: insets.bottom + space.lg }]}>
            <Pressable
              onPress={finishGoal}
              accessibilityRole="button"
              style={({ pressed }) => [styles.doneButton, pressed && styles.pressed]}
            >
              <Text style={styles.doneText}>Done with this goal</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      <Modal
        visible={logOpen}
        animationType="fade"
        transparent
        onRequestClose={() => setLogOpen(false)}
      >
        <KeyboardSafe style={styles.flex} keyboardVerticalOffset={0}>
          <View style={styles.modalCenter}>
            <Pressable
              style={styles.backdrop}
              onPress={() => setLogOpen(false)}
              accessibilityLabel="Close"
            />
            <View style={styles.logCard}>
              <Text style={styles.logTitle}>Log progress</Text>
              <Text style={styles.logGoal} numberOfLines={2}>
                {node.title || 'Untitled'}
              </Text>
              <Text style={styles.logToday}>
                {dayLabel(logDate, today)}: {formatAmount(loggedOnDay)} {node.unit ?? ''}
              </Text>
              <View style={styles.logInputRow}>
                <TextInput
                  value={logAmount}
                  onChangeText={(value) => {
                    setLogAmount(value.replace(/[^0-9.]/g, ''));
                    setLogError(null);
                  }}
                  placeholder="0"
                  placeholderTextColor={colors.muted}
                  keyboardType="decimal-pad"
                  style={styles.logInput}
                  autoFocus
                  accessibilityLabel="Amount"
                />
                <Text style={styles.logUnit}>{node.unit ?? ''}</Text>
              </View>
              {logError ? <Text style={styles.logError}>{logError}</Text> : null}
              <Pressable
                onPress={saveLog}
                accessibilityRole="button"
                style={({ pressed }) => [styles.logDone, pressed && styles.pressed]}
              >
                <Text style={styles.logText}>Done</Text>
              </Pressable>
              <View style={styles.logLinks}>
                {loggedOnDay > 0 ? (
                  <Pressable
                    onPress={() => {
                      setLogOpen(false);
                      const latest = latestDayEntry(entries, node.id, logDate);
                      if (latest) {
                        void run(() => deleteEntryById(latest.id), 'Could not undo');
                      }
                    }}
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.linkButton, pressed && styles.pressed]}
                  >
                    <Text style={styles.link}>Undo last</Text>
                  </Pressable>
                ) : null}
                <Pressable
                  onPress={() => setLogOpen(false)}
                  accessibilityRole="button"
                  style={({ pressed }) => [styles.linkButton, pressed && styles.pressed]}
                >
                  <Text style={styles.link}>Cancel</Text>
                </Pressable>
              </View>
            </View>
          </View>
        </KeyboardSafe>
      </Modal>

      <ProgressSheet
        visible={estimateOpen}
        title={node.title}
        initialPct={node.progressPct ?? 0}
        showClearEstimate={false}
        // A top-level one-time goal with no steps, still open: the same sheet as Home's circle.
        oneTimeGoal={
          !reflection &&
          node.parentId == null &&
          !isRepeating(node) &&
          !isTracked(node) &&
          !isFinished(node) &&
          !nodes.some((item) => item.parentId === node.id)
        }
        onMarkClosed={() => {
          setEstimateOpen(false);
          afterSheet.queue(() => setCloseOpen(true));
        }}
        onDismiss={afterSheet.onDismiss}
        onSave={(pct) => {
          setEstimateOpen(false);
          void run(() => saveGoalProgress(node.id, pct), 'Could not save').then((saved) => {
            // Reflect mode: Wrap up shows "Estimate: now N%".
            if (saved && reflection && !isPast) {
              recordWrapChange(reflection.weekStart, { kind: 'estimate', goalId: node.id, pct });
            }
          });
        }}
        onMarkDone={() => {
          setEstimateOpen(false);
          navigation.navigate('GoalAchieved', { goalId: node.id });
        }}
        onCancel={() => setEstimateOpen(false)}
      />

      <StatusSheet
        goal={node}
        visible={statusOpen}
        onPick={(next) => pickStatus(node, next)}
        onClose={() => setStatusOpen(false)}
      />
      <CloseGoalSheet
        visible={closeOpen}
        busy={busy}
        onConfirm={(reason) => confirmClose(node, reason)}
        onClose={() => setCloseOpen(false)}
      />

      <GoalShareSheet
        visible={shareOpen}
        goalId={node.id}
        goalTitle={node.title}
        data={sharing.data}
        saving={sharing.saving}
        onToggle={(id, partnerId, on) => void sharing.toggle(id, partnerId, on)}
        onClose={() => setShareOpen(false)}
        onInvite={() => {
          markInvite();
          setShareOpen(false);
          navigation.navigate('InvitePartner', { returnTo: 'back' });
        }}
      />
    </View>
  );
}

const RING_SIZE = 168;
const RING_STROKE = 14;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_CENTER = RING_SIZE / 2;
const SEGMENT_GAP_DEGREES = 8;

function polar(angle: number): { x: number; y: number } {
  const radians = ((angle - 90) * Math.PI) / 180;
  return {
    x: RING_CENTER + RING_RADIUS * Math.cos(radians),
    y: RING_CENTER + RING_RADIUS * Math.sin(radians),
  };
}

function arcPath(startAngle: number, endAngle: number): string {
  const start = polar(startAngle);
  const end = polar(endAngle);
  const large = endAngle - startAngle > 180 ? 1 : 0;
  return `M ${start.x} ${start.y} A ${RING_RADIUS} ${RING_RADIUS} 0 ${large} 1 ${end.x} ${end.y}`;
}

/** The Summary tab's big ring: slices for a small count, otherwise a smooth arc. */
function BigRing({ ring }: { ring: RingModel }) {
  if (ring.complete) {
    return (
      <View style={styles.ringWrap} accessibilityLabel={`${ring.value}, ${ring.caption}`}>
        <View style={styles.checkCircle}>
          <Ionicons name="checkmark" size={72} color={colors.card} />
        </View>
        <Text style={styles.ringCaptionBelow}>
          {ring.value} {ring.caption}
        </Text>
      </View>
    );
  }
  const slices = ring.segments;
  const span = slices > 0 ? 360 / slices : 0;
  return (
    <View style={styles.ringWrap} accessibilityLabel={`${ring.value} ${ring.caption}`}>
      <View style={styles.ringBox}>
        <Svg width={RING_SIZE} height={RING_SIZE}>
          {slices > 0 ? (
            Array.from({ length: slices }, (_, index) => (
              <Path
                key={index}
                d={arcPath(
                  index * span + SEGMENT_GAP_DEGREES / 2,
                  (index + 1) * span - SEGMENT_GAP_DEGREES / 2,
                )}
                stroke={index < ring.filledSegments ? colors.green : colors.fill}
                strokeWidth={RING_STROKE}
                strokeLinecap="round"
                fill="none"
              />
            ))
          ) : (
            <>
              <Circle
                cx={RING_CENTER}
                cy={RING_CENTER}
                r={RING_RADIUS}
                stroke={colors.fill}
                strokeWidth={RING_STROKE}
                fill="none"
              />
              {ring.fraction >= 0.999 ? (
                <Circle
                  cx={RING_CENTER}
                  cy={RING_CENTER}
                  r={RING_RADIUS}
                  stroke={colors.green}
                  strokeWidth={RING_STROKE}
                  fill="none"
                />
              ) : ring.fraction > 0 ? (
                <Path
                  d={arcPath(0, Math.max(4, ring.fraction * 360))}
                  stroke={colors.green}
                  strokeWidth={RING_STROKE}
                  strokeLinecap="round"
                  fill="none"
                />
              ) : null}
            </>
          )}
        </Svg>
        <View style={styles.ringLabel} pointerEvents="none">
          <Text style={styles.ringValue} numberOfLines={1} adjustsFontSizeToFit>
            {ring.value}
          </Text>
          {ring.caption ? (
            <Text style={styles.ringCaption} numberOfLines={1}>
              {ring.caption}
            </Text>
          ) : null}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  reflectScreen: {
    backgroundColor: colors.reflectBg,
  },
  headerSpacer: {
    width: tap,
    height: tap,
  },
  pastFooter: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingTop: space.md,
    paddingHorizontal: space.lg,
    alignItems: 'center',
    backgroundColor: colors.reflectBg,
  },
  pastFooterText: {
    fontSize: 13,
    color: colors.muted,
    textAlign: 'center',
  },
  decidedCard: {
    backgroundColor: colors.card,
    borderRadius: radius.card,
    paddingVertical: space.xs,
    paddingHorizontal: space.lg,
  },
  decidedRow: {
    paddingVertical: space.md,
  },
  decidedDivider: {
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  decidedTitle: {
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  decidedLine: {
    fontSize: 14,
    color: colors.muted,
    marginTop: 2,
  },
  sectionLabel: {
    fontSize: 13,
    fontWeight: fonts.semibold,
    color: colors.muted,
    marginTop: space.md,
    marginLeft: space.xs,
  },
  band: {
    flex: 1,
    alignSelf: 'center',
    alignItems: 'center',
    marginHorizontal: space.sm,
  },
  bandText: {
    fontSize: 13,
    fontWeight: fonts.semibold,
    color: colors.purpleText,
    backgroundColor: colors.reflectBand,
    borderRadius: 16,
    overflow: 'hidden',
    paddingVertical: 7,
    paddingHorizontal: 14,
  },
  doneArea: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'flex-end',
  },
  doneButtonWrap: {
    paddingHorizontal: space.lg,
  },
  doneButton: {
    height: DONE_HEIGHT,
    borderRadius: DONE_HEIGHT / 2,
    backgroundColor: colors.purpleText,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneText: {
    fontSize: 16,
    fontWeight: fonts.semibold,
    color: colors.card,
  },
  flex: {
    flex: 1,
  },
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: space.xl,
  },
  missing: {
    ...text.body,
    color: colors.muted,
    textAlign: 'center',
  },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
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
  titleBlock: {
    paddingHorizontal: space.lg,
    paddingBottom: space.md,
    gap: space.xs,
  },
  title: {
    ...text.screenTitle,
    color: colors.text,
  },
  why: {
    ...text.body,
    color: colors.muted,
  },
  summaryContent: {
    paddingHorizontal: space.lg,
    gap: space.md,
  },
  ringCard: {
    backgroundColor: colors.card,
    borderRadius: radius.card,
    paddingVertical: space.xl,
    alignItems: 'center',
  },
  ringWrap: {
    alignItems: 'center',
  },
  ringBox: {
    width: RING_SIZE,
    height: RING_SIZE,
  },
  ringLabel: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: RING_STROKE + space.md,
  },
  ringValue: {
    ...text.bigNumber,
    fontSize: 40,
    color: colors.text,
  },
  ringCaption: {
    ...text.rowSub,
    color: colors.muted,
  },
  checkCircle: {
    width: RING_SIZE,
    height: RING_SIZE,
    borderRadius: radius.pill,
    backgroundColor: colors.green,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringCaptionBelow: {
    ...text.rowSub,
    color: colors.muted,
    marginTop: space.md,
  },
  tiles: {
    flexDirection: 'row',
    gap: space.sm,
  },
  tilesBelow: {
    marginTop: space.md,
  },
  tapHint: {
    ...text.rowSub,
    color: colors.muted,
    marginTop: space.md,
  },
  tile: {
    flex: 1,
    backgroundColor: colors.card,
    borderRadius: radius.tile,
    padding: space.md,
    gap: space.xs,
  },
  tileValue: {
    ...text.statNumber,
    fontSize: 18,
    color: colors.text,
  },
  tileLabel: {
    ...text.label,
    color: colors.muted,
  },
  linkButton: {
    minHeight: tap,
    minWidth: tap,
    paddingHorizontal: space.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  link: {
    ...text.pill,
    color: colors.blueText,
  },
  logButton: {
    position: 'absolute',
    left: space.lg,
    right: space.lg,
    height: LOG_BUTTON_HEIGHT,
    borderRadius: radius.pill,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logText: {
    ...text.button,
    color: colors.card,
  },
  modalCenter: {
    flex: 1,
    justifyContent: 'center',
    padding: space.xl,
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: colors.text,
    opacity: 0.35,
  },
  logCard: {
    backgroundColor: colors.card,
    borderRadius: radius.card,
    padding: space.xl,
    gap: space.sm,
  },
  logTitle: {
    ...text.rowTitle,
    fontSize: 17,
    color: colors.text,
  },
  logGoal: {
    ...text.body,
    color: colors.muted,
  },
  logToday: {
    ...text.rowSub,
    color: colors.muted,
  },
  logInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    marginTop: space.sm,
  },
  logInput: {
    ...text.statNumber,
    flex: 1,
    minHeight: tap + space.sm,
    borderRadius: radius.md,
    backgroundColor: colors.bg,
    paddingHorizontal: space.md,
    color: colors.text,
  },
  logUnit: {
    ...text.body,
    color: colors.muted,
  },
  logError: {
    ...text.rowSub,
    color: colors.amberText,
  },
  logDone: {
    marginTop: space.sm,
    height: LOG_BUTTON_HEIGHT,
    borderRadius: radius.pill,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logLinks: {
    flexDirection: 'row',
    justifyContent: 'center',
  },
  pressed: {
    opacity: 0.7,
  },
});
