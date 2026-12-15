import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SHOW_COACH_CARD } from '../constants/coach';
import { getStoredAgeRange, isAdultAgeRange } from '../lib/profileApi';
import { colors, fonts, radius, space, tap, text } from '../theme';

/**
 * The amber coach card on People (screens 5, 5b). Shown with or without partners, only to
 * known adult age ranges (hidden for under_18, prefer_not and no answer), and only while
 * SHOW_COACH_CARD is on. Copy rules: docs/coach-booking.md.
 */
export function CoachCard({ onBook }: { onBook: () => void }) {
  const [adult, setAdult] = useState(false);

  useFocusEffect(
    useCallback(() => {
      if (!SHOW_COACH_CARD) {
        return undefined;
      }
      let active = true;
      getStoredAgeRange()
        .then((age) => {
          if (active) {
            setAdult(isAdultAgeRange(age));
          }
        })
        .catch(() => {
          // Can't read the age range: keep the card hidden.
          if (active) {
            setAdult(false);
          }
        });
      return () => {
        active = false;
      };
    }, []),
  );

  if (!SHOW_COACH_CARD || !adult) {
    return null;
  }

  return (
    <View style={styles.card}>
      <View style={styles.row}>
        <View style={styles.icon}>
          <Ionicons name="arrow-up" size={18} color={colors.card} />
        </View>
        <View style={styles.copy}>
          <Text style={styles.title}>Stuck, slow or just curious? Level up.</Text>
          <Text style={styles.line}>Talk through your next step with a trained achievement coach.</Text>
        </View>
      </View>
      <Pressable
        onPress={onBook}
        accessibilityRole="button"
        accessibilityLabel="Book a call"
        style={({ pressed }) => [styles.button, pressed && styles.pressed]}
      >
        <Text style={styles.buttonText}>Book a call</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.amberTint,
    borderColor: colors.amber,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.card,
    padding: space.lg,
    marginTop: space.md,
    marginBottom: space.sm,
    gap: space.md,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.md,
  },
  icon: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    backgroundColor: colors.amberText,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: {
    flex: 1,
    gap: space.xs,
  },
  title: {
    ...text.rowTitle,
    color: colors.text,
  },
  line: {
    ...text.rowSub,
    color: colors.muted,
  },
  button: {
    minHeight: tap,
    borderRadius: radius.pill,
    backgroundColor: colors.amberText,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.lg,
  },
  pressed: {
    opacity: 0.8,
  },
  buttonText: {
    ...text.button,
    fontWeight: fonts.semibold,
    color: colors.card,
  },
});
