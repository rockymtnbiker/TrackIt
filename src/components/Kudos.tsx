import { Ionicons } from '@expo/vector-icons';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  REACTIONS,
  distinctReactions,
  kudosTimeLabel,
  reactionEmoji,
  sendKudos,
  winDayLabel,
  winText,
  type PartnerWin,
  type ReactionId,
  type ReceivedKudos,
} from '../lib/kudosApi';
import { avatarLetters } from '../lib/partners';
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

/**
 * The Partner screen's win banner above Message: what the partner did, the day, and a
 * "Send kudos >" link. The whole banner opens the Send kudos sheet.
 */
export function PartnerWinBanner({ win, onPress }: { win: PartnerWin; onPress: () => void }) {
  const text = winText(win);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${text}. Send kudos`}
      style={({ pressed }) => [styles.partnerWin, pressed && styles.pressed]}
    >
      <Text style={styles.partnerWinText}>{text}</Text>
      <View style={styles.partnerWinFoot}>
        <Text style={styles.partnerWinDay}>{winDayLabel(win)}</Text>
        <View style={styles.partnerWinLink}>
          <Text style={styles.partnerWinLinkText}>Send kudos</Text>
          <Ionicons name="chevron-forward" size={14} color={colors.blueText} />
        </View>
      </View>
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
          {win ? <Text style={styles.sheetWin}>{winText(win)}</Text> : null}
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

// Slice 13b: the receiving side.

/**
 * People banner for unseen received kudos (newest first). One: the emoji and
 * "Sam sent you kudos for Run". Several: up to three emojis and "3 new kudos".
 */
export function ReceivedKudosBanner({
  items,
  onPress,
}: {
  items: ReceivedKudos[];
  onPress: () => void;
}) {
  const first = items[0];
  if (!first) {
    return null;
  }
  const single = items.length === 1;
  const text = single
    ? `${first.senderName} sent you kudos for ${first.goalTitle}`
    : `${items.length} new kudos`;
  const emojis = single
    ? reactionEmoji(first.reaction)
    : distinctReactions(items).slice(0, 3).map(reactionEmoji).join('');
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={text}
      style={({ pressed }) => [styles.received, pressed && styles.pressed]}
    >
      <Text style={single ? styles.receivedEmoji : styles.receivedEmojis}>{emojis}</Text>
      <Text style={[styles.receivedText, !single && styles.receivedTextBold]} numberOfLines={2}>
        {text}
      </Text>
    </Pressable>
  );
}

function PersonAvatar({ name, letters }: { name: string; letters: string | null }) {
  return (
    <View style={styles.avatar}>
      <Text style={styles.avatarText}>{avatarLetters(letters, name)}</Text>
    </View>
  );
}

function KudosSheetFrame({
  visible,
  title,
  line,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  line: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} animationType="fade" transparent onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable
          style={[styles.scrim, styles.scrimList]}
          onPress={onClose}
          accessibilityLabel="Close"
        />
        <View style={[styles.listSheet, { paddingBottom: insets.bottom + space.md }]}>
          <View style={styles.listGrabBar} />
          <Text style={styles.listTitle} accessibilityRole="header">
            {title}
          </Text>
          <Text style={styles.listLine}>{line}</Text>
          <ScrollView style={styles.listScroll} bounces={false}>
            {children}
          </ScrollView>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            style={({ pressed }) => [styles.done, pressed && styles.pressed]}
          >
            <Text style={styles.doneText}>Done</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

/** "Kudos for you": one row per unseen kudos. A row opens the chat with that person (when still partners). */
export function KudosForYouSheet({
  visible,
  items,
  onOpenPerson,
  onDone,
}: {
  visible: boolean;
  items: ReceivedKudos[];
  onOpenPerson: (item: ReceivedKudos) => void;
  onDone: () => void;
}) {
  return (
    <KudosSheetFrame
      visible={visible}
      title="Kudos for you"
      line="Tap a person to open your chat."
      onClose={onDone}
    >
      {items.map((item, index) => {
        const row = (
          <>
            <PersonAvatar name={item.senderName} letters={item.senderLetters} />
            <View style={styles.rowCopy}>
              <Text style={styles.rowName} numberOfLines={1}>
                {item.senderName}
              </Text>
              <Text style={styles.rowSub} numberOfLines={1}>
                {item.goalTitle}
              </Text>
            </View>
            <View style={styles.rowRight}>
              <Text style={styles.rowEmoji}>{reactionEmoji(item.reaction)}</Text>
              <Text style={styles.rowTime}>{kudosTimeLabel(item.createdAt)}</Text>
            </View>
          </>
        );
        const style = [styles.row, index > 0 && styles.rowDivider];
        return item.connectionId ? (
          <Pressable
            key={item.id}
            onPress={() => onOpenPerson(item)}
            accessibilityRole="button"
            style={({ pressed }) => [...style, pressed && styles.pressed]}
          >
            {row}
          </Pressable>
        ) : (
          <View key={item.id} style={style}>
            {row}
          </View>
        );
      })}
    </KudosSheetFrame>
  );
}

/** The Home chip: one or two emojis, or two plus a count. */
export function KudosChip({
  items,
  onPress,
}: {
  items: ReceivedKudos[];
  onPress: () => void;
}) {
  if (items.length === 0) {
    return null;
  }
  const kinds = distinctReactions(items);
  const shown = kinds.slice(0, 2).map(reactionEmoji).join('');
  const extra = kinds.length > 2 ? items.length - items.filter((item) => kinds.slice(0, 2).includes(item.reaction)).length : 0;
  return (
    <Pressable
      onPress={onPress}
      hitSlop={9}
      accessibilityRole="button"
      accessibilityLabel={`${items.length} kudos`}
      style={({ pressed }) => [styles.chip, pressed && styles.pressed]}
    >
      <Text style={styles.chipEmoji}>{shown}</Text>
      {extra > 0 ? <Text style={styles.chipCount}>{`+${extra}`}</Text> : null}
    </Pressable>
  );
}

/** The Home chip's sheet: who sent kudos for this goal or step that week. Rows don't open anything. */
export function KudosWeekSheet({
  visible,
  line,
  items,
  notes,
  onDone,
}: {
  visible: boolean;
  line: string;
  items: ReceivedKudos[];
  /** Slice 13c: kudos id → step title, for kudos shown on the goal's card for one of its steps. */
  notes?: Record<string, string>;
  onDone: () => void;
}) {
  return (
    <KudosSheetFrame visible={visible} title="Kudos" line={line} onClose={onDone}>
      {items.map((item, index) => (
        <View key={item.id} style={[styles.row, index > 0 && styles.rowDivider]}>
          <PersonAvatar name={item.senderName} letters={item.senderLetters} />
          <View style={styles.rowCopy}>
            <Text style={styles.rowName} numberOfLines={1}>
              {item.senderName}
            </Text>
            {notes?.[item.id] ? (
              <Text style={styles.rowNote} numberOfLines={1}>
                {notes[item.id]}
              </Text>
            ) : null}
            <Text style={styles.rowSub}>{kudosTimeLabel(item.createdAt)}</Text>
          </View>
          <Text style={styles.rowEmojiLarge}>{reactionEmoji(item.reaction)}</Text>
        </View>
      ))}
    </KudosSheetFrame>
  );
}

const styles = StyleSheet.create({
  received: {
    minHeight: 52,
    borderRadius: 26,
    backgroundColor: colors.blueTint,
    borderWidth: 1,
    borderColor: colors.blueBorder,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    marginTop: space.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  receivedEmoji: {
    fontSize: 22,
  },
  receivedEmojis: {
    fontSize: 20,
    letterSpacing: -2,
  },
  receivedText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 18,
    color: colors.text,
  },
  receivedTextBold: {
    fontWeight: fonts.semibold,
  },
  scrimList: {
    opacity: 0.4,
  },
  listSheet: {
    maxHeight: '88%',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    backgroundColor: colors.card,
    paddingTop: space.md,
    paddingHorizontal: 20,
  },
  listGrabBar: {
    alignSelf: 'center',
    width: 40,
    height: 5,
    borderRadius: 3,
    backgroundColor: colors.outline,
    marginBottom: space.xl,
  },
  listTitle: {
    fontSize: 24,
    fontWeight: fonts.bold,
    color: colors.text,
  },
  listLine: {
    fontSize: 14,
    color: colors.muted,
    marginTop: space.xs,
    marginBottom: space.sm,
  },
  listScroll: {
    flexGrow: 0,
  },
  row: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingVertical: space.sm,
  },
  rowDivider: {
    borderTopWidth: 1,
    borderTopColor: colors.line,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.avatar,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 16,
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  rowCopy: {
    flex: 1,
  },
  rowName: {
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  rowSub: {
    marginTop: 2,
    fontSize: 13,
    color: colors.muted,
  },
  rowNote: {
    marginTop: 2,
    fontSize: 12,
    color: colors.muted,
  },
  rowRight: {
    alignItems: 'center',
  },
  rowEmoji: {
    fontSize: 24,
  },
  rowEmojiLarge: {
    fontSize: 28,
  },
  rowTime: {
    marginTop: 2,
    fontSize: 12,
    color: colors.muted,
  },
  done: {
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space.lg,
  },
  doneText: {
    fontSize: 16,
    fontWeight: fonts.semibold,
    color: colors.card,
  },
  chip: {
    height: 26,
    borderRadius: 13,
    paddingHorizontal: space.sm,
    backgroundColor: colors.blueTint,
    borderWidth: 1,
    borderColor: colors.blueBorder,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    alignSelf: 'flex-start',
  },
  chipEmoji: {
    fontSize: 13,
  },
  chipCount: {
    fontSize: 12,
    fontWeight: fonts.semibold,
    color: colors.blueText,
  },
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
  partnerWin: {
    marginTop: space.lg,
    borderRadius: 20,
    backgroundColor: colors.blueTint,
    borderWidth: 1,
    borderColor: colors.blueBorder,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
  },
  partnerWinText: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  partnerWinFoot: {
    marginTop: space.xs,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  partnerWinDay: {
    fontSize: 13,
    color: colors.muted,
  },
  partnerWinLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  partnerWinLinkText: {
    fontSize: 14,
    fontWeight: fonts.semibold,
    color: colors.blueText,
  },
  sheetWin: {
    marginTop: space.xs,
    fontSize: 14,
    lineHeight: 20,
    color: colors.muted,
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
