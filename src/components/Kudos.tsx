import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  REACTIONS,
  sendKudos,
  winText,
  type PartnerWin,
  type ReactionId,
} from '../lib/kudosApi';
import { colors, fonts, space, tap } from '../theme';

/**
 * Slice 13a: kudos, the sending side. The People banner, the four-tile sheet, the toast, and
 * useKudosSender, which both People and the Partner screen use to send.
 */

/** The People banner: a blue pill with the newest win, "Send kudos" and a × that hides it. */
export function KudosBanner({
  win,
  onOpen,
  onHide,
}: {
  win: PartnerWin;
  onOpen: () => void;
  onHide: () => void;
}) {
  const text = winText(win);
  return (
    <Pressable
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={`${text}. Send kudos`}
      style={({ pressed }) => [styles.banner, pressed && styles.pressed]}
    >
      <View style={styles.bannerDot} />
      <Text style={styles.bannerText} numberOfLines={2}>
        {text}
      </Text>
      <Text style={styles.bannerAction}>Send kudos</Text>
      <Pressable
        onPress={onHide}
        accessibilityRole="button"
        accessibilityLabel="Hide until tomorrow"
        hitSlop={0}
        style={({ pressed }) => [styles.bannerClose, pressed && styles.pressed]}
      >
        <Ionicons name="close" size={16} color={colors.muted} />
      </Pressable>
    </Pressable>
  );
}

/** The Partner screen's white "Send kudos" button beside Message. */
export function SendKudosButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.partnerButton, pressed && styles.pressed]}
    >
      <Text style={styles.partnerButtonText}>Send kudos</Text>
    </Pressable>
  );
}

/** Dark pill centered 104 above the bottom edge. */
export function Toast({ text }: { text: string | null }) {
  if (!text) {
    return null;
  }
  return (
    <View pointerEvents="none" style={styles.toastWrap}>
      <View style={styles.toast}>
        <Text style={styles.toastText}>{text}</Text>
      </View>
    </View>
  );
}

export function KudosSheet({
  win,
  busy,
  error,
  onPick,
  onClose,
}: {
  win: PartnerWin | null;
  busy: boolean;
  error: string | null;
  onPick: (reaction: ReactionId) => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const name = win?.partnerName ?? 'your partner';
  return (
    <Modal visible={win != null} animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable style={styles.scrim} onPress={onClose} accessibilityLabel="Close" />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + space.xl }]}>
          <View style={styles.grabBar} />
          <Text style={styles.title} accessibilityRole="header">
            {`Send kudos to ${name}`}
          </Text>
          <Text style={styles.subtitle}>{`Pick one. ${name} gets it right away.`}</Text>
          <View style={styles.tiles}>
            {REACTIONS.map((reaction) => (
              <Pressable
                key={reaction.id}
                onPress={() => onPick(reaction.id)}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel={reaction.label}
                style={({ pressed }) => [styles.tile, (pressed || busy) && styles.pressed]}
              >
                <Text style={styles.tileEmoji}>{reaction.emoji}</Text>
                <Text style={styles.tileLabel}>{reaction.label}</Text>
              </Pressable>
            ))}
          </View>
          {error ? <Text style={styles.error}>{error}</Text> : null}
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            style={({ pressed }) => [styles.cancel, pressed && styles.pressed]}
          >
            <Text style={styles.cancelText}>Cancel</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

/**
 * Opens the sheet for a win and sends the picked kudos at once.
 * - ok: closes, shows "Kudos sent to Sam 👏", and calls onSent (the win disappears).
 * - already_sent, expired, no_win: closes and refreshes quietly.
 * - blocked, not_connected: closes and shows "Kudos aren't available right now."
 * - a network error: the sheet stays open with "Couldn't send. Try again."
 */
export function useKudosSender({
  onSent,
  onRefresh,
}: {
  onSent: (win: PartnerWin) => void;
  onRefresh: () => void;
}) {
  const [win, setWin] = useState<PartnerWin | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (toastTimer.current) {
        clearTimeout(toastTimer.current);
      }
    },
    [],
  );

  const showToast = useCallback((text: string) => {
    if (toastTimer.current) {
      clearTimeout(toastTimer.current);
    }
    setToast(text);
    toastTimer.current = setTimeout(() => {
      setToast(null);
      toastTimer.current = null;
    }, 2200);
  }, []);

  const open = useCallback((next: PartnerWin) => {
    setError(null);
    setWin(next);
  }, []);

  const close = useCallback(() => {
    if (!busy) {
      setWin(null);
      setError(null);
    }
  }, [busy]);

  const pick = useCallback(
    async (reaction: ReactionId) => {
      if (!win || busy) {
        return;
      }
      setBusy(true);
      setError(null);
      try {
        const status = await sendKudos(win.partnerId, win.key, reaction);
        setWin(null);
        if (status === 'ok') {
          const emoji = REACTIONS.find((item) => item.id === reaction)?.emoji ?? '';
          showToast(`Kudos sent to ${win.partnerName} ${emoji}`.trim());
          onSent(win);
        } else if (status === 'blocked' || status === 'not_connected') {
          showToast("Kudos aren't available right now.");
        }
        onRefresh();
      } catch {
        setError("Couldn't send. Try again.");
      } finally {
        setBusy(false);
      }
    },
    [busy, onRefresh, onSent, showToast, win],
  );

  const sheet = (
    <KudosSheet
      win={win}
      busy={busy}
      error={error}
      onPick={(reaction) => void pick(reaction)}
      onClose={close}
    />
  );

  return { open, sheet, toast, showToast };
}

const styles = StyleSheet.create({
  banner: {
    height: 52,
    borderRadius: 26,
    backgroundColor: colors.blueTint,
    borderWidth: 1,
    borderColor: colors.blueBorder,
    paddingHorizontal: space.lg,
    marginTop: space.md,
    flexDirection: 'row',
    alignItems: 'center',
  },
  bannerDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: colors.avatar,
    marginRight: 10,
  },
  bannerText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 18,
    color: colors.text,
  },
  bannerAction: {
    marginLeft: space.md,
    fontSize: 13,
    fontWeight: fonts.semibold,
    color: colors.blueText,
  },
  bannerClose: {
    width: tap,
    height: tap,
    marginRight: -14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  partnerButton: {
    flex: 1,
    height: 48,
    borderRadius: 24,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  partnerButtonText: {
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.blueText,
  },
  toastWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 104,
    alignItems: 'center',
  },
  toast: {
    height: 44,
    borderRadius: 22,
    paddingHorizontal: 20,
    backgroundColor: colors.text,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toastText: {
    fontSize: 14,
    fontWeight: fonts.semibold,
    color: colors.card,
  },
  root: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  scrim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.text,
    opacity: 0.45,
  },
  sheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    backgroundColor: colors.card,
    paddingTop: space.md,
    paddingHorizontal: 20,
  },
  grabBar: {
    alignSelf: 'center',
    width: 36,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.outline,
    marginBottom: space.xl,
  },
  title: {
    fontSize: 22,
    lineHeight: 28,
    fontWeight: fonts.bold,
    color: colors.text,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.muted,
    marginTop: space.xs,
    marginBottom: 20,
  },
  tiles: {
    flexDirection: 'row',
    gap: space.sm,
  },
  tile: {
    flex: 1,
    height: 104,
    borderRadius: 24,
    backgroundColor: colors.bg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tileEmoji: {
    fontSize: 30,
  },
  tileLabel: {
    marginTop: space.sm,
    fontSize: 13,
    fontWeight: fonts.semibold,
    color: colors.muted,
  },
  error: {
    marginTop: space.md,
    fontSize: 14,
    lineHeight: 20,
    color: colors.muted,
    textAlign: 'center',
  },
  cancel: {
    height: tap,
    marginTop: space.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: {
    fontSize: 14,
    fontWeight: fonts.semibold,
    color: colors.muted,
  },
  pressed: {
    opacity: 0.7,
  },
});
