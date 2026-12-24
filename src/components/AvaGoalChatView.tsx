import { Ionicons } from '@expo/vector-icons';
import { useEffect, useRef, type ComponentRef } from 'react';
import { Animated, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AVA_CHAT_COPY, AVA_REVIEW_COPY } from '../constants/maya/goalChat';
import { MAYA_MESSAGE_MAX } from '../lib/mayaGoalChat';
import type { useAvaGoalChat } from '../lib/useAvaGoalChat';
import { colors, fonts, space, tap } from '../theme';

type Props = {
  ava: ReturnType<typeof useAvaGoalChat>;
  /** The keyboard covers the sheet's bottom, so the home indicator needs no room. */
  keyboardOpen: boolean;
  onCancel: () => void;
  /** Skip, and the button at the chat's limit: the normal form, with what he has so far. */
  onForm: () => void;
};

/**
 * Ava's goal-creation chat (slice 15a2-2), in board 17's style, inside the Create sheet. Messages
 * are plain text: nothing in them is ever a link.
 */
export function AvaGoalChatView({ ava, keyboardOpen, onCancel, onForm }: Props) {
  const insets = useSafeAreaInsets();
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const { chat, outgoing, input, phase } = ava;
  const toEnd = () => scrollRef.current?.scrollToEnd({ animated: true });
  // The scroll view is still shrinking when its layout event arrives, so go to the end again once
  // the keyboard is up.
  useEffect(() => {
    const shown = Keyboard.addListener('keyboardDidShow', () =>
      scrollRef.current?.scrollToEnd({ animated: true }),
    );
    return () => shown.remove();
  }, []);
  const canSend = phase === 'idle' && input.trim().length > 0;

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Pressable
          onPress={onCancel}
          accessibilityRole="button"
          hitSlop={space.sm}
          style={({ pressed }) => [styles.headerButton, pressed && styles.pressed]}
        >
          <Text style={styles.headerLink}>Cancel</Text>
        </Pressable>
        <View style={styles.name}>
          <Ionicons name="sparkles" size={20} color={colors.purpleText} />
          <Text style={styles.nameText} accessibilityRole="header">
            Ava
          </Text>
        </View>
        <Pressable
          onPress={onForm}
          accessibilityRole="button"
          accessibilityLabel="Skip to the form"
          hitSlop={space.sm}
          style={({ pressed }) => [
            styles.headerButton,
            styles.headerRight,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.headerLink}>{AVA_CHAT_COPY.skip}</Text>
        </Pressable>
      </View>

      <ScrollView
        ref={scrollRef}
        style={styles.scroll}
        contentContainerStyle={styles.content}
        onContentSizeChange={toEnd}
        onLayout={toEnd}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        {chat?.messages.map((message, index) => (
          // Messages are only ever added at the end.
          <AvaBubble key={index} mine={message.role === 'user'} text={message.text} />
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
        {phase === 'limit' ? (
          <Notice text={AVA_CHAT_COPY.limit} button={AVA_CHAT_COPY.limitButton} onPress={onForm} />
        ) : null}

        {chat?.readyToConfirm && phase !== 'sending' ? (
          <Pressable
            onPress={ava.review}
            accessibilityRole="button"
            style={({ pressed }) => [styles.reviewButton, pressed && styles.pressed]}
          >
            <Text style={styles.reviewText}>{AVA_REVIEW_COPY.open}</Text>
          </Pressable>
        ) : null}

        <Text style={styles.footer}>{AVA_CHAT_COPY.footer}</Text>
      </ScrollView>

      <View
        style={[
          styles.composer,
          { marginBottom: keyboardOpen ? space.md : Math.max(insets.bottom, space.xl) },
        ]}
      >
        <TextInput
          value={input}
          onChangeText={ava.setInput}
          editable={phase !== 'limit'}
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
    </View>
  );
}

export function AvaBubble({ mine = false, text }: { mine?: boolean; text: string }) {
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

export function AvaTyping() {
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
  button: string;
  onPress: () => void;
}) {
  return (
    <View style={styles.notice} accessibilityLiveRegion="polite">
      <Text style={styles.noticeText}>{text}</Text>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        style={({ pressed }) => [styles.noticeButton, pressed && styles.pressed]}
      >
        <Text style={styles.noticeButtonText}>{button}</Text>
      </Pressable>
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
  reviewButton: {
    minHeight: 52,
    marginTop: space.lg,
    borderRadius: 26,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reviewText: {
    fontSize: 16,
    fontWeight: fonts.semibold,
    color: colors.card,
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
