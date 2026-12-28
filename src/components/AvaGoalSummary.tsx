import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { AVA_SAVE_CHANGES_LABEL, AVA_SAVE_LABEL, AVA_SUMMARY_COPY } from '../constants/maya/goalChat';
import { formatTargetDate } from '../lib/goalShape';
import type { MayaGoalFields } from '../lib/mayaGoalApi';
import {
  dateStep,
  goalAmountText,
  removeStep,
  renameStep,
  stepRepeatText,
  type GoalReview,
} from '../lib/mayaGoalReview';
import type { AvaChatState } from '../lib/useAvaGoalChat';
import { colors, radius, space, tap, text } from '../theme';
import { TargetDateField } from './goal/TargetDateField';

/** The server keeps this much of each. */
const TEXT_MAX = 300;
const STEP_MAX = 100;

type Line = ComponentRef<typeof View>;

type Props = {
  review: GoalReview;
  /** For the amount, which only Ava changes. */
  fields: MayaGoalFields;
  saving: AvaChatState['saving'];
  /** She is answering: her reply brings the goal, so nothing changes under it. */
  waiting: boolean;
  /** After Done: only to read. */
  finished: boolean;
  onEdit: (change: (review: GoalReview) => GoalReview) => void;
  /** A line he starts or stops editing, to keep it above the keyboard. */
  onEditLine: (line: Line | null, editing: boolean) => void;
};

/** The goal in the chat (slice 15a2-5), in the Create form's fields: tap a line to change it. */
export function AvaGoalSummary({
  review,
  fields,
  saving,
  waiting,
  finished,
  onEdit,
  onEditLine,
}: Props) {
  const locked = waiting || saving === 'saving' || finished;
  const amount = goalAmountText(fields);
  const line = { locked, finished, onEditLine };

  return (
    <View style={styles.summary}>
      {finished ? <Text style={[styles.saved, styles.savedText]}>{AVA_SUMMARY_COPY.saved}</Text> : null}

      <Text style={styles.label}>{AVA_SUMMARY_COPY.goal}</Text>
      <EditableLine
        {...line}
        value={review.title}
        placeholder={AVA_SUMMARY_COPY.goalMissing}
        maxLength={TEXT_MAX}
        onChange={(title) => onEdit((current) => ({ ...current, title }))}
        style={styles.field}
      />

      {review.why ? (
        <>
          <Text style={styles.label}>{AVA_SUMMARY_COPY.why}</Text>
          <EditableLine
            {...line}
            value={review.why}
            maxLength={TEXT_MAX}
            onChange={(why) => onEdit((current) => ({ ...current, why }))}
            style={styles.field}
          />
        </>
      ) : null}

      {amount ? (
        <>
          <Text style={styles.label}>{AVA_SUMMARY_COPY.amount}</Text>
          <Text style={[styles.field, styles.plain]}>{amount}</Text>
        </>
      ) : null}

      {review.targetDate ? (
        locked ? (
          <>
            <Text style={styles.label}>{AVA_SUMMARY_COPY.targetDate}</Text>
            <Text style={[styles.field, styles.plain]}>{formatTargetDate(review.targetDate)}</Text>
          </>
        ) : (
          <TargetDateField
            value={review.targetDate}
            onChange={(targetDate) => onEdit((current) => ({ ...current, targetDate }))}
          />
        )
      ) : null}

      {review.steps.length > 0 ? (
        <>
          <Text style={styles.label}>{AVA_SUMMARY_COPY.steps}</Text>
          {review.steps.map((step) => (
            <View key={step.id} style={[styles.field, styles.step]}>
              <EditableLine
                {...line}
                value={step.text}
                suffix={stepRepeatText(step.repeat)}
                maxLength={STEP_MAX}
                onChange={(value) => onEdit((current) => renameStep(current, step.id, value))}
                onRemove={() => onEdit((current) => removeStep(current, step.id))}
              />
              {step.targetDate ? (
                locked ? (
                  <Text style={[styles.plain, styles.stepDate]}>
                    {`${AVA_SUMMARY_COPY.targetDate}: ${formatTargetDate(step.targetDate)}`}
                  </Text>
                ) : (
                  <TargetDateField
                    label={AVA_SUMMARY_COPY.targetDate}
                    value={step.targetDate}
                    onChange={(date) => onEdit((current) => dateStep(current, step.id, date))}
                    style={styles.stepDate}
                  />
                )
              ) : null}
              {step.steps.map((sub) => (
                <EditableLine
                  key={sub.id}
                  {...line}
                  value={sub.text}
                  maxLength={STEP_MAX}
                  onChange={(value) => onEdit((current) => renameStep(current, sub.id, value))}
                  onRemove={() => onEdit((current) => removeStep(current, sub.id))}
                  style={styles.subStep}
                />
              ))}
            </View>
          ))}
        </>
      ) : null}
    </View>
  );
}

/**
 * Pinned under the chat: Save goal, then "Saved ✓", then Save changes once something is different.
 * A failed save shows a line above it.
 */
export function AvaSaveGoal({
  review,
  saving,
  waiting,
  again,
  onSave,
}: Pick<Props, 'review' | 'saving' | 'waiting'> & {
  /** The goal was saved before, so this saves changes to it. */
  again: boolean;
  onSave: () => void;
}) {
  if (saving === 'saved') {
    return (
      // As tall as the button, so nothing moves.
      <View style={styles.savedPill} accessible accessibilityLiveRegion="polite">
        <Text style={styles.savedText}>{AVA_SUMMARY_COPY.saved}</Text>
      </View>
    );
  }
  const canSave = !waiting && saving !== 'saving' && review.title.trim().length > 0;
  return (
    <>
      {saving === 'failed' ? (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {again ? AVA_SUMMARY_COPY.changesFailed : AVA_SUMMARY_COPY.failed}
        </Text>
      ) : null}
      <Pressable
        onPress={onSave}
        disabled={!canSave}
        accessibilityRole="button"
        accessibilityState={{ disabled: !canSave, busy: saving === 'saving' }}
        style={({ pressed }) => [
          styles.save,
          !canSave && styles.saveOff,
          pressed && styles.pressed,
        ]}
      >
        {saving === 'saving' ? (
          <ActivityIndicator color={colors.card} />
        ) : (
          <Text style={styles.saveText}>
            {saving === 'failed'
              ? AVA_SUMMARY_COPY.retry
              : again
                ? AVA_SAVE_CHANGES_LABEL
                : AVA_SAVE_LABEL}
          </Text>
        )}
      </Pressable>
    </>
  );
}

/** Text with a pencil. Tapped, it is typed over in place; left empty, it goes back as it was. */
function EditableLine({
  value,
  suffix = null,
  placeholder,
  maxLength,
  locked,
  finished,
  onChange,
  onRemove,
  onEditLine,
  style,
}: {
  value: string;
  /** Shown after the words, not edited: "once a day". */
  suffix?: string | null;
  placeholder?: string;
  maxLength: number;
  locked: boolean;
  finished: boolean;
  onChange: (value: string) => void;
  onRemove?: () => void;
  onEditLine: (line: Line | null, editing: boolean) => void;
  style?: StyleProp<ViewStyle>;
}) {
  const lineRef = useRef<Line>(null);
  /** What he is typing, or null when the line isn't being edited. */
  const [typed, setTyped] = useState<string | null>(null);
  const beforeRef = useRef(value);
  const editing = typed !== null && !locked;
  // Locked while he was typing (he sent a message or saved): don't open again afterwards.
  useEffect(() => {
    if (locked) {
      setTyped(null);
    }
  }, [locked]);
  const shown = suffix ? `${value}, ${suffix}` : value;

  return (
    <View ref={lineRef} style={[styles.line, style]}>
      {editing ? (
        <TextInput
          value={typed}
          onChangeText={(next) => {
            setTyped(next);
            onChange(next.trim() ? next : beforeRef.current);
          }}
          onFocus={() => onEditLine(lineRef.current, true)}
          onBlur={() => {
            setTyped(null);
            onEditLine(lineRef.current, false);
          }}
          autoFocus
          multiline
          submitBehavior="blurAndSubmit"
          returnKeyType="done"
          maxLength={maxLength}
          placeholder={placeholder}
          placeholderTextColor={colors.muted}
          accessibilityLabel={value || placeholder}
          style={[styles.words, styles.input]}
        />
      ) : (
        <Pressable
          onPress={() => {
            beforeRef.current = value;
            setTyped(value);
          }}
          disabled={locked}
          accessibilityRole={finished ? 'text' : 'button'}
          accessibilityLabel={shown || placeholder}
          accessibilityHint={locked ? undefined : 'Edits this line'}
          style={({ pressed }) => [styles.read, pressed && styles.pressed]}
        >
          <Text style={[styles.words, !value && styles.missing]}>{shown || placeholder}</Text>
          {finished ? null : <Ionicons name="pencil" size={14} color={colors.muted} />}
        </Pressable>
      )}
      {onRemove && !finished ? (
        <Pressable
          onPress={() => {
            onEditLine(lineRef.current, false);
            onRemove();
          }}
          disabled={locked}
          accessibilityRole="button"
          accessibilityLabel={`Remove ${value}`}
          style={({ pressed }) => [styles.remove, pressed && styles.pressed]}
        >
          <Ionicons name="close-circle" size={20} color={colors.muted} />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  summary: {
    marginTop: space.md,
    paddingHorizontal: space.md,
    paddingBottom: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.bg,
  },
  saved: {
    marginTop: space.md,
  },
  savedText: {
    ...text.rowTitle,
    color: colors.greenText,
  },
  label: {
    ...text.label,
    color: colors.muted,
    marginTop: space.md,
    marginBottom: space.xs,
  },
  field: {
    backgroundColor: colors.card,
    borderRadius: radius.md,
    overflow: 'hidden',
  },
  plain: {
    ...text.body,
    fontSize: 16,
    lineHeight: 21,
    color: colors.text,
    minHeight: tap,
    padding: space.md,
  },
  step: {
    marginBottom: space.sm,
  },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: tap,
  },
  subStep: {
    marginLeft: space.lg,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  read: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
    minHeight: tap,
    paddingRight: space.md,
  },
  words: {
    ...text.body,
    flex: 1,
    fontSize: 16,
    lineHeight: 21,
    color: colors.text,
    paddingLeft: space.md,
    paddingVertical: space.sm,
  },
  input: {
    paddingTop: space.sm,
    paddingBottom: space.sm,
    paddingRight: space.md,
  },
  missing: {
    color: colors.muted,
  },
  remove: {
    width: tap,
    height: tap,
    alignItems: 'center',
    justifyContent: 'center',
  },
  error: {
    ...text.rowSub,
    color: colors.amberText,
    marginBottom: space.sm,
  },
  stepDate: {
    marginTop: 0,
    borderRadius: 0,
    borderTopWidth: 1,
    borderTopColor: colors.divider,
  },
  savedPill: {
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
  },
  save: {
    minHeight: 52,
    borderRadius: radius.pill,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveOff: {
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
