import { useCallback, useLayoutEffect, useMemo, useState } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { blockMember, listBlockedMembers } from '../lib/blocksApi';
import { GroupChatPanel } from '../components/GroupChatPanel';
import {
  countMyGroupCopies,
  getGroup,
  GROUP_LAST_ADMIN,
  groupErrorMessage,
  leaveGroup,
  listGroupMembers,
  removeMember,
  setMemberRole,
  type GroupDetail,
  type GroupMember,
} from '../lib/groupsApi';
import type { CommunityStackParamList } from '../navigation/CommunityStackNavigator';
import { useFloatingTabBarHeight } from '../navigation/FloatingTabBar';
import { useAuth } from '../context/AuthContext';
import { groupChatKey, markChatOpen } from '../lib/openChat';

type Props = NativeStackScreenProps<CommunityStackParamList, 'GroupSection'>;

/**
 * Slice 14a: the version 1 group Chat and Members content, each on its own screen, opened from
 * the Chat and Members rows on the group home. The old tabs, the Progress tab and "Choose goals
 * to share" are no longer reachable. Slice 14b restyles Members.
 */
export default function GroupScreen({ navigation, route }: Props) {
  const { groupId, section } = route.params;
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const tabBarHeight = useFloatingTabBarHeight();
  const [group, setGroup] = useState<GroupDetail | null>(null);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [blockedIds, setBlockedIds] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<GroupMember | null>(null);

  // Slice 17b: no push banner for this group's chat while its chat is on screen.
  useFocusEffect(
    useCallback(
      () => (section === 'chat' ? markChatOpen(groupChatKey(groupId)) : undefined),
      [section, groupId],
    ),
  );

  const load = useCallback(async () => {
    setError(null);
    try {
      const [nextGroup, nextMembers, nextBlocked] = await Promise.all([
        getGroup(groupId),
        listGroupMembers(groupId),
        listBlockedMembers(),
      ]);
      setGroup(nextGroup);
      setMembers(nextMembers);
      setBlockedIds(nextBlocked.map((member) => member.userId));
    } catch (cause) {
      setError(groupErrorMessage(cause, 'Could not load this group.'));
    } finally {
      setLoading(false);
    }
  }, [groupId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  useLayoutEffect(() => {
    navigation.setOptions({ title: section === 'chat' ? 'Chat' : 'Members' });
  }, [navigation, section]);

  const fail = (cause: unknown) => {
    const message = groupErrorMessage(cause, 'Could not update the group.');
    if (message === GROUP_LAST_ADMIN) {
      Alert.alert(GROUP_LAST_ADMIN);
      return;
    }
    Alert.alert(message);
  };

  const finishLeave = (keepCopies: boolean) => {
    void (async () => {
      try {
        await leaveGroup(groupId, keepCopies);
        navigation.popToTop();
      } catch (cause) {
        fail(cause);
      }
    })();
  };

  const leave = () => {
    void (async () => {
      let copies = 0;
      try {
        copies = await countMyGroupCopies(groupId);
      } catch {
        copies = 0;
      }
      if (copies > 0 && group) {
        Alert.alert(`What should happen to your ${copies} goals from ${group.name}?`, undefined, [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Keep them as my own goals', onPress: () => finishLeave(true) },
          { text: 'Remove them', style: 'destructive', onPress: () => finishLeave(false) },
        ]);
        return;
      }
      Alert.alert('Leave group', undefined, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Leave group', style: 'destructive', onPress: () => finishLeave(true) },
      ]);
    })();
  };

  const orderedMembers = useMemo(() => {
    const mine = members.filter((member) => member.userId === user?.id);
    const rest = members.filter((member) => member.userId !== user?.id);
    return [...mine, ...rest];
  }, [members, user?.id]);

  const changeRole = async (member: GroupMember, role: 'admin' | 'member') => {
    setSelected(null);
    try {
      await setMemberRole(groupId, member.userId, role);
      await load();
    } catch (cause) {
      fail(cause);
    }
  };

  const blockFromMembers = (member: GroupMember) => {
    setSelected(null);
    void (async () => {
      try {
        await blockMember(member.userId);
        setBlockedIds((current) => (current.includes(member.userId) ? current : [...current, member.userId]));
      } catch (cause) {
        fail(cause);
      }
    })();
  };

  const confirmRemove = (member: GroupMember) => {
    setSelected(null);
    Alert.alert('Remove from group', `Remove ${member.displayName} from this group?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove from group',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            try {
              await removeMember(groupId, member.userId);
              await load();
            } catch (cause) {
              fail(cause);
            }
          })();
        },
      },
    ]);
  };

  if (section === 'chat') {
    return (
      <View style={styles.screen}>
        <View style={styles.chatHost}>
          <GroupChatPanel
            groupId={groupId}
            members={members}
            active
            tabBarHeight={tabBarHeight}
            onUnreadCount={() => undefined}
            chatAdminsOnly={group?.chatAdminsOnly === true}
            viewerIsAdmin={group?.role === 'admin'}
            blockedIds={blockedIds}
            onBlocked={(userId) =>
              setBlockedIds((current) => (current.includes(userId) ? current : [...current, userId]))
            }
          />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      {loading && !group ? (
        <ActivityIndicator color="#007aff" style={styles.loading} />
      ) : error && !group ? (
        <View style={styles.soon}>
          <Text style={styles.error}>{error}</Text>
          <Pressable onPress={() => void load()} accessibilityRole="button" accessibilityLabel="Retry">
            <Text style={styles.link}>Retry</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView style={styles.membersScroll} contentContainerStyle={{ paddingBottom: 32 + tabBarHeight }}>
          <View style={styles.card}>
            {orderedMembers.map((member, index) => {
              const mine = member.userId === user?.id;
              const name = mine ? 'You' : member.displayName;
              return (
                <View key={member.userId}>
                  {index > 0 ? <View style={styles.separator} /> : null}
                  <View style={styles.memberBlock}>
                    <View style={styles.memberRow}>
                      <View style={styles.memberText}>
                        <View style={styles.memberTitle}>
                          <Text style={styles.memberName} numberOfLines={1}>
                            {name}
                          </Text>
                          {member.role === 'admin' ? <Text style={styles.adminLabel}>Admin</Text> : null}
                        </View>
                      </View>
                      {!mine && (group?.role === 'admin' || !blockedIds.includes(member.userId)) ? (
                        <Pressable
                          onPress={() => setSelected(member)}
                          hitSlop={8}
                          style={({ pressed }) => [styles.more, pressed && styles.pressed]}
                          accessibilityRole="button"
                          accessibilityLabel={`Actions for ${member.displayName}`}
                        >
                          <Text style={styles.moreText}>…</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                </View>
              );
            })}
          </View>
          <Pressable
            onPress={leave}
            style={({ pressed }) => [styles.leave, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Leave group"
          >
            <Text style={styles.leaveText}>Leave group</Text>
          </Pressable>
        </ScrollView>
      )}

      <Modal visible={selected != null} transparent animationType="fade" onRequestClose={() => setSelected(null)}>
        <Pressable style={styles.overlay} onPress={() => setSelected(null)}>
          <Pressable style={[styles.sheet, { paddingBottom: insets.bottom + 16 }]} onPress={() => undefined}>
            {selected ? (
              <>
                <Text style={styles.sheetTitle}>{selected.displayName}</Text>
                {group?.role === 'admin' ? (
                  <>
                    {selected.role === 'member' ? (
                      <Pressable
                        onPress={() => void changeRole(selected, 'admin')}
                        style={({ pressed }) => [styles.sheetRow, pressed && styles.pressed]}
                        accessibilityRole="button"
                        accessibilityLabel="Make admin"
                      >
                        <Text style={styles.sheetLabel}>Make admin</Text>
                      </Pressable>
                    ) : group.everyoneAdmin ? null : (
                      <Pressable
                        onPress={() => void changeRole(selected, 'member')}
                        style={({ pressed }) => [styles.sheetRow, pressed && styles.pressed]}
                        accessibilityRole="button"
                        accessibilityLabel="Remove admin"
                      >
                        <Text style={styles.sheetLabel}>Remove admin</Text>
                      </Pressable>
                    )}
                    <Pressable
                      onPress={() => confirmRemove(selected)}
                      style={({ pressed }) => [styles.sheetRow, pressed && styles.pressed]}
                      accessibilityRole="button"
                      accessibilityLabel="Remove from group"
                    >
                      <Text style={styles.destructive}>Remove from group</Text>
                    </Pressable>
                  </>
                ) : null}
                {!blockedIds.includes(selected.userId) ? (
                  <Pressable
                    onPress={() => blockFromMembers(selected)}
                    style={({ pressed }) => [styles.sheetRow, pressed && styles.pressed]}
                    accessibilityRole="button"
                    accessibilityLabel={`Block ${selected.displayName}`}
                  >
                    <Text style={styles.sheetLabel}>Block {selected.displayName}</Text>
                  </Pressable>
                ) : null}
              </>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#f2f2f7',
  },
  tabs: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#e5e5ea',
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    paddingTop: 12,
  },
  tabLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  unreadBadge: {
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    paddingHorizontal: 5,
    backgroundColor: '#007aff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadBadgeText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '700',
  },
  chatHost: {
    flex: 1,
  },
  chatHidden: {
    display: 'none',
  },
  membersScroll: {
    flex: 1,
  },
  tabText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#6B6B70',
  },
  tabTextOn: {
    color: '#007aff',
  },
  tabLine: {
    marginTop: 10,
    height: 2,
    alignSelf: 'stretch',
    backgroundColor: 'transparent',
  },
  tabLineOn: {
    backgroundColor: '#007aff',
  },
  loading: {
    marginTop: 32,
  },
  soon: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  soonText: {
    fontSize: 17,
    color: '#6B6B70',
  },
  card: {
    backgroundColor: '#fff',
    marginTop: 16,
  },
  memberBlock: {
    paddingBottom: 8,
  },
  memberRow: {
    minHeight: 48,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  memberText: {
    flex: 1,
    gap: 2,
  },
  memberTitle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  memberName: {
    flexShrink: 1,
    fontSize: 17,
    color: '#111',
  },
  sharedCount: {
    fontSize: 13,
    color: '#6B6B70',
  },
  chooseHit: {
    alignSelf: 'flex-start',
    marginLeft: 16,
    marginBottom: 4,
  },
  choose: {
    fontSize: 15,
    fontWeight: '600',
    color: '#007aff',
  },
  more: {
    minWidth: 32,
    minHeight: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreText: {
    fontSize: 22,
    fontWeight: '700',
    color: '#111',
  },
  adminLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#6B46C1',
  },
  separator: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: '#e5e5ea',
    marginLeft: 16,
  },
  leave: {
    marginTop: 24,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  leaveText: {
    fontSize: 17,
    fontWeight: '600',
    color: '#ff3b30',
  },
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.4)',
  },
  dismiss: {
    flex: 1,
  },
  sheet: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingTop: 8,
  },
  sheetRow: {
    minHeight: 48,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  sheetCopy: {
    flex: 1,
    paddingVertical: 8,
  },
  sheetLabel: {
    flex: 1,
    fontSize: 17,
    color: '#111',
  },
  sheetSwitchLabel: {
    fontSize: 17,
    color: '#111',
  },
  sheetHint: {
    marginTop: 4,
    fontSize: 13,
    lineHeight: 18,
    color: '#6B6B70',
  },
  sheetTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#111',
    paddingHorizontal: 20,
    paddingVertical: 12,
  },
  destructive: {
    fontSize: 17,
    color: '#ff3b30',
  },
  hint: {
    fontSize: 15,
    color: '#6B6B70',
    paddingHorizontal: 20,
  },
  input: {
    marginHorizontal: 20,
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 17,
    color: '#111',
  },
  code: {
    fontSize: 36,
    fontWeight: '700',
    letterSpacing: 2,
    textAlign: 'center',
    color: '#111',
    marginVertical: 8,
  },
  primary: {
    marginHorizontal: 20,
    marginTop: 12,
    backgroundColor: '#007aff',
    borderRadius: 12,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryText: {
    color: '#fff',
    fontSize: 17,
    fontWeight: '600',
  },
  secondary: {
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: {
    color: '#007aff',
    fontSize: 17,
    fontWeight: '600',
  },
  danger: {
    marginHorizontal: 20,
    marginTop: 12,
    backgroundColor: '#ff3b30',
    borderRadius: 12,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: {
    opacity: 0.5,
  },
  error: {
    fontSize: 14,
    color: '#c62828',
    paddingHorizontal: 20,
  },
  link: {
    fontSize: 17,
    fontWeight: '600',
    color: '#007aff',
  },
  pressed: {
    opacity: 0.55,
  },
});
