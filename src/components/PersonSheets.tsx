import { Ionicons } from '@expo/vector-icons';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { REPORT_REASONS, reportPerson, type ReportReason } from '../lib/blocksApi';
import { colors, fonts, space, tap } from '../theme';
import { BottomSheet, SheetPrimaryButton, SheetQuietButton } from './BottomSheet';

/**
 * Block and report a person (slice 12e; boards PartnerBlock, ReportPerson, ChatMessageSheet,
 * PartnerBlocked, PeopleBlocked).
 */

/** The "Blocked" pill beside a name (Partner) or at the end of a row (People). */
export function BlockedPill() {
  return (
    <View style={styles.pill}>
      <Text style={styles.pillText}>Blocked</Text>
    </View>
  );
}

/** Board PartnerBlock. Unblocking needs no sheet. `subtitle` replaces the partner wording (groups, 14b). */
export function BlockPersonSheet({
  visible,
  name,
  busy,
  subtitle,
  onBlock,
  onClose,
}: {
  visible: boolean;
  name: string;
  busy: boolean;
  subtitle?: string;
  onBlock: () => void;
  onClose: () => void;
}) {
  return (
    <BottomSheet
      visible={visible}
      people
      title={`Block ${name}?`}
      subtitle={
        subtitle ??
        `Messages, kudos and shared goals pause for both of you. You stay partners until one of you ends it. ${name} won't get a notification, and only you can unblock.`
      }
      onClose={() => (busy ? undefined : onClose())}
    >
      <SheetPrimaryButton large label={`Block ${name}`} onPress={onBlock} disabled={busy} />
      <SheetQuietButton label="Cancel" onPress={() => (busy ? undefined : onClose())} />
    </BottomSheet>
  );
}

/**
 * Board ReportPerson. Sends through report-person; `messageId` attaches a partner chat message.
 * On success it calls onSent (the screen closes it and shows "Thanks. We'll take a look.").
 */
export function ReportPersonSheet({
  visible,
  name,
  reportedId,
  messageId = null,
  onSent,
  onClose,
}: {
  visible: boolean;
  name: string;
  reportedId: string;
  messageId?: string | null;
  onSent: (result: { blocked: boolean }) => void;
  onClose: () => void;
}) {
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState('');
  const [alsoBlock, setAlsoBlock] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      setReason(null);
      setNote('');
      setAlsoBlock(false);
      setSending(false);
      setError(null);
    }
  }, [visible]);

  const send = async () => {
    if (!reason || sending) {
      return;
    }
    setSending(true);
    setError(null);
    try {
      const result = await reportPerson({ reportedId, reason, note, messageId, alsoBlock });
      onSent(result);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Couldn't send the report. Try again.");
      setSending(false);
    }
  };

  const close = () => (sending ? undefined : onClose());

  return (
    <BottomSheet
      visible={visible}
      people
      scroll
      avoidKeyboard
      title={`Report ${name}`}
      subtitle={`Goes to TrackIt support. ${name} isn't told.`}
      onClose={close}
    >
      <View accessibilityRole="radiogroup">
        {REPORT_REASONS.map((item) => {
          const selected = reason === item;
          return (
            <Pressable
              key={item}
              onPress={() => setReason(item)}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              style={({ pressed }) => [styles.reasonRow, pressed && styles.pressed]}
            >
              <View style={[styles.radio, selected && styles.radioOn]} />
              <Text style={styles.reasonText}>{item}</Text>
            </Pressable>
          );
        })}
      </View>
      <TextInput
        style={styles.note}
        value={note}
        onChangeText={setNote}
        placeholder="Add a note (optional)"
        placeholderTextColor={colors.muted}
        multiline
        maxLength={500}
        textAlignVertical="top"
        accessibilityLabel="Add a note (optional)"
      />
      <Pressable
        onPress={() => setAlsoBlock((on) => !on)}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: alsoBlock }}
        style={({ pressed }) => [styles.checkRow, pressed && styles.pressed]}
      >
        <View style={[styles.checkbox, alsoBlock && styles.checkboxOn]}>
          {alsoBlock ? <Ionicons name="checkmark" size={16} color={colors.card} /> : null}
        </View>
        <Text style={styles.reasonText}>Also block {name}</Text>
      </Pressable>
      <SheetPrimaryButton
        large
        label="Send report"
        onPress={() => void send()}
        disabled={!reason || sending}
      />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <SheetQuietButton label="Cancel" onPress={close} />
    </BottomSheet>
  );
}

/** Board ChatMessageSheet: long-press a received partner message. */
export function ChatMessageSheet({
  visible,
  name,
  body,
  onReport,
  onBlock,
  onClose,
}: {
  visible: boolean;
  name: string;
  body: string;
  onReport: () => void;
  onBlock: () => void;
  onClose: () => void;
}) {
  return (
    <BottomSheet visible={visible} people title="" onClose={onClose}>
      <View style={styles.preview}>
        <Text style={styles.previewText} numberOfLines={4}>
          {body}
        </Text>
      </View>
      <GrayButton label="Report message" onPress={onReport} />
      <GrayButton label={`Block ${name}`} onPress={onBlock} />
      <SheetQuietButton label="Cancel" onPress={onClose} />
    </BottomSheet>
  );
}

function GrayButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.grayButton, pressed && styles.pressed]}
    >
      <Text style={styles.grayButtonText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.outline,
    backgroundColor: colors.fill,
    paddingVertical: 3,
    paddingHorizontal: 10,
  },
  pillText: {
    fontSize: 12,
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  reasonRow: {
    minHeight: tap,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: colors.outline,
  },
  radioOn: {
    borderWidth: 7,
    borderColor: colors.blue,
  },
  reasonText: {
    flex: 1,
    fontSize: 15,
    color: colors.text,
  },
  note: {
    height: 64,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.outline,
    paddingHorizontal: space.md,
    paddingTop: space.sm,
    paddingBottom: space.sm,
    fontSize: 15,
    color: colors.text,
    marginTop: space.md,
  },
  checkRow: {
    minHeight: tap,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    marginTop: space.sm,
    marginBottom: space.sm,
  },
  checkbox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 2,
    borderColor: colors.outline,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxOn: {
    backgroundColor: colors.blue,
    borderColor: colors.blue,
  },
  error: {
    fontSize: 13,
    color: colors.muted,
    textAlign: 'center',
    marginTop: space.sm,
  },
  preview: {
    alignSelf: 'flex-start',
    maxWidth: '85%',
    borderRadius: 18,
    backgroundColor: colors.fill,
    paddingVertical: space.md,
    paddingHorizontal: 14,
    marginBottom: space.lg,
  },
  previewText: {
    fontSize: 15,
    lineHeight: 20,
    color: colors.text,
  },
  grayButton: {
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.fill,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space.sm,
  },
  grayButtonText: {
    fontSize: 16,
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  pressed: {
    opacity: 0.7,
  },
});
