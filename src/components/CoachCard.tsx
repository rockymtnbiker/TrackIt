import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { coachName, LAUNCH_COACH_SLUG, SHOW_COACH_CARD } from '../constants/coach';
import {
  callEndsAt,
  formatCallDay,
  formatCallTime,
  getMyCoachHistory,
  isCoachWeekFull,
  type CoachBooking,
} from '../lib/coachBookingApi';
import { getStoredAgeRange, isAdultAgeRange } from '../lib/profileApi';
import { colors, fonts, radius, space, tap, text } from '../theme';

/**
 * What the slot shows: nothing, the Level up card (5), the booked card (24a), or the "your
 * Achievement Coach" card after a call has ended.
 */
type SlotState =
  | { kind: 'hidden' }
  | { kind: 'card' }
  | { kind: 'booked'; booking: CoachBooking }
  | { kind: 'coach'; last: CoachBooking };

/**
 * The coach slot on People (5, 5b, 24a, your coach). Shown with or without partners, only to
 * known adult age ranges, and only while SHOW_COACH_CARD is on. Never had a call (cancelled ones
 * don't count): Level up card. A booked call that hasn't ended (first or follow-up): the booked
 * card, so no second booking can start. All calls ended: the "your Achievement Coach" card with
 * Book your next call. Re-read each time People gains focus. Copy rules: docs/coach-booking.md.
 */
export function CoachCard({
  onBook,
  onBookNext,
  onWeekFull,
  onChangeTime,
}: {
  onBook: () => void;
  /** Book your next call: 23b for a follow-up, with the last call's goal preselected. */
  onBookNext: (lastGoalId: string | null) => void;
  /** This week's call times are full: screen 23c instead of 23b. */
  onWeekFull: () => void;
  onChangeTime: (bookingId: string) => void;
}) {
  const [state, setState] = useState<SlotState>({ kind: 'hidden' });
  const [checking, setChecking] = useState(false);
  // The clock the booked card reads; moved on by a timer at each phase change.
  const [now, setNow] = useState(() => new Date());

  // Re-check the booked card when Join call should appear and when the call ends, without
  // leaving People. Long waits are split so a sleeping phone catches up within a minute.
  const booked = state.kind === 'booked' ? state.booking : null;
  useEffect(() => {
    if (!booked) {
      return undefined;
    }
    const wait = msToNextPhase(booked, new Date());
    if (wait === null) {
      return undefined;
    }
    const timer = setTimeout(() => setNow(new Date()), Math.min(wait + 500, 60 * 1000));
    return () => clearTimeout(timer);
  }, [booked, now]);

  // Book a call: 23c when the week is full, else 23b. A failed check lets him continue
  // (fail open; Cal.com enforces the real limit).
  const book = async () => {
    if (checking) {
      return;
    }
    setChecking(true);
    let full = false;
    try {
      full = await isCoachWeekFull(LAUNCH_COACH_SLUG);
    } catch {
      full = false;
    }
    setChecking(false);
    if (full) {
      onWeekFull();
    } else {
      onBook();
    }
  };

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
            const history = await getMyCoachHistory();
            next =
              history.kind === 'upcoming'
                ? { kind: 'booked', booking: history.booking }
                : history.kind === 'past'
                  ? { kind: 'coach', last: history.last }
                  : { kind: 'card' };
          }
        } catch {
          // Can't read the age range or the booking: keep the slot hidden, never offer a
          // second booking by mistake.
          next = { kind: 'hidden' };
        }
        if (active) {
          setNow(new Date());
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

  const phase = state.kind === 'booked' ? callPhase(state.booking, now) : null;

  // A booked call that ends while People is open becomes the "your coach" card.
  const last =
    state.kind === 'coach'
      ? state.last
      : state.kind === 'booked' && phase === 'ended'
        ? state.booking
        : null;
  if (last) {
    const lastAt = last.endsAt ?? last.startsAt;
    return (
      <Section>
        <View style={styles.card}>
          <View style={styles.copy}>
            <Text style={styles.label}>YOUR ACHIEVEMENT COACH</Text>
            <Text style={styles.title}>{coachName(last.coachSlug)}</Text>
            {lastAt ? <Text style={styles.line}>Last call: {formatCallDay(lastAt)}</Text> : null}
          </View>
          <Pressable
            onPress={() => onBookNext(last.goalId)}
            accessibilityRole="button"
            accessibilityLabel="Book your next call"
            style={({ pressed }) => [styles.button, pressed && styles.pressed]}
          >
            <Text style={styles.buttonText}>Book your next call</Text>
          </Pressable>
        </View>
      </Section>
    );
  }

  if (state.kind === 'booked') {
    const { booking } = state;
    return (
      <Section>
        <View style={styles.card}>
          <View style={styles.copy}>
            <Text style={styles.label}>CALL BOOKED</Text>
            <Text style={styles.title}>{coachName(booking.coachSlug)}</Text>
            {booking.startsAt ? (
              <Text style={styles.time}>{formatCallTime(booking.startsAt)}</Text>
            ) : null}
            <Text style={styles.line}>About: {booking.goalName ?? 'Not sure yet'}</Text>
            {phase === 'later' ? (
              <Text style={styles.line}>
                Your link to join will appear here 10 minutes before the call.
              </Text>
            ) : null}
          </View>
          {phase === 'join' && booking.videoUrl ? (
            <Pressable
              onPress={() => void Linking.openURL(booking.videoUrl as string).catch(() => undefined)}
              accessibilityRole="button"
              accessibilityLabel="Join call"
              style={({ pressed }) => [styles.button, pressed && styles.pressed]}
            >
              <Text style={styles.buttonText}>Join call</Text>
            </Pressable>
          ) : null}
          <Pressable
            onPress={() => onChangeTime(booking.id)}
            accessibilityRole="button"
            accessibilityLabel="Change time"
            style={({ pressed }) => [styles.grayButton, pressed && styles.pressed]}
          >
            <Text style={styles.grayButtonText}>Change time</Text>
          </Pressable>
        </View>
      </Section>
    );
  }

  return (
    <Section>
      <View style={styles.card}>
        <View style={styles.row}>
          <View style={styles.icon}>
            <Ionicons name="arrow-up" size={18} color={colors.card} />
          </View>
          <View style={styles.copy}>
            <Text style={styles.title}>Stuck, slow or just curious? Level up.</Text>
            <Text style={styles.line}>Talk through your next step with a trained Achievement Coach.</Text>
          </View>
        </View>
        <Pressable
          onPress={() => void book()}
          disabled={checking}
          accessibilityRole="button"
          accessibilityLabel="Book a call"
          accessibilityState={{ busy: checking }}
          style={({ pressed }) => [styles.button, pressed && styles.pressed]}
        >
          {checking ? (
            <ActivityIndicator color={colors.card} />
          ) : (
            <Text style={styles.buttonText}>Book a call</Text>
          )}
        </Pressable>
      </View>
    </Section>
  );
}

/** Join call opens 10 minutes before the start and stays until the call's end. */
const JOIN_OPENS_MINUTES = 10;
const JOIN_OPENS_MS = JOIN_OPENS_MINUTES * 60 * 1000;

type CallPhase = 'later' | 'join' | 'ended';

/** later: more than 10 minutes away. join: from 10 minutes before until the end. ended: over. */
function callPhase(booking: CoachBooking, now: Date): CallPhase {
  const end = callEndsAt(booking);
  if (booking.status !== 'booked' || (end && end.getTime() <= now.getTime())) {
    return 'ended';
  }
  if (!booking.startsAt) {
    return 'later';
  }
  const opens = new Date(booking.startsAt).getTime() - JOIN_OPENS_MS;
  return now.getTime() >= opens ? 'join' : 'later';
}

/** Milliseconds until the phase next changes (join opens, or the call ends), or null. */
function msToNextPhase(booking: CoachBooking, now: Date): number | null {
  const phase = callPhase(booking, now);
  if (phase === 'ended') {
    return null;
  }
  const target =
    phase === 'later' && booking.startsAt
      ? new Date(booking.startsAt).getTime() - JOIN_OPENS_MS
      : (callEndsAt(booking)?.getTime() ?? null);
  return target === null ? null : Math.max(0, target - now.getTime());
}

/** "ACHIEVEMENT COACH" above the slot, styled like People's other section labels. */
function Section({ children }: { children: ReactNode }) {
  return (
    <View style={styles.section}>
      <View style={styles.sectionRow}>
        <Text style={styles.sectionLabel} accessibilityRole="header">
          ACHIEVEMENT COACH
        </Text>
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    marginTop: space.sm,
    marginBottom: space.lg,
  },
  // Same as People's section rows and labels (PeopleScreen sectionRow, sectionLabel).
  sectionRow: {
    height: tap,
    justifyContent: 'center',
  },
  sectionLabel: {
    fontSize: 13,
    fontWeight: fonts.semibold,
    color: colors.muted,
    letterSpacing: 13 * 0.04,
  },
  card: {
    backgroundColor: colors.amberTint,
    borderColor: colors.amber,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.card,
    padding: space.lg,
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
