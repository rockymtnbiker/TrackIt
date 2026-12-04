import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import BlockedScreen from '../BlockedScreen';
import ProfileScreen from '../ProfileScreen';
import type { YouStackParamList } from '../../navigation/YouStackNavigator';
import { BackCircleFrame } from './BackCircleFrame';

// TEMP: version 1 screens opened from Settings, shown as they are inside the You stack so back
// returns to Settings. Blocked people is replaced in the People slice, Notifications in slice 17.

export function BlockedPeopleScreen() {
  return (
    <BackCircleFrame title="Blocked people">
      <BlockedScreen />
    </BackCircleFrame>
  );
}

type NotificationsProps = NativeStackScreenProps<YouStackParamList, 'Notifications'>;

/** Version 1's settings screen. Its links stay inside the You stack where a screen exists here. */
export function NotificationsScreen({ navigation }: NotificationsProps) {
  const links = {
    navigate: (
      screen: 'DeleteAccount' | 'Goal' | 'HowItWorks' | 'Learn' | 'CommunityGuidelines' | 'BlockedMembers',
      params?: { goalId: string; editReminder?: boolean },
    ) => {
      switch (screen) {
        case 'BlockedMembers':
          navigation.navigate('Blocked');
          return;
        case 'DeleteAccount':
          navigation.navigate('DeleteAccount');
          return;
        case 'CommunityGuidelines':
          navigation.navigate('CommunityGuidelines');
          return;
        case 'Learn':
        case 'HowItWorks':
          navigation.navigate('LearnVideos');
          return;
        case 'Goal':
          // A goal's reminder: version 1's goal screen lives in the Plan stack, as before.
          if (params) {
            navigation.getParent()?.navigate('Goals', { screen: 'Goal', params, initial: false });
          }
          return;
      }
    },
  };
  return (
    <BackCircleFrame title="Notifications">
      <ProfileScreen navigation={links} />
    </BackCircleFrame>
  );
}
