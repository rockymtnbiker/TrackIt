import { useLayoutEffect } from 'react';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { PartnerChatPanel } from '../components/PartnerChatPanel';
import type { CommunityStackParamList } from '../navigation/CommunityStackNavigator';

type Props = NativeStackScreenProps<CommunityStackParamList, 'Chat'>;

/**
 * Partner chat as its own screen (board PartnerChat), for the entries that tag a goal ("Message
 * about this goal") or come from the weekly reflection. Slice 14g moved the chat itself into
 * PartnerChatPanel, which is also the Partner screen's Chat tab.
 */
export default function ChatScreen({ navigation, route }: Props) {
  const { connectionId, otherId, otherName, otherLetters, goalId, fromReflection } = route.params;

  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: false });
  }, [navigation]);

  return (
    <PartnerChatPanel
      connectionId={connectionId}
      otherId={otherId}
      otherName={otherName}
      otherLetters={otherLetters}
      goalId={goalId}
      fromReflection={fromReflection}
      active
      header
      onTagCleared={() => navigation.setParams({ goalId: undefined })}
    />
  );
}
