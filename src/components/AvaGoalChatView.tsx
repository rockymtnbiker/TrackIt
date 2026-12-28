import { Ionicons } from '@expo/vector-icons';
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type ComponentRef, type Ref } from 'react';
import {
  Animated,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AVA_CHAT_COPY, AVA_CLOSING_COPY, AVA_SUMMARY_COPY, avaMessagesLeft } from '../constants/maya/goalChat';
import { createChatAnchor } from '../lib/chatAnchor';
import { MAYA_MESSAGE_MAX, MESSAGES_LEFT_NOTE, messagesLeft } from '../lib/mayaGoalChat';
import type { ClosingChoice, MayaClosing } from '../lib/mayaGoalClosing';
import { MayaScrollJump } from '../lib/mayaTurnScroll';
import type { useAvaGoalChat } from '../lib/useAvaGoalChat';
import { colors, fonts, space, tap } from '../theme';
import { withReadableDates } from '../utils/date';
import { AvaGoalSummary, AvaSaveGoal } from './AvaGoalSummary';
import { AvaSuccessTeam } from './AvaSuccessTeam';

type Props = {
  ava: ReturnType<typeof useAvaGoalChat>;
  /** After Done. null while her closing message is on its way. */
  closing: MayaClosing | null;
  /** The Success Team buttons; empty: Done at the top is the way out. */
  choices: ClosingChoice[];
  /** The keyboard covers the sheet's bottom, so the home indicator needs no room. */
  keyboardOpen: boolean;
  onCancel: () => void;
  /** Skip, and the button at the chat's limit: the normal form, with what he has so far. */
  onForm: () => void;
  /** Done at the top, from the first save on. */
  onDone: () => void;
  /** Skip for now, under her closing message. */
  onLeave: () => void;
  onInvite: () => void;
  onBookCoach: () => Promise<void>;
};

/**
 * Ava's goal-creation chat (slices 15a2-2 and 15a2-5), in board 17's style, inside the Create sheet.
 * Everything happens in the thread: the goal summary, and after Done her closing message and the buttons.
 * Save goal is pinned above the input, and saving leaves the chat open.
 * Messages are plain text: nothing in them is ever a link.
 */
export function AvaGoalChatView({
  ava,
  closing,
  choices,
  keyboardOpen,
  onCancel,
  onForm,
  onDone,
  onLeave,
  onInvite,
  onBookCoach,
}: Props) {
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const frameRef = useRef<ComponentRef<typeof View>>(null);
  const threadRef = useRef<ComponentRef<typeof View>>(null);
  const replyRef = useRef<ComponentRef<typeof View>>(null);
  const closingRef = useRef<ComponentRef<typeof View>>(null);
  const [more, setMore] = useState(false);
  const [anchor] = useState(() =>
    createChatAnchor({
      scrollTo: (y) => scrollRef.current?.scrollTo({ y, animated: true }),
      onMore: setMore,
    }),
  );
  /** The line of the summary he is editing. While it is open, only it moves the scroll. */
  const lineRef = useRef<ComponentRef<typeof View> | null>(null);
  /** Off once he scrolls away from that line, until he types in it again. */
  const revealRef = useRef(true);
  const { chat, outgoing, input, phase, review, reviewAt, away, saving, savedGoal, finished } = ava;
  /** Saved, and nothing changed since. */
  const saved = saving === 'saved';
  const everSaved = savedGoal !== null;
  const busy = saving === 'saving';
  const messageCount = chat?.messages.length ?? 0;
  const left = chat ? messagesLeft(chat) : null;
  /** No more messages: no input. */
  const atLimit = phase === 'limit' && !finished;

  /** Scrolls just enough to show the line being edited. */
  const revealLine = () => {
    const line = revealRef.current ? lineRef.current : null;
    line?.measureInWindow((_x, top, _width, height) => {
      frameRef.current?.measureInWindow((_fx, frameTop, _fw, frameHeight) => {
        const below = top + height + space.md - (frameTop + frameHeight);
        const above = frameTop + space.md - top;
        const move = below > 0 ? below : above > 0 ? -above : 0;
        if (move !== 0) {
          anchor.revealBy(move);
        }
      });
    });
  };
  /** Puts the top of her new message under the header. */
  const anchorTo = (bubble: ComponentRef<typeof View> | null) => {
    const thread = threadRef.current;
    if (!bubble || !thread) {
      anchor.follow();
      return;
    }
    anchor.expectReply();
    bubble.measureLayout(
      thread,
      (_left, top) => thread.measure((_x, _y, _width, height) => anchor.replyAt(top, height)),
      () => anchor.follow(),
    );
  };

  // Something new in the thread. A layout effect, so this is decided before the new sizes arrive.
  const seenRef = useRef<{ messageCount: number } | null>(null);
  useLayoutEffect(() => {
    const seen = seenRef.current;
    seenRef.current = { messageCount };
    if (!seen && !outgoing && phase === 'idle') {
      // Opened, or back from the form: the end of the thread, once.
      return;
    }
    lineRef.current = null;
    if (finished) {
      if (closing?.kind === 'message') {
        anchorTo(closingRef.current);
      } else {
        anchor.hold();
      }
    } else if (seen && messageCount > seen.messageCount && !outgoing && replyRef.current) {
      anchorTo(replyRef.current);
    } else {
      anchor.follow();
    }
  }, [messageCount, outgoing, phase, away, finished, closing]);

  // The scroll view is still shrinking when its layout event arrives, so settle again once the
  // keyboard is up.
  const settleRef = useRef(() => {});
  settleRef.current = () => (lineRef.current ? revealLine() : anchor.settle());
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => settleRef.current());
    return () => shown.remove();
  }, []);

  const canSend = phase === 'idle' && !busy && input.trim().length > 0;

  const save = () => {
    lineRef.current = null;
    anchor.hold();
    Keyboard.dismiss();
    void ava.save();
  };

  const summary = review && chat ? (
    <AvaGoalSummary
      // A new summary starts with no line open.
      key={reviewAt}
      review={review}
      fields={chat.fields}
      saving={saving}
      waiting={phase === 'sending'}
      finished={finished}
      onEdit={(change) => {
        revealRef.current = true;
        anchor.hold();
        ava.edit(change);
      }}
      onEditLine={(line, editing) => {
        anchor.hold();
        if (editing) {
          lineRef.current = line;
          revealRef.current = true;
          revealLine();
        } else if (lineRef.current === line) {
          // Not when he has already moved on to another line.
          lineRef.current = null;
        }
      }}
    />
  ) : null;

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        {everSaved ? (
          <View style={styles.headerButton} />
        ) : (
          <Pressable
            onPress={onCancel}
            disabled={busy}
            accessibilityRole="button"
            hitSlop={space.sm}
            style={({ pressed }) => [styles.headerButton, pressed && styles.pressed]}
          >
            <Text style={styles.headerLink}>Cancel</Text>
          </Pressable>
        )}
        <View style={styles.name}>
          <Ionicons name="sparkles" size={20} color={colors.purpleText} />
          <Text style={styles.nameText} accessibilityRole="header">
            Ava
          </Text>
        </View>
        {/* From the first save on, Done: also while her closing message is on its way. */}
        <Pressable
          onPress={everSaved ? onDone : onForm}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel={everSaved ? AVA_CLOSING_COPY.done : 'Skip to the form'}
          hitSlop={space.sm}
          style={({ pressed }) => [
            styles.headerButton,
            styles.headerRight,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.headerLink}>{everSaved ? AVA_CLOSING_COPY.done : AVA_CHAT_COPY.skip}</Text>
        </Pressable>
      </View>

      <View ref={frameRef} style={styles.scroll} collapsable={false}>
        <ScrollView
          ref={scrollRef}
          style={styles.scroll}
          onContentSizeChange={(_width, height) => {
            anchor.onContent(height, lineRef.current !== null);
            if (lineRef.current) {
              revealLine();
            }
          }}
          onLayout={(event) => {
            anchor.onViewport(event.nativeEvent.layout.height, lineRef.current !== null);
            if (lineRef.current) {
              revealLine();
            }
          }}
          onScroll={(event) => anchor.onScroll(event.nativeEvent.contentOffset.y)}
          onScrollBeginDrag={() => {
            revealRef.current = false;
            anchor.onDrag();
          }}
          onScrollEndDrag={anchor.onDragEnd}
          onMomentumScrollEnd={anchor.onScrollEnd}
          scrollEventThrottle={16}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
        >
          {/* The whole content of the scroll view, padding included: her messages are measured in it. */}
          <View
            ref={threadRef}
            collapsable={false}
            style={[styles.content, (finished || (atLimit && !review)) && { paddingBottom: insets.bottom + space.xl }]}
          >
            {chat?.messages.map((message, index) => (
              // Messages are only ever added at the end.
              <Fragment key={index}>
                <AvaBubble
                  boxRef={
                    message.role === 'maya' && index === messageCount - 1 ? replyRef : undefined
                  }
                  mine={message.role === 'user'}
                  text={message.text}
                />
                {index === reviewAt - 1 ? summary : null}
              </Fragment>
            ))}
            {outgoing ? <AvaBubble mine text={outgoing} /> : null}
            {phase === 'sending' ? <AvaTyping /> : null}

            {phase === 'retry' ? (
              <Notice
                text={AVA_CHAT_COPY.retry}
                button={AVA_CHAT_COPY.retryButton}
                onPress={ava.retry}
              />
            ) : null}
            {atLimit ? (
              review ? (
                <Notice text={saved ? AVA_SUMMARY_COPY.limitSaved : AVA_SUMMARY_COPY.limit} />
              ) : (
                <Notice
                  text={AVA_CHAT_COPY.limit}
                  button={AVA_CHAT_COPY.limitButton}
                  onPress={onForm}
                />
              )
            ) : null}
            {away ? (
              <Notice text={saved ? AVA_SUMMARY_COPY.awaySaved : AVA_SUMMARY_COPY.away} />
            ) : null}

            {finished ? (
              closing?.kind === 'message' ? (
                <>
                  <AvaBubble boxRef={closingRef} text={closing.message} />
                  <AvaSuccessTeam
                    choices={choices}
                    onInvite={onInvite}
                    onBookCoach={onBookCoach}
                    onSkip={onLeave}
                  />
                </>
              ) : (
                <AvaTyping />
              )
            ) : (
              <Text style={styles.footer}>{AVA_CHAT_COPY.footer}</Text>
            )}
          </View>
        </ScrollView>
        <MayaScrollJump
          visible={more}
          onPress={anchor.jump}
          bottom={finished || (atLimit && !review) ? undefined : space.sm}
        />
      </View>

      {/* From the first summary until Done, so it never has to be scrolled to. */}
      {review && !finished ? (
        <View
          style={[
            styles.pinned,
            atLimit && {
              paddingBottom: keyboardOpen ? space.md : Math.max(insets.bottom, space.xl),
            },
          ]}
        >
          <AvaSaveGoal
            review={review}
            saving={saving}
            waiting={phase === 'sending'}
            again={everSaved}
            onSave={save}
          />
        </View>
      ) : null}
      {!finished && !atLimit && left !== null && left <= MESSAGES_LEFT_NOTE ? (
        <Text style={styles.left} accessibilityLiveRegion="polite">
          {avaMessagesLeft(left, review !== null && !saved)}
        </Text>
      ) : null}
      {finished || atLimit ? null : (
        <View
          style={[
            styles.composer,
            { marginBottom: keyboardOpen ? space.md : Math.max(insets.bottom, space.xl) },
          ]}
        >
          <TextInput
            value={input}
            onChangeText={ava.setInput}
            editable={!busy}
            multiline
            maxLength={MAYA_MESSAGE_MAX}
            placeholder={AVA_CHAT_COPY.placeholder}
            placeholderTextColor={colors.muted}
            accessibilityLabel="Your message to Ava"
            style={styles.input}
          />
          <Pressable
            onPress={ava.send}
            disabled={!canSend}
            accessibilityRole="button"
            accessibilityLabel="Send"
            accessibilityState={{ disabled: !canSend }}
            hitSlop={space.xs}
            style={({ pressed }) => [
              styles.send,
              !canSend && styles.sendOff,
              pressed && styles.pressed,
            ]}
          >
            <Ionicons name="arrow-up" size={22} color={canSend ? colors.card : colors.muted} />
          </Pressable>
        </View>
      )}
    </View>
  );
}

function AvaBubble({
  mine = false,
  text: words,
  boxRef,
}: {
  mine?: boolean;
  text: string;
  boxRef?: Ref<ComponentRef<typeof View>>;
}) {
  const text = mine ? words : withReadableDates(words);
  return (
    <View
      ref={boxRef}
      style={[styles.bubble, mine ? styles.mine : styles.hers]}
      accessible
      accessibilityLabel={`${mine ? 'You' : 'Ava'}: ${text}`}
    >
      <Text style={[styles.bubbleText, mine && styles.mineText]}>{text}</Text>
    </View>
  );
}

function AvaTyping() {
  const opacity = useRef(new Animated.Value(0.35)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 350, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.35, duration: 350, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);
  return (
    <Animated.View
      style={[styles.bubble, styles.hers, { opacity }]}
      accessible
      accessibilityLabel="Ava is typing"
      accessibilityLiveRegion="polite"
    >
      <Text style={styles.typing}>●  ●  ●</Text>
    </Animated.View>
  );
}

function Notice({
  text,
  button,
  onPress,
}: {
  text: string;
  button?: string;
  onPress?: () => void;
}) {
  return (
    <View style={styles.notice} accessibilityLiveRegion="polite">
      <Text style={styles.noticeText}>{text}</Text>
      {button ? (
        <Pressable
          onPress={onPress}
          accessibilityRole="button"
          style={({ pressed }) => [styles.noticeButton, pressed && styles.pressed]}
        >
          <Text style={styles.noticeButtonText}>{button}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.card,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    minHeight: tap + space.md,
  },
  headerButton: {
    minWidth: 64,
    minHeight: tap,
    justifyContent: 'center',
  },
  headerRight: {
    alignItems: 'flex-end',
  },
  headerLink: {
    fontSize: 16,
    fontWeight: fonts.medium,
    color: colors.blueText,
  },
  name: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.sm,
  },
  nameText: {
    fontSize: 22,
    fontWeight: fonts.bold,
    color: colors.purpleText,
  },
  scroll: {
    flex: 1,
  },
  content: {
    paddingHorizontal: 20,
    paddingTop: space.sm,
    paddingBottom: space.lg,
  },
  bubble: {
    marginTop: 10,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
    borderRadius: 20,
  },
  hers: {
    alignSelf: 'flex-start',
    maxWidth: 290,
    borderBottomLeftRadius: 6,
    backgroundColor: colors.purpleTint,
  },
  mine: {
    alignSelf: 'flex-end',
    maxWidth: 270,
    borderBottomRightRadius: 6,
    backgroundColor: colors.blue,
  },
  bubbleText: {
    fontSize: 15,
    lineHeight: 21,
    color: colors.text,
  },
  mineText: {
    color: colors.card,
  },
  typing: {
    fontSize: 10,
    lineHeight: 21,
    color: colors.purpleText,
  },
  notice: {
    marginTop: space.lg,
    padding: space.lg,
    borderRadius: 16,
    backgroundColor: colors.bg,
  },
  noticeText: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.text,
  },
  noticeButton: {
    minHeight: tap,
    justifyContent: 'center',
    alignSelf: 'flex-start',
    marginTop: space.xs,
  },
  noticeButtonText: {
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.blueText,
  },
  footer: {
    marginTop: 14,
    fontSize: 12,
    lineHeight: 16,
    color: colors.muted,
  },
  left: {
    marginHorizontal: 20,
    marginTop: space.sm,
    fontSize: 13,
    lineHeight: 18,
    color: colors.muted,
    textAlign: 'center',
  },
  pinned: {
    paddingHorizontal: 20,
    paddingTop: space.sm,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    backgroundColor: colors.card,
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    marginHorizontal: 20,
    marginTop: space.sm,
    minHeight: 52,
    paddingLeft: 18,
    paddingRight: 6,
    paddingVertical: 6,
    borderRadius: 26,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
  },
  input: {
    flex: 1,
    maxHeight: 120,
    paddingTop: 9,
    paddingBottom: 9,
    fontSize: 15,
    color: colors.text,
  },
  send: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.blue,
  },
  sendOff: {
    backgroundColor: colors.line,
  },
  pressed: {
    opacity: 0.7,
  },
});
