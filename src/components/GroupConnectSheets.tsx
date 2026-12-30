import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { colors, fonts, space } from '../theme';
import {
  BottomSheet,
  RadioRow,
  SheetPrimaryButton,
  SheetQuietButton,
  SheetSecondaryButton,
} from './BottomSheet';

/** Shown under the list of goals that can connect (slice 14e). */
export const CONNECT_RULE_LINE = 'Only goals that count the same way can connect.';

export type ConnectOption = {
  id: string;
  title: string;
  /** "Your goal" (21h) or the group's name (9c). */
  sub: string;
};

/**
 * Boards 21h and the 9c connect sheet (slice 14e): a list with none picked, a filled button that
 * stays off until one is picked, and Cancel.
 */
export function ConnectPickSheet({
  visible,
  title,
  lead,
  options,
  confirmLabel,
  emptyText,
  busy,
  error,
  onConfirm,
  onClose,
}: {
  visible: boolean;
  title: string;
  lead: string;
  options: ConnectOption[];
  /** The filled button's words for the picked option (or with none picked). */
  confirmLabel: (picked: ConnectOption | null) => string;
  emptyText: string;
  busy: boolean;
  error: string | null;
  onConfirm: (id: string) => void;
  onClose: () => void;
}) {
  const [pickedId, setPickedId] = useState<string | null>(null);
  useEffect(() => {
    if (visible) {
      setPickedId(null);
    }
  }, [visible]);
  const picked = options.find((option) => option.id === pickedId) ?? null;

  return (
    <BottomSheet visible={visible} title={title} subtitle={lead} scroll onClose={busy ? () => undefined : onClose}>
      {options.length === 0 ? (
        <Text style={styles.empty}>{emptyText}</Text>
      ) : (
        <View style={styles.list}>
          {options.map((option) => (
            <RadioRow
              key={option.id}
              label={option.title}
              sub={option.sub}
              selected={option.id === pickedId}
              disabled={busy}
              onPress={() => setPickedId(option.id)}
            />
          ))}
        </View>
      )}
      <Text style={styles.rule}>{CONNECT_RULE_LINE}</Text>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {options.length > 0 ? (
        <SheetPrimaryButton
          label={confirmLabel(picked)}
          onPress={() => (picked ? onConfirm(picked.id) : undefined)}
          disabled={!picked || busy}
        />
      ) : null}
      <SheetQuietButton label="Cancel" onPress={onClose} />
    </BottomSheet>
  );
}

/** Slice C: what Disconnect does, in the sheet and the edit form. */
export function disconnectText(ownTitle: string, groupGoalTitle: string): string {
  return `Your goal goes back to its own name, ${ownTitle}, with all your progress. ${groupGoalTitle} moves to Past goals. Progress already counted stays in the group's totals.`;
}

/** Board 21j: Keep connected (filled) or Disconnect (gray). goalTitle is the member's own name. */
export function DisconnectSheet({
  visible,
  goalTitle,
  groupGoalTitle,
  busy,
  error,
  onDisconnect,
  onClose,
}: {
  visible: boolean;
  goalTitle: string;
  groupGoalTitle: string;
  busy: boolean;
  error: string | null;
  onDisconnect: () => void;
  onClose: () => void;
}) {
  return (
    <BottomSheet
      visible={visible}
      title={`Disconnect from ${groupGoalTitle}?`}
      subtitle={disconnectText(goalTitle, groupGoalTitle)}
      onClose={busy ? () => undefined : onClose}
    >
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <SheetPrimaryButton label="Keep connected" onPress={onClose} disabled={busy} />
      <SheetSecondaryButton label="Disconnect" onPress={() => (busy ? undefined : onDisconnect())} />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: space.sm,
  },
  empty: {
    fontSize: 15,
    color: colors.muted,
    paddingVertical: space.md,
  },
  rule: {
    fontSize: 13,
    color: colors.muted,
    marginTop: space.md,
    marginBottom: space.sm,
  },
  error: {
    fontSize: 14,
    fontWeight: fonts.semibold,
    color: colors.amberText,
    marginBottom: space.sm,
  },
});
