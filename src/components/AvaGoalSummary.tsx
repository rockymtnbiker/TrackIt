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
import { AVA_KEEP_GOING, AVA_SAVE_LABEL, AVA_SUMMARY_COPY } from '../constants/maya/goalChat';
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
  onEdit: (change: (review: GoalReview) => GoalReview) => void;
  onKeepGoing: () => void;
  /** Off while a message of his waits for Try again. */
  canKeepGoing: boolean;
  /** No more messages, so no Keep going. */
  atLimit: boolean;
  /** A line he starts or stops editing, to keep it above the keyboard. */
  onEditLine: (line: Line | null, editing: boolean) => void;
};

/** The goal in the chat (slice 15a2-5), in the Create form's fields: tap a line to change it. */
export function AvaGoalSummary({
  review,
  fields,
  saving,
  waiting,
  onEdit,
  onKeepGoing,
  canKeepGoing,
  atLimit,
  onEditLine,
}: Props) {
  const saved = saving === 'saved';
  const locked = waiting || saving === 'saving' || saved;
  const amount = goalAmountText(fields);
  const line = { locked, saved, onEditLine };

  return (
    <View style={styles.summary}>
      {saved ? (
        <View style={styles.saved} accessible accessibilityLiveRegion="polite">
          <Ionicons name="checkmark-circle" size={20} color={colors.green} />
          <Text style={styles.savedText}>{AVA_SUMMARY_COPY.saved}</Text>
        </View>
      ) : null}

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

      {saved || atLimit ? null : (
        <Pressable
          onPress={onKeepGoing}
          disabled={locked || !canKeepGoing}
          accessibilityRole="button"
          accessibilityState={{ disabled: locked || !canKeepGoing }}
          style={({ pressed }) => [
            styles.keepGoing,
            (locked || !canKeepGoing) && styles.keepGoingOff,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.keepGoingText}>{AVA_KEEP_GOING.label}</Text>
        </Pressable>
      )}
    </View>
  );
}

/** Save goal for the latest summary, pinned under the chat. A failed save shows a line above it. */
export function AvaSaveGoal({
  review,
  saving,
  waiting,
  onSave,
}: Pick<Props, 'review' | 'saving' | 'waiting'> & { onSave: () => void }) {
  const canSave = !waiting && saving !== 'saving' && review.title.trim().length > 0;
  return (
    <>
      {saving === 'failed' ? (
        <Text style={styles.error} accessibilityLiveRegion="polite">
          {AVA_SUMMARY_COPY.failed}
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
            {saving === 'failed' ? AVA_SUMMARY_COPY.retry : AVA_SAVE_LABEL}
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
  saved,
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
  saved: boolean;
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
          accessibilityRole={saved ? 'text' : 'button'}
          accessibilityLabel={shown || placeholder}
          accessibilityHint={locked ? undefined : 'Edits this line'}
          style={({ pressed }) => [styles.read, pressed && styles.pressed]}
        >
          <Text style={[styles.words, !value && styles.missing]}>{shown || placeholder}</Text>
          {saved ? null : <Ionicons name="pencil" size={14} color={colors.muted} />}
        </Pressable>
      )}
      {onRemove && !saved ? (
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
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
  keepGoing: {
    minHeight: tap,
    marginTop: space.lg,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.blueBorder,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keepGoingOff: {
    opacity: 0.5,
  },
  keepGoingText: {
    ...text.button,
    color: colors.blueText,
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
