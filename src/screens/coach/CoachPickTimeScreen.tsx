import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useState } from 'react';
import { CalPage } from '../../components/CalPage';
import { useAuth } from '../../context/AuthContext';
import { calBookingUrl } from '../../lib/calBooking';
import { getMyProfile } from '../../lib/profileApi';
import type { CommunityStackParamList } from '../../navigation/CommunityStackNavigator';

type Props = NativeStackScreenProps<CommunityStackParamList, 'CoachPickTime'>;

/**
 * Screen 23: pick a day and time on the Cal.com Level up page. The page gets the name, the
 * account email and the pending row id (trackit_ref), nothing else. The confirmed page replaces
 * this screen with CoachBooked. Back leaves the pending row; the next 23b Continue replaces it.
 */
export default function CoachPickTimeScreen({ navigation, route }: Props) {
  const { bookingId } = route.params;
  const { user } = useAuth();
  const [url, setUrl] = useState<string | null>(null);

  // Name from the profile; the page still opens without it (he types it there).
  useEffect(() => {
    let active = true;
    const email = user?.email ?? '';
    getMyProfile()
      .then((profile) => profile.displayName)
      .catch(() => '')
      .then((name) => {
        if (active) {
          setUrl(calBookingUrl({ bookingId, name, email }));
        }
      });
    return () => {
      active = false;
    };
  }, [bookingId, user?.email]);

  const onConfirmed = useCallback(() => {
    navigation.replace('CoachBooked', { bookingId });
  }, [bookingId, navigation]);

  return <CalPage url={url} onBack={() => navigation.goBack()} onConfirmed={onConfirmed} />;
}
