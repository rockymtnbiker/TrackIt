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
import { GoalNameInput } from '../../components/goal/GoalNameInput';
import { PlanFields } from '../../components/goal/PlanFields';
import { TargetDateField } from '../../components/goal/TargetDateField';
import { PrimaryButton, TextLinkButton } from '../../components/InviteParts';
import { KeyboardSafe } from '../../components/KeyboardSafe';
import {
  ALL_DAYS,
  clampCount,
  COUNT_MAX,
  formatAmount,
  isCountUnit,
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
import { DETAIL_LABELS } from '../../lib/goalDetailText';
import { WHY_HEADING, WHY_SUB_GROUP } from '../../lib/newGoal';
import type { CommunityStackParamList } from '../../navigation/CommunityStackNavigator';
import { useFloatingTabBarHeight } from '../../navigation/FloatingTabBar';
import { colors, radius, space, tap, text } from '../../theme';

type Props = NativeStackScreenProps<CommunityStackParamList, 'GroupGoalForm'>;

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

/**
 * Add a group goal (the Create goal boards 10 to 43b, with group wording) or edit one (slice 14d).
 * The same rows and order as a goal's Details. Editing changes the name, Why and the target, and
 * the target end of a One time or Adds up goal; the rest is shown locked. A new target starts next
 * week (next month for a monthly goal), or right away for Adds up, set by the server. Close this
 * goal archives it for the group. Admins only: the server refuses anyone else.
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
  const [draft, setDraft] = useState<AddDraft>(emptyDraft);
  const [template, setTemplate] = useState<GroupGoalTemplate | null>(null);
  const [loading, setLoading] = useState(editing || draftId != null);
  /** The draft loaded into the form; its fields stay hidden until then. */
  const [draftLoaded, setDraftLoaded] = useState(draftId == null);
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
          setDraft(draftFrom(found));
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
  // An untouched amount is saved as it was: a daily amount shows rounded (50 a week is 7.14 a day),
  // and sending that back would count as a new target.
  const amountChanged =
    shape != null && shape.kind !== 'once' && targetEditable(shape) && draft.amount !== shape.amount;
  const canSave = editing
    ? template != null &&
      draft.title.trim().length > 0 &&
      (!shape || !amountChanged || parseAmount(draft.amount) != null) &&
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
          title: draft.title.trim(),
          why: draft.why.trim() || null,
          unit: template.unit,
          targetAmount: amountChanged ? storedTarget(shape, draft.amount) : template.targetAmount,
          repeatPeriod: template.repeatPeriod,
          plannedDays: template.plannedDays,
          timesPerDay: template.timesPerDay,
          // A repeating goal's target end stays as published.
          targetEndDate: shape.kind === 'repeats' ? template.targetEndDate : draft.targetDate,
        };
        await updateGroupGoal(template.id, input);
      } else {
        const fields = repeatFieldsFor(draft);
        const input: GroupGoalInput = {
          title: draft.title.trim(),
          why: draft.why.trim() || null,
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
  const published = editing && shape != null;
  const editNote = !shape
    ? null
    : shape.kind === 'once'
      ? 'Name, why and target end changes show right away.'
      : shape.kind === 'addsUp'
        ? 'Changes show right away. A new target applies right away too.'
        : !targetEditable(shape)
          ? 'Name and why changes show right away.'
          : shape.cadence === 'monthly'
            ? 'Name and why changes show right away. A new target starts next month.'
            : 'Name and why changes show right away. A new target starts next week.';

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
        {loading ? (
          <ActivityIndicator color={colors.blue} style={styles.loading} />
        ) : (editing ? shape == null : !draftLoaded) ? null : (
          <>
            {/* The same rows, in the same order, as a goal's Details (ItemDetailsTab). */}
            <View style={styles.nameCard}>
              <Text style={styles.nameLabel}>Name</Text>
              <GoalNameInput
                value={draft.title}
                onChangeText={(value) => update({ title: value })}
                style={styles.nameInput}
                returnKeyType="next"
                accessibilityLabel="Name"
              />
            </View>

            <View>
              <Text style={styles.whyHeading}>{WHY_HEADING}</Text>
              <Text style={styles.whySub}>{WHY_SUB_GROUP}</Text>
              <TextInput
                value={draft.why}
                onChangeText={(why) => update({ why })}
                style={styles.whyInput}
                multiline
                accessibilityLabel={`${WHY_HEADING} ${WHY_SUB_GROUP}`}
              />
            </View>

            <TargetDateField
              labelLeft
              label={DETAIL_LABELS.targetEnd}
              value={draft.targetDate}
              onChange={(targetDate) => update({ targetDate })}
              locked={published && shape?.kind === 'repeats'}
            />

            <PlanFields
              goal={null}
              shape={draft}
              published={published}
              onChange={(changes, applied) => {
                update(changes);
                applied?.();
              }}
            />
            {editNote ? <Text style={styles.note}>{editNote}</Text> : null}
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
    gap: space.md,
  },
  loading: {
    marginTop: space.xxl,
  },
  nameCard: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: tap,
    backgroundColor: colors.card,
    borderRadius: radius.md,
  },
  nameLabel: {
    ...text.body,
    color: colors.muted,
    paddingLeft: space.md,
  },
  nameInput: {
    flex: 1,
    fontSize: 16,
    color: colors.text,
    minHeight: tap,
    paddingHorizontal: space.md,
  },
  whyHeading: {
    ...text.rowTitle,
    color: colors.text,
  },
  whySub: {
    ...text.rowSub,
    color: colors.muted,
    marginBottom: space.sm,
  },
  whyInput: {
    fontSize: 16,
    color: colors.text,
    backgroundColor: colors.card,
    borderRadius: radius.md,
    padding: space.md,
    minHeight: 72,
    textAlignVertical: 'top',
  },
  note: {
    ...text.rowSub,
    color: colors.muted,
  },
  actions: {
    marginTop: space.md,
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
