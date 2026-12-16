import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useRef, useState } from 'react';
import { CalPage } from '../../components/CalPage';
import { callTitle } from '../../constants/coach';
import { getCoachBooking } from '../../lib/coachBookingApi';
import type { CommunityStackParamList } from '../../navigation/CommunityStackNavigator';

type Props = NativeStackScreenProps<CommunityStackParamList, 'CoachChangeTime'>;

const POLL_MS = 2000;
const POLL_FOR_MS = 15000;

/**
 * Change time (24a): Cal.com's reschedule page for the booking (row reschedule_url,
 * https://cal.com/reschedule/{uid}, which Cal.com sends on to the call's own event page,
 * Level up or coaching-call, with rescheduleUid). Cancelling stays on Cal.com's own page. When the new time (or a cancel) is
 * confirmed, wait for the webhook to update the row (every 2 seconds, up to 15), then back to
 * People, where the card re-reads the row. Never logs the URL or the row.
 */
export default function CoachChangeTimeScreen({ navigation, route }: Props) {
  const { bookingId } = route.params;
  const [url, setUrl] = useState<string | null>(null);
  const [waiting, setWaiting] = useState(false);
  const [title, setTitle] = useState('Level up');
  const originalStart = useRef<string | null>(null);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    getCoachBooking(bookingId)
      .then((booking) => {
        if (!active) {
          return;
        }
        if (!booking?.rescheduleUrl) {
          // Nothing to change (no link yet, or the row is gone): back to People.
          navigation.goBack();
          return;
        }
        originalStart.current = booking.startsAt;
        setTitle(callTitle(booking.kind));
        setUrl(booking.rescheduleUrl);
      })
      .catch(() => {
        if (active) {
          navigation.goBack();
        }
      });
    return () => {
      active = false;
    };
  }, [bookingId, navigation]);

  const onConfirmed = useCallback(() => {
    setWaiting(true);
    const startedAt = Date.now();
    const check = async () => {
      let moved = false;
      try {
        const booking = await getCoachBooking(bookingId);
        // A new time, or a cancel made on Cal.com's page (which also ends on /booking/).
        moved =
          booking !== null &&
          (booking.startsAt !== originalStart.current || booking.status !== 'booked');
      } catch {
        moved = false;
      }
      if (!mounted.current) {
        return;
      }
      if (moved || Date.now() - startedAt >= POLL_FOR_MS) {
        navigation.popToTop();
        return;
      }
      setTimeout(() => void check(), POLL_MS);
    };
    void check();
  }, [bookingId, navigation]);

  return (
    <CalPage
      title={title}
      url={url}
      busy={waiting}
      onBack={() => navigation.goBack()}
      onConfirmed={onConfirmed}
    />
  );
}
