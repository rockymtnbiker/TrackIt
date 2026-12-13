import { useEffect } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { View } from 'react-native';
import type { CommunityStackParamList } from '../navigation/CommunityStackNavigator';
import { colors } from '../theme';

type Props = NativeStackScreenProps<CommunityStackParamList, 'GroupSection'>;

/**
 * Slice 14g: the group chat is now the Chat tab of the Group screen. This old route opens that
 * tab instead, so any link that still points here keeps working.
 */
export default function GroupScreen({ navigation, route }: Props) {
  const { groupId } = route.params;
  useEffect(() => {
    navigation.replace('Group', { groupId, tab: 'chat' });
  }, [navigation, groupId]);
  return <View style={{ flex: 1, backgroundColor: colors.bg }} />;
}
