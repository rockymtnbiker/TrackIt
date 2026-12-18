import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GuidelinesSheet } from './GuidelinesSheet';
import {
  BlockPersonSheet,
  ChatMessageSheet,
  ReportPersonSheet,
} from './PersonSheets';
import { showActionSheet } from './showActionSheet';
import { useAuth } from '../context/AuthContext';
import { useCommunity } from '../context/CommunityContext';
import { blockMember, getBlockState, type BlockState } from '../lib/blocksApi';
import { getGoalsSharedWithMe } from '../lib/communityApi';
import { getAllGoals } from '../lib/goalTreeApi';
import { kudosWithPartner, reactionEmoji, type PartnerKudosLine } from '../lib/kudosApi';
import {
  deleteMessage,
  getMessages,
  markRead,
  mergeMessages,
  PartnerSendError,
  sendMessage,
  type ChatMessage,
} from '../lib/messagesApi';
import { chatKey, markChatOpen } from '../lib/openChat';
import { avatarLetters } from '../lib/partners';
import { getGuidelinesAgreedAt } from '../lib/profileApi';
import type { CommunityStackParamList } from '../navigation/CommunityStackNavigator';
import { colors, fonts, radius, space, tap } from '../theme';

export type PartnerChatPanelProps = {
  connectionId: string;
  otherId: string | null;
  otherName: string;
  otherLetters?: string | null;
  /** Top-level goal to tag on messages until the chip is removed. */
  goalId?: string;
  /** Opened from the weekly reflection's "Send a note": sending goes back. */
  fromReflection?: boolean;
  /**
   * Slice 14g: on screen. Messages load, poll and are marked read, and the push banner for this
   * chat is held back, only while the chat is focused and active (the Partner screen's Chat tab).
   */
  active: boolean;
  /** The standalone Chat screen's header: back, the partner's icon and name. */
  header?: boolean;
  /** The goal chip was removed or its message sent. */
  onTagCleared?: () => void;
};

/**
 * A goal or step a message can point to: one of mine, or one inside a goal the partner shares
 * with me.
 */
type GoalLink = { title: string; mine: boolean };

/** New messages are checked this often while the chat is open. */
const POLL_MS = 10000;
const COMPOSER_HEIGHT = 52;
/** The composer sits 24 from the bottom (more on phones with a larger home bar). */
const COMPOSER_BOTTOM = 24;

/**
 * Partner chat (board PartnerChat): a task screen with no bar. Header with the partner's icon and
 * screen name, "Only you and Sam can see this chat.", bubbles (newest at the bottom), and the
 * composer pinned at the bottom. Long-press your own message to delete it; long-press theirs for
 * ChatMessageSheet (Report message, Block). While a block exists either way the composer is
 * replaced by "Messages are paused." Opened from a goal ("Message about this goal"), an
 * "About: <goal>" chip above the composer tags the next message; a tagged message shows its goal
 * as a pill above the bubble, which opens the goal when this person can see it.
 */
/** A message, or (slice 13b) a kudos line between the messages. */
type ChatRow =
  | { kind: 'message'; key: string; createdAt: string; message: ChatMessage }
  | { kind: 'kudos'; key: string; createdAt: string; line: PartnerKudosLine };

export function PartnerChatPanel({
  connectionId,
  otherId,
  otherName,
  otherLetters,
  goalId: taggedGoalId,
  fromReflection,
  active,
  header = false,
  onTagCleared,
}: PartnerChatPanelProps) {
  const navigation = useNavigation<NativeStackNavigationProp<CommunityStackParamList>>();
  const { user } = useAuth();
  const { clearUnread, blockStates, refreshConnections } = useCommunity();
  const insets = useSafeAreaInsets();
  const listRef = useRef<FlatList<ChatRow>>(null);
  const messagesRef = useRef<ChatMessage[]>([]);
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingEarlier, setLoadingEarlier] = useState(false);
  const [draft, setDraft] = useState('');
  const [sendError, setSendError] = useState<string | null>(null);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [blockState, setBlockState] = useState<BlockState>(
    () => (otherId ? blockStates.get(otherId) : undefined) ?? 'none',
  );
  const [menuMessage, setMenuMessage] = useState<ChatMessage | null>(null);
  const [reportMessageId, setReportMessageId] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [blockOpen, setBlockOpen] = useState(false);
  const [blockBusy, setBlockBusy] = useState(false);
  const paused = blockState !== 'none';
  // Null until read. Only a clear "not yet" asks; if it can't be read, send-partner-message decides.
  const [guidelinesAgreed, setGuidelinesAgreed] = useState<boolean | null>(null);
  const [tagGoalId, setTagGoalId] = useState<string | null>(taggedGoalId ?? null);
  const [goalLinks, setGoalLinks] = useState<Map<string, GoalLink>>(() => new Map());

  messagesRef.current = messages;
  // Newest first: the list is inverted, so the newest sits at the bottom.
  // Slice 13b: kudos both ways, as lines in time order. None while blocked either way. Only
  // from the oldest loaded message on, so "Load earlier messages" brings older lines too.
  const [kudosLines, setKudosLines] = useState<PartnerKudosLine[]>([]);
  const rows = useMemo<ChatRow[]>(() => {
    const oldest = messages[0]?.createdAt;
    const lines = paused
      ? []
      : kudosLines.filter((line) => !hasMore || !oldest || line.createdAt >= oldest);
    const all: ChatRow[] = [
      ...messages.map((message) => ({
        kind: 'message' as const,
        key: `m:${message.id}`,
        createdAt: message.createdAt,
        message,
      })),
      ...lines.map((line) => ({
        kind: 'kudos' as const,
        key: `k:${line.id}`,
        createdAt: line.createdAt,
        line,
      })),
    ];
    return all.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }, [hasMore, kudosLines, messages, paused]);
  const canSend = draft.trim().length > 0 && guidelinesAgreed !== false;

  const toNewest = useCallback((animated: boolean) => {
    listRef.current?.scrollToOffset({ offset: 0, animated });
  }, []);

  const noteRead = useCallback(() => {
    void markRead(connectionId)
      .then(() => clearUnread(connectionId))
      .catch(() => undefined);
  }, [clearUnread, connectionId]);

  const showNotice = useCallback((text: string) => {
    if (noticeTimer.current) {
      clearTimeout(noticeTimer.current);
    }
    setNotice(text);
    noticeTimer.current = setTimeout(() => {
      setNotice(null);
      noticeTimer.current = null;
    }, 2200);
  }, []);

  useEffect(
    () => () => {
      if (noticeTimer.current) {
        clearTimeout(noticeTimer.current);
      }
    },
    [],
  );

  useEffect(() => {
    const show = Keyboard.addListener('keyboardWillShow', () => {
      setKeyboardOpen(true);
      toNewest(true);
    });
    const hide = Keyboard.addListener('keyboardWillHide', () => setKeyboardOpen(false));
    return () => {
      show.remove();
      hide.remove();
    };
  }, [toNewest]);

  const rememberMessages = useCallback((next: ChatMessage[]) => {
    messagesRef.current = next;
    setMessages(next);
  }, []);

  // Slice 17b: no push banner for this chat while it is on screen.
  useFocusEffect(
    useCallback(
      () => (active ? markChatOpen(chatKey(connectionId)) : undefined),
      [active, connectionId],
    ),
  );

  // Titles for goal pills and the chip: my goals, and the goals the partner shares with me (none
  // while either of us blocks the other).
  useFocusEffect(
    useCallback(() => {
      if (!active) {
        return;
      }
      let cancelled = false;
      void (async () => {
        const [mine, theirs] = await Promise.allSettled([
          getAllGoals(),
          otherId ? getGoalsSharedWithMe(otherId) : Promise.resolve({ goals: [], entries: [] }),
        ]);
        if (cancelled) {
          return;
        }
        const next = new Map<string, GoalLink>();
        if (mine.status === 'fulfilled') {
          for (const goal of mine.value) {
            next.set(goal.id, { title: goal.title.trim() || 'Untitled', mine: true });
          }
        }
        if (theirs.status === 'fulfilled') {
          for (const goal of theirs.value.goals) {
            if (!next.has(goal.id)) {
              next.set(goal.id, { title: goal.title.trim() || 'Untitled', mine: false });
            }
          }
        }
        setGoalLinks(next);
      })();
      return () => {
        cancelled = true;
      };
    }, [active, otherId]),
  );

  const openGoal = (goalId: string) => {
    const link = goalLinks.get(goalId);
    if (!link) {
      return;
    }
    if (link.mine) {
      navigation.navigate('Goal', { goalId });
      return;
    }
    navigation.navigate('Goal', {
      goalId,
      readOnly: true,
      ownerId: otherId ?? undefined,
      sharedByName: otherName,
    });
  };

  const clearTag = () => {
    setTagGoalId(null);
    onTagCleared?.();
  };

  // The guidelines: the same agreement as group chat, so it is asked once.
  useFocusEffect(
    useCallback(() => {
      if (!active) {
        return;
      }
      let cancelled = false;
      void getGuidelinesAgreedAt()
        .then((at) => {
          if (!cancelled) {
            setGuidelinesAgreed(at != null);
          }
        })
        .catch(() => undefined);
      return () => {
        cancelled = true;
        // Never leaves the popup over another screen; it is read again on the way back.
        setGuidelinesAgreed((current) => (current === false ? null : current));
      };
    }, [active]),
  );

  // The block state, read again each time the chat opens.
  useFocusEffect(
    useCallback(() => {
      if (!active) {
        return;
      }
      if (!otherId) {
        return;
      }
      let cancelled = false;
      void getBlockState(otherId)
        .then((state) => {
          if (!cancelled) {
            setBlockState(state);
          }
        })
        .catch(() => undefined);
      return () => {
        cancelled = true;
      };
    }, [active, otherId]),
  );

  useFocusEffect(
    useCallback(() => {
      if (!active) {
        return;
      }
      let cancelled = false;
      noteRead();

      const loadLatest = async () => {
        try {
          const page = await getMessages(connectionId, { limit: 50 });
          if (cancelled) {
            return;
          }
          const hadMessages = messagesRef.current.length > 0;
          const next = hadMessages ? mergeMessages(messagesRef.current, page.messages) : page.messages;
          if (!hadMessages) {
            setHasMore(page.hasMore);
          }
          rememberMessages(next);
          setSendError((current) => (current === "Couldn't load messages." ? null : current));
          toNewest(false);
        } catch {
          if (!cancelled && messagesRef.current.length === 0) {
            setSendError("Couldn't load messages.");
          }
        } finally {
          if (!cancelled) {
            setLoading(false);
          }
        }
      };
      void loadLatest();

      const timer = setInterval(() => {
        void (async () => {
          try {
            const page = await getMessages(connectionId, { limit: 50 });
            if (cancelled) {
              return;
            }
            const current = messagesRef.current;
            const fromOther = page.messages.some(
              (message) =>
                message.senderId !== user?.id && !current.some((item) => item.id === message.id),
            );
            rememberMessages(mergeMessages(current, page.messages));
            if (fromOther) {
              noteRead();
            }
          } catch {
            // Keep the messages already on screen.
          }
        })();
      }, POLL_MS);

      return () => {
        cancelled = true;
        clearInterval(timer);
        noteRead();
      };
    }, [active, connectionId, noteRead, rememberMessages, toNewest, user?.id]),
  );

  useFocusEffect(
    useCallback(() => {
      if (!active) {
        return;
      }
      if (!otherId) {
        setKudosLines([]);
        return;
      }
      let cancelled = false;
      const loadKudos = () =>
        void kudosWithPartner(otherId)
          .then((lines) => {
            if (!cancelled) {
              setKudosLines(lines);
            }
          })
          .catch(() => undefined);
      loadKudos();
      const timer = setInterval(loadKudos, POLL_MS);
      return () => {
        cancelled = true;
        clearInterval(timer);
      };
    }, [active, otherId]),
  );

  const loadEarlier = async () => {
    const oldest = messagesRef.current[0]?.createdAt;
    if (!oldest || loadingEarlier) {
      return;
    }
    setLoadingEarlier(true);
    try {
      const page = await getMessages(connectionId, { before: oldest, limit: 50 });
      setHasMore(page.hasMore);
      rememberMessages(mergeMessages(page.messages, messagesRef.current));
    } catch {
      setSendError("Couldn't load earlier messages.");
    } finally {
      setLoadingEarlier(false);
    }
  };

  const send = async () => {
    const text = draft.trim();
    if (!text || !user?.id || guidelinesAgreed === false) {
      return;
    }
    const goalId = tagGoalId;
    setDraft('');
    setSendError(null);
    const tempId = `local-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const optimistic: ChatMessage = {
      id: tempId,
      connectionId,
      senderId: user.id,
      body: text,
      goalId,
      createdAt: new Date().toISOString(),
    };
    rememberMessages([...messagesRef.current, optimistic]);
    toNewest(true);
    try {
      const saved = await sendMessage(connectionId, text, goalId);
      if (goalId) {
        clearTag();
      }
      if (fromReflection) {
        navigation.goBack();
        return;
      }
      rememberMessages(
        mergeMessages(
          messagesRef.current.filter((message) => message.id !== tempId),
          [saved],
        ),
      );
    } catch (error) {
      rememberMessages(messagesRef.current.filter((message) => message.id !== tempId));
      setDraft((current) => (current.trim() ? current : text));
      setSendError(error instanceof PartnerSendError ? error.line : "Couldn't send that.");
      if (error instanceof PartnerSendError && error.code === 'guidelines_needed') {
        Keyboard.dismiss();
        setGuidelinesAgreed(false);
      }
      if (error instanceof PartnerSendError && error.code === 'blocked') {
        // Blocked since the chat opened: the composer gives way to the paused line.
        setBlockState((current) => (current === 'none' ? 'by_them' : current));
        void refreshConnections().catch(() => undefined);
      }
    }
  };

  const confirmDelete = (message: ChatMessage) => {
    Alert.alert('Delete this message?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            try {
              if (!message.id.startsWith('local-')) {
                await deleteMessage(message.id);
              }
              rememberMessages(messagesRef.current.filter((item) => item.id !== message.id));
            } catch {
              Alert.alert('Could not delete', 'Could not delete that message.');
            }
          })();
        },
      },
    ]);
  };

  const block = async () => {
    if (!otherId || blockBusy) {
      return;
    }
    setBlockBusy(true);
    try {
      await blockMember(otherId);
      setBlockOpen(false);
      setBlockState('by_me');
      setSendError(null);
      void refreshConnections().catch(() => undefined);
    } catch (error) {
      Alert.alert(
        'Could not block',
        error instanceof Error && error.message ? error.message : 'Please try again.',
      );
    } finally {
      setBlockBusy(false);
    }
  };

  const onLongPress = (message: ChatMessage) => {
    if (message.senderId === user?.id) {
      showActionSheet('Message', ['Delete'], () => confirmDelete(message), ['Delete']);
      return;
    }
    setMenuMessage(message);
  };

  const composerBottom = keyboardOpen ? space.md : Math.max(insets.bottom, COMPOSER_BOTTOM);

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <View style={header ? { paddingTop: insets.top + space.sm } : styles.tabTop}>
        {header ? (
        <View style={styles.header}>
          <Pressable
            onPress={() => navigation.goBack()}
            accessibilityRole="button"
            accessibilityLabel="Back"
            style={({ pressed }) => [styles.circle, pressed && styles.pressed]}
          >
            <Ionicons name="chevron-back" size={22} color={colors.text} />
          </Pressable>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{avatarLetters(otherLetters, otherName)}</Text>
          </View>
          <Text style={styles.name} numberOfLines={1} accessibilityRole="header">
            {otherName}
          </Text>
        </View>
        ) : null}
        <Text style={styles.privacy}>Only you and {otherName} can see this chat.</Text>
      </View>

      <View style={styles.flex}>
        <FlatList
          ref={listRef}
          style={styles.flex}
          data={rows}
          inverted
          keyExtractor={(item) => item.key}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[styles.list, rows.length === 0 && styles.listEmpty]}
          maintainVisibleContentPosition={{ minIndexForVisible: 0, autoscrollToTopThreshold: 48 }}
          ListFooterComponent={
            hasMore ? (
              <Pressable
                onPress={() => void loadEarlier()}
                disabled={loadingEarlier}
                style={({ pressed }) => [styles.earlier, pressed && styles.pressed]}
                accessibilityRole="button"
              >
                {loadingEarlier ? (
                  <ActivityIndicator color={colors.muted} />
                ) : (
                  <Text style={styles.earlierText}>Load earlier messages</Text>
                )}
              </Pressable>
            ) : undefined
          }
          ListEmptyComponent={
            loading ? (
              <ActivityIndicator color={colors.muted} style={styles.loading} />
            ) : (
              <Text style={styles.empty}>Say hi to {otherName}.</Text>
            )
          }
          renderItem={({ item: row }) => {
            if (row.kind === 'kudos') {
              const who = row.line.direction === 'sent' ? 'You' : otherName;
              return (
                <Text style={styles.kudosLine}>
                  {`${who} sent ${reactionEmoji(row.line.reaction)} for ${row.line.goalTitle}`}
                </Text>
              );
            }
            const item = row.message;
            const mine = item.senderId === user?.id;
            return (
              <Pressable
                onLongPress={() => onLongPress(item)}
                delayLongPress={350}
                style={[styles.bubbleWrap, mine ? styles.wrapMine : styles.wrapTheirs]}
                accessibilityHint={mine ? 'Long-press to delete' : 'Long-press to report or block'}
              >
                {item.goalId ? (
                  <GoalPill
                    title={goalLinks.get(item.goalId)?.title ?? 'A goal'}
                    onPress={
                      goalLinks.has(item.goalId)
                        ? () => openGoal(item.goalId as string)
                        : undefined
                    }
                  />
                ) : null}
                <View style={[styles.bubble, mine ? styles.bubbleMine : styles.bubbleTheirs]}>
                  <Text style={[styles.body, mine && styles.bodyMine]}>{item.body}</Text>
                </View>
              </Pressable>
            );
          }}
        />
        {notice ? (
          <View pointerEvents="none" style={styles.toastWrap}>
            <View style={styles.toast}>
              <Text style={styles.toastText}>{notice}</Text>
            </View>
          </View>
        ) : null}
      </View>

      {paused ? (
        <Text style={[styles.paused, { marginBottom: composerBottom }]}>Messages are paused.</Text>
      ) : (
        <>
          {tagGoalId ? (
            <View style={styles.chipRow}>
              <View style={styles.chip}>
                <Text style={styles.chipText} numberOfLines={1}>
                  About: {goalLinks.get(tagGoalId)?.title ?? 'A goal'}
                </Text>
                <Pressable
                  onPress={clearTag}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel="Remove goal"
                  style={({ pressed }) => pressed && styles.pressed}
                >
                  <Ionicons name="close" size={14} color={colors.blueText} />
                </Pressable>
              </View>
            </View>
          ) : null}
          <View style={[styles.composer, { marginBottom: sendError ? space.sm : composerBottom }]}>
            <TextInput
              style={styles.input}
              value={draft}
              onChangeText={(value) => {
                setDraft(value);
                if (sendError) {
                  setSendError(null);
                }
              }}
              placeholder={`Message ${otherName}`}
              placeholderTextColor={colors.muted}
              maxLength={1000}
              returnKeyType="send"
              onSubmitEditing={() => void send()}
              blurOnSubmit={false}
              editable={guidelinesAgreed !== false}
            />
            <Pressable
              onPress={() => void send()}
              disabled={!canSend}
              accessibilityRole="button"
              accessibilityLabel="Send"
              accessibilityState={{ disabled: !canSend }}
              style={({ pressed }) => [
                styles.send,
                !canSend && styles.sendDisabled,
                pressed && styles.pressed,
              ]}
            >
              <Ionicons name="send" size={18} color={canSend ? colors.card : colors.muted} />
            </Pressable>
          </View>
          {sendError ? (
            <Text style={[styles.sendError, { marginBottom: composerBottom }]}>{sendError}</Text>
          ) : null}
        </>
      )}

      <GuidelinesSheet
        visible={active && !paused && guidelinesAgreed === false}
        onAgreed={() => {
          setGuidelinesAgreed(true);
          setSendError(null);
        }}
      />
      <ChatMessageSheet
        visible={menuMessage != null}
        name={otherName}
        body={menuMessage?.body ?? ''}
        onReport={() => {
          setReportMessageId(menuMessage?.id ?? null);
          setMenuMessage(null);
          setReportOpen(true);
        }}
        onBlock={() => {
          setMenuMessage(null);
          setBlockOpen(true);
        }}
        onClose={() => setMenuMessage(null)}
      />
      <BlockPersonSheet
        visible={blockOpen}
        name={otherName}
        busy={blockBusy}
        onBlock={() => void block()}
        onClose={() => setBlockOpen(false)}
      />
      {otherId ? (
        <ReportPersonSheet
          visible={reportOpen}
          name={otherName}
          reportedId={otherId}
          messageId={reportMessageId}
          onSent={(result) => {
            setReportOpen(false);
            setReportMessageId(null);
            showNotice("Thanks. We'll take a look.");
            if (result.blocked) {
              setBlockState('by_me');
              void refreshConnections().catch(() => undefined);
            }
          }}
          onClose={() => {
            setReportOpen(false);
            setReportMessageId(null);
          }}
        />
      ) : null}
    </KeyboardAvoidingView>
  );
}

/**
 * A message's goal, 4 above its bubble on the same side. Tappable only when this person can open
 * the goal; otherwise plain text.
 */
function GoalPill({ title, onPress }: { title: string; onPress?: () => void }) {
  const pill = (
    <View style={styles.goalPill}>
      <Text style={styles.goalPillText} numberOfLines={1}>
        {title}
      </Text>
    </View>
  );
  if (!onPress) {
    return <View style={styles.goalPillWrap}>{pill}</View>;
  }
  return (
    <Pressable
      onPress={onPress}
      hitSlop={{ top: 8, bottom: 6, left: 6, right: 6 }}
      accessibilityRole="button"
      accessibilityLabel={`Open ${title}`}
      style={({ pressed }) => [styles.goalPillWrap, pressed && styles.pressed]}
    >
      {pill}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  kudosLine: {
    alignSelf: 'center',
    textAlign: 'center',
    maxWidth: '86%',
    marginVertical: space.sm,
    fontSize: 13,
    lineHeight: 18,
    color: colors.muted,
  },
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  tabTop: {
    paddingTop: space.xs,
  },
  flex: {
    flex: 1,
  },
  header: {
    height: tap,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    paddingHorizontal: space.lg,
  },
  circle: {
    width: tap,
    height: tap,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.avatar,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 14,
    fontWeight: fonts.bold,
    color: colors.text,
  },
  name: {
    flex: 1,
    fontSize: 17,
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  privacy: {
    fontSize: 13,
    color: colors.muted,
    textAlign: 'center',
    marginTop: space.md,
    paddingHorizontal: space.lg,
  },
  list: {
    paddingHorizontal: space.lg,
    paddingVertical: space.md,
  },
  listEmpty: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  loading: {
    marginTop: space.lg,
  },
  empty: {
    fontSize: 14,
    color: colors.muted,
    textAlign: 'center',
  },
  earlier: {
    minHeight: tap,
    alignItems: 'center',
    justifyContent: 'center',
  },
  earlierText: {
    fontSize: 14,
    fontWeight: fonts.semibold,
    color: colors.blueText,
  },
  bubbleWrap: {
    marginTop: 10,
  },
  wrapMine: {
    alignItems: 'flex-end',
  },
  wrapTheirs: {
    alignItems: 'flex-start',
  },
  bubble: {
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
  },
  bubbleTheirs: {
    maxWidth: 290,
    backgroundColor: colors.fill,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderBottomRightRadius: 20,
    borderBottomLeftRadius: 6,
  },
  bubbleMine: {
    maxWidth: 270,
    backgroundColor: colors.blue,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderBottomRightRadius: 6,
    borderBottomLeftRadius: 20,
  },
  body: {
    fontSize: 15,
    lineHeight: 21,
    color: colors.text,
  },
  bodyMine: {
    color: colors.card,
  },
  toastWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: space.md,
    alignItems: 'center',
  },
  toast: {
    borderRadius: radius.pill,
    backgroundColor: colors.text,
    paddingVertical: space.sm,
    paddingHorizontal: space.lg,
  },
  toastText: {
    fontSize: 14,
    color: colors.card,
  },
  goalPillWrap: {
    maxWidth: 290,
    marginBottom: space.xs,
  },
  goalPill: {
    borderRadius: 12,
    backgroundColor: colors.blueTint,
    paddingVertical: 3,
    paddingHorizontal: 10,
  },
  goalPillText: {
    fontSize: 12,
    fontWeight: fonts.semibold,
    color: colors.blueText,
  },
  chipRow: {
    paddingHorizontal: space.lg,
    marginBottom: space.sm,
    alignItems: 'flex-start',
  },
  chip: {
    maxWidth: '100%',
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.blueTint,
    paddingLeft: space.md,
    paddingRight: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  chipText: {
    flexShrink: 1,
    fontSize: 13,
    fontWeight: fonts.semibold,
    color: colors.blueText,
  },
  paused: {
    fontSize: 13,
    color: colors.muted,
    textAlign: 'center',
    paddingHorizontal: space.lg,
    marginTop: space.md,
  },
  sendError: {
    fontSize: 13,
    color: colors.muted,
    textAlign: 'center',
    paddingHorizontal: space.lg,
  },
  composer: {
    marginHorizontal: 20,
    height: COMPOSER_HEIGHT,
    borderRadius: 26,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    paddingLeft: 18,
    paddingRight: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  input: {
    flex: 1,
    fontSize: 15,
    color: colors.text,
    paddingVertical: 0,
  },
  send: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendDisabled: {
    backgroundColor: colors.fill,
  },
  pressed: {
    opacity: 0.7,
  },
});
