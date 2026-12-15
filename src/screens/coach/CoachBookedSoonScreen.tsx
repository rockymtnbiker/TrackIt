import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getCoachBooking, type CoachBooking } from '../../lib/coachBookingApi';
import type { CommunityStackParamList } from '../../navigation/CommunityStackNavigator';
import { colors, fonts, radius, space, tap, text } from '../../theme';

type Props = NativeStackScreenProps<CommunityStackParamList, 'CoachBooked'>;

const POLL_MS = 2000;
const POLL_FOR_MS = 15000;

/**
 * Temporary booked screen (coach booking step 4); step 5 replaces it with screens 24 and 24a.
 * Reads the row by id every 2 seconds for up to 15 seconds, because the Cal.com webhook may lag.
 * Never logs the row.
 */
export default function CoachBookedSoonScreen({ navigation, route }: Props) {
  const { bookingId } = route.params;
  const insets = useSafeAreaInsets();
  const [booking, setBooking] = useState<CoachBooking | null>(null);
  const [polling, setPolling] = useState(true);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const startedAt = Date.now();

    const check = async () => {
      let row: CoachBooking | null = null;
      try {
        row = await getCoachBooking(bookingId);
      } catch {
        row = null;
      }
      if (!active) {
        return;
      }
      if (row) {
        setBooking(row);
      }
      const settled = row !== null && row.status !== 'pending';
      if (settled || Date.now() - startedAt >= POLL_FOR_MS) {
        setPolling(false);
        return;
      }
      timer = setTimeout(() => void check(), POLL_MS);
    };
    void check();

    return () => {
      active = false;
      if (timer) {
        clearTimeout(timer);
      }
    };
  }, [bookingId]);

  const stillPending = !polling && (booking === null || booking.status === 'pending');

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <Pressable
        onPress={() => navigation.goBack()}
        accessibilityRole="button"
        accessibilityLabel="Back"
        style={({ pressed }) => [styles.back, pressed && styles.pressed]}
      >
        <Ionicons name="chevron-back" size={22} color={colors.text} />
      </Pressable>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title} accessibilityRole="header">
          You're booked.
        </Text>
        {polling ? <ActivityIndicator color={colors.blue} style={styles.spinner} /> : null}
        {stillPending ? (
          <Text style={styles.line}>We're still confirming your booking.</Text>
        ) : null}
        {booking ? (
          <View style={styles.facts}>
            <Text style={styles.line} selectable>
              Status: {booking.status}
            </Text>
            <Text style={styles.line} selectable>
              Starts at: {booking.startsAt ?? 'not set yet'}
            </Text>
            <Text style={styles.line} selectable>
              Video: {booking.videoUrl ?? 'not set yet'}
            </Text>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  back: {
    width: tap,
    height: tap,
    borderRadius: radius.pill,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: space.lg,
    marginTop: space.sm,
  },
  pressed: {
    opacity: 0.7,
  },
  content: {
    paddingHorizontal: space.lg,
    paddingTop: space.xl,
    gap: space.md,
  },
  title: {
    ...text.screenTitle,
    color: colors.text,
  },
  spinner: {
    alignSelf: 'flex-start',
  },
  facts: {
    gap: space.xs,
  },
  line: {
    fontSize: 15,
    lineHeight: 21,
    fontWeight: fonts.regular,
    color: colors.text,
  },
});
