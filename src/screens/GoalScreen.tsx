import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Keyboard,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputInstance,
  type ViewInstance,
} from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { DatePickerModal } from '../components/DatePickerModal';
import { ReflectMayaBar } from '../components/ReflectMayaBar';
import { ReflectMayaCard, ReflectPill } from '../components/ReflectMayaCard';
import { useReflectMaya } from '../context/ReflectMayaContext';
import { useFloatingTabBarHeight } from '../navigation/FloatingTabBar';
import { REFLECT_MAYA } from '../lib/reflection';
import { ShareWithSection } from '../components/GroupGoalShare';
import { GroupGoalTag, useGroupGoalLabels } from '../components/GroupGoalTag';
import { MessageAboutGoal } from '../components/MessageAboutGoal';
import { BlockRowPress, DEFAULT_DRAGGABLE_ITEM_HEIGHT, DraggableItem } from '../components/DraggableItem';
import { StatusLine } from '../components/StatusLine';
import GoalDetailCards from '../components/GoalDetailCards';
import GoalEditForm, { type GoalEditFormHandle } from '../components/GoalEditForm';
import { NEXT_STEP_MESSAGE, NextStepActions } from '../components/NextStepPrompt';
import ProgressSheet from '../components/ProgressSheet';
import { waitForGoalSaves } from '../lib/pendingGoalSaves';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { KeyboardSafe } from '../components/KeyboardSafe';
import { useReflectTheme } from '../constants/reflectTheme';
import { disconnectGoal, getGroup, updateGroupGoal, type GroupGoalInput } from '../lib/groupsApi';
import { REFLECT_POINT, useReflectPoint } from '../lib/reflectPoint';
import { showActionSheet } from '../components/showActionSheet';
import { PendingStatusCircle } from '../components/PendingStatusCircle';
import {
  bigDealSummary,
  goalAnalysis,
  goalStreaks,
  stepTree,
  type AnalysisTone,
  type StepTreeRow,
} from '../lib/goalAnalysis';
import { periodTotalAsOf } from '../lib/asOfDate';
import { planSources } from '../lib/metrics';
import { nearestDropIndex } from '../lib/nearestDropIndex';
import { useDragAutoScroll, type DragAutoScroll } from '../lib/useDragAutoScroll';
import {
  createGoal,
  convertRepeatingToParent,
  deleteEntry,
  deleteEntryById,
  getAllGoals,
  getEntries,
  getGoal,
  insertEntry,
  reorderGoals,
  saveGoalProgress,
  setGoalStatus,
  setStepStatus,
  updateGoal,
  type UpsertedEntry,
} from '../lib/goalTreeApi';
import {
  canSetNotStarted,
  newStepStatus,
  STEP_STATUS_LABEL,
  stepStatusOf,
  type StepStatus,
} from '../lib/stepStatus';
import { StepStatusSheet } from './goal/StatusSheets';
import { CircleButton } from './group/groupParts';
import { colors, fonts, radius, space, tap, text } from '../theme';
import {
  buildChildrenMap,
  canSetProgress,
  dayCount,
  dayFill,
  dayProgress,
  daySessionMark,
  dayTotal,
  effectivePct,
  goalStartDate,
  isEstimate,
  needsNextStep,
  isDaily,
  isDayComplete,
  isRepeating,
  isTracked,
  latestDayEntry,
  periodTarget,
  rollupTotal,
  timesPerDay,
  weekTargetFor,
  weeklyTarget,
  yesNoLogAction,
} from '../lib/goalTree';
import type { GoalsStackParamList } from '../navigation/GoalsStackNavigator';
import type { Goal, GoalEntry, GoalStatus } from '../types/goal';
import type { WeekStart } from '../lib/settingsApi';
import { endOfWeek, startOfWeek, weekDays } from '../lib/week';
import { parseLocalDate, toLocalDateString, todayLocal } from '../lib/localDate';
import { DETAIL_LABELS } from '../lib/goalDetailText';
import { pastDueStatus } from '../lib/statusMessages';
import { STATUS_COLORS } from '../constants';
import { REFLECT_FLOW } from '../constants/maya/reflectFlow';
import { REFLECTION_COPY } from '../constants/reflection';
import { formatDate, formatShortDate, isPastDate } from '../utils/date';
import { GoalReadout } from '../components/GoalReadout';
import SixWeekSection from '../components/SixWeekSection';

type Props = NativeStackScreenProps<GoalsStackParamList, 'Goal'> & {
  /**
   * Show only this part: the version 2 step screen's Progress tab is this screen's numbers
   * (weekly history, streaks and so on).
   */
  section?: 'progress' | 'steps';
  /** With section: "Add a step" opens the Sub-steps tab, which this part does not draw. */
  onAddStep?: () => void;
};

const STATUS_LABEL: Record<GoalStatus, string> = {
  active: 'Active',
  pending: 'Not started',
  achieved: 'Achieved',
  closed: 'Closed',
};

const TONE_COLOR: Record<AnalysisTone, string> = {
  good: STATUS_COLORS.positive,
  encourage: STATUS_COLORS.encourage,
  warn: '#C2410C',
  neutral: '#1C1C1E',
};

const RING_SIZE = 56;
const RING_CENTER = 28;
const RING_RADIUS = 22.75;
const RING_STROKE = 5.25;
const SEGMENT_GAP = 5.25;

function subtreeIds(rootId: string, nodes: Goal[]): string[] {
  const childrenMap = buildChildrenMap(nodes);
  const ids: string[] = [];
  const seen = new Set<string>();
  const stack = [rootId];

  while (stack.length > 0) {
    const id = stack.pop();
    if (id == null || seen.has(id)) {
      continue;
    }
    seen.add(id);
    ids.push(id);
    for (const child of childrenMap.get(id) ?? []) {
      stack.push(child.id);
    }
  }

  return ids;
}

function timesLabel(value: number): string {
  return Number.isInteger(value) ? String(value) : String(value);
}

function summaryLine(node: Goal, weekStartsOn: WeekStart): string | null {
  if (isRepeating(node)) {
    const since = formatShortDate(goalStartDate(node));
    if (isDaily(node)) {
      return `Daily · since ${since}`;
    }
    const perMonth = node.repeatPeriod === 'month';
    const count = perMonth ? node.targetAmount : weeklyTarget(node, weekStartsOn);
    const period = perMonth ? 'month' : 'week';
    if (count == null) {
      return `Since ${since}`;
    }
    return `${timesLabel(count)}× per ${period} · since ${since}`;
  }

  const start = node.targetStartDate?.slice(0, 10) || null;
  const end = node.targetEndDate?.slice(0, 10) || null;
  if (start && end) {
    return `${formatShortDate(start)} → ${formatDate(end)}`;
  }
  if (end) {
    return formatDate(end);
  }
  if (start) {
    return formatShortDate(start);
  }
  return null;
}

function overdueLine(step: Goal, today: string): string | null {
  const end = step.targetEndDate?.slice(0, 10);
  if (!end || step.status === 'achieved' || !isPastDate(end, today)) {
    return null;
  }
  return pastDueStatus().message;
}

function reorderErrorMessage(error: unknown): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  if (
    error &&
    typeof error === 'object' &&
    'message' in error &&
    typeof error.message === 'string' &&
    error.message
  ) {
    return error.message;
  }
  return 'Could not save the new order.';
}

function StatusMark({ status }: { status: GoalStatus }) {
  if (status === 'pending') {
    return <PendingStatusCircle size={22} color="#b0b0b5" />;
  }
  return (
    <Ionicons
      name={status === 'achieved' ? 'radio-button-on' : 'radio-button-off'}
      size={24}
      color={status === 'achieved' ? '#34c759' : '#c7c7cc'}
    />
  );
}

type StepSiblingListProps = {
  parentId: string;
  depth: number;
  rowById: Map<string, StepTreeRow>;
  childrenMap: Map<string | null, Goal[]>;
  nodes: Goal[];
  entries: GoalEntry[];
  today: string;
  readOnly: boolean;
  onOpen: (id: string) => void;
  onSetTargetDate?: (goal: Goal) => void;
  /** True when the step lands in a new place. */
  onReorder: (parentId: string, from: number, to: number) => boolean;
  autoScroll: DragAutoScroll;
  pointRow?: (id: string, row: ReactNode) => ReactNode;
};

function StepSiblingList({
  parentId,
  depth,
  rowById,
  childrenMap,
  nodes,
  entries,
  today,
  readOnly,
  onOpen,
  onSetTargetDate,
  onReorder,
  autoScroll,
  pointRow,
}: StepSiblingListProps) {
  const siblings = childrenMap.get(parentId) ?? [];
  // By step id: a row keeps its height when it moves, and isn't measured again.
  const heightsRef = useRef(new Map<string, number>());
  const siblingHeights = () =>
    siblings.map((item) => heightsRef.current.get(item.id) || DEFAULT_DRAGGABLE_ITEM_HEIGHT);

  return (
    <>
      {siblings.map((goal, index) => {
        const row = rowById.get(goal.id);
        if (!row) {
          return null;
        }
        const overdue = row.leaf ? overdueLine(goal, today) : null;
        const nested = childrenMap.get(goal.id) ?? [];
        const rowBody = (
          <View
            style={[
              styles.treeRow,
              { paddingLeft: 16 + depth * 36 },
              (depth > 0 || index > 0) && styles.stepBorder,
            ]}
          >
            {row.leaf ? (
              goal.status === 'achieved' ? (
                <Ionicons name="checkmark-circle" size={24} color="#248A3D" />
              ) : (
                <StatusMark status={goal.status} />
              )
            ) : (
              <Ionicons name="folder-outline" size={22} color="#6B6B70" />
            )}
            <View style={styles.stepBody}>
              <Text
                style={[
                  row.leaf ? styles.stepTitle : styles.treeParentTitle,
                  row.leaf && goal.status === 'achieved' && styles.treeTitleDone,
                ]}
                numberOfLines={2}
              >
                {goal.title || 'Untitled'}
              </Text>
              {row.leaf ? (
                overdue ? (
                  onSetTargetDate ? (
                    <BlockRowPress onPress={() => onSetTargetDate(goal)}>
                      <StatusLine
                        message={overdue}
                        tone="encourage"
                        emphasizeLink
                        style={styles.overdue}
                      />
                    </BlockRowPress>
                  ) : (
                    <StatusLine message={overdue} tone="encourage" style={styles.overdue} />
                  )
                ) : null
              ) : (
                <Text style={styles.treeCount}>
                  {row.done} of {row.total} steps
                </Text>
              )}
              {row.leaf ? (
                <LeafAmountBar node={goal} nodes={nodes} entries={entries} today={today} />
              ) : null}
            </View>
            <Ionicons name="chevron-forward" size={18} color="#c7c7cc" />
          </View>
        );
        const nestedList =
          nested.length > 0 ? (
            <StepSiblingList
              parentId={goal.id}
              depth={depth + 1}
              rowById={rowById}
              childrenMap={childrenMap}
              nodes={nodes}
              entries={entries}
              today={today}
              readOnly={readOnly}
              onOpen={onOpen}
              onSetTargetDate={onSetTargetDate}
              onReorder={onReorder}
              autoScroll={autoScroll}
              pointRow={pointRow}
            />
          ) : null;

        if (readOnly) {
          return (
            <View key={goal.id}>
              <Pressable
                onPress={() => onOpen(goal.id)}
                style={({ pressed }) => [pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel={goal.title || 'Untitled'}
              >
                {pointRow ? pointRow(goal.id, rowBody) : rowBody}
              </Pressable>
              {nestedList}
            </View>
          );
        }

        return (
          <DraggableItem
            key={goal.id}
            index={index}
            autoScroll={autoScroll}
            // The page goes on below the steps, so scrolling stops at the ends of this list.
            getDragRange={() => {
              const heights = siblingHeights();
              const total = (rows: number[]) => rows.reduce((sum, height) => sum + height, 0);
              return {
                up: total(heights.slice(0, index)),
                down: total(heights.slice(index + 1)),
              };
            }}
            onPress={() => onOpen(goal.id)}
            onDragStart={() => {}}
            onDragMove={() => {}}
            onDragEnd={(from, _to, dy) =>
              onReorder(parentId, from, nearestDropIndex(from, dy, siblingHeights()))
            }
          >
            <View
              onLayout={(event) => {
                heightsRef.current.set(goal.id, event.nativeEvent.layout.height);
              }}
            >
              {pointRow ? pointRow(goal.id, rowBody) : rowBody}
              {nestedList}
            </View>
          </DraggableItem>
        );
      })}
    </>
  );
}

function ProgressReadout({
  pct,
  caption,
  readOnly,
  onPress,
}: {
  pct: number | null;
  caption: string | null;
  readOnly: boolean;
  onPress: () => void;
}) {
  const body = (
    <View style={styles.progressRow}>
      <View style={styles.progressCopy}>
        <Text style={styles.progressTitle}>Progress</Text>
        <Text style={styles.progressValue}>{pct == null ? '—' : `${Math.round(pct)}%`}</Text>
        {caption ? <Text style={styles.analysisDetail}>{caption}</Text> : null}
      </View>
      {readOnly ? null : <Ionicons name="chevron-forward" size={18} color="#c7c7cc" />}
    </View>
  );
  if (readOnly) {
    return body;
  }
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Progress"
      style={({ pressed }) => [pressed && styles.pressed]}
    >
      {body}
    </Pressable>
  );
}

export default function GoalScreen({ navigation, route, section, onAddStep }: Props) {
  const tabBarHeight = useFloatingTabBarHeight();
  const insets = useSafeAreaInsets();
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [reflectBarHeight, setReflectBarHeight] = useState(112);
  const { goalId, readOnly = false, sharedByName } = route.params;
  const editReminder = route.params.editReminder === true && !readOnly;
  const fromReflection = route.params.fromReflection === true;
  const reflectMode = route.params.reflect === true;
  const reflect = useReflectMaya();
  const withMaya = reflectMode && reflect?.session?.maya === true;
  const reflectColors = useReflectTheme();
  const reflectPage = reflectMode ? { backgroundColor: reflectColors.pageTint } : null;
  const { user } = useAuth();
  const ownerId = readOnly ? route.params.ownerId : user?.id;
  const { settings } = useSettings();
  const weekStartsOn = settings.weekStart;
  const today = todayLocal();
  const reflectWeek = reflectMode ? (reflect?.session?.weekStart ?? null) : null;
  const numbersAsOf =
    reflectWeek == null
      ? today
      : endOfWeek(reflectWeek, weekStartsOn) < today
        ? endOfWeek(reflectWeek, weekStartsOn)
        : today;
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [node, setNode] = useState<Goal | null>(null);
  const groupLabels = useGroupGoalLabels([node?.groupGoalId]);
  const groupLabel = node?.groupGoalId ? groupLabels.get(node.groupGoalId) : undefined;
  const [groupAdmin, setGroupAdmin] = useState(false);
  const [nodes, setNodes] = useState<Goal[]>([]);
  const [entries, setEntries] = useState<GoalEntry[]>([]);
  const [stepSheetOpen, setStepSheetOpen] = useState(false);
  const [stepStatusBusy, setStepStatusBusy] = useState(false);
  const [children, setChildren] = useState<Goal[]>([]);
  const [newTitle, setNewTitle] = useState('');
  const [adding, setAdding] = useState(false);
  const [logOpen, setLogOpen] = useState(false);
  const [progressOpen, setProgressOpen] = useState(false);
  const [logAmount, setLogAmount] = useState('');
  const [logError, setLogError] = useState<string | null>(null);
  const [targetDateFor, setTargetDateFor] = useState<Goal | null>(null);
  const entryBusy = useRef(false);
  const addInputRef = useRef<TextInputInstance>(null);
  const focusAddRef = useRef(false);
  const editRef = useRef<GoalEditFormHandle>(null);
  const scrollHostRef = useRef<ViewInstance>(null);
  const scrollOffset = useRef(0);
  const getScrollOffset = useCallback(() => scrollOffset.current, []);
  // Dragging a step near the top or bottom of the page scrolls it, as on Home.
  const { scrollRef, autoScroll, onContentHeight } = useDragAutoScroll({
    hostRef: scrollHostRef,
    getOffset: getScrollOffset,
    // With the keyboard up, the page already ends above it.
    bottomInset: keyboardOpen ? 0 : reflectMode ? reflectBarHeight + tabBarHeight : tabBarHeight,
  });
  const reflectPoint = useReflectPoint(scrollRef);
  const scrolledReminder = useRef(false);
  useEffect(() => {
    const groupId = groupLabel?.groupId;
    if (!groupId || readOnly) {
      setGroupAdmin(false);
      return;
    }
    let cancel = false;
    void getGroup(groupId)
      .then((detail) => {
        if (!cancel) {
          setGroupAdmin(detail.role === 'admin');
        }
      })
      .catch(() => {
        if (!cancel) {
          setGroupAdmin(false);
        }
      });
    return () => {
      cancel = true;
    };
  }, [groupLabel?.groupId, readOnly]);

  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;
  const nodeRef = useRef(node);
  nodeRef.current = node;
  const savedRevision = useRef(0);
  const orderVersionRef = useRef(0);

  const load = useCallback(async () => {
    if (!ownerId) {
      if (readOnly) {
        setLoadError('This shared goal could not be opened.');
        setNode(null);
        setLoading(false);
      }
      return;
    }
    setLoadError(null);
    // A goal's Details save still on its way lands first.
    await waitForGoalSaves();
    const seen = savedRevision.current;
    try {
      const nextNodes = await getAllGoals(ownerId);
      const found = nextNodes.find((item) => item.id === goalId) ?? null;
      const ids = found ? subtreeIds(found.id, nextNodes) : [];
      const nextEntries = ids.length > 0 ? await getEntries(ids, undefined, undefined, ownerId) : [];
      const kept = savedRevision.current !== seen ? nodeRef.current : null;
      const goal = kept?.id === goalId ? kept : found;
      const merged =
        goal && goal !== found
          ? nextNodes.map((item) => (item.id === goal.id ? goal : item))
          : nextNodes;
      setNodes(merged);
      setNode(goal);
      setEntries(nextEntries);
      setChildren(buildChildrenMap(merged).get(goalId) ?? []);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : 'Failed to load goal.');
      setNode(null);
    } finally {
      setLoading(false);
    }
  }, [goalId, ownerId, readOnly]);

  const openTargetDate = useCallback(
    (goal: Goal) => {
      if (readOnly) {
        return;
      }
      setTargetDateFor(goal);
    },
    [readOnly],
  );

  const confirmTargetDate = (date: Date) => {
    const goal = targetDateFor;
    setTargetDateFor(null);
    if (!goal || readOnly) {
      return;
    }
    void updateGoal(goal.id, { targetEndDate: toLocalDateString(date) })
      .then((updated) => {
        setNodes((current) => current.map((item) => (item.id === updated.id ? updated : item)));
        setNode((current) => (current?.id === updated.id ? updated : current));
        setChildren((current) =>
          current.map((item) => (item.id === updated.id ? updated : item)),
        );
      })
      .catch((error) => {
        Alert.alert(
          'Could not save the target date',
          error instanceof Error ? error.message : 'Could not save the target date.',
        );
      });
  };

  const openGoal = useCallback(
    (id: string) => {
      if (readOnly && ownerId) {
        navigation.push('Goal', {
          goalId: id,
          readOnly: true,
          ownerId,
          sharedByName,
        });
        return;
      }
      navigation.push('Goal', reflectMode ? { goalId: id, reflect: true } : { goalId: id });
    },
    [navigation, ownerId, readOnly, reflectMode, sharedByName],
  );

  const reorderSiblings = useCallback(
    (parentId: string, from: number, to: number): boolean => {
      if (readOnly || from === to) {
        return false;
      }
      const currentNodes = nodesRef.current;
      const siblings = currentNodes
        .filter((item) => item.parentId === parentId)
        .sort((a, b) => a.sortOrder - b.sortOrder);
      if (from < 0 || from >= siblings.length) {
        return false;
      }
      const clamped = Math.max(0, Math.min(siblings.length - 1, to));
      if (from === clamped) {
        return false;
      }
      const next = [...siblings];
      const [moved] = next.splice(from, 1);
      if (!moved) {
        return false;
      }
      next.splice(clamped, 0, moved);
      const ordered = next.map((item, index) => ({ ...item, sortOrder: index }));
      const byId = new Map(ordered.map((item) => [item.id, item]));
      const previous = currentNodes;
      const version = ++orderVersionRef.current;
      setNodes(currentNodes.map((item) => byId.get(item.id) ?? item));
      if (parentId === goalId) {
        setChildren(ordered);
      }
      void reorderGoals(ordered.map((item) => item.id)).catch((error) => {
        if (orderVersionRef.current !== version) {
          return;
        }
        setNodes(previous);
        setChildren(
          previous
            .filter((item) => item.parentId === goalId)
            .sort((a, b) => a.sortOrder - b.sortOrder),
        );
        Alert.alert('Could not reorder steps', reorderErrorMessage(error));
      });
      return true;
    },
    [goalId, readOnly],
  );

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvent, () => setKeyboardOpen(true));
    const hide = Keyboard.addListener(hideEvent, () => setKeyboardOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  useEffect(() => {
    if (!focusAddRef.current || !node || isRepeating(node) || children.length === 0) {
      return;
    }
    focusAddRef.current = false;
    requestAnimationFrame(() => addInputRef.current?.focus());
  }, [node, children]);

  const applyReflectGoals = (updated: Goal[]) => {
    setNodes((current) => {
      const byId = new Map(current.map((item) => [item.id, item]));
      for (const item of updated) {
        byId.set(item.id, item);
      }
      return [...byId.values()];
    });
    setNode((current) => {
      if (!current) {
        return current;
      }
      return updated.find((item) => item.id === current.id) ?? current;
    });
    setChildren((current) => {
      const parentId = node?.id;
      if (!parentId) {
        return current;
      }
      const next = current.map((item) => updated.find((row) => row.id === item.id) ?? item);
      const extras = updated.filter(
        (item) => item.parentId === parentId && !current.some((child) => child.id === item.id),
      );
      return extras.length > 0 ? [...next, ...extras] : next;
    });
  };

  useEffect(() => {
    const persist = () => {
      editRef.current?.persist();
    };
    const unsubscribeBlur = navigation.addListener('blur', persist);
    const unsubscribeRemove = navigation.addListener('beforeRemove', persist);
    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'background' || nextState === 'inactive') {
        persist();
      }
    });
    return () => {
      unsubscribeBlur();
      unsubscribeRemove();
      subscription.remove();
    };
  }, [navigation]);

  useEffect(() => {
    if (!reflectMode || !node) {
      return;
    }
    reflect?.noteTarget(node.id, node.targetAmount);
  }, [reflect, reflectMode, node]);

  const pointTo = (id: string) => {
    reflectPoint.pointTo(id);
    if (id === REFLECT_POINT.addStep) {
      addInputRef.current?.focus();
      return;
    }
    editRef.current?.focusField(id);
  };

  const addStep = () => {
    const trimmed = newTitle.trim();
    if (!trimmed || !node || adding || isRepeating(node)) {
      return;
    }
    setAdding(true);
    // Same start rule as the Steps tab: Active unless the step already has an Active one-time
    // sub-step.
    const status = newStepStatus(node.id, nodes, false);
    void createGoal({
      title: trimmed,
      parentId: node.id,
      status,
      actualStartDate: status === 'active' ? today : undefined,
    })
      .then((created) => {
        setNewTitle('');
        setNodes((current) => [...current, created]);
        setChildren((current) =>
          [...current, created].sort((a, b) => a.sortOrder - b.sortOrder),
        );
      })
      .catch((error) => {
        console.warn('Failed to add step', error);
        Alert.alert(
          'Could not add step',
          error instanceof Error ? error.message : 'Could not add a step.',
        );
      })
      .finally(() => {
        setAdding(false);
      });
  };

  const confirmBreakIntoSteps = () => {
    if (!node || adding || readOnly || !isRepeating(node) || children.length > 0) {
      return;
    }
    const title = node.title.trim() || 'Untitled';
    Alert.alert(
      'Break this into steps?',
      `Your repeat (e.g. 3× a week) and its history will move into a step called '${title}'. Then you can add more steps.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Continue',
          onPress: () => {
            void (async () => {
              setAdding(true);
              try {
                await convertRepeatingToParent(node.id);
                focusAddRef.current = true;
                await load();
              } catch (error) {
                focusAddRef.current = false;
                const message =
                  error instanceof Error && error.message
                    ? error.message
                    : error &&
                        typeof error === 'object' &&
                        'message' in error &&
                        typeof error.message === 'string' &&
                        error.message
                      ? error.message
                      : 'Could not break this into steps.';
                Alert.alert('Could not break this into steps', message);
              } finally {
                setAdding(false);
              }
            })();
          },
        },
      ],
    );
  };

  const applySavedGoals = (goals: Goal[]) => {
    if (goals.length === 0) {
      return;
    }
    const byId = new Map(goals.map((goal) => [goal.id, goal]));
    setNode((current) => (current ? (byId.get(current.id) ?? current) : current));
    setNodes((current) => current.map((item) => byId.get(item.id) ?? item));
  };

  const commitEntries = (
    nextEntries: GoalEntry[],
    persist: Promise<UpsertedEntry | void>,
    localId?: string,
  ) => {
    if (!node || entryBusy.current) {
      return;
    }
    const previous = entries;
    entryBusy.current = true;
    setEntries(nextEntries);
    void persist
      .then((saved) => {
        if (!saved) {
          return;
        }
        applySavedGoals(saved.goals);
        setEntries((current) =>
          current.map((entry) => (entry.id === localId ? saved.entry : entry)),
        );
      })
      .catch((error) => {
        console.warn('Failed to update log', error);
        setEntries(previous);
        Alert.alert(
          'Could not log',
          error instanceof Error ? error.message : 'Could not save this log.',
        );
      })
      .finally(() => {
        entryBusy.current = false;
      });
  };

  const insertLog = (value: number | null) => {
    if (!node) {
      return;
    }
    const local: GoalEntry = {
      id: `local-${node.id}-${today}-${Date.now()}`,
      goalId: node.id,
      entryDate: today,
      value,
      createdAt: new Date().toISOString(),
    };
    commitEntries([...entries, local], insertEntry(node.id, today, value), local.id);
  };

  const undoLastLog = () => {
    if (!node) {
      return;
    }
    const latest = latestDayEntry(entries, node.id, today);
    if (!latest) {
      return;
    }
    const next = entries.filter((entry) => entry.id !== latest.id);
    const persist = latest.id.startsWith('local-')
      ? Promise.resolve()
      : deleteEntryById(latest.id).then(() => undefined);
    commitEntries(next, persist);
  };

  const clearDayLogs = () => {
    if (!node) {
      return;
    }
    commitEntries(
      entries.filter(
        (entry) =>
          !(entry.goalId === node.id && entry.entryDate.slice(0, 10) === today),
      ),
      deleteEntry(node.id, today).then(() => undefined),
    );
  };

  const logYesNo = () => {
    if (!node) {
      return;
    }
    const action = yesNoLogAction(node, entries, today);
    if (action === 'insert') {
      insertLog(null);
      return;
    }
    if (action === 'remove-day') {
      clearDayLogs();
      return;
    }
    if (action === 'full-sheet') {
      showActionSheet('Today', ['Undo one', 'Clear today'], (index) => {
        if (index === 0) {
          undoLastLog();
        } else if (index === 1) {
          clearDayLogs();
        }
      });
      return;
    }
    showActionSheet('Today', ['Log another', 'Undo last'], (index) => {
      if (index === 0) {
        insertLog(null);
      } else if (index === 1) {
        undoLastLog();
      }
    });
  };

  const openLog = () => {
    setLogAmount('');
    setLogError(null);
    setLogOpen(true);
  };

  const closeLog = () => {
    setLogOpen(false);
    setLogAmount('');
    setLogError(null);
  };

  const saveLog = () => {
    if (!node || entryBusy.current) {
      return;
    }
    const trimmed = logAmount.trim();
    const amount = Number(trimmed);
    if (!trimmed || !Number.isFinite(amount) || amount <= 0) {
      setLogError('Enter a number greater than zero.');
      return;
    }
    closeLog();
    insertLog(amount);
  };

  const undoAmount = () => {
    undoLastLog();
  };

  const completeOneTime = () => {
    if (!node || entryBusy.current || isRepeating(node)) {
      return;
    }
    const markingDone = node.status !== 'achieved';
    const previous = node;
    const nextStatus: GoalStatus = markingDone ? 'achieved' : 'active';
    const optimistic: Goal = markingDone
      ? { ...node, status: 'achieved', actualEndDate: today, progressPct: 100 }
      : { ...node, status: 'active', actualEndDate: null };
    setNode(optimistic);
    setNodes((current) =>
      current.map((item) => (item.id === node.id ? optimistic : item)),
    );
    entryBusy.current = true;
    void setGoalStatus(node.id, nextStatus, markingDone ? today : undefined)
      .then((updated) => {
        setNode(updated);
        setNodes((current) =>
          current.map((item) => (item.id === updated.id ? updated : item)),
        );
      })
      .catch((error) => {
        console.warn('Failed to update status', error);
        setNode(previous);
        setNodes((current) =>
          current.map((item) => (item.id === previous.id ? previous : item)),
        );
      })
      .finally(() => {
        entryBusy.current = false;
      });
  };

  // The in-page back arrow, as on GoalScreenV2 (the native header is off on every Goal route).
  const header = section ? null : (
    <View style={[styles.topBar, { paddingTop: insets.top + space.sm }]}>
      <CircleButton icon="chevron-back" label="Back" onPress={() => navigation.goBack()} />
      {reflectMode ? (
        <>
          <ReflectPill nav />
          {/* Keeps the pill centered. */}
          <View style={styles.topBarSpacer} />
        </>
      ) : null}
    </View>
  );

  if (loading && !node) {
    return (
      <View style={[styles.container, reflectPage]}>
        {header}
        <View style={[styles.missing, reflectPage]}>
          <ActivityIndicator color="#007aff" />
        </View>
      </View>
    );
  }

  if (loadError && !node) {
    return (
      <View style={[styles.container, reflectPage]}>
        {header}
        <View style={[styles.missing, reflectPage]}>
          <Text style={styles.missingText}>{loadError}</Text>
        </View>
      </View>
    );
  }

  if (!node) {
    return (
      <View style={[styles.container, reflectPage]}>
        {header}
        <View style={[styles.missing, reflectPage]}>
          <Text style={styles.missingText}>This goal is no longer available.</Text>
        </View>
      </View>
    );
  }

  const parent =
    node.parentId != null
      ? (nodes.find((item) => item.id === node.parentId) ?? null)
      : null;
  const line = summaryLine(node, weekStartsOn);
  const analysis = goalAnalysis(
    node,
    nodes,
    entries,
    isRepeating(node) ? numbersAsOf : today,
    weekStartsOn,
  );
  const childrenMap = buildChildrenMap(nodes);
  const deal = bigDealSummary(node, nodes, today);
  const tree = deal ? stepTree(node, nodes) : [];
  const stepRows = new Map(tree.map((row) => [row.id, row]));
  const nextUp =
    deal?.nextUpId != null
      ? (nodes.find((item) => item.id === deal.nextUpId) ?? null)
      : null;
  const streaks = goalStreaks(node, entries, today, weekStartsOn);
  const whyText = node.why?.trim() ?? '';
  const loggedToday = isDayComplete(node, entries, today);
  const doses = timesPerDay(node);
  const doseProgress = dayProgress(node, entries, today);
  const sessionsToday = dayCount(entries, node.id, today);
  const showProgress = canSetProgress(node);
  const loggedIds = new Set([node.id, ...planSources(node, nodes).map((source) => source.id)]);
  const showLogged = readOnly || entries.some((entry) => loggedIds.has(entry.goalId));
  const progressValue = showProgress ? effectivePct(node, { nodes, entries }) : null;
  const progressCaption =
    showProgress && children.length > 0 && node.status !== 'achieved'
      ? isEstimate(node, nodes)
        ? 'your estimate'
        : 'from steps'
      : null;
  const progressControl = showProgress ? (
    <ProgressReadout
      pct={progressValue}
      caption={progressCaption}
      readOnly={readOnly}
      onPress={() => setProgressOpen(true)}
    />
  ) : null;

  const persistProgress = (pct: number | null) => {
    const previousNode = node;
    const previousNodes = nodes;
    const activating = pct != null && pct > 0 && node.status === 'pending';
    const optimistic: Goal = {
      ...node,
      progressPct: pct,
      status: activating ? 'active' : node.status,
      actualStartDate:
        activating && node.actualStartDate == null ? today : node.actualStartDate,
    };
    setNode(optimistic);
    setNodes((current) => current.map((item) => (item.id === node.id ? optimistic : item)));
    void saveGoalProgress(node.id, pct)
      .then((goals) => {
        const byId = new Map(goals.map((goal) => [goal.id, goal]));
        setNodes((current) => current.map((item) => byId.get(item.id) ?? item));
        setNode((current) => (current ? (byId.get(current.id) ?? current) : current));
      })
      .catch((error) => {
        console.warn('Failed to save progress', error);
        setNode(previousNode);
        setNodes(previousNodes);
        Alert.alert(
          'Could not save',
          error instanceof Error ? error.message : 'Progress was not saved.',
        );
      });
  };

  const canAddStep = !readOnly && !isRepeating(node) && node.groupGoalId == null;
  const breakIntoSteps = !readOnly && isRepeating(node) && children.length === 0 && node.groupGoalId == null;
  const addPlaceholder =
    children.length === 0
      ? node.parentId == null
        ? 'Break this goal into smaller steps'
        : 'Break this step into smaller steps'
      : 'Add another step';
  const stepAddField = (
    <TextInput
      ref={addInputRef}
      value={newTitle}
      onChangeText={setNewTitle}
      placeholder={addPlaceholder}
      placeholderTextColor="#8e8e93"
      style={[styles.addInput, children.length === 0 && styles.addInputSolo]}
      returnKeyType="done"
      editable={!adding}
      onSubmitEditing={addStep}
      accessibilityLabel={addPlaceholder}
    />
  );
  const breakStepButton = (
    <Pressable
      onPress={confirmBreakIntoSteps}
      disabled={adding}
      style={styles.breakStep}
      accessibilityRole="button"
      accessibilityLabel={addPlaceholder}
      accessibilityState={{ disabled: adding }}
    >
      <Text style={styles.breakStepLabel}>{addPlaceholder}</Text>
    </Pressable>
  );

  const saveGroupCopy = async (input: GroupGoalInput) => {
    if (!node.groupGoalId) {
      return;
    }
    await updateGroupGoal(node.groupGoalId, input);
    const fresh = await getGoal(node.id);
    if (fresh) {
      applySavedGoal(fresh);
    }
  };

  const applySavedGoal = (updated: Goal) => {
    savedRevision.current += 1;
    setNode(updated);
    setNodes((current) => current.map((item) => (item.id === updated.id ? updated : item)));
  };

  const scrollReminderIntoView = () => {
    if (!editReminder || scrolledReminder.current) {
      return;
    }
    const host = editRef.current?.reminderHost();
    const scroller = scrollRef.current;
    const content = scroller?.getInnerViewRef() ?? null;
    if (!host || !scroller || !content) {
      return;
    }
    host.measureLayout(
      content,
      (_left, top) => {
        scrolledReminder.current = true;
        scroller.scrollTo({ y: Math.max(0, top - 12), animated: true });
      },
      () => {},
    );
  };

  // Steps get a Status row at the top (Not started, Active, Achieved, No longer needed).
  const isStepNode = !readOnly && node.parentId != null;
  const pickStepStatus = (next: StepStatus) => {
    setStepSheetOpen(false);
    if (next === stepStatusOf(node) || stepStatusBusy) {
      return;
    }
    setStepStatusBusy(true);
    void setStepStatus(node, next, today)
      .then((updated) => applySavedGoal(updated))
      .catch((error: unknown) =>
        Alert.alert(
          'Could not save the step',
          error instanceof Error ? error.message : 'Please try again.',
        ),
      )
      .finally(() => setStepStatusBusy(false));
  };

  const weekLabel = reflectWeek
    ? REFLECT_FLOW.weekOf.replace(
        '[Mon D–Mon D]',
        `${formatShortDate(reflectWeek)}–${formatShortDate(endOfWeek(reflectWeek, weekStartsOn))}`,
      )
    : null;
  const goalMetrics = (
    <>
        {weekLabel ? <Text style={styles.reflectWeekLabel}>{weekLabel}</Text> : null}
        {showProgress && children.length === 0 ? (
          <View style={styles.paddedCard}>{progressControl}</View>
        ) : null}

        {deal ? (
          <View style={styles.analysisCard}>
            {showProgress ? progressControl : null}
            <Text style={styles.dealHeadline}>{deal.headline}</Text>
            {deal.detail ? (
              <Text style={[styles.analysisDetail, { color: TONE_COLOR[deal.tone] }]}>
                {deal.detail}
              </Text>
            ) : null}
            <View style={styles.dealTrack}>
              <View
                style={[
                  styles.dealFill,
                  {
                    width: `${deal.total > 0 ? (deal.done / deal.total) * 100 : 0}%`,
                  },
                ]}
              />
            </View>
            {needsNextStep(node, nodes) ? (
              <View style={styles.nextUp}>
                <Text style={styles.stepTitle}>{NEXT_STEP_MESSAGE}</Text>
                {readOnly ? null : (
                  <NextStepActions
                    onAddStep={onAddStep ?? (() => addInputRef.current?.focus())}
                    onMarkDone={() => {
                      if (node.status !== 'achieved') {
                        completeOneTime();
                      }
                    }}
                  />
                )}
              </View>
            ) : nextUp ? (
              <Pressable
                onPress={() => openGoal(nextUp.id)}
                style={({ pressed }) => [styles.nextUp, pressed && styles.pressed]}
                accessibilityRole="button"
                accessibilityLabel={`Next up ${nextUp.title || 'Untitled'}`}
              >
                <Text style={styles.sectionLabel}>Next up</Text>
                <View style={styles.nextUpRow}>
                  <Text style={styles.stepTitle} numberOfLines={2}>
                    {nextUp.title || 'Untitled'}
                  </Text>
                  <Ionicons name="chevron-forward" size={18} color="#c7c7cc" />
                </View>
              </Pressable>
            ) : null}
          </View>
        ) : null}

        {showLogged && analysis && isRepeating(node) ? (
          <WeeklyAnalysis
            node={node}
            entries={entries}
            today={today}
            asOf={numbersAsOf}
            analysis={analysis}
            loggedToday={loggedToday}
            doseLabel={
              isTracked(node)
                ? loggedToday
                  ? '✓ Logged today'
                  : 'Log today'
                : doses > 1
                  ? doseProgress.count >= doseProgress.needed
                    ? '✓ Done today · tap to undo'
                    : `Log dose · ${doseProgress.count} of ${doseProgress.needed} today`
                  : sessionsToday >= 1
                    ? isDaily(node)
                      ? '✓ Logged today · tap to undo'
                      : '✓ Logged today'
                    : null
            }
            canLog={!readOnly}
            onSetTargetDate={readOnly ? undefined : () => openTargetDate(node)}
            onPress={() => {
              if (isTracked(node)) {
                openLog();
                return;
              }
              logYesNo();
            }}
          />
        ) : null}

        {analysis && !isRepeating(node) ? (
          <View style={styles.analysisCard}>
            <View style={styles.analysisRow}>
              {readOnly ? (
                <OneTimeMark status={node.status} />
              ) : (
                <Pressable
                  onPress={completeOneTime}
                  accessibilityRole="button"
                  accessibilityLabel={
                    node.status === 'achieved' ? 'Mark not done' : 'Mark done'
                  }
                  hitSlop={4}
                >
                  <OneTimeMark status={node.status} />
                </Pressable>
              )}
              <AnalysisCopy
                analysis={analysis}
                onSetTargetDate={readOnly ? undefined : () => openTargetDate(node)}
              />
            </View>
          </View>
        ) : null}

        {showLogged && streaks ? (
          <View style={styles.streakRow}>
            <StreakTile
              label="Current streak"
              value={streaks.current}
              unit={streaks.unit}
            />
            <StreakTile label="Best streak" value={streaks.best} unit={streaks.unit} />
          </View>
        ) : null}

        {showLogged ? (
          <GoalReadout
            node={node}
            nodes={nodes}
            entries={entries}
            asOf={numbersAsOf}
            onSetTargetDate={readOnly ? undefined : () => openTargetDate(node)}
          />
        ) : null}

        {showLogged ? (
          <SixWeekSection node={node} nodes={nodes} entries={entries} />
        ) : null}
    </>
  );
  const goalSteps = (
    <>
{tree.length > 0 ? (
          <View style={styles.treeCard}>
            <StepSiblingList
              parentId={node.id}
              depth={0}
              rowById={stepRows}
              childrenMap={childrenMap}
              nodes={nodes}
              entries={entries}
              today={today}
              readOnly={readOnly}
              onOpen={openGoal}
              onSetTargetDate={readOnly ? undefined : openTargetDate}
              onReorder={reorderSiblings}
              autoScroll={autoScroll}
              pointRow={
                reflectMode
                  ? (id, row) => reflectPoint.anchor(REFLECT_POINT.step(id), row)
                  : undefined
              }
            />
            {canAddStep ? (
              <View style={styles.treeAdd}>
                {reflectMode ? reflectPoint.anchor(REFLECT_POINT.addStep, stepAddField) : stepAddField}
              </View>
            ) : null}
          </View>
        ) : canAddStep || breakIntoSteps ? (
          <View style={styles.treeCard}>
            <View style={styles.treeAdd}>
              {reflectMode
                ? reflectPoint.anchor(
                    REFLECT_POINT.addStep,
                    breakIntoSteps ? breakStepButton : stepAddField,
                  )
                : breakIntoSteps
                  ? breakStepButton
                  : stepAddField}
            </View>
          </View>
        ) : null}
    </>
  );

  const showReflectBar = reflectMode && !keyboardOpen;

  return (
    <View style={[styles.container, reflectPage]}>
    {/* No native header above, so the offset is 0. */}
    <KeyboardSafe style={[styles.container, reflectPage]} keyboardVerticalOffset={0}>
      {header}
      {fromReflection && !reflectMode && !section ? (
        <Pressable
          onPress={() => navigation.goBack()}
          style={({ pressed }) => [styles.reflectionBar, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={REFLECTION_COPY.backToReflection}
        >
          <Ionicons name="chevron-back" size={18} color="#007aff" />
          <Text style={styles.reflectionBarText}>{REFLECTION_COPY.backToReflection}</Text>
        </Pressable>
      ) : null}
      <View ref={scrollHostRef} collapsable={false} style={[styles.container, reflectPage]}>
      <ScrollView
        ref={scrollRef}
        onContentSizeChange={onContentHeight}
        onScroll={(event) => {
          scrollOffset.current = event.nativeEvent.contentOffset.y;
        }}
        scrollEventThrottle={16}
        style={[styles.container, section && styles.sectionPage, reflectPage]}
        contentContainerStyle={[
          styles.content,
          section && { paddingTop: 0 },
          reflectMode && { paddingTop: 4 },
          {
            paddingBottom: reflectMode
              ? keyboardOpen
                ? 16
                : reflectBarHeight + tabBarHeight
              : 32 + tabBarHeight,
          },
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        // The gesture-handler scroll view otherwise cancels the long-press
        // drag as soon as the finger moves.
        disallowInterruption={false}
      >
        {section ? (
          section === 'progress' ? (
            goalMetrics
          ) : (
            goalSteps
          )
        ) : (
        <>
        {withMaya ? (
          <ReflectMayaCard
            goal={node}
            nodes={nodes}
            entries={entries}
            onPoint={pointTo}
            onOpenGoal={openGoal}
            onGoalsUpdated={applyReflectGoals}
          />
        ) : null}
        {readOnly ? (
          <>
            <View style={styles.titleBlock}>
              {parent ? (
                <Pressable
                  onPress={() => openGoal(parent.id)}
                  hitSlop={6}
                  accessibilityRole="link"
                  accessibilityLabel={`Open ${parent.title}`}
                  style={({ pressed }) => [styles.parentLink, pressed && styles.pressed]}
                >
                  <Ionicons name="chevron-up" size={14} color="#007aff" />
                  <Text style={styles.parentTitle} numberOfLines={1}>
                    {parent.title || 'Untitled'}
                  </Text>
                </Pressable>
              ) : null}
              <Text style={styles.title}>{node.title || 'Untitled'}</Text>
              {groupLabel ? <GroupGoalTag name={groupLabel.name} /> : null}
              {/* Slice B: a partner sees that it is a group goal, never which group. */}
              {readOnly && node.groupGoalId && !groupLabel ? (
                <View style={styles.partnerGroupTag}>
                  <Ionicons name="people-outline" size={15} color={colors.blue} />
                  <Text style={styles.partnerGroupText}>Group goal</Text>
                </View>
              ) : null}
              {sharedByName ? (
                <Text style={styles.sharedBy}>Shared by {sharedByName}</Text>
              ) : null}
              <View style={styles.metaRow}>
                <View style={[styles.pill, styles[`pill_${node.status}`]]}>
                  <Text style={[styles.pillText, styles[`pillText_${node.status}`]]}>
                    {STATUS_LABEL[node.status]}
                  </Text>
                </View>
                {line ? <Text style={styles.metaLine}>{line}</Text> : null}
              </View>
            </View>
            {node.parentId == null && whyText ? (
              <View style={styles.paddedCard}>
                <Text style={styles.sectionLabel}>Why it matters</Text>
                <Text style={styles.whyQuote}>{`“${whyText}”`}</Text>
              </View>
            ) : null}
            {goalMetrics}
            {goalSteps}
            <GoalDetailCards goal={node} />
            <MessageAboutGoal goalId={node.id} isStep={node.parentId != null} />
          </>
        ) : (
          <>
            {parent ? (
              <Pressable
                onPress={() => openGoal(parent.id)}
                hitSlop={6}
                accessibilityRole="link"
                accessibilityLabel={`Open ${parent.title}`}
                style={({ pressed }) => [styles.parentLink, pressed && styles.pressed]}
              >
                <Ionicons name="chevron-up" size={14} color="#007aff" />
                <Text style={styles.parentTitle} numberOfLines={1}>
                  {parent.title || 'Untitled'}
                </Text>
              </Pressable>
            ) : null}
            {isStepNode ? (
              <View style={styles.stepStatusRow}>
                <Text style={styles.stepStatusLabel}>Status</Text>
                <Pressable
                  onPress={() => setStepSheetOpen(true)}
                  disabled={stepStatusBusy}
                  accessibilityRole="button"
                  accessibilityLabel={`Status ${STEP_STATUS_LABEL[stepStatusOf(node)]}. Tap to change.`}
                  style={({ pressed }) => [
                    styles.stepStatusPill,
                    stepStatusOf(node) === 'achieved' && styles.stepStatusPillAchieved,
                    (stepStatusOf(node) === 'pending' || stepStatusOf(node) === 'skipped') &&
                      styles.stepStatusPillMuted,
                    pressed && styles.pressed,
                  ]}
                >
                  <Text
                    style={[
                      styles.stepStatusText,
                      stepStatusOf(node) === 'achieved' && styles.stepStatusTextAchieved,
                      (stepStatusOf(node) === 'pending' || stepStatusOf(node) === 'skipped') &&
                        styles.stepStatusTextMuted,
                    ]}
                  >
                    {STEP_STATUS_LABEL[stepStatusOf(node)]}
                  </Text>
                </Pressable>
              </View>
            ) : null}
          <GoalEditForm
            // A step's form starts over when its status changes from the Status row, so it never
            // saves the old status back.
            key={isStepNode ? `${node.id}:${node.status}:${node.skippedOn ?? ''}` : node.id}
            ref={editRef}
            goal={node}
            nodes={nodes}
            hideStatus={isStepNode}
            metrics={goalMetrics}
            steps={goalSteps}
            beforeDelete={<MessageAboutGoal goalId={node.id} isStep={node.parentId != null} />}
            anchor={reflectMode ? reflectPoint.anchor : undefined}
            onReminderLayout={editReminder ? scrollReminderIntoView : undefined}
            onSaved={applySavedGoal}
            onDeleted={() => {
              navigation.goBack();
            }}
            groupCopy={
              node.groupGoalId
                ? {
                    groupName: groupLabel?.name ?? '',
                    link: node.groupLink === 'connected' ? 'connected' : 'copy',
                    admin: Boolean(groupLabel) && groupAdmin,
                    onSaveForEveryone: saveGroupCopy,
                    onDisconnect: async () => {
                      await disconnectGoal(node.id);
                    },
                    onChanged: () => {
                      void load();
                    },
                  }
                : null
            }
          />
          {node.parentId == null ? <ShareWithSection goalId={node.id} /> : null}
          </>
        )}
        </>
        )}
      </ScrollView>
      </View>

      {isStepNode ? (
        <StepStatusSheet
          step={node}
          visible={stepSheetOpen}
          notStartedAllowed={canSetNotStarted(node, entries)}
          onPick={pickStepStatus}
          onClose={() => setStepSheetOpen(false)}
        />
      ) : null}
      <ProgressSheet
        visible={progressOpen && !readOnly}
        title={node.title}
        initialPct={node.progressPct ?? 0}
        showClearEstimate={children.length > 0 && node.progressPct != null}
        markLabel={node.parentId != null ? 'Check off this step' : 'Mark as achieved'}
        onSave={(pct) => {
          setProgressOpen(false);
          persistProgress(pct);
        }}
        onMarkDone={() => {
          setProgressOpen(false);
          if (node.status !== 'achieved') {
            completeOneTime();
          }
        }}
        onClearEstimate={() => {
          setProgressOpen(false);
          persistProgress(null);
        }}
        onCancel={() => setProgressOpen(false)}
      />

      <Modal visible={logOpen} animationType="fade" transparent onRequestClose={closeLog}>
        <KeyboardSafe style={styles.modalOverlay} keyboardVerticalOffset={0}>
          <Pressable style={styles.modalBackdrop} onPress={closeLog}>
            <Pressable style={styles.logCard} onPress={() => {}}>
              <Text style={styles.logTitle}>{node.title || 'Log amount'}</Text>
              <Text style={styles.logDate}>
                Today: {formatQty(dayTotal(entries, node.id, today))} {node.unit ?? ''}
              </Text>
              <View style={styles.logInputRow}>
                <TextInput
                  style={styles.logInput}
                  value={logAmount}
                  onChangeText={(value) => {
                    setLogAmount(value);
                    setLogError(null);
                  }}
                  placeholder="0"
                  keyboardType="decimal-pad"
                  returnKeyType="done"
                  onSubmitEditing={saveLog}
                  autoFocus
                />
                <Text style={styles.logUnit}>{node.unit ?? ''}</Text>
                <Pressable
                  onPress={saveLog}
                  style={({ pressed }) => [styles.logAdd, pressed && styles.pressed]}
                >
                  <Text style={styles.logAddText}>Add</Text>
                </Pressable>
              </View>
              {logError ? <Text style={styles.logError}>{logError}</Text> : null}
              <Pressable
                onPress={undoAmount}
                style={({ pressed }) => [styles.logClear, pressed && styles.pressed]}
              >
                <Text style={styles.logClearText}>Undo last</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  closeLog();
                  clearDayLogs();
                }}
                style={({ pressed }) => [styles.logClear, pressed && styles.pressed]}
              >
                <Text style={styles.logClearText}>Clear</Text>
              </Pressable>
            </Pressable>
          </Pressable>
        </KeyboardSafe>
      </Modal>
      {targetDateFor ? (
        <DatePickerModal
          title={DETAIL_LABELS.targetEnd}
          value={
            targetDateFor.targetEndDate
              ? parseLocalDate(targetDateFor.targetEndDate.slice(0, 10))
              : null
          }
          minimumDate={parseLocalDate(todayLocal())}
          rollForward
          onCancel={() => setTargetDateFor(null)}
          onConfirm={confirmTargetDate}
        />
      ) : null}
    </KeyboardSafe>
    {showReflectBar ? (
      <View
        style={[styles.reflectBarDock, { bottom: tabBarHeight }]}
        onLayout={(event) => {
          const height = Math.round(event.nativeEvent.layout.height);
          setReflectBarHeight((current) => (current === height ? current : height));
        }}
      >
        <ReflectMayaBar
          inset={0}
          label={REFLECTION_COPY.doneGoal}
          onPress={() => {
            reflect?.markReflected(node.id);
            navigation.popToTop();
          }}
          secondaryLabel={REFLECT_MAYA.back}
          onSecondary={() => navigation.goBack()}
        />
      </View>
    ) : null}
    </View>
  );
}

function formatQty(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

function segmentArcPath(index: number, count: number): string {
  const gap = SEGMENT_GAP / RING_RADIUS;
  const sweep = (2 * Math.PI - count * gap) / count;
  const start = -Math.PI / 2 + index * (sweep + gap);
  const end = start + sweep;
  const x1 = RING_CENTER + RING_RADIUS * Math.cos(start);
  const y1 = RING_CENTER + RING_RADIUS * Math.sin(start);
  const x2 = RING_CENTER + RING_RADIUS * Math.cos(end);
  const y2 = RING_CENTER + RING_RADIUS * Math.sin(end);
  const large = sweep > Math.PI ? 1 : 0;
  return `M ${x1} ${y1} A ${RING_RADIUS} ${RING_RADIUS} 0 ${large} 1 ${x2} ${y2}`;
}

function WeekRing({
  total,
  target,
  tracked,
  loggedToday,
}: {
  total: number;
  target: number | null;
  tracked: boolean;
  loggedToday: boolean;
}) {
  const progress =
    target != null && target > 0 ? Math.max(0, Math.min(1, total / target)) : 0;
  const complete = target != null && target > 0 && total >= target;
  const segmented = !tracked && target != null && target <= 7;

  if (complete) {
    return (
      <View style={styles.ringBox}>
        <Svg width={RING_SIZE} height={RING_SIZE} viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}>
          <Circle
            cx={RING_CENTER}
            cy={RING_CENTER}
            r={RING_RADIUS + RING_STROKE / 2}
            fill="#248A3D"
          />
        </Svg>
        <View style={styles.ringOverlay} pointerEvents="none">
          <Ionicons name="checkmark" size={28} color="#FFFFFF" />
        </View>
      </View>
    );
  }

  if (segmented && target != null) {
    const count = Math.max(1, Math.round(target));
    const filled = Math.max(0, Math.min(count, Math.round(total)));
    return (
      <View style={styles.ringBox}>
        <Svg width={RING_SIZE} height={RING_SIZE} viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}>
          {Array.from({ length: count }, (_, index) => (
            <Path
              key={index}
              d={segmentArcPath(index, count)}
              stroke={index < filled ? '#248A3D' : '#E3E3E8'}
              strokeWidth={RING_STROKE}
              fill="none"
            />
          ))}
        </Svg>
        {loggedToday ? (
          <View style={styles.ringOverlay} pointerEvents="none">
            <Ionicons name="checkmark" size={20} color="#248A3D" />
          </View>
        ) : null}
      </View>
    );
  }

  const circumference = 2 * Math.PI * RING_RADIUS;
  return (
    <Svg width={RING_SIZE} height={RING_SIZE} viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}>
      <Circle
        cx={RING_CENTER}
        cy={RING_CENTER}
        r={RING_RADIUS}
        stroke="#E3E3E8"
        strokeWidth={RING_STROKE}
        fill="none"
      />
      {progress > 0 ? (
        <Circle
          cx={RING_CENTER}
          cy={RING_CENTER}
          r={RING_RADIUS}
          stroke="#248A3D"
          strokeWidth={RING_STROKE}
          fill="none"
          strokeDasharray={`${circumference * progress} ${circumference}`}
          rotation={-90}
          origin={`${RING_CENTER}, ${RING_CENTER}`}
        />
      ) : null}
    </Svg>
  );
}

function OneTimeMark({ status }: { status: GoalStatus }) {
  if (status === 'achieved') {
    return (
      <View style={styles.ringBox}>
        <Svg width={RING_SIZE} height={RING_SIZE} viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}>
          <Circle
            cx={RING_CENTER}
            cy={RING_CENTER}
            r={RING_RADIUS + RING_STROKE / 2}
            fill="#248A3D"
          />
        </Svg>
        <View style={styles.ringOverlay} pointerEvents="none">
          <Ionicons name="checkmark" size={28} color="#FFFFFF" />
        </View>
      </View>
    );
  }
  if (status === 'pending') {
    return <PendingStatusCircle size={RING_SIZE} color="#b0b0b5" />;
  }
  return (
    <Svg width={RING_SIZE} height={RING_SIZE} viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}>
      <Circle
        cx={RING_CENTER}
        cy={RING_CENTER}
        r={RING_RADIUS}
        stroke="#C7C7CC"
        strokeWidth={4}
        fill="none"
      />
    </Svg>
  );
}

function AnalysisCopy({
  analysis,
  onSetTargetDate,
}: {
  analysis: { headline: string; detail: string; tone: AnalysisTone };
  onSetTargetDate?: () => void;
}) {
  const statusTone =
    analysis.tone === 'good' ? 'positive' : analysis.tone === 'encourage' ? 'encourage' : null;
  return (
    <View style={styles.analysisCopy}>
      {statusTone ? (
        <StatusLine
          message={analysis.headline}
          tone={statusTone}
          onSetTargetDate={onSetTargetDate}
          style={styles.headline}
        />
      ) : (
        <Text style={[styles.headline, { color: TONE_COLOR[analysis.tone] }]}>
          {analysis.headline}
        </Text>
      )}
      {analysis.detail ? <Text style={styles.analysisDetail}>{analysis.detail}</Text> : null}
    </View>
  );
}

function dateKey(date: Date): string {
  return toLocalDateString(date);
}

function WeekStrip({
  node,
  entries,
  asOf,
  markDay,
}: {
  node: Goal;
  entries: GoalEntry[];
  asOf: string;
  markDay: string | null;
}) {
  const { settings } = useSettings();
  const weekStartsOn = settings.weekStart;
  const start = goalStartDate(node);
  const startWeek = startOfWeek(start, weekStartsOn);
  const available = new Set(
    weekTargetFor(node, asOf, weekStartsOn).availableDays.map(dateKey),
  );
  const visibleEntries = entries.filter((entry) => {
    const date = entry.entryDate.slice(0, 10);
    return entry.goalId === node.id && date <= asOf && date >= start;
  });

  return (
    <View style={styles.weekStrip}>
      {weekDays(asOf, weekStartsOn).map((day) => {
        if (startOfWeek(day, weekStartsOn) < startWeek) {
          return <View key={day} style={styles.dotSlot} />;
        }
        if (!available.has(day)) {
          return (
            <View
              key={day}
              style={styles.dotSlot}
              accessible={false}
              accessibilityState={{ disabled: true }}
            >
              <View style={[styles.dot, styles.dotDisabled]} />
            </View>
          );
        }
        const isToday = markDay != null && day === markDay;
        const after = day > asOf;
        const fill = dayFill(node, visibleEntries, day);
        const sessions = after ? null : daySessionMark(node, visibleEntries, day);
        return (
          <View key={day} style={styles.dotSlot}>
            <View style={styles.dotBox}>
              {isToday ? <View style={styles.dotRing} /> : null}
              {after ? (
                <View style={[styles.dot, styles.dotHollow]} />
              ) : fill === 'complete' ? (
                <View style={[styles.dot, styles.dotDone]} />
              ) : fill === 'partial' ? (
                <View style={[styles.dot, styles.dotPartial]}>
                  <View style={styles.dotPartialFill} />
                </View>
              ) : (
                <View style={[styles.dot, styles.dotMissed]} />
              )}
            </View>
            {sessions != null ? (
              <Text style={styles.dotSessions}>{`×${sessions}`}</Text>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

function WeeklyAnalysis({
  node,
  entries,
  today,
  asOf,
  analysis,
  loggedToday,
  doseLabel = null,
  canLog = true,
  onSetTargetDate,
  onPress,
}: {
  node: Goal;
  entries: GoalEntry[];
  today: string;
  asOf: string;
  analysis: { headline: string; detail: string; tone: AnalysisTone };
  loggedToday: boolean;
  doseLabel?: string | null;
  canLog?: boolean;
  onSetTargetDate?: () => void;
  onPress: () => void;
}) {
  const { settings } = useSettings();
  const { target } = weekTargetFor(node, asOf, settings.weekStart);
  const total = periodTotalAsOf(node, entries, asOf, settings.weekStart);
  return (
    <View style={styles.analysisCard}>
      <View style={styles.analysisRow}>
        <WeekRing
          total={total}
          target={target}
          tracked={isTracked(node)}
          loggedToday={asOf === today && loggedToday}
        />
        <AnalysisCopy analysis={analysis} onSetTargetDate={onSetTargetDate} />
      </View>
      <WeekStrip
        node={node}
        entries={entries}
        asOf={asOf}
        markDay={asOf === today ? today : null}
      />
      {canLog ? (
        <Pressable
          onPress={onPress}
          style={({ pressed }) => [styles.todayButton, pressed && styles.pressed]}
          accessibilityRole="button"
          accessibilityLabel={
            doseLabel ?? (loggedToday ? 'Logged today. Tap to undo' : 'Log today')
          }
        >
          <Text style={styles.todayButtonText}>
            {doseLabel ?? (loggedToday ? '✓ Logged today · tap to undo' : 'Log today')}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

function LeafAmountBar({
  node,
  nodes,
  entries,
  today,
}: {
  node: Goal;
  nodes: Goal[];
  entries: GoalEntry[];
  today: string;
}) {
  const { settings } = useSettings();
  const amountTarget = isRepeating(node)
    ? periodTarget(node, today, settings.weekStart)
    : node.targetAmount;
  if (!isTracked(node) || amountTarget == null || amountTarget <= 0) {
    return null;
  }
  const total = isRepeating(node)
    ? periodTotalAsOf(node, entries, today, settings.weekStart)
    : (rollupTotal(node, nodes, entries) ?? 0);
  const ratio = Math.max(0, Math.min(1, total / amountTarget));
  return (
    <View style={styles.miniTrack}>
      <View style={[styles.miniFill, { width: `${ratio * 100}%` }]} />
    </View>
  );
}

function StreakTile({
  label,
  value,
  unit,
}: {
  label: string;
  value: number;
  unit: 'day' | 'week';
}) {
  const unitLabel =
    value === 1 ? unit : unit === 'day' ? 'days' : 'weeks';
  return (
    <View style={styles.streakTile}>
      <Text style={styles.sectionLabel}>{label}</Text>
      <View style={styles.streakValueRow}>
        {value > 0 ? <Ionicons name="flame" size={22} color="#C2410C" /> : null}
        <Text style={styles.streakValue}>{value}</Text>
      </View>
      <Text style={styles.streakUnit}>{unitLabel}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  // Step Status row (the goal Details tab's Status row and pill).
  stepStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: tap,
    marginBottom: space.sm,
  },
  stepStatusLabel: {
    ...text.body,
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  stepStatusPill: {
    minHeight: 32,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    backgroundColor: colors.blueTint,
    justifyContent: 'center',
  },
  stepStatusPillAchieved: {
    backgroundColor: colors.green,
  },
  stepStatusPillMuted: {
    backgroundColor: colors.fill,
  },
  stepStatusText: {
    ...text.pill,
    color: colors.blueText,
  },
  stepStatusTextAchieved: {
    color: colors.card,
  },
  stepStatusTextMuted: {
    color: colors.muted,
  },
  container: {
    flex: 1,
    backgroundColor: '#f2f2f7',
  },
  // On the version 2 step screen's background.
  sectionPage: {
    backgroundColor: colors.bg,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingBottom: space.sm,
  },
  topBarSpacer: {
    width: tap,
    height: tap,
  },
  reflectBarDock: {
    position: 'absolute',
    left: 0,
    right: 0,
  },
  reflectWeekLabel: {
    fontSize: 13,
    lineHeight: 18,
    color: '#6B6B70',
    marginBottom: 8,
    marginHorizontal: 4,
  },
  reflectionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#fff',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#e5e5ea',
  },
  reflectionBarText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#007aff',
  },
  content: {
    padding: 16,
    gap: 12,
    paddingBottom: 32,
  },
  missing: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f2f2f7',
    padding: 24,
  },
  missingText: {
    fontSize: 16,
    color: '#6b6b70',
    textAlign: 'center',
  },
  titleBlock: {
    gap: 6,
    paddingHorizontal: 4,
  },
  parentLink: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    maxWidth: '100%',
    gap: 2,
  },
  parentTitle: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: '500',
    color: '#007aff',
  },
  title: {
    flex: 1,
    fontSize: 28,
    fontWeight: '700',
    color: '#111',
    padding: 0,
  },
  partnerGroupTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
  },
  partnerGroupText: {
    fontSize: 13,
    color: colors.muted,
  },
  sharedBy: {
    fontSize: 13,
    color: '#6b6b70',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 2,
  },
  pill: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  pillText: {
    fontSize: 13,
    fontWeight: '600',
  },
  pill_active: {
    backgroundColor: '#e5f8ea',
  },
  pillText_active: {
    color: '#248a3d',
  },
  pill_pending: {
    backgroundColor: '#ececf0',
  },
  pillText_pending: {
    color: '#6b6b70',
  },
  pill_achieved: {
    backgroundColor: '#e5f8ea',
  },
  pillText_achieved: {
    color: '#248a3d',
  },
  pill_closed: {
    backgroundColor: '#ececf0',
  },
  pillText_closed: {
    color: '#6b6b70',
  },
  metaLine: {
    fontSize: 15,
    color: '#6b6b70',
    flexShrink: 1,
  },
  stepRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
  },
  stepBorder: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#e5e5ea',
  },
  stepBody: {
    flex: 1,
    gap: 2,
  },
  stepTitle: {
    fontSize: 17,
    color: '#111',
  },
  overdue: {
    fontSize: 14,
    fontWeight: '500',
    color: STATUS_COLORS.encourage,
  },
  addInput: {
    fontSize: 17,
    color: '#111',
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#e5e5ea',
  },
  addInputSolo: {
    borderTopWidth: 0,
  },
  breakStep: {
    paddingVertical: 12,
  },
  breakStepLabel: {
    fontSize: 17,
    color: '#007aff',
  },
  pressed: {
    opacity: 0.55,
  },
  analysisCard: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 16,
    gap: 16,
  },
  analysisRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  analysisCopy: {
    flex: 1,
    gap: 4,
  },
  headline: {
    fontSize: 17,
    fontWeight: '700',
  },
  analysisDetail: {
    fontSize: 15,
    lineHeight: 20,
    color: '#6B6B70',
  },
  dealHeadline: {
    fontSize: 17,
    fontWeight: '700',
    color: '#1C1C1E',
  },
  dealTrack: {
    height: 8,
    borderRadius: 4,
    backgroundColor: '#E5E5EA',
    overflow: 'hidden',
  },
  dealFill: {
    height: 8,
    borderRadius: 4,
    backgroundColor: '#248A3D',
  },
  nextUp: {
    gap: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#e5e5ea',
    paddingTop: 12,
  },
  nextUpRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  treeCard: {
    backgroundColor: '#fff',
    borderRadius: 14,
    paddingVertical: 4,
    overflow: 'visible',
  },
  treeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingRight: 16,
  },
  treeParentTitle: {
    fontSize: 17,
    fontWeight: '600',
    color: '#111',
  },
  treeTitleDone: {
    color: '#6B6B70',
  },
  treeCount: {
    fontSize: 14,
    color: '#6B6B70',
  },
  treeAdd: {
    paddingHorizontal: 16,
  },
  miniTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: '#E5E5EA',
    overflow: 'hidden',
    marginTop: 4,
  },
  miniFill: {
    height: 4,
    borderRadius: 2,
    backgroundColor: '#248A3D',
  },
  ringBox: {
    width: RING_SIZE,
    height: RING_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  weekStrip: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  dotSlot: {
    width: 36,
    alignItems: 'center',
  },
  dotBox: {
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotSessions: {
    marginTop: 2,
    fontSize: 11,
    fontWeight: '600',
    color: '#248A3D',
  },
  dot: {
    width: 28,
    height: 28,
    borderRadius: 14,
  },
  dotDone: {
    backgroundColor: '#248A3D',
  },
  dotPartial: {
    backgroundColor: '#D1D1D6',
    overflow: 'hidden',
  },
  dotPartialFill: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '50%',
    backgroundColor: '#248A3D',
  },
  dotMissed: {
    backgroundColor: '#D1D1D6',
  },
  dotDisabled: {
    backgroundColor: '#E5E5EA',
  },
  dotHollow: {
    backgroundColor: 'transparent',
    borderWidth: 2,
    borderColor: '#D1D1D6',
  },
  dotRing: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 18,
    borderWidth: 2,
    borderColor: '#1C1C1E',
  },
  todayButton: {
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: '#007aff',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  todayButtonText: {
    fontSize: 17,
    fontWeight: '600',
    color: '#fff',
  },
  paddedCard: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 16,
    gap: 8,
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  progressCopy: {
    flex: 1,
    gap: 2,
  },
  progressTitle: {
    fontSize: 17,
    fontWeight: '600',
    color: '#1C1C1E',
  },
  progressValue: {
    fontSize: 28,
    fontWeight: '700',
    color: '#1C1C1E',
  },
  sectionLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#6B6B70',
    textTransform: 'uppercase',
  },
  whyQuote: {
    fontSize: 17,
    fontStyle: 'italic',
    color: '#1C1C1E',
    lineHeight: 24,
  },
  streakRow: {
    flexDirection: 'row',
    gap: 12,
  },
  streakTile: {
    flex: 1,
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 16,
    gap: 6,
  },
  streakValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  streakValue: {
    fontSize: 28,
    fontWeight: '700',
    color: '#1C1C1E',
  },
  streakUnit: {
    fontSize: 15,
    color: '#6B6B70',
  },
  modalOverlay: {
    flex: 1,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    padding: 24,
  },
  logCard: {
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 16,
    gap: 8,
  },
  logTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#111',
  },
  logDate: {
    fontSize: 15,
    color: '#555',
  },
  logInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  logInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 17,
    minHeight: 44,
  },
  logUnit: {
    fontSize: 15,
    color: '#555',
  },
  logAdd: {
    backgroundColor: '#007aff',
    borderRadius: 8,
    paddingHorizontal: 14,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logAddText: {
    color: '#fff',
    fontWeight: '600',
    fontSize: 15,
  },
  logError: {
    fontSize: 13,
    color: '#c62828',
  },
  logClear: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  logClearText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#007aff',
  },
});
