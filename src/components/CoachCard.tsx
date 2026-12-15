import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { coachName, SHOW_COACH_CARD } from '../constants/coach';
import {
  formatCallTime,
  getMyActiveCoachBooking,
  type CoachBooking,
} from '../lib/coachBookingApi';
import { getStoredAgeRange, isAdultAgeRange } from '../lib/profileApi';
import { colors, fonts, radius, space, tap, text } from '../theme';

/** What the slot shows: nothing, the coach card (5), or the booked card (24a). */
type SlotState =
  | { kind: 'hidden' }
  | { kind: 'card' }
  | { kind: 'booked'; booking: CoachBooking };

/**
 * The coach slot on People (5, 5b, 24a). Shown with or without partners, only to known adult
 * age ranges, and only while SHOW_COACH_CARD is on. A booked call that hasn't ended shows the
 * booked card instead, so Book a call can't be reached (the database allows one active booking).
 * Re-read each time People gains focus. Copy rules: docs/coach-booking.md.
 */
export function CoachCard({
  onBook,
  onChangeTime,
}: {
  onBook: () => void;
  onChangeTime: (bookingId: string) => void;
}) {
  const [state, setState] = useState<SlotState>({ kind: 'hidden' });

  useFocusEffect(
    useCallback(() => {
      if (!SHOW_COACH_CARD) {
        return undefined;
      }
      let active = true;
      (async () => {
        let next: SlotState = { kind: 'hidden' };
        try {
          if (isAdultAgeRange(await getStoredAgeRange())) {
            const booking = await getMyActiveCoachBooking();
            next = booking ? { kind: 'booked', booking } : { kind: 'card' };
          }
        } catch {
          // Can't read the age range or the booking: keep the slot hidden, never offer a
          // second booking by mistake.
          next = { kind: 'hidden' };
        }
        if (active) {
          setState(next);
        }
      })();
      return () => {
        active = false;
      };
    }, []),
  );

  if (!SHOW_COACH_CARD || state.kind === 'hidden') {
    return null;
  }

  if (state.kind === 'booked') {
    const { booking } = state;
    return (
      <View style={styles.card}>
        <View style={styles.copy}>
          <Text style={styles.label}>ACHIEVEMENT COACH · CALL BOOKED</Text>
          <Text style={styles.title}>{coachName(booking.coachSlug)}</Text>
          {booking.startsAt ? (
            <Text style={styles.time}>{formatCallTime(booking.startsAt)}</Text>
          ) : null}
          <Text style={styles.line}>About: {booking.goalName ?? 'Not sure yet'}</Text>
        </View>
        <Pressable
          onPress={() => onChangeTime(booking.id)}
          accessibilityRole="button"
          accessibilityLabel="Change time"
          style={({ pressed }) => [styles.grayButton, pressed && styles.pressed]}
        >
          <Text style={styles.grayButtonText}>Change time</Text>
        </Pressable>
      </View>
    );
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
  label: {
    ...text.label,
    fontWeight: fonts.semibold,
    letterSpacing: 0.5,
    color: colors.amberText,
  },
  title: {
    ...text.rowTitle,
    color: colors.text,
  },
  time: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: fonts.semibold,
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
  grayButton: {
    minHeight: tap,
    borderRadius: radius.pill,
    backgroundColor: colors.fill,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.lg,
  },
  pressed: {
    opacity: 0.8,
  },
  buttonText: {
    ...text.button,
    color: colors.card,
  },
  grayButtonText: {
    ...text.button,
    color: colors.text,
  },
});
