import { useCallback, useLayoutEffect, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { StyleSheet, View } from 'react-native';
import { listBlockedMembers } from '../lib/blocksApi';
import { GroupChatPanel } from '../components/GroupChatPanel';
import {
  getGroup,
  listGroupMembers,
  type GroupDetail,
  type GroupMember,
} from '../lib/groupsApi';
import type { CommunityStackParamList } from '../navigation/CommunityStackNavigator';
import { useFloatingTabBarHeight } from '../navigation/FloatingTabBar';
import { groupChatKey, markChatOpen } from '../lib/openChat';

type Props = NativeStackScreenProps<CommunityStackParamList, 'GroupSection'>;

/**
 * Slice 14a: the version 1 group chat on its own screen, opened from the Chat row on the group
 * home. Slice 14b moved Members to GroupMembersScreen (board 21d).
 */
export default function GroupScreen({ navigation, route }: Props) {
  const { groupId } = route.params;
  const tabBarHeight = useFloatingTabBarHeight();
  const [group, setGroup] = useState<GroupDetail | null>(null);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [blockedIds, setBlockedIds] = useState<string[]>([]);

  // Slice 17b: no push banner for this group's chat while its chat is on screen.
  useFocusEffect(useCallback(() => markChatOpen(groupChatKey(groupId)), [groupId]));

  const load = useCallback(async () => {
    try {
      const [nextGroup, nextMembers, nextBlocked] = await Promise.all([
        getGroup(groupId),
        listGroupMembers(groupId),
        listBlockedMembers(),
      ]);
      setGroup(nextGroup);
      setMembers(nextMembers);
      setBlockedIds(nextBlocked.map((member) => member.userId));
    } catch {
      // The chat loads its own messages; names and the admin delete fall back until this works.
    }
  }, [groupId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  useLayoutEffect(() => {
    navigation.setOptions({ title: 'Chat' });
  }, [navigation]);

  return (
    <View style={styles.screen}>
      <GroupChatPanel
        groupId={groupId}
        members={members}
        active
        tabBarHeight={tabBarHeight}
        onUnreadCount={() => undefined}
        viewerIsAdmin={group?.role === 'admin'}
        blockedIds={blockedIds}
        onBlocked={(userId) =>
          setBlockedIds((current) => (current.includes(userId) ? current : [...current, userId]))
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#f2f2f7',
  },
});
