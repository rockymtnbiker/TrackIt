import { Ionicons } from '@expo/vector-icons';
import { useEffect } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AVA_REVIEW_COPY, AVA_SAVE_LABEL } from '../constants/maya/goalChat';
import { KINDS } from '../lib/goalShape';
import type { MayaGoalChat, MayaGoalFields } from '../lib/mayaGoalApi';
import {
  removeItem,
  renameFirstStep,
  renameItem,
  repeatText,
  type GoalReview,
  type ReviewItem,
} from '../lib/mayaGoalReview';
import { useAvaGoalReview } from '../lib/useAvaGoalReview';
import { colors, radius, space, tap, text } from '../theme';
import type { Goal } from '../types/goal';
import { RepeatFields } from './goal/RepeatFields';
import { TargetDateField } from './goal/TargetDateField';

/** The server keeps this much of each. */
const TEXT_MAX = 300;
const ITEM_MAX = 100;

type Props = {
  chat: MayaGoalChat;
  /** Back to chat, with the card's edits as the chat's saved fields. */
  onBack: (fields: MayaGoalFields) => void;
  /** fields: what was saved. */
  onSaved: (goal: Goal, fields: MayaGoalFields) => void;
};

/** Ava's goal, ready to check and save (slice 15a2-3), in the Create form's style. */
export function AvaGoalReviewView({ chat, onBack, onSaved }: Props) {
  const insets = useSafeAreaInsets();
  const { review, saving, failed, blocked, edit, save, currentFields } = useAvaGoalReview(
    chat.fields,
    onSaved,
  );
  const update = (changes: Partial<GoalReview>) =>
    edit((current) => ({ ...current, ...changes }));
  const canSave = !saving && blocked === null;
  const last = chat.messages[chat.messages.length - 1];

  // Android's back button is Back to chat, not a way to lose the whole sheet.
  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!saving) {
        onBack(currentFields());
      }
      return true;
    });
    return () => back.remove();
  }, [saving, onBack, currentFields]);

  return (
    <>
      <View style={styles.header}>
        <Pressable
          onPress={() => onBack(currentFields())}
          disabled={saving}
          accessibilityRole="button"
          hitSlop={space.sm}
          style={({ pressed }) => [styles.headerButton, pressed && styles.pressed]}
        >
          <Text style={styles.back}>{AVA_REVIEW_COPY.back}</Text>
        </Pressable>
        <Text style={styles.headerTitle} accessibilityRole="header">
          {AVA_REVIEW_COPY.title}
        </Text>
        <View style={styles.headerButton} />
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space.xl }]}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        {/* The card opens over the chat, so what she just said is here too. */}
        {last?.role === 'maya' ? <Text style={styles.message}>{last.text}</Text> : null}

        <Text style={styles.label}>{AVA_REVIEW_COPY.name}</Text>
        <TextInput
          value={review.title}
          onChangeText={(title) => update({ title })}
          placeholder={AVA_REVIEW_COPY.namePlaceholder}
          placeholderTextColor={colors.muted}
          accessibilityLabel="Goal name"
          maxLength={TEXT_MAX}
          multiline
          submitBehavior="blurAndSubmit"
          style={styles.input}
        />

        <Text style={styles.label}>{AVA_REVIEW_COPY.why}</Text>
        <TextInput
          value={review.why}
          onChangeText={(why) => update({ why })}
          placeholder={AVA_REVIEW_COPY.whyPlaceholder}
          placeholderTextColor={colors.muted}
          accessibilityLabel="Why"
          maxLength={TEXT_MAX}
          multiline
          style={[styles.input, styles.multiline]}
        />

        <Text style={styles.label}>
          Kind of goal: {KINDS.find((kind) => kind.value === review.kind)?.label}.{' '}
          {AVA_REVIEW_COPY.kindNote}
        </Text>
        <RepeatFields shape={review} onChange={update} showPlannedDays={false} />

        <TargetDateField
          value={review.targetDate}
          onChange={(targetDate) => update({ targetDate })}
        />

        {review.kind === 'once' ? (
          <>
            <Text style={styles.label}>{AVA_REVIEW_COPY.firstStep}</Text>
            <TextInput
              value={review.firstStep}
              onChangeText={(value) => edit((current) => renameFirstStep(current, value))}
              placeholder={AVA_REVIEW_COPY.firstStepPlaceholder}
              placeholderTextColor={colors.muted}
              accessibilityLabel="First step"
              maxLength={TEXT_MAX}
              multiline
              submitBehavior="blurAndSubmit"
              style={styles.input}
            />
          </>
        ) : null}

        {review.milestones.length > 0 ? (
          <>
            <Text style={styles.label}>{AVA_REVIEW_COPY.milestones}</Text>
            {review.milestones.map((milestone) => {
              const repeat = repeatText(milestone.repeat);
              return (
                <View key={milestone.id} style={styles.milestone}>
                  <ItemRow item={milestone} kind="milestone" edit={edit} />
                  {repeat ? <Text style={styles.repeat}>{repeat}</Text> : null}
                  {milestone.steps.map((step) => (
                    <ItemRow key={step.id} item={step} kind="step" edit={edit} />
                  ))}
                </View>
              );
            })}
            <Text style={styles.hint}>{AVA_REVIEW_COPY.milestonesNote}</Text>
          </>
        ) : null}

        <View style={styles.actions}>
          {blocked || failed ? (
            <Text style={styles.error} accessibilityLiveRegion="polite">
              {blocked ?? AVA_REVIEW_COPY.failed}
            </Text>
          ) : null}
          <Pressable
            onPress={() => void save()}
            disabled={!canSave}
            accessibilityRole="button"
            accessibilityState={{ disabled: !canSave, busy: saving }}
            accessibilityHint={blocked ?? undefined}
            style={({ pressed }) => [
              styles.saveButton,
              !canSave && styles.saveButtonDisabled,
              pressed && canSave && styles.pressed,
            ]}
          >
            {saving ? (
              <ActivityIndicator color={colors.card} />
            ) : (
              <Text style={styles.saveText}>
                {failed ? AVA_REVIEW_COPY.retry : AVA_SAVE_LABEL}
              </Text>
            )}
          </Pressable>
        </View>
      </ScrollView>
    </>
  );
}

function ItemRow({
  item,
  kind,
  edit,
}: {
  item: ReviewItem;
  kind: 'milestone' | 'step';
  edit: (change: (review: GoalReview) => GoalReview) => void;
}) {
  return (
    <View style={[styles.itemRow, kind === 'step' && styles.stepRow]}>
      <TextInput
        value={item.text}
        onChangeText={(value) => edit((current) => renameItem(current, item.id, value))}
        placeholder={`Name this ${kind}`}
        placeholderTextColor={colors.muted}
        accessibilityLabel={kind === 'step' ? 'Step' : 'Milestone'}
        maxLength={ITEM_MAX}
        multiline
        submitBehavior="blurAndSubmit"
        style={[styles.itemInput, kind === 'milestone' && styles.milestoneInput]}
      />
      <Pressable
        onPress={() => edit((current) => removeItem(current, item.id))}
        accessibilityRole="button"
        accessibilityLabel={`Remove ${kind} ${item.text.trim() || item.original}`}
        style={({ pressed }) => [styles.remove, pressed && styles.pressed]}
      >
        <Ionicons name="close-circle" size={20} color={colors.muted} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    minHeight: tap + space.md,
  },
  headerButton: {
    width: 100,
    minHeight: tap,
    justifyContent: 'center',
  },
  back: {
    ...text.body,
    fontSize: 16,
    color: colors.blueText,
  },
  headerTitle: {
    ...text.screenTitle,
    fontSize: 24,
    lineHeight: 30,
    color: colors.text,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
  },
  message: {
    ...text.body,
    color: colors.text,
    backgroundColor: colors.purpleTint,
    borderRadius: radius.md,
    padding: space.md,
    overflow: 'hidden',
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
    lineHeight: 21,
    color: colors.text,
    backgroundColor: colors.card,
    borderRadius: radius.md,
    paddingHorizontal: space.md,
    paddingTop: space.md,
    paddingBottom: space.md,
    minHeight: tap,
  },
  multiline: {
    minHeight: 72,
    textAlignVertical: 'top',
  },
  milestone: {
    backgroundColor: colors.card,
    borderRadius: radius.md,
    marginBottom: space.sm,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: tap,
    paddingLeft: space.md,
  },
  stepRow: {
    marginLeft: space.md,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  itemInput: {
    ...text.body,
    flex: 1,
    color: colors.text,
    minHeight: tap,
    paddingTop: space.md,
    paddingBottom: space.md,
  },
  milestoneInput: {
    ...text.rowTitle,
  },
  remove: {
    width: tap,
    height: tap,
    alignItems: 'center',
    justifyContent: 'center',
  },
  repeat: {
    ...text.rowSub,
    color: colors.muted,
    paddingHorizontal: space.md,
    paddingBottom: space.md,
  },
  hint: {
    ...text.rowSub,
    color: colors.muted,
  },
  actions: {
    marginTop: space.xl,
  },
  error: {
    ...text.rowSub,
    color: colors.amberText,
    marginBottom: space.sm,
  },
  saveButton: {
    minHeight: 52,
    borderRadius: radius.pill,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveButtonDisabled: {
    backgroundColor: colors.blueBorder,
  },
  saveText: {
    ...text.button,
    color: colors.card,
  },
  pressed: {
    opacity: 0.7,
  },
});
