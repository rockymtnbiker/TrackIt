import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useState } from 'react';
import { CalPage } from '../../components/CalPage';
import { useAuth } from '../../context/AuthContext';
import { callTitle, LAUNCH_COACH_SLUG } from '../../constants/coach';
import { calBookingUrl } from '../../lib/calBooking';
import { getCoachBooking } from '../../lib/coachBookingApi';
import { getMyProfile } from '../../lib/profileApi';
import type { CommunityStackParamList } from '../../navigation/CommunityStackNavigator';

type Props = NativeStackScreenProps<CommunityStackParamList, 'CoachPickTime'>;

/**
 * Screen 23: pick a day and time on the coach's Cal.com page: Level up for a first call, the
 * coaching-call event ("Coaching call") for a follow-up (the coach the server put on the pending row). The page gets the name, the
 * account email and the pending row id (trackit_ref), nothing else. The confirmed page replaces
 * this screen with CoachBooked. Back leaves the pending row; the next 23b Continue replaces it.
 */
export default function CoachPickTimeScreen({ navigation, route }: Props) {
  const { bookingId } = route.params;
  const kind = route.params.kind ?? 'first';
  const { user } = useAuth();
  const [url, setUrl] = useState<string | null>(null);

  // Name from the profile; the page still opens without it (he types it there).
  useEffect(() => {
    let active = true;
    const email = user?.email ?? '';
    Promise.all([
      getMyProfile()
        .then((profile) => profile.displayName)
        .catch(() => ''),
      // The coach the server chose for this row; the launch coach if it can't be read.
      getCoachBooking(bookingId)
        .then((booking) => booking?.coachSlug ?? LAUNCH_COACH_SLUG)
        .catch(() => LAUNCH_COACH_SLUG),
    ]).then(([name, coachSlug]) => {
      if (active) {
        setUrl(calBookingUrl({ bookingId, coachSlug, kind, name, email }));
      }
    });
    return () => {
      active = false;
    };
  }, [bookingId, kind, user?.email]);

  const onConfirmed = useCallback(() => {
    navigation.replace('CoachBooked', { bookingId });
  }, [bookingId, navigation]);

  return (
    <CalPage
      title={callTitle(kind)}
      url={url}
      onBack={() => navigation.goBack()}
      onConfirmed={onConfirmed}
    />
  );
}
