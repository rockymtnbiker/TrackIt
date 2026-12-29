import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { callMinutes, coachName } from '../../constants/coach';
import { formatCallTime, getCoachBooking, type CoachBooking } from '../../lib/coachBookingApi';
import type { CommunityStackParamList } from '../../navigation/CommunityStackNavigator';
import { returnToAvaChat } from '../../navigation/avaChatReturn';
import { useFloatingTabBarHeight } from '../../navigation/FloatingTabBar';
import { colors, fonts, radius, space, text } from '../../theme';

type Props = NativeStackScreenProps<CommunityStackParamList, 'CoachBooked'>;

const POLL_MS = 2000;
const POLL_FOR_MS = 15000;

/**
 * Screen 24: You're booked. Reads the row every 2 seconds for up to 15 seconds, because the
 * Cal.com webhook may lag. Done (the only way out) returns to People, or to Ava's goal chat. Never logs the row.
 */
export default function CoachBookedScreen({ navigation, route }: Props) {
  const { bookingId } = route.params;
  const insets = useSafeAreaInsets();
  const tabBarHeight = useFloatingTabBarHeight();
  // Done is the last item in the scroll; the padding clears the floating bar.
  const bottomPadding = (tabBarHeight > 0 ? tabBarHeight : insets.bottom) + space.xl;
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

  const booked = booking?.status === 'booked' && booking.startsAt != null;
  const done = () => {
    if (!returnToAvaChat(navigation, 'coach')) {
      navigation.popToTop();
    }
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top + space.xxl }]}>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: bottomPadding }]}>
        {booked && booking ? (
          <>
            <Text style={styles.title} accessibilityRole="header">
              You're booked
            </Text>
            <View style={styles.card}>
              <Text style={styles.coach}>Call with {coachName(booking.coachSlug)}</Text>
              <Text style={styles.time}>{formatCallTime(booking.startsAt as string)}</Text>
              <Text style={styles.sub}>{callMinutes(booking.kind)} minute call · video</Text>
              <Text style={styles.about}>About: {booking.goalName ?? 'Not sure yet'}</Text>
            </View>
          </>
        ) : polling ? (
          <ActivityIndicator color={colors.blue} style={styles.spinner} />
        ) : (
          <Text style={styles.waiting}>We're still confirming your booking.</Text>
        )}
        {!polling || booked ? (
          <Pressable
            onPress={done}
            accessibilityRole="button"
            style={({ pressed }) => [styles.done, pressed && styles.pressed]}
          >
            <Text style={styles.doneText}>Done</Text>
          </Pressable>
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
  content: {
    paddingHorizontal: space.lg,
    gap: space.lg,
  },
  title: {
    ...text.screenTitle,
    color: colors.text,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: radius.card,
    padding: space.lg,
    gap: space.xs,
  },
  coach: {
    ...text.rowTitle,
    color: colors.text,
  },
  time: {
    fontSize: 17,
    lineHeight: 22,
    fontWeight: fonts.semibold,
    color: colors.text,
    marginTop: space.xs,
  },
  sub: {
    ...text.rowSub,
    color: colors.muted,
  },
  about: {
    ...text.body,
    color: colors.text,
    marginTop: space.sm,
  },
  spinner: {
    marginTop: space.xl,
  },
  waiting: {
    fontSize: 17,
    lineHeight: 24,
    fontWeight: fonts.medium,
    color: colors.text,
  },
  done: {
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space.sm,
  },
  doneText: {
    fontSize: 16,
    fontWeight: fonts.semibold,
    color: colors.card,
  },
  pressed: {
    opacity: 0.7,
  },
});
