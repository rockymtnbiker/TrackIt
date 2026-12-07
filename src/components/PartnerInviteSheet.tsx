import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts, space, tap } from '../theme';
import { BottomSheet, SheetPrimaryButton } from './BottomSheet';

/**
 * A pending partner invite (slice 12d-2), opened by tapping its row on People: Resend invite,
 * Cancel invite (only once cancel_partner_invite exists) and Close.
 */
export function PartnerInviteSheet({
  visible,
  name,
  sentLine,
  expired,
  canCancel,
  busy,
  onResend,
  onCancelInvite,
  onClose,
}: {
  visible: boolean;
  name: string | null;
  /** "Sent Dec 7" (from inviteSentLabel). */
  sentLine: string;
  expired: boolean;
  canCancel: boolean;
  busy: boolean;
  onResend: () => void;
  onCancelInvite: () => void;
  onClose: () => void;
}) {
  return (
    <BottomSheet
      visible={visible}
      title={name ? `Invite to ${name}` : 'Your invite'}
      onClose={onClose}
      people
    >
      <Text style={styles.line}>
        {expired
          ? `${sentLine}. This code has expired.`
          : `${sentLine}. The code works for 14 days.`}
      </Text>
      <SheetPrimaryButton large label="Resend invite" onPress={onResend} disabled={busy} />
      {canCancel ? (
        <Pressable
          onPress={onCancelInvite}
          disabled={busy}
          accessibilityRole="button"
          style={({ pressed }) => [styles.cancel, (pressed || busy) && styles.pressed]}
        >
          <Text style={styles.cancelText}>Cancel invite</Text>
        </Pressable>
      ) : null}
      <Pressable
        onPress={onClose}
        accessibilityRole="button"
        style={({ pressed }) => [styles.close, pressed && styles.pressed]}
      >
        <Text style={styles.closeText}>Close</Text>
      </Pressable>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  line: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.muted,
    marginTop: space.sm,
    marginBottom: space.xl,
  },
  cancel: {
    marginTop: 10,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.fill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {
    fontSize: 16,
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  close: {
    height: tap,
    marginTop: space.xs,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: {
    fontSize: 14,
    fontWeight: fonts.semibold,
    color: colors.muted,
  },
  pressed: {
    opacity: 0.7,
  },
});
