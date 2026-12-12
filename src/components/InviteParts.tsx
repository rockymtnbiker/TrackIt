import { Ionicons } from '@expo/vector-icons';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import type { GroupInviteStatus, InviteLookupStatus } from '../lib/invitesApi';
import { colors, fonts, radius, tap } from '../theme';

/** Shared pieces of the invite task screens (boards InviteSettings, InviteCode, InviteAccept). */

export const PRIMARY_HEIGHT = 56;
/** Pinned buttons sit this far from the bottom (or the home indicator, if that is taller). */
export const PINNED_BOTTOM = 24;

/** Calm wording for a code that can't be accepted (board InviteCode). */
export function inviteCodeError(status: InviteLookupStatus, inviterName: string | null): string | null {
  switch (status) {
    case 'ok':
      return null;
    case 'used':
      return 'That code has already been used.';
    case 'expired':
      return 'That code has expired. Ask your friend for a new one.';
    case 'self':
      return "That's your own code.";
    case 'already':
      return inviterName ? `You're already partners with ${inviterName}.` : "You're already partners.";
    default:
      return "That code doesn't look right. Check it and try again.";
  }
}

/** The same calm wording for a group code (slice 14c). */
export function groupInviteError(status: GroupInviteStatus): string | null {
  switch (status) {
    case 'ok':
      return null;
    case 'used':
      return 'That code has already been used.';
    case 'expired':
      return 'That code has expired. Ask your friend for a new one.';
    case 'full':
      return 'This group is full.';
    case 'already':
      return "You're already in this group.";
    default:
      return "That code doesn't look right. Check it and try again.";
  }
}

export function BackCircle({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Back"
      style={({ pressed }) => [styles.back, pressed && styles.pressed]}
    >
      <Ionicons name="chevron-back" size={22} color={colors.text} />
    </Pressable>
  );
}

export function PrimaryButton({
  label,
  onPress,
  disabled = false,
  busy = false,
  style,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const off = disabled || busy;
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: off, busy }}
      style={({ pressed }) => [
        styles.primary,
        disabled && styles.primaryDisabled,
        pressed && styles.pressed,
        style,
      ]}
    >
      {busy ? (
        <ActivityIndicator color={colors.card} />
      ) : (
        <Text style={styles.primaryText} numberOfLines={1}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

/** A 44-high text link: blue (14/600) or muted (14). */
export function TextLinkButton({
  label,
  onPress,
  muted = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  muted?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [styles.link, (pressed || disabled) && styles.pressed]}
    >
      <Text style={muted ? styles.linkMuted : styles.linkBlue}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  back: {
    width: tap,
    height: tap,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary: {
    height: PRIMARY_HEIGHT,
    borderRadius: PRIMARY_HEIGHT / 2,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  primaryDisabled: {
    opacity: 0.4,
  },
  primaryText: {
    fontSize: 16,
    fontWeight: fonts.semibold,
    color: colors.card,
  },
  link: {
    height: tap,
    alignItems: 'center',
    justifyContent: 'center',
  },
  linkBlue: {
    fontSize: 14,
    fontWeight: fonts.semibold,
    color: colors.blueText,
  },
  linkMuted: {
    fontSize: 14,
    color: colors.muted,
  },
  pressed: {
    opacity: 0.7,
  },
});
