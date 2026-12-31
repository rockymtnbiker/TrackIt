import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BottomSheet, SheetPrimaryButton, SheetQuietButton } from '../../components/BottomSheet';
import { DatePickerModal } from '../../components/DatePickerModal';
import { GoalNameInput } from '../../components/goal/GoalNameInput';
import { RepeatFields } from '../../components/goal/RepeatFields';
import { PrimaryButton, TextLinkButton } from '../../components/InviteParts';
import { KeyboardSafe } from '../../components/KeyboardSafe';
import { useSettings } from '../../context/SettingsContext';
import { formatPlannedDays } from '../../lib/goalDetailText';
import {
  ALL_DAYS,
  CADENCES,
  clampCount,
  COUNT_MAX,
  formatAmount,
  formatTargetDate,
  isCountUnit,
  KINDS,
  parseAmount,
  repeatFieldsFor,
  type GoalShape,
} from '../../lib/goalShape';
import {
  archiveGroupGoal,
  canUnpublishGroupGoal,
  createGroupGoal,
  deleteGroupGoalDraft,
  groupErrorMessage,
  listGroupGoals,
  listMyGroupGoalDrafts,
  publishGroupGoalDraft,
  saveGroupGoalDraft,
  unpublishGroupGoal,
  updateGroupGoal,
  type GroupGoalInput,
  type GroupGoalTemplate,
} from '../../lib/groupsApi';
import { parseLocalDate, toLocalDateString, todayLocal } from '../../lib/localDate';
import { WHY_LABEL } from '../../lib/newGoal';
import type { CommunityStackParamList } from '../../navigation/CommunityStackNavigator';
import { useFloatingTabBarHeight } from '../../navigation/FloatingTabBar';
import { colors, radius, space, tap, text } from '../../theme';

type Props = NativeStackScreenProps<CommunityStackParamList, 'GroupGoalForm'>;

/** Repeats, One time (slice 14f) and Adds up, as on the Create goal sheet. */
const GROUP_KINDS = KINDS;

type AddDraft = GoalShape & { title: string; why: string; targetDate: string | null };

function emptyDraft(): AddDraft {
  return {
    title: '',
    why: '',
    kind: 'repeats',
    cadence: 'weekly',
    amount: '1',
    unit: 'times',
    plannedDays: [],
    targetDate: null,
  };
}

/** The Create sheet's shape for a saved group goal (lib/goalShape shapeFromGoal, for a template). */
function shapeOf(goal: GroupGoalTemplate): GoalShape {
  const unit = goal.unit ?? 'times';
  const target = goal.targetAmount;
  if (goal.plannedDays == null) {
    return {
      kind: goal.unit != null ? 'addsUp' : 'once',
      cadence: 'weekly',
      amount: target != null ? formatAmount(target) : '',
      unit,
      plannedDays: [],
    };
  }
  const counts = goal.unit == null;
  if (goal.repeatPeriod === 'month') {
    return {
      kind: 'repeats',
      cadence: 'monthly',
      amount: target != null ? formatAmount(target) : counts ? '1' : '',
      unit,
      plannedDays: [],
    };
  }
  const daily =
    goal.plannedDays.length === 7 &&
    ALL_DAYS.every((day) => goal.plannedDays?.includes(day)) &&
    (goal.unit != null || target == null || target === 7);
  if (daily) {
    return {
      kind: 'repeats',
      cadence: 'daily',
      amount: counts ? String(goal.timesPerDay) : target != null ? formatAmount(target / 7) : '',
      unit,
      plannedDays: [...ALL_DAYS],
    };
  }
  return {
    kind: 'repeats',
    cadence: 'weekly',
    amount: target != null ? formatAmount(target) : counts ? String(Math.max(1, goal.plannedDays.length)) : '',
    unit,
    plannedDays: [...goal.plannedDays],
  };
}

/** A saved draft back in the form, every field open. A one-time goal gets the usual starting amount. */
function draftFrom(goal: GroupGoalTemplate): AddDraft {
  const shape = shapeOf(goal);
  return {
    ...shape,
    amount: shape.kind === 'once' ? '1' : shape.amount,
    title: goal.title,
    why: goal.why ?? '',
    targetDate: goal.targetEndDate,
  };
}

/** A daily count's target is its times a day, which is locked, so it has no target to change. */
function targetEditable(shape: GoalShape): boolean {
  return !(shape.kind === 'repeats' && shape.cadence === 'daily' && isCountUnit(shape.unit));
}

function targetLabel(shape: GoalShape): string {
  if (shape.kind === 'addsUp') {
    return 'How much in total?';
  }
  const period = CADENCES.find((cadence) => cadence.value === shape.cadence)?.period ?? 'week';
  return `How much each ${period}?`;
}

/** The stored target for an edited amount: a daily amount is saved as the weekly total. */
function storedTarget(shape: GoalShape, amount: string): number | null {
  const entered = parseAmount(amount);
  if (entered == null) {
    return null;
  }
  if (shape.kind === 'repeats' && isCountUnit(shape.unit)) {
    return clampCount(entered, COUNT_MAX[shape.cadence]);
  }
  if (shape.kind === 'repeats' && shape.cadence === 'daily') {
    return entered * 7;
  }
  return entered;
}

function unitText(shape: GoalShape): string {
  return shape.unit.trim() || 'times';
}

/**
 * Add a group goal (the Create goal boards 10 to 43b, with group wording) or edit one (slice 14d).
 * Editing changes only the name and the target; the rest is shown read-only. A new target starts
 * next week (next month for a monthly goal), set by the server. Close this goal archives it for
 * the group. Admins only: the server refuses anyone else.
 *
 * A new goal is saved as a draft or published. A draft (draftId) is seen only by the admin who
 * made it and opens with every field editable. Back to draft shows on a published goal only to its
 * creator, until any member logs progress; the server decides both.
 */
export default function GroupGoalFormScreen({ navigation, route }: Props) {
  const { groupId, groupName, groupGoalId, draftId, after } = route.params;
  const editing = groupGoalId != null;
  const insets = useSafeAreaInsets();
  const tabBarHeight = useFloatingTabBarHeight();
  const { settings } = useSettings();
  const [draft, setDraft] = useState<AddDraft>(emptyDraft);
  const [template, setTemplate] = useState<GroupGoalTemplate | null>(null);
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  /** Edit, one time only: the target date being set. */
  const [editDate, setEditDate] = useState<string | null>(null);
  const [loading, setLoading] = useState(editing || draftId != null);
  /** The draft loaded into the form; its fields stay hidden until then. */
  const [draftLoaded, setDraftLoaded] = useState(draftId == null);
  const [pickingDate, setPickingDate] = useState(false);
  const [saving, setSaving] = useState<'draft' | 'publish' | 'edit' | null>(null);
  const [closeOpen, setCloseOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [canUnpublish, setCanUnpublish] = useState(false);
  const [unpublishOpen, setUnpublishOpen] = useState(false);
  const [unpublishing, setUnpublishing] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!groupGoalId) {
      return;
    }
    let live = true;
    void listGroupGoals(groupId)
      .then((goals) => {
        if (!live) {
          return;
        }
        const found = goals.find((goal) => goal.id === groupGoalId) ?? null;
        setTemplate(found);
        if (found) {
          setName(found.title);
          setAmount(shapeOf(found).amount);
          setEditDate(found.targetEndDate);
        } else {
          setError('This group goal is no longer here.');
        }
      })
      .catch((cause) => {
        if (live) {
          setError(groupErrorMessage(cause, 'Could not load this group goal.'));
        }
      })
      .finally(() => {
        if (live) {
          setLoading(false);
        }
      });
    return () => {
      live = false;
    };
  }, [groupId, groupGoalId]);

  useEffect(() => {
    if (!groupGoalId) {
      return;
    }
    let live = true;
    void canUnpublishGroupGoal(groupGoalId).then((can) => {
      if (live) {
        setCanUnpublish(can);
      }
    });
    return () => {
      live = false;
    };
  }, [groupGoalId]);

  useEffect(() => {
    if (!draftId) {
      return;
    }
    let live = true;
    void listMyGroupGoalDrafts(groupId)
      .then((drafts) => {
        if (!live) {
          return;
        }
        const found = drafts.find((entry) => entry.id === draftId);
        if (found) {
          setDraft(draftFrom(found));
          setDraftLoaded(true);
        } else {
          setError('This draft is no longer here.');
        }
      })
      .catch((cause) => {
        if (live) {
          setError(groupErrorMessage(cause, 'Could not load this draft.'));
        }
      })
      .finally(() => {
        if (live) {
          setLoading(false);
        }
      });
    return () => {
      live = false;
    };
  }, [groupId, draftId]);

  const done = () => {
    if (after === 'home') {
      navigation.replace('Group', { groupId });
    } else {
      navigation.goBack();
    }
  };

  const update = (changes: Partial<AddDraft>) => setDraft((current) => ({ ...current, ...changes }));

  const shape = template ? shapeOf(template) : null;
  const canSave = editing
    ? template != null &&
      name.trim().length > 0 &&
      (!shape || shape.kind === 'once' || !targetEditable(shape) || parseAmount(amount) != null) &&
      !saving
    : draftLoaded && draft.title.trim().length > 0 && !saving;

  const save = async (mode: 'draft' | 'publish' | 'edit') => {
    if (!canSave) {
      return;
    }
    setSaving(mode);
    setError(null);
    try {
      if (editing && template && shape) {
        const input: GroupGoalInput = {
          title: name.trim(),
          why: template.why,
          unit: template.unit,
          targetAmount:
            shape.kind !== 'once' && targetEditable(shape)
              ? storedTarget(shape, amount)
              : template.targetAmount,
          repeatPeriod: template.repeatPeriod,
          plannedDays: template.plannedDays,
          timesPerDay: template.timesPerDay,
          // Only a one-time goal's date can change (slice 14f).
          targetEndDate: shape.kind === 'once' ? editDate : template.targetEndDate,
        };
        await updateGroupGoal(template.id, input);
      } else {
        const fields = repeatFieldsFor(draft);
        const why = draft.why.trim();
        const input: GroupGoalInput = {
          title: draft.title.trim(),
          // One time has no why (slice 14f).
          why: draft.kind !== 'once' && why ? why : null,
          unit: fields.unit,
          targetAmount: fields.targetAmount,
          repeatPeriod: fields.repeatPeriod,
          plannedDays: fields.plannedDays,
          timesPerDay: fields.timesPerDay,
          targetEndDate: draft.targetDate,
        };
        if (mode === 'draft') {
          await saveGroupGoalDraft(groupId, draftId ?? null, input);
        } else if (draftId) {
          await saveGroupGoalDraft(groupId, draftId, input);
          await publishGroupGoalDraft(draftId);
        } else {
          await createGroupGoal(groupId, input);
        }
      }
      done();
    } catch (cause) {
      setSaving(null);
      setError(groupErrorMessage(cause, "Couldn't save the group goal. Try again."));
    }
  };

  const closeGoal = async () => {
    if (!template || closing) {
      return;
    }
    setClosing(true);
    try {
      await archiveGroupGoal(template.id);
      setCloseOpen(false);
      navigation.popTo('Group', { groupId });
    } catch (cause) {
      setClosing(false);
      setCloseOpen(false);
      setError(groupErrorMessage(cause, "Couldn't close the goal. Try again."));
    }
  };

  const backToDraft = async () => {
    if (!template || unpublishing) {
      return;
    }
    setUnpublishing(true);
    try {
      await unpublishGroupGoal(template.id);
      setUnpublishOpen(false);
      navigation.popTo('Group', { groupId });
    } catch (cause) {
      setUnpublishing(false);
      setUnpublishOpen(false);
      setError(groupErrorMessage(cause, "Couldn't move the goal back to draft. Try again."));
      // Someone may have logged progress since this screen opened.
      setCanUnpublish(await canUnpublishGroupGoal(template.id));
    }
  };

  const deleteDraft = async () => {
    if (!draftId || deleting) {
      return;
    }
    setDeleting(true);
    try {
      await deleteGroupGoalDraft(draftId);
      setDeleteOpen(false);
      done();
    } catch (cause) {
      setDeleting(false);
      setDeleteOpen(false);
      setError(groupErrorMessage(cause, "Couldn't delete the draft. Try again."));
    }
  };

  const title = editing ? 'Edit group goal' : draftId ? 'Edit draft' : 'Add a group goal';
  const monthly = shape?.kind === 'repeats' && shape.cadence === 'monthly';
  const once = editing ? shape?.kind === 'once' : draft.kind === 'once';
  const pickedDate = editing ? editDate : draft.targetDate;
  const setPickedDate = (value: string | null) => {
    if (editing) {
      setEditDate(value);
    } else {
      update({ targetDate: value });
    }
  };

  const dateRow = (
    <View style={styles.dateRow}>
      <Pressable
        onPress={() => setPickingDate(true)}
        accessibilityRole="button"
        accessibilityLabel={
          pickedDate
            ? `Target date (optional), ${formatTargetDate(pickedDate)}`
            : 'Target date (optional)'
        }
        style={({ pressed }) => [styles.dateButton, pressed && styles.pressed]}
      >
        <Ionicons name="calendar-outline" size={18} color={colors.muted} />
        <Text style={styles.dateLabel}>Target date (optional)</Text>
        {pickedDate ? <Text style={styles.dateValue}>{formatTargetDate(pickedDate)}</Text> : null}
      </Pressable>
      {pickedDate ? (
        <Pressable
          onPress={() => setPickedDate(null)}
          accessibilityRole="button"
          accessibilityLabel="Clear target date"
          style={({ pressed }) => [styles.clearButton, pressed && styles.pressed]}
        >
          <Ionicons name="close-circle" size={20} color={colors.muted} />
        </Pressable>
      ) : null}
    </View>
  );

  return (
    <KeyboardSafe style={styles.screen} keyboardVerticalOffset={0}>
      <View style={[styles.header, { paddingTop: insets.top + space.sm }]}>
        <Pressable
          onPress={done}
          accessibilityRole="button"
          hitSlop={space.sm}
          style={({ pressed }) => [styles.headerButton, pressed && styles.pressed]}
        >
          <Text style={styles.cancel}>Cancel</Text>
        </Pressable>
        <Text style={styles.headerTitle} accessibilityRole="header" numberOfLines={1}>
          {title}
        </Text>
        <View style={styles.headerButton} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: tabBarHeight + space.xl }]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        {editing ? (
          loading ? (
            <ActivityIndicator color={colors.blue} style={styles.loading} />
          ) : template && shape ? (
            <>
              <Text style={styles.label}>What do you want to do?</Text>
              <TextInput
                value={name}
                onChangeText={setName}
                placeholderTextColor={colors.muted}
                style={styles.input}
                accessibilityLabel="Goal name"
              />

              {once ? (
                <>
                  {dateRow}
                  <View style={styles.locked}>
                    <LockedRow label="Kind of goal" value="One time" last />
                  </View>
                  <Text style={styles.note}>Name and target date changes show right away.</Text>
                </>
              ) : null}

              {once ? null : targetEditable(shape) ? (
                <>
                  <Text style={styles.label}>{targetLabel(shape)}</Text>
                  <View style={styles.amountRow}>
                    <TextInput
                      value={amount}
                      onChangeText={(value) => setAmount(value.replace(/[^0-9.]/g, ''))}
                      keyboardType={isCountUnit(shape.unit) ? 'number-pad' : 'decimal-pad'}
                      style={[styles.input, styles.amountInput]}
                      accessibilityLabel="Target"
                      selectTextOnFocus
                    />
                    <Text style={styles.amountUnit}>{unitText(shape)}</Text>
                  </View>
                </>
              ) : null}

              {once ? null : (
              <>
              <View style={styles.locked}>
                <LockedRow
                  label="Kind of goal"
                  value={GROUP_KINDS.find((kind) => kind.value === shape.kind)?.label ?? 'One time'}
                />
                {shape.kind === 'repeats' ? (
                  <LockedRow
                    label="How often"
                    value={CADENCES.find((cadence) => cadence.value === shape.cadence)?.label ?? ''}
                  />
                ) : null}
                {targetEditable(shape) ? (
                  <LockedRow label="Unit" value={unitText(shape)} />
                ) : (
                  <LockedRow label="Times a day" value={shape.amount} />
                )}
                {shape.kind === 'repeats' && shape.cadence === 'weekly' ? (
                  <LockedRow
                    label="Planned days"
                    value={
                      shape.plannedDays.length > 0
                        ? formatPlannedDays(shape.plannedDays, settings.weekStart)
                        : 'Any day'
                    }
                  />
                ) : null}
                <LockedRow label="Why it matters" value={template.why ?? '—'} />
                <LockedRow
                  label="Target date"
                  value={template.targetEndDate ? formatTargetDate(template.targetEndDate) : '—'}
                  last
                />
              </View>
              <Text style={styles.note}>
                {monthly
                  ? 'Name changes show right away. A new target starts next month.'
                  : 'Name changes show right away. A new target starts next week.'}
              </Text>
              </>
              )}
            </>
          ) : null
        ) : loading ? (
          <ActivityIndicator color={colors.blue} style={styles.loading} />
        ) : !draftLoaded ? null : (
          <>
            <Text style={styles.label}>What do you want to do?</Text>
            <GoalNameInput
              value={draft.title}
              onChangeText={(value) => update({ title: value })}
              style={styles.input}
              returnKeyType="next"
              accessibilityLabel="Goal name"
            />

            {once ? null : (
              <>
                <Text style={styles.label}>{WHY_LABEL}</Text>
                <TextInput
                  value={draft.why}
                  onChangeText={(why) => update({ why })}
                  style={[styles.input, styles.multiline]}
                  multiline
                  accessibilityLabel={WHY_LABEL}
                />
              </>
            )}

            <Text style={styles.label}>What kind of goal?</Text>
            <View style={styles.segments} accessibilityRole="radiogroup">
              {GROUP_KINDS.map((kind) => {
                const selected = draft.kind === kind.value;
                return (
                  <Pressable
                    key={kind.value}
                    onPress={() => update({ kind: kind.value })}
                    accessibilityRole="radio"
                    accessibilityState={{ selected }}
                    style={[styles.segment, selected && styles.segmentSelected]}
                  >
                    <Text style={[styles.segmentText, selected && styles.segmentTextSelected]}>
                      {kind.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {once ? null : <RepeatFields shape={draft} onChange={update} />}

            {dateRow}
          </>
        )}

        <View style={styles.actions}>
          {error ? (
            <Text style={styles.error} accessibilityLiveRegion="polite">
              {error}
            </Text>
          ) : null}
          {editing ? (
            template ? (
              <>
                <PrimaryButton
                  label="Save"
                  onPress={() => void save('edit')}
                  disabled={!canSave && !saving}
                  busy={saving != null}
                />
                {canUnpublish ? (
                  <TextLinkButton label="Back to draft" onPress={() => setUnpublishOpen(true)} />
                ) : null}
                <TextLinkButton label="Close this goal" muted onPress={() => setCloseOpen(true)} />
              </>
            ) : null
          ) : draftLoaded ? (
            <>
              <Text style={styles.draftNote}>
                {`Only you can see a draft. Publish shares it with everyone in ${groupName}.`}
              </Text>
              <PrimaryButton
                label="Publish"
                onPress={() => void save('publish')}
                disabled={!canSave && saving !== 'publish'}
                busy={saving === 'publish'}
              />
              <TextLinkButton
                label={saving === 'draft' ? 'Saving…' : 'Save draft'}
                onPress={() => void save('draft')}
                disabled={!canSave}
              />
              {draftId ? (
                <TextLinkButton
                  label="Delete draft"
                  muted
                  onPress={() => setDeleteOpen(true)}
                  disabled={saving != null}
                />
              ) : null}
            </>
          ) : null}
        </View>
      </ScrollView>

      {pickingDate ? (
        <DatePickerModal
          title="Target date"
          value={pickedDate ? parseLocalDate(pickedDate) : null}
          minimumDate={parseLocalDate(todayLocal())}
          rollForward
          onConfirm={(date) => {
            setPickedDate(toLocalDateString(date));
            setPickingDate(false);
          }}
          onCancel={() => setPickingDate(false)}
        />
      ) : null}

      <BottomSheet
        visible={closeOpen}
        title={`Close ${template?.title ?? 'this goal'} for the group?`}
        subtitle={`It moves to Past goals for everyone in ${groupName}. The group's past totals stay. Anyone who connected their own goal keeps it.`}
        onClose={() => (closing ? undefined : setCloseOpen(false))}
      >
        <SheetPrimaryButton label="Close goal" onPress={() => void closeGoal()} disabled={closing} />
        <SheetQuietButton label="Cancel" onPress={() => (closing ? undefined : setCloseOpen(false))} />
      </BottomSheet>

      <BottomSheet
        visible={unpublishOpen}
        title="Move this goal back to draft?"
        subtitle={`Only you will see it. It leaves everyone's goals in ${groupName}. Anyone who connected their own goal keeps it, with its own name.`}
        onClose={() => (unpublishing ? undefined : setUnpublishOpen(false))}
      >
        <SheetPrimaryButton
          label="Back to draft"
          onPress={() => void backToDraft()}
          disabled={unpublishing}
        />
        <SheetQuietButton
          label="Cancel"
          onPress={() => (unpublishing ? undefined : setUnpublishOpen(false))}
        />
      </BottomSheet>

      <BottomSheet
        visible={deleteOpen}
        title="Delete this draft?"
        subtitle="It can't be brought back."
        onClose={() => (deleting ? undefined : setDeleteOpen(false))}
      >
        <SheetPrimaryButton label="Delete draft" onPress={() => void deleteDraft()} disabled={deleting} />
        <SheetQuietButton label="Cancel" onPress={() => (deleting ? undefined : setDeleteOpen(false))} />
      </BottomSheet>
    </KeyboardSafe>
  );
}

function LockedRow({ label, value, last = false }: { label: string; value: string; last?: boolean }) {
  return (
    <View
      style={[styles.lockedRow, !last && styles.lockedDivider]}
      accessible
      accessibilityLabel={`${label}, ${value}, can't be changed`}
    >
      <Text style={styles.lockedLabel}>{label}</Text>
      <Text style={styles.lockedValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    minHeight: tap + space.md,
  },
  headerButton: {
    minWidth: 64,
    minHeight: tap,
    justifyContent: 'center',
  },
  cancel: {
    ...text.body,
    fontSize: 16,
    color: colors.blueText,
  },
  headerTitle: {
    ...text.screenTitle,
    fontSize: 22,
    lineHeight: 28,
    color: colors.text,
    flexShrink: 1,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
  },
  loading: {
    marginTop: space.xxl,
  },
  label: {
    ...text.label,
    color: colors.muted,
    marginTop: space.lg,
    marginBottom: space.sm,
  },
  input: {
    ...text.body,
    fontSize: 16,
    color: colors.text,
    backgroundColor: colors.card,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingVertical: space.md,
    minHeight: tap,
  },
  multiline: {
    minHeight: 72,
    textAlignVertical: 'top',
  },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  amountInput: {
    width: 120,
  },
  amountUnit: {
    ...text.body,
    color: colors.text,
  },
  locked: {
    marginTop: space.xl,
    backgroundColor: colors.card,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
  },
  lockedRow: {
    minHeight: tap,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.md,
    paddingVertical: space.sm,
  },
  lockedDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  lockedLabel: {
    ...text.body,
    color: colors.muted,
  },
  lockedValue: {
    ...text.body,
    color: colors.muted,
    flexShrink: 1,
    textAlign: 'right',
  },
  note: {
    ...text.rowSub,
    color: colors.muted,
    marginTop: space.sm,
  },
  segments: {
    flexDirection: 'row',
    backgroundColor: colors.fill,
    borderRadius: radius.md,
    padding: 2,
  },
  segment: {
    flex: 1,
    minHeight: tap,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radius.md - 2,
  },
  segmentSelected: {
    backgroundColor: colors.card,
  },
  segmentText: {
    ...text.pill,
    color: colors.muted,
  },
  segmentTextSelected: {
    color: colors.text,
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: space.xl,
    backgroundColor: colors.card,
    borderRadius: radius.md,
  },
  dateButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: tap,
    paddingHorizontal: space.md,
  },
  dateLabel: {
    ...text.body,
    color: colors.text,
    flex: 1,
  },
  dateValue: {
    ...text.body,
    color: colors.blueText,
  },
  clearButton: {
    width: tap,
    height: tap,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: {
    marginTop: space.xl,
  },
  error: {
    ...text.rowSub,
    color: colors.amberText,
    marginBottom: space.sm,
  },
  draftNote: {
    ...text.rowSub,
    color: colors.muted,
    marginBottom: space.md,
  },
  pressed: {
    opacity: 0.7,
  },
});
