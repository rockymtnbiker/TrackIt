import type { NavigationProp } from '@react-navigation/native';
import { useEffect } from 'react';
import type { CommunityStackParamList } from '../navigation/CommunityStackNavigator';
import { navigationRef } from '../navigation/navigationRef';
import { showGoalAddedToast } from './goalAddedToast';

/** Where coach booking goes when it ends, when it didn't start on People. */
export type BookingReturn = { to: 'home'; addedGoalId: string } | { to: 'wrapUp' };

/**
 * For the first screen of the booking flow. It stays under the later ones, so it is removed however
 * the flow ends (Done, Back or a swipe), and that is when he goes back to where he started. Leaving
 * by the bottom bar instead drops it: he chose where to go.
 */
export function useReturnAfterBooking(
  navigation: NavigationProp<CommunityStackParamList>,
  returnTo: BookingReturn | undefined,
): void {
  useEffect(() => {
    if (!returnTo) {
      return undefined;
    }
    let active = true;
    const offBlur = navigation.getParent()?.addListener('blur', () => {
      active = false;
    });
    const offRemove = navigation.addListener('beforeRemove', () => {
      if (!active) {
        return;
      }
      active = false;
      // After this removal is done.
      setTimeout(() => {
        if (!navigationRef.isReady()) {
          return;
        }
        if (returnTo.to === 'wrapUp') {
          // The Progress tab still has Wrap up on top.
          navigationRef.navigate('Progress');
          return;
        }
        navigationRef.navigate('Today', { screen: 'TodayMain' });
        showGoalAddedToast(returnTo.addedGoalId);
      }, 0);
    });
    return () => {
      offBlur?.();
      offRemove();
    };
  }, [navigation, returnTo]);
}
