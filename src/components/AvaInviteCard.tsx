import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { AVA_INVITE_COPY } from '../constants/maya/goalChat';
import type { InviteChoice } from '../lib/avaInvite';
import { colors, fonts, radius, space, tap, text } from '../theme';

type Props = {
  choices: { key: InviteChoice; label: string }[];
  onInvite: () => void;
  /** Resolves when booking has opened, or there was nothing to open. */
  onBookCoach: () => Promise<void>;
};

/** Pinned above Done once the goal is saved (slice 15a2-11). */
export function AvaInviteCard({ choices, onInvite, onBookCoach }: Props) {
  const [opening, setOpening] = useState(false);

  const choose = (key: InviteChoice) => {
    if (opening) {
      return;
    }
    if (key === 'invite') {
      onInvite();
      return;
    }
    setOpening(true);
    void onBookCoach().finally(() => setOpening(false));
  };

  return (
    <View style={styles.card}>
      <Text style={styles.ask}>{AVA_INVITE_COPY.ask}</Text>
      <View style={styles.row}>
        {choices.map(({ key, label }) => {
          const busy = key === 'coach' && opening;
          return (
            <Pressable
              key={key}
              onPress={() => choose(key)}
              accessibilityRole="button"
              accessibilityLabel={label}
              accessibilityState={{ busy }}
              style={({ pressed }) => [styles.button, pressed && styles.pressed]}
            >
              {busy ? (
                <ActivityIndicator color={colors.blue} />
              ) : (
                <Text style={styles.buttonText}>{label}</Text>
              )}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: space.sm,
    padding: space.md,
    borderRadius: radius.lg,
    backgroundColor: colors.bg,
  },
  ask: {
    ...text.body,
    color: colors.text,
  },
  row: {
    flexDirection: 'row',
    gap: space.sm,
    marginTop: space.sm,
  },
  button: {
    flex: 1,
    minHeight: tap,
    paddingHorizontal: space.sm,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.outline,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    fontSize: 14,
    fontWeight: fonts.semibold,
    color: colors.blueText,
    textAlign: 'center',
  },
  pressed: {
    opacity: 0.7,
  },
});
