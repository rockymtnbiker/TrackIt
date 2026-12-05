import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextStyle,
} from 'react-native';
import { ScrollView } from 'react-native-gesture-handler';
import { BottomSheet, SheetPrimaryButton, SheetQuietButton } from '../../components/BottomSheet';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { BlockRowPress, DraggableItem } from '../../components/DraggableItem';
import { buildChildrenMap, isRepeating } from '../../lib/goalTree';
import {
  convertRepeatingToParent,
  createGoal,
  reorderGoals,
  setStepStatus,
} from '../../lib/goalTreeApi';
import { stepsCaption } from '../../lib/reflect/weekSteps';
import type { WeekStart } from '../../lib/settingsApi';
import { colors, fonts, radius, space, tap } from '../../theme';
import { PendingStatusCircle } from '../../components/PendingStatusCircle';
import {
  canSetNotStarted,
  newStepStatus,
  STEP_STATUS_LABEL,
  stepStatusOf,
  type StepStatus,
} from '../../lib/stepStatus';
import type { Goal, GoalEntry } from '../../types/goal';
import { StepStatusSheet } from './StatusSheets';
import { takeNotStartedTip } from '../../lib/notStartedTip';
import { recordWrapChange } from '../../lib/reflect/wrapChanges';

/** Runs a save through the goal screen (busy state, error alert, reload); true when it worked. */
export type RunWork = (work: () => Promise<unknown>, failTitle: string) => Promise<boolean>;

const FLAT_ROW_HEIGHT = 64;
const ROW_GAP = space.sm;
const FADE_HEIGHT = 48;
/** How long the Added as Not started toast stays. */
const TIP_MS = 6000;

/**
 * "Not yet" on the all-steps-checked sheet, remembered for this app session only. The key holds
 * the number of checked items, so adding a step and checking it off asks again.
 */
const notYet = new Set<string>();

function descendantCount(id: string, childrenMap: Map<string | null, Goal[]>): number {
  let count = 0;
  for (const child of childrenMap.get(id) ?? []) {
    count += 1 + descendantCount(child.id, childrenMap);
  }
  return count;
}

/** Copied from the version 1 goal screen: where a dragged row lands, from measured heights. */
function siblingDropIndex(from: number, dy: number, heights: number[], count: number): number {
  if (count <= 1) {
    return 0;
  }
  const heightAt = (index: number) => {
    const height = heights[index];
    return height > 0 ? height : FLAT_ROW_HEIGHT + ROW_GAP;
  };
  let to = Math.max(0, Math.min(count - 1, from));
  let offset = dy;
  if (offset > 0) {
    while (to < count - 1) {
      const span = (heightAt(to) + heightAt(to + 1)) / 2;
      if (offset < span / 2) {
        break;
      }
      offset -= span;
      to += 1;
    }
  } else if (offset < 0) {
    while (to > 0) {
      const span = (heightAt(to) + heightAt(to - 1)) / 2;
      if (-offset < span / 2) {
        break;
      }
      offset += span;
      to -= 1;
    }
  }
  return to;
}

/**
 * Steps tab. Board 8 (one card per step) while no step has sub-steps; board 51 (a card per step
 * with its sub-steps) as soon as one does. Checking the last open item offers sheet 63.
 */
export function GoalStepsTab({
  goal,
  nodes,
  today,
  entries,
  weekStart,
  weekStartsOn,
  bottomInset,
  fadeBottom,
  onOpenStep,
  onRun,
  onAchieve,
  plannedIds,
  reflectWeek,
  accent,
}: {
  goal: Goal;
  nodes: Goal[];
  today: string;
  entries: GoalEntry[];
  /** The week the caption counts: the reflected week, else this week. */
  weekStart: string;
  weekStartsOn: WeekStart;
  /** Scroll padding so the last row clears the floating bar. */
  bottomInset: number;
  /** Where the fade sits: just above the floating bar. */
  fadeBottom: number;
  onOpenStep: (id: string) => void;
  onRun: RunWork;
  /** Sheet 63's Mark as achieved: opens the celebration (16). */
  onAchieve: () => void;
  /** Reflect mode: steps planned in the viewed week get a "This week" tag. */
  plannedIds?: ReadonlySet<string>;
  /** Reflect mode: the reflected week, so steps started or added here show on Wrap up. */
  reflectWeek?: string;
  /** Reflect mode: color for the add links (purple). */
  accent?: string;
}) {
  const accentText = accent ? { color: accent } : null;
  // Shown at once while the save runs; dropped when fresh data arrives.
  const [pendingStatus, setPendingStatus] = useState<Map<string, StepStatus>>(new Map());
  const [statusStepId, setStatusStepId] = useState<string | null>(null);
  // The first step ever added as Not started gets a one-time toast with Start now.
  const [tipStepId, setTipStepId] = useState<string | null>(null);
  const tipTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const showTip = (id: string) => {
    if (tipTimer.current) {
      clearTimeout(tipTimer.current);
    }
    setTipStepId(id);
    tipTimer.current = setTimeout(() => setTipStepId(null), TIP_MS);
  };
  useEffect(
    () => () => {
      if (tipTimer.current) {
        clearTimeout(tipTimer.current);
      }
    },
    [],
  );
  const [order, setOrder] = useState<string[] | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [addParent, setAddParent] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [sheetKey, setSheetKey] = useState<string | null>(null);
  const heightsRef = useRef<number[]>([]);

  useEffect(() => {
    setPendingStatus(new Map());
    setOrder(null);
  }, [nodes]);

  const childrenMap = buildChildrenMap(nodes);
  const loaded = childrenMap.get(goal.id) ?? [];
  const steps = order
    ? order
        .map((id) => loaded.find((step) => step.id === id))
        .filter((step): step is Goal => step != null)
    : loaded;
  const subStepsOf = (id: string) => childrenMap.get(id) ?? [];
  const nested = steps.some((step) => subStepsOf(step.id).length > 0);
  const statusOf = (item: Goal): StepStatus => pendingStatus.get(item.id) ?? stepStatusOf(item);
  const isDone = (item: Goal) => statusOf(item) === 'achieved';

  // What the all-checked sheet waits for: each one-time sub-step, or the one-time step itself when
  // it has none. Repeating steps keep going, so they are never checked off; No longer needed
  // steps don't block it.
  const items: Goal[] = [];
  for (const step of steps) {
    const subSteps = subStepsOf(step.id);
    if (subSteps.length > 0) {
      items.push(...subSteps.filter((subStep) => !isRepeating(subStep)));
    } else if (!isRepeating(step)) {
      items.push(step);
    }
  }
  const waitingFor = (list: Goal[]) => list.filter((item) => statusOf(item) !== 'skipped');
  // The caption ("1 OF 4 DONE"): every lowest-level step for the week, from the shared counter
  // (reflect/weekSteps.ts), in reflect mode and out of it.
  const caption = stepsCaption({
    goal,
    nodes,
    entries,
    weekStart,
    weekStartsOn,
    today,
    nested,
    pending: pendingStatus,
  });

  const canAdd = !isRepeating(goal) && goal.groupGoalId == null;
  const canBreak = isRepeating(goal) && steps.length === 0 && goal.groupGoalId == null;

  // The circle (tap = Achieved, tap again = Active) and the status sheet both save here. Setting
  // the last open step to Achieved offers sheet 63.
  const applyStatus = (item: Goal, next: StepStatus) => {
    if (next === statusOf(item)) {
      return;
    }
    setPendingStatus((current) => new Map(current).set(item.id, next));
    const open = waitingFor(items);
    const allDone =
      next === 'achieved' &&
      !isRepeating(item) &&
      open.length > 0 &&
      open.every((other) => (other.id === item.id ? true : isDone(other)));
    const key = `${goal.id}:${open.length}`;
    const wasNotStarted = statusOf(item) === 'pending';
    void onRun(() => setStepStatus(item, next, today), 'Could not save the step').then((saved) => {
      if (!saved) {
        setPendingStatus((current) => {
          const without = new Map(current);
          without.delete(item.id);
          return without;
        });
        return;
      }
      if (reflectWeek && wasNotStarted && next === 'active') {
        recordWrapChange(reflectWeek, {
          kind: 'started',
          goalId: goal.id,
          stepId: item.id,
          title: item.title,
        });
      }
      if (allDone && goal.status !== 'achieved' && !notYet.has(key)) {
        setSheetKey(key);
      }
    });
  };

  const toggle = (item: Goal) => {
    if (isRepeating(item)) {
      return;
    }
    applyStatus(item, isDone(item) ? 'active' : 'achieved');
  };

  // The tag slot on the right: "This week" for steps planned in the reflected week, else a
  // tappable status tag for Not started, Achieved and No longer needed (Active has none).
  const tag = (item: Goal) => {
    if (plannedIds?.has(item.id)) {
      return (
        <View style={styles.weekTag}>
          <Text style={styles.weekTagText}>This week</Text>
        </View>
      );
    }
    const status = statusOf(item);
    if (status === 'active') {
      return null;
    }
    const label = STEP_STATUS_LABEL[status];
    return (
      <BlockRowPress
        onPress={() => setStatusStepId(item.id)}
        style={styles.tagHit}
        accessibilityLabel={`Status ${label}. Tap to change.`}
      >
        <View style={[styles.statusTag, status === 'achieved' && styles.statusTagAchieved]}>
          <Text style={[styles.statusTagText, status === 'achieved' && styles.statusTagTextAchieved]}>
            {label}
          </Text>
        </View>
      </BlockRowPress>
    );
  };
  const statusStep = statusStepId ? (nodes.find((node) => node.id === statusStepId) ?? null) : null;

  const reorder = (from: number, dy: number) => {
    const to = siblingDropIndex(from, dy, heightsRef.current, steps.length);
    if (to === from) {
      return;
    }
    const next = steps.map((step) => step.id);
    const [moved] = next.splice(from, 1);
    if (moved == null) {
      return;
    }
    next.splice(to, 0, moved);
    setOrder(next);
    void onRun(() => reorderGoals(next), 'Could not reorder steps').then((saved) => {
      if (!saved) {
        setOrder(null);
      }
    });
  };

  const startAdding = (parentId: string) => {
    setDraft('');
    setAddParent(parentId);
  };

  const submitDraft = () => {
    const title = draft.trim();
    const parentId = addParent;
    if (!title || parentId == null) {
      setAddParent(null);
      return;
    }
    // Active when the goal (or parent step) has no open Active one-time step, else Not started.
    const live = nodes.map((node): Goal => {
      const status = statusOf(node);
      return status === 'skipped'
        ? { ...node, skippedOn: node.skippedOn ?? today }
        : { ...node, status, skippedOn: null };
    });
    const status = newStepStatus(parentId, live, false);
    let createdId: string | null = null;
    void onRun(
      () =>
        createGoal({
          title,
          parentId,
          status,
          actualStartDate: status === 'active' ? today : undefined,
        }).then((created) => {
          createdId = created.id;
          return created;
        }),
      'Could not add the step',
    ).then((saved) => {
      if (saved) {
        // Stay open for the next one, as version 1 does.
        setDraft('');
        const id = createdId;
        if (reflectWeek && id) {
          recordWrapChange(reflectWeek, { kind: 'added', goalId: goal.id, stepId: id, title });
        }
        if (status === 'pending' && id) {
          void takeNotStartedTip(goal.userId).then((first) => {
            if (first) {
              showTip(id);
            }
          });
        }
      }
    });
  };

  const confirmBreak = () => {
    const title = goal.title.trim() || 'Untitled';
    Alert.alert(
      'Break this into steps?',
      `Your repeat (e.g. 3× a week) and its history will move into a step called '${title}'. Then you can add more steps.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Continue',
          onPress: () => {
            void onRun(
              () => convertRepeatingToParent(goal.id),
              'Could not break this into steps',
            ).then((saved) => {
              if (saved) {
                startAdding(goal.id);
              }
            });
          },
        },
      ],
    );
  };

  const addInput = (parentId: string, placeholder: string, style: StyleProp<TextStyle>) =>
    addParent === parentId ? (
      <TextInput
        value={draft}
        onChangeText={setDraft}
        placeholder={placeholder}
        placeholderTextColor={colors.muted}
        style={style}
        autoFocus
        returnKeyType="done"
        blurOnSubmit={false}
        onSubmitEditing={submitDraft}
        onBlur={() => {
          if (!draft.trim()) {
            setAddParent(null);
          }
        }}
        accessibilityLabel={placeholder}
      />
    ) : null;

  const circle = (item: Goal, size: 24 | 22) => {
    if (isRepeating(item)) {
      return (
        <View style={styles.circleHit} accessibilityLabel="Repeats">
          <Ionicons name="repeat" size={size - 2} color={colors.muted} />
        </View>
      );
    }
    const done = isDone(item);
    const title = item.title || 'Untitled';
    return (
      <BlockRowPress
        onPress={() => toggle(item)}
        style={styles.circleHit}
        accessibilityLabel={done ? `Mark ${title} not done` : `Mark ${title} done`}
      >
        {statusOf(item) === 'pending' ? (
          <PendingStatusCircle size={size} color={colors.outline} />
        ) : (
        <View
          style={[
            { width: size, height: size },
            styles.circle,
            done ? styles.circleDone : styles.circleOpen,
          ]}
        >
          {done ? <Ionicons name="checkmark" size={size - 8} color={colors.card} /> : null}
        </View>
        )}
      </BlockRowPress>
    );
  };

  const dragProps = (index: number) => ({
    index,
    itemHeight: heightsRef.current[index] || FLAT_ROW_HEIGHT + ROW_GAP,
    onDragStart: () => {},
    onDragMove: () => {},
    onDragEnd: (from: number, _to: number, dy: number) => reorder(from, dy),
  });

  const measure = (index: number) => (event: { nativeEvent: { layout: { height: number } } }) => {
    heightsRef.current[index] = event.nativeEvent.layout.height;
  };

  const flatList = (
    <>
      {steps.length > 0 ? (
        <Text style={styles.countHeader}>
          {caption.text}
        </Text>
      ) : null}
      {steps.map((step, index) => {
        const done = !isRepeating(step) && isDone(step);
        return (
          <DraggableItem key={step.id} {...dragProps(index)} onPress={() => onOpenStep(step.id)}>
            <View onLayout={measure(index)} style={styles.rowWrap}>
              <View style={styles.flatCard}>
                {circle(step, 24)}
                <Text style={[styles.flatTitle, done && styles.titleDone]} numberOfLines={2}>
                  {step.title || 'Untitled'}
                </Text>
                {tag(step)}
              </View>
            </View>
          </DraggableItem>
        );
      })}
      {canAdd ? (
        addParent === goal.id ? (
          addInput(goal.id, 'Add a step', [styles.dashedRow, styles.dashedInput])
        ) : (
          <Pressable
            onPress={() => startAdding(goal.id)}
            accessibilityRole="button"
            style={({ pressed }) => [styles.dashedRow, pressed && styles.pressed]}
          >
            <Text style={[styles.dashedText, accentText]}>Add a step</Text>
          </Pressable>
        )
      ) : null}
      {canBreak ? (
        <Pressable
          onPress={confirmBreak}
          accessibilityRole="button"
          style={({ pressed }) => [styles.dashedRow, pressed && styles.pressed]}
        >
          <Text style={styles.dashedText}>Break this goal into smaller steps</Text>
        </Pressable>
      ) : null}
      {steps.length === 0 && !canAdd && !canBreak ? (
        <Text style={styles.empty}>No steps.</Text>
      ) : null}
    </>
  );

  const nestedList = (
    <>
      <View style={styles.nestedTop}>
        <Text style={styles.countHeaderInline}>
          {caption.text}
        </Text>
        {canAdd ? (
          <Pressable
            onPress={() => startAdding(goal.id)}
            hitSlop={{ top: 12, bottom: 12, left: 8, right: 8 }}
            accessibilityRole="button"
            style={({ pressed }) => pressed && styles.pressed}
          >
            <Text style={[styles.addLink, accentText]}>+ Add a step</Text>
          </Pressable>
        ) : null}
      </View>
      {steps.map((step, index) => {
        const subSteps = subStepsOf(step.id);
        const open = subSteps.filter((subStep) => !isRepeating(subStep));
        const isClosed = collapsed.has(step.id);
        const canAddSub = canAdd && !isRepeating(step);
        return (
          <DraggableItem key={step.id} {...dragProps(index)}>
            <View onLayout={measure(index)} style={styles.rowWrap}>
              <View style={styles.stepCard}>
                <View style={styles.stepHeader}>
                  {subSteps.length > 0 ? (
                    <BlockRowPress
                      onPress={() =>
                        setCollapsed((current) => {
                          const next = new Set(current);
                          if (next.has(step.id)) {
                            next.delete(step.id);
                          } else {
                            next.add(step.id);
                          }
                          return next;
                        })
                      }
                      style={styles.circleHit}
                      accessibilityLabel={isClosed ? 'Show sub-steps' : 'Hide sub-steps'}
                    >
                      <Ionicons
                        name={isClosed ? 'chevron-forward' : 'chevron-down'}
                        size={18}
                        color={colors.muted}
                      />
                    </BlockRowPress>
                  ) : (
                    circle(step, 22)
                  )}
                  <BlockRowPress
                    onPress={() => onOpenStep(step.id)}
                    style={styles.titleHit}
                    accessibilityLabel={step.title || 'Untitled'}
                  >
                    <Text
                      style={[
                        styles.stepTitle,
                        subSteps.length === 0 && !isRepeating(step) && isDone(step)
                          ? styles.titleDone
                          : null,
                      ]}
                      numberOfLines={2}
                    >
                      {step.title || 'Untitled'}
                    </Text>
                  </BlockRowPress>
                  {tag(step)}
                  {subSteps.length > 0 ? (
                    <Text style={styles.stepCount}>
                      {open.filter(isDone).length} of {open.length}
                    </Text>
                  ) : null}
                </View>
                {!isClosed
                  ? subSteps.map((subStep) => {
                      const inside = descendantCount(subStep.id, childrenMap);
                      const done = !isRepeating(subStep) && isDone(subStep);
                      return (
                        <View key={subStep.id} style={styles.subRow}>
                          {circle(subStep, 22)}
                          <BlockRowPress
                            onPress={() => onOpenStep(subStep.id)}
                            style={styles.titleHit}
                            accessibilityLabel={subStep.title || 'Untitled'}
                          >
                            <Text
                              style={[styles.subTitle, done && styles.titleDone]}
                              numberOfLines={1}
                            >
                              {subStep.title || 'Untitled'}
                            </Text>
                            {inside > 0 ? (
                              <Text style={styles.moreInside}>{inside} more inside</Text>
                            ) : null}
                          </BlockRowPress>
                          {tag(subStep)}
                        </View>
                      );
                    })
                  : null}
                {!isClosed && subSteps.length > 0 && canAddSub ? (
                  addParent === step.id ? (
                    addInput(step.id, 'Add a sub-step', styles.subInput)
                  ) : (
                    <BlockRowPress
                      onPress={() => startAdding(step.id)}
                      style={styles.addSubRow}
                      accessibilityLabel="Add a sub-step"
                    >
                      <Text style={[styles.addLink, accentText]}>+ Add a sub-step</Text>
                    </BlockRowPress>
                  )
                ) : null}
              </View>
            </View>
          </DraggableItem>
        );
      })}
      {addParent === goal.id
        ? addInput(goal.id, 'Add a step', [styles.stepCard, styles.newStepInput])
        : null}
    </>
  );

  const sheetOpen = sheetKey != null;
  const closeSheet = () => {
    if (sheetKey) {
      notYet.add(sheetKey);
    }
    setSheetKey(null);
  };

  return (
    <View style={styles.flex}>
      <ScrollView
        style={styles.flex}
        contentContainerStyle={[styles.content, { paddingBottom: bottomInset }]}
        keyboardShouldPersistTaps="handled"
      >
        {nested ? nestedList : flatList}
      </ScrollView>
      {nested ? (
        <View style={[styles.fade, { bottom: fadeBottom }]} pointerEvents="none">
          <Svg width="100%" height={FADE_HEIGHT}>
            <Defs>
              <LinearGradient id="stepsFade" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={colors.bg} stopOpacity={0} />
                <Stop offset="1" stopColor={colors.bg} stopOpacity={1} />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height={FADE_HEIGHT} fill="url(#stepsFade)" />
          </Svg>
        </View>
      ) : null}

      {tipStepId ? (
        <View
          pointerEvents="box-none"
          style={[styles.tipWrap, { bottom: fadeBottom + space.sm }]}
          accessibilityLiveRegion="polite"
        >
          <View style={styles.tip}>
            <Text style={styles.tipText}>
              {"Added as Not started. Tap its status to start it when you're ready."}
            </Text>
            <Pressable
              onPress={() => {
                setStatusStepId(tipStepId);
                setTipStepId(null);
              }}
              accessibilityRole="button"
              style={({ pressed }) => [styles.tipAction, pressed && styles.pressed]}
            >
              <Text style={styles.tipActionText}>Start now</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {statusStep ? (
        <StepStatusSheet
          step={statusStep}
          visible
          notStartedAllowed={canSetNotStarted(statusStep, entries)}
          onPick={(next) => {
            setStatusStepId(null);
            applyStatus(statusStep, next);
          }}
          onClose={() => setStatusStepId(null)}
        />
      ) : null}

      <BottomSheet
        visible={sheetOpen}
        title="All steps checked"
        subtitle={`${goal.title || 'Untitled'}. Ready to mark it achieved?`}
        onClose={closeSheet}
      >
        <SheetPrimaryButton
          label="Mark as achieved"
          onPress={() => {
            setSheetKey(null);
            onAchieve();
          }}
        />
        <SheetQuietButton label="Not yet" onPress={closeSheet} />
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  content: {
    paddingHorizontal: space.lg,
  },
  countHeader: {
    fontSize: 13,
    fontWeight: fonts.semibold,
    color: colors.muted,
    marginBottom: space.sm,
  },
  countHeaderInline: {
    fontSize: 13,
    fontWeight: fonts.semibold,
    color: colors.muted,
  },
  rowWrap: {
    paddingBottom: ROW_GAP,
  },
  flatCard: {
    height: FLAT_ROW_HEIGHT,
    borderRadius: radius.card,
    backgroundColor: colors.card,
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: space.sm,
    paddingRight: space.lg,
  },
  // The circle is 22 or 24 as drawn; this box makes the tap area 44.
  circleHit: {
    width: tap,
    height: tap,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  circle: {
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleDone: {
    backgroundColor: colors.green,
  },
  circleOpen: {
    borderWidth: 2,
    borderColor: colors.outline,
  },
  flatTitle: {
    flex: 1,
    fontSize: 15,
    fontWeight: fonts.medium,
    color: colors.text,
    marginLeft: space.xs,
  },
  titleDone: {
    color: colors.muted,
  },
  dashedRow: {
    height: 52,
    borderRadius: radius.card,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.outline,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: ROW_GAP,
  },
  dashedInput: {
    paddingHorizontal: space.lg,
    fontSize: 14,
    fontWeight: fonts.semibold,
    color: colors.text,
    textAlign: 'center',
  },
  dashedText: {
    fontSize: 14,
    fontWeight: fonts.semibold,
    color: colors.muted,
  },
  empty: {
    fontSize: 14,
    color: colors.muted,
    textAlign: 'center',
    marginTop: space.xl,
  },
  nestedTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: space.sm,
  },
  weekTag: {
    borderRadius: 10,
    backgroundColor: colors.purpleTint,
    paddingVertical: 3,
    paddingHorizontal: space.sm,
    marginLeft: space.sm,
    marginRight: space.sm,
  },
  weekTagText: {
    fontSize: 11,
    fontWeight: fonts.semibold,
    color: colors.purpleText,
  },
  tagHit: {
    minHeight: tap,
    justifyContent: 'center',
  },
  statusTag: {
    borderRadius: 10,
    backgroundColor: colors.fill,
    paddingVertical: 3,
    paddingHorizontal: space.sm,
    marginLeft: space.sm,
    marginRight: space.sm,
  },
  statusTagAchieved: {
    backgroundColor: colors.onTargetTint,
  },
  statusTagText: {
    fontSize: 11,
    fontWeight: fonts.semibold,
    color: colors.muted,
  },
  statusTagTextAchieved: {
    color: colors.greenText,
  },
  addLink: {
    fontSize: 13,
    fontWeight: fonts.semibold,
    color: colors.blueText,
  },
  stepCard: {
    borderRadius: radius.card,
    backgroundColor: colors.card,
    paddingLeft: space.xs,
    paddingRight: space.lg,
    paddingBottom: space.xs,
  },
  stepHeader: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
  },
  titleHit: {
    flex: 1,
    alignSelf: 'stretch',
    justifyContent: 'center',
  },
  stepTitle: {
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  stepCount: {
    fontSize: 13,
    fontWeight: fonts.semibold,
    color: colors.muted,
    marginLeft: space.sm,
    fontVariant: ['tabular-nums'],
  },
  subRow: {
    // 38 as drawn; the 44 circle box sets the row's tap height.
    minHeight: 38,
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: space.lg,
  },
  subTitle: {
    fontSize: 14,
    fontWeight: fonts.medium,
    color: colors.text,
  },
  moreInside: {
    fontSize: 12,
    color: colors.muted,
  },
  addSubRow: {
    height: tap,
    justifyContent: 'center',
    marginLeft: space.lg + tap,
  },
  subInput: {
    height: tap,
    marginLeft: space.lg + tap,
    fontSize: 14,
    fontWeight: fonts.medium,
    color: colors.text,
  },
  newStepInput: {
    height: 52,
    paddingLeft: space.lg,
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.text,
    marginBottom: ROW_GAP,
  },
  tipWrap: {
    position: 'absolute',
    left: space.lg,
    right: space.lg,
  },
  tip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    backgroundColor: colors.card,
    borderRadius: radius.lg,
    paddingLeft: space.lg,
    paddingRight: space.xs,
    paddingVertical: space.xs,
    shadowColor: colors.text,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
    elevation: 4,
  },
  tipText: {
    flex: 1,
    fontSize: 14,
    color: colors.text,
  },
  tipAction: {
    minWidth: tap,
    minHeight: tap,
    paddingHorizontal: space.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tipActionText: {
    fontSize: 14,
    fontWeight: fonts.semibold,
    color: colors.blueText,
  },
  fade: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: FADE_HEIGHT,
  },
  pressed: {
    opacity: 0.7,
  },
});
