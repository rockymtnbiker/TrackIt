import { useEffect, useState } from 'react';
import { View } from 'react-native';
import {
  BottomSheet,
  RadioRow,
  SheetPrimaryButton,
  SheetQuietButton,
} from '../../components/BottomSheet';
import type { CloseReason, Goal, GoalStatus } from '../../types/goal';

const STATUS_ROWS: { status: Exclude<GoalStatus, 'pending'>; label: string; sub: string }[] = [
  { status: 'active', label: 'Active', sub: 'Working on it' },
  { status: 'achieved', label: 'Achieved', sub: 'You did it' },
  { status: 'closed', label: 'Closed', sub: "You're letting it go" },
];

/**
 * Goal status sheet (62). Pending is never a choice; a Pending goal shows no row selected.
 * Picking a row acts at once: Active saves, Achieved and Closed hand off to their own flows.
 */
export function StatusSheet({
  goal,
  visible,
  onPick,
  onClose,
}: {
  goal: Goal;
  visible: boolean;
  onPick: (status: Exclude<GoalStatus, 'pending'>) => void;
  onClose: () => void;
}) {
  return (
    <BottomSheet
      visible={visible}
      title="Goal status"
      subtitle={goal.title || 'Untitled'}
      onClose={onClose}
    >
      {STATUS_ROWS.map((row) => (
        <RadioRow
          key={row.status}
          label={row.label}
          sub={row.sub}
          selected={goal.status === row.status}
          onPress={() => onPick(row.status)}
        />
      ))}
      <SheetQuietButton label="Cancel" onPress={onClose} />
    </BottomSheet>
  );
}

export const CLOSE_REASONS: { reason: CloseReason; label: string }[] = [
  { reason: 'not_important', label: "It wasn't important enough to me" },
  { reason: 'no_progress', label: "I wasn't making the progress I hoped for" },
  { reason: 'no_path', label: "I couldn't figure out how to get there" },
  { reason: 'life', label: 'Life got in the way' },
  { reason: 'replaced', label: 'I replaced it with a different goal' },
  { reason: 'other', label: 'Something else' },
];

/** The two "stuck" reasons that lead to Maya's screen (11b). */
export function isStuckReason(reason: CloseReason): boolean {
  return reason === 'no_progress' || reason === 'no_path';
}

/** Close this goal? (11): six single-select reasons; Close goal waits for one. */
export function CloseGoalSheet({
  visible,
  busy,
  onConfirm,
  onClose,
}: {
  visible: boolean;
  busy: boolean;
  onConfirm: (reason: CloseReason) => void;
  onClose: () => void;
}) {
  const [reason, setReason] = useState<CloseReason | null>(null);

  useEffect(() => {
    if (visible) {
      setReason(null);
    }
  }, [visible]);

  return (
    <BottomSheet
      visible={visible}
      title="Close this goal?"
      subtitle="What best describes why? This stays private. Your steps stay as they are."
      onClose={onClose}
      scroll
    >
      <View>
        {CLOSE_REASONS.map((row) => (
          <RadioRow
            key={row.reason}
            label={row.label}
            selected={reason === row.reason}
            onPress={() => setReason(row.reason)}
          />
        ))}
      </View>
      <SheetPrimaryButton
        label="Close goal"
        disabled={reason == null || busy}
        onPress={() => {
          if (reason) {
            onConfirm(reason);
          }
        }}
      />
      <SheetQuietButton label="Keep it" onPress={onClose} />
    </BottomSheet>
  );
}
