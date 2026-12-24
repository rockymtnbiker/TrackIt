import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AVA_CLOSING_COPY } from '../constants/maya/goalChat';
import {
  closingChoices,
  type BookableCall,
  type ClosingChoice,
  type MayaClosing,
} from '../lib/mayaGoalClosing';
import { colors, fonts, space, tap } from '../theme';
import { AvaBubble, AvaTyping } from './AvaGoalChatView';

type Props = {
  goalTitle: string;
  /** null while her message is on its way. */
  closing: MayaClosing | null;
  bookableCall: BookableCall;
  onDone: () => void;
  onInvite: () => void;
  /** Resolves when booking has opened, or he left first. */
  onBookCoach: () => Promise<void>;
};

/**
 * After Save (slice 15a2-4), in the chat's style: her closing message and the Success Team buttons.
 * The goal is already saved, so there is always a way out, also while her message loads.
 */
export function AvaGoalSavedView({
  goalTitle,
  closing,
  bookableCall,
  onDone,
  onInvite,
  onBookCoach,
}: Props) {
  const insets = useSafeAreaInsets();
  const [opening, setOpening] = useState(false);
  const message = closing?.kind === 'message' ? closing : null;
  const choices = closingChoices(message?.showChoice ?? false, bookableCall);

  const choose = (key: ClosingChoice['key']) => {
    if (key === 'invite') {
      onInvite();
    } else if (key === 'skip') {
      onDone();
    } else if (!opening) {
      setOpening(true);
      void onBookCoach().finally(() => setOpening(false));
    }
  };

  return (
    <>
      <View style={styles.header}>
        <View style={styles.headerSide} />
        <View style={styles.name}>
          <Ionicons name="sparkles" size={20} color={colors.purpleText} />
          <Text style={styles.nameText} accessibilityRole="header">
            Ava
          </Text>
        </View>
        {/* At the top while she writes, so the buttons don't land under his finger. */}
        <View style={styles.headerSide}>
          {message ? null : (
            <Pressable
              onPress={onDone}
              accessibilityRole="button"
              hitSlop={space.sm}
              style={({ pressed }) => [styles.headerDone, pressed && styles.pressed]}
            >
              <Text style={styles.headerDoneText}>{AVA_CLOSING_COPY.done}</Text>
            </Pressable>
          )}
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + space.xl }]}
      >
        <View style={styles.saved}>
          <Ionicons name="checkmark-circle" size={22} color={colors.green} />
          <View style={styles.savedText}>
            <Text style={styles.savedLabel}>{AVA_CLOSING_COPY.saved}</Text>
            <Text style={styles.savedTitle}>{goalTitle}</Text>
          </View>
        </View>

        {message ? <AvaBubble text={message.message} /> : <AvaTyping />}

        {choices.map((choice) => {
          const primary = choice.key === 'invite';
          return (
            <Pressable
              key={choice.key}
              onPress={() => choose(choice.key)}
              accessibilityRole="button"
              accessibilityState={{ busy: choice.key === 'coach' && opening }}
              style={({ pressed }) => [
                styles.button,
                primary && styles.primary,
                choice.key === 'coach' && styles.secondary,
                pressed && styles.pressed,
              ]}
            >
              {choice.key === 'coach' && opening ? (
                <ActivityIndicator color={colors.blue} />
              ) : (
                <>
                  <Text style={[styles.buttonText, primary && styles.primaryText]}>
                    {choice.label}
                  </Text>
                  <Text style={[styles.buttonLine, primary && styles.primaryLine]}>
                    {choice.line}
                  </Text>
                </>
              )}
            </Pressable>
          );
        })}

        {message && choices.length === 0 ? (
          <Pressable
            onPress={onDone}
            accessibilityRole="button"
            style={({ pressed }) => [styles.button, styles.primary, pressed && styles.pressed]}
          >
            <Text style={[styles.buttonText, styles.primaryText]}>{AVA_CLOSING_COPY.done}</Text>
          </Pressable>
        ) : null}
      </ScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.lg,
    paddingTop: space.sm,
    minHeight: tap + space.md,
  },
  headerSide: {
    width: 64,
  },
  headerDone: {
    minHeight: tap,
    justifyContent: 'center',
    alignItems: 'flex-end',
  },
  headerDoneText: {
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
  content: {
    paddingHorizontal: 20,
    paddingTop: space.sm,
  },
  saved: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderRadius: 16,
    backgroundColor: colors.greenTint,
  },
  savedText: {
    flex: 1,
  },
  savedLabel: {
    fontSize: 13,
    color: colors.greenText,
  },
  savedTitle: {
    fontSize: 16,
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  button: {
    minHeight: 60,
    marginTop: space.md,
    paddingVertical: space.sm,
    paddingHorizontal: space.lg,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary: {
    marginTop: space.xl,
    backgroundColor: colors.blue,
  },
  secondary: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.outline,
  },
  buttonText: {
    fontSize: 16,
    fontWeight: fonts.semibold,
    color: colors.text,
    textAlign: 'center',
  },
  primaryText: {
    color: colors.card,
  },
  buttonLine: {
    fontSize: 13,
    lineHeight: 18,
    color: colors.muted,
    textAlign: 'center',
  },
  primaryLine: {
    color: colors.blueTint,
  },
  pressed: {
    opacity: 0.7,
  },
});
