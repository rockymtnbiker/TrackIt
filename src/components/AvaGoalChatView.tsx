import { Ionicons } from '@expo/vector-icons';
import { Fragment, useEffect, useRef, type ComponentRef } from 'react';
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
import { AVA_CHAT_COPY, AVA_CLOSING_COPY, AVA_SUMMARY_COPY } from '../constants/maya/goalChat';
import { MAYA_MESSAGE_MAX } from '../lib/mayaGoalChat';
import type { ClosingChoice, MayaClosing } from '../lib/mayaGoalClosing';
import type { useAvaGoalChat } from '../lib/useAvaGoalChat';
import { colors, fonts, space, tap } from '../theme';
import { AvaGoalSummary } from './AvaGoalSummary';
import { AvaSuccessTeam } from './AvaSuccessTeam';

type Props = {
  ava: ReturnType<typeof useAvaGoalChat>;
  /** After the save. null while her closing message is on its way. */
  closing: MayaClosing | null;
  /** The Success Team buttons; empty: Done at the top is the way out. */
  choices: ClosingChoice[];
  /** The keyboard covers the sheet's bottom, so the home indicator needs no room. */
  keyboardOpen: boolean;
  onCancel: () => void;
  /** Skip, and the button at the chat's limit: the normal form, with what he has so far. */
  onForm: () => void;
  onDone: () => void;
  onInvite: () => void;
  onBookCoach: () => Promise<void>;
};

/**
 * Ava's goal-creation chat (slices 15a2-2 and 15a2-5), in board 17's style, inside the Create sheet.
 * Everything happens in the thread: the goal summary with Save, her closing message and the buttons.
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
  onInvite,
  onBookCoach,
}: Props) {
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const frameRef = useRef<ComponentRef<typeof View>>(null);
  const offsetRef = useRef(0);
  /** Follow the end of the thread. Off once he scrolls, or edits a line of the summary. */
  const followRef = useRef(true);
  const lineRef = useRef<ComponentRef<typeof View> | null>(null);
  const { chat, outgoing, input, phase, review, reviewAt, away, saving } = ava;
  const saved = saving === 'saved';
  const busy = saving === 'saving';
  const messageCount = chat?.messages.length ?? 0;

  /** Scrolls just enough to show the line being edited. */
  const revealLine = () => {
    const line = lineRef.current;
    line?.measureInWindow((_x, top, _width, height) => {
      frameRef.current?.measureInWindow((_fx, frameTop, _fw, frameHeight) => {
        const below = top + height + space.md - (frameTop + frameHeight);
        const above = frameTop + space.md - top;
        const move = below > 0 ? below : above > 0 ? -above : 0;
        if (move !== 0) {
          scrollRef.current?.scrollTo({ y: Math.max(0, offsetRef.current + move), animated: true });
        }
      });
    });
  };
  const settle = () => {
    if (lineRef.current) {
      revealLine();
    } else if (followRef.current) {
      scrollRef.current?.scrollToEnd({ animated: true });
    }
  };
  const settleRef = useRef(settle);
  settleRef.current = settle;

  // Something new in the thread: back to its end.
  useEffect(() => {
    followRef.current = true;
    lineRef.current = null;
    settleRef.current();
  }, [messageCount, outgoing, phase, away, saved, closing]);

  // The scroll view is still shrinking when its layout event arrives, so settle again once the
  // keyboard is up.
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () => settleRef.current());
    return () => shown.remove();
  }, []);

  const canSend = phase === 'idle' && !busy && input.trim().length > 0;

  const summary = review && chat ? (
    <AvaGoalSummary
      // A new summary starts with no line open.
      key={reviewAt}
      review={review}
      fields={chat.fields}
      saving={saving}
      waiting={phase === 'sending'}
      onEdit={(change) => {
        followRef.current = false;
        ava.edit(change);
      }}
      onSave={() => {
        Keyboard.dismiss();
        void ava.save();
      }}
      onEditLine={(line, editing) => {
        followRef.current = false;
        if (editing) {
          lineRef.current = line;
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
        {saved ? (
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
        {/* Saved: Done is always here, so waiting for her closing message never holds him. */}
        <Pressable
          onPress={saved ? onDone : onForm}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel={saved ? AVA_CLOSING_COPY.done : 'Skip to the form'}
          hitSlop={space.sm}
          style={({ pressed }) => [
            styles.headerButton,
            styles.headerRight,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.headerLink}>{saved ? AVA_CLOSING_COPY.done : AVA_CHAT_COPY.skip}</Text>
        </Pressable>
      </View>

      <View ref={frameRef} style={styles.scroll} collapsable={false}>
        <ScrollView
          ref={scrollRef}
          style={styles.scroll}
          contentContainerStyle={[
            styles.content,
            saved && { paddingBottom: insets.bottom + space.xl },
          ]}
          onContentSizeChange={settle}
          onLayout={settle}
          onScroll={(event) => {
            offsetRef.current = event.nativeEvent.contentOffset.y;
          }}
          onScrollBeginDrag={() => {
            followRef.current = false;
          }}
          scrollEventThrottle={16}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
        >
          {chat?.messages.map((message, index) => (
            // Messages are only ever added at the end.
            <Fragment key={index}>
              <AvaBubble mine={message.role === 'user'} text={message.text} />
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
          {phase === 'limit' && !saved ? (
            review ? (
              <Notice text={AVA_SUMMARY_COPY.limit} />
            ) : (
              <Notice
                text={AVA_CHAT_COPY.limit}
                button={AVA_CHAT_COPY.limitButton}
                onPress={onForm}
              />
            )
          ) : null}
          {away ? <Notice text={AVA_SUMMARY_COPY.away} /> : null}

          {saved ? (
            closing?.kind === 'message' ? (
              <>
                <AvaBubble text={closing.message} />
                <AvaSuccessTeam
                  choices={choices}
                  onInvite={onInvite}
                  onBookCoach={onBookCoach}
                  onSkip={onDone}
                />
              </>
            ) : (
              <AvaTyping />
            )
          ) : (
            <Text style={styles.footer}>{AVA_CHAT_COPY.footer}</Text>
          )}
        </ScrollView>
      </View>

      {saved ? null : (
        <View
          style={[
            styles.composer,
            { marginBottom: keyboardOpen ? space.md : Math.max(insets.bottom, space.xl) },
          ]}
        >
          <TextInput
            value={input}
            onChangeText={ava.setInput}
            onFocus={() => {
              followRef.current = true;
            }}
            editable={phase !== 'limit' && !busy}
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

function AvaBubble({ mine = false, text }: { mine?: boolean; text: string }) {
  return (
    <View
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
