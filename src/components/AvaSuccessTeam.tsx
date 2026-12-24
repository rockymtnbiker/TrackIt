import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';
import type { ClosingChoice } from '../lib/mayaGoalClosing';
import { colors, fonts, space } from '../theme';

type Props = {
  choices: ClosingChoice[];
  onInvite: () => void;
  /** Resolves when booking has opened, or he left first. */
  onBookCoach: () => Promise<void>;
  onSkip: () => void;
};

/** The Success Team buttons under Ava's closing message. */
export function AvaSuccessTeam({ choices, onInvite, onBookCoach, onSkip }: Props) {
  const [opening, setOpening] = useState(false);

  const choose = (key: ClosingChoice['key']) => {
    if (key === 'invite') {
      onInvite();
    } else if (key === 'skip') {
      onSkip();
    } else if (!opening) {
      setOpening(true);
      void onBookCoach().finally(() => setOpening(false));
    }
  };

  return choices.map((choice) => {
    const primary = choice.key === 'invite';
    const busy = choice.key === 'coach' && opening;
    return (
      <Pressable
        key={choice.key}
        onPress={() => choose(choice.key)}
        accessibilityRole="button"
        accessibilityState={{ busy }}
        style={({ pressed }) => [
          styles.button,
          primary && styles.primary,
          choice.key === 'coach' && styles.secondary,
          pressed && styles.pressed,
        ]}
      >
        {busy ? (
          <ActivityIndicator color={colors.blue} />
        ) : (
          <>
            <Text style={[styles.buttonText, primary && styles.primaryText]}>{choice.label}</Text>
            <Text style={[styles.buttonLine, primary && styles.primaryLine]}>{choice.line}</Text>
          </>
        )}
      </Pressable>
    );
  });
}

const styles = StyleSheet.create({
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
