import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CreateGroupSheet, GroupAgeSheet, JoinGroupSheet } from '../components/GroupSheets';
import { InviteCodeSheet } from '../components/InviteCodeSheet';
import {
  KudosBanner,
  KudosForYouSheet,
  ReceivedKudosBanner,
  Toast,
  useKudosSender,
} from '../components/Kudos';
import { PartnerInviteSheet } from '../components/PartnerInviteSheet';
import { BlockedPill } from '../components/PersonSheets';
import { blockStateOf, isV1BlockedByMe, useCommunity } from '../context/CommunityContext';
import { getMyShares, respondToInvite } from '../lib/communityApi';
import { getAllGoals, getGoal } from '../lib/goalTreeApi';
import { groupErrorMessage, listMyGroups, type MyGroup } from '../lib/groupsApi';
import {
  canCancelPartnerInvites,
  cancelPartnerInvite,
  isInviteExpired,
  listMyPendingInvites,
  resendPartnerInvite,
  type PartnerInvite,
} from '../lib/invitesApi';
import {
  avatarLetters,
  groupSubLine,
  inviteSentLabel,
  partnerName,
  sharingLabel,
} from '../lib/partners';
import {
  markKudosSeen,
  receivedKudos,
  recentPartnerWins,
  type PartnerWin,
  type ReceivedKudos,
} from '../lib/kudosApi';
import { hideWinUntilMidnight, visibleWins } from '../lib/kudosHide';
import { getStoredAgeRange, isUnder13 } from '../lib/profileApi';
import { shareableGoals } from '../lib/sharing';
import type { CommunityStackParamList } from '../navigation/CommunityStackNavigator';
import { useFloatingTabBarHeight } from '../navigation/FloatingTabBar';
import { colors, fonts, radius, space, tap } from '../theme';
import type { Connection } from '../types/community';

type Props = NativeStackScreenProps<CommunityStackParamList, 'CommunityMain'>;

type PendingCode = PartnerInvite & { goalTitle: string | null };

const ROW_HEIGHT = 56;

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

const statusOf = (connection: Connection) => connection.status.toLowerCase();
/**
 * Version 1 blocks (status 'blocked'), until the 12e migration converts them to user_blocks:
 * the blocked person never gets the row; the blocker sees it as a blocked partner.
 */
const hiddenFromMe = (connection: Connection) =>
  statusOf(connection) === 'blocked' && connection.blockedByMe === false;
/** Coach connections are not partners in version 2. */
const isPartner = (connection: Connection) => connection.role !== 'coach';

/**
 * People (boards 5, 5b): the tab root. Accountability partners (rows with what I share, pending
 * code invites with Resend) and Groups. Slots for the kudos banner (slice 13) and the coach card
 * (slice 14) draw nothing yet. The Sharing pill opens the Sharing screen (12c).
 */
export default function PeopleScreen({ navigation, route }: Props) {
  const insets = useSafeAreaInsets();
  const tabBarHeight = useFloatingTabBarHeight();
  const { refreshConnections, blockStates, acknowledgeKudosDot } = useCommunity();
  const [connections, setConnections] = useState<Connection[]>([]);
  const [shareCounts, setShareCounts] = useState<Map<string, number>>(new Map());
  const [codeInvites, setCodeInvites] = useState<PendingCode[]>([]);
  const [groups, setGroups] = useState<MyGroup[]>([]);
  const [groupsError, setGroupsError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [codeSheet, setCodeSheet] = useState<{
    title: string;
    goalId?: string;
    goalTitle?: string;
  } | null>(null);
  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const [joinGroupOpen, setJoinGroupOpen] = useState(false);
  const [ageOpen, setAgeOpen] = useState(false);
  const afterAge = useRef<(() => void) | null>(null);

  // Older entry points asked for the email invite; it opens Invite a partner now.
  useEffect(() => {
    if (route.params?.openInvite !== true) {
      return;
    }
    navigation.setParams({ openInvite: undefined });
    navigation.navigate('InvitePartner');
  }, [navigation, route.params?.openInvite]);

  useEffect(() => {
    const request = route.params?.openCodeInvite;
    if (!request) {
      return;
    }
    setCodeSheet({ title: request.title, goalId: request.goalId, goalTitle: request.goalTitle });
    navigation.setParams({ openCodeInvite: undefined });
  }, [navigation, route.params?.openCodeInvite]);

  const load = useCallback(async () => {
    setLoadError(null);
    try {
      const next = await refreshConnections();
      setConnections(next);
      // Same rule as the Sharing screens: shares of Active or Not started top-level goals.
      const [shares, goals] = await Promise.all([
        getMyShares().catch(() => []),
        getAllGoals().catch(() => []),
      ]);
      const counted = new Set(shareableGoals(goals).map((goal) => goal.id));
      const counts = new Map<string, number>();
      for (const share of shares) {
        if (counted.has(share.goalId)) {
          counts.set(share.viewerId, (counts.get(share.viewerId) ?? 0) + 1);
        }
      }
      setShareCounts(counts);
    } catch (error) {
      setLoadError(errorMessage(error, 'Could not load partners.'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [refreshConnections]);

  const loadCodes = useCallback(async () => {
    try {
      const invites = await listMyPendingInvites();
      // The invite text names the goal it was sent for, so Resend sends the same words.
      const withTitles = await Promise.all(
        invites.map(async (invite) => {
          if (!invite.goalId) {
            return { ...invite, goalTitle: null };
          }
          try {
            const goal = await getGoal(invite.goalId);
            return { ...invite, goalTitle: goal?.title.trim() || null };
          } catch {
            return { ...invite, goalTitle: null };
          }
        }),
      );
      setCodeInvites(withTitles);
    } catch {
      // Partners still load if invite codes fail.
    }
  }, []);

  const loadGroups = useCallback(async () => {
    try {
      setGroups(await listMyGroups());
      setGroupsError(null);
    } catch (error) {
      setGroupsError(groupErrorMessage(error, 'Could not load groups.'));
    }
  }, []);

  // Slice 13a: partners' recent wins I haven't sent kudos for, minus the ones hidden with ×.
  const [kudosWins, setKudosWins] = useState<PartnerWin[]>([]);
  const loadWins = useCallback(async () => {
    try {
      setKudosWins(await visibleWins(await recentPartnerWins()));
    } catch {
      // Keep the last list; the banner is optional.
    }
  }, []);
  const dropWin = useCallback((win: PartnerWin) => {
    setKudosWins((current) => current.filter((item) => item.key !== win.key));
  }, []);
  const kudos = useKudosSender({ onSent: dropWin, onRefresh: () => void loadWins() });
  const hideWin = (win: PartnerWin) => {
    dropWin(win);
    void hideWinUntilMidnight(win.key);
  };
  const bannerWin = kudosWins[0] ?? null;

  // Slice 13b: unseen received kudos win the banner slot over the send-kudos banner.
  const [unseenKudos, setUnseenKudos] = useState<ReceivedKudos[]>([]);
  const [kudosSheet, setKudosSheet] = useState<ReceivedKudos[] | null>(null);
  const loadReceived = useCallback(async () => {
    try {
      const all = await receivedKudos();
      setUnseenKudos(all.filter((item) => item.seenAt == null));
    } catch {
      // Keep the last list; the banner is optional.
    }
  }, []);
  const markSeen = (items: ReceivedKudos[]) => {
    const ids = new Set(items.map((item) => item.id));
    setUnseenKudos((current) => current.filter((item) => !ids.has(item.id)));
    void markKudosSeen([...ids]);
  };
  // The chat with the person who sent it; an ended partnership opens nothing.
  const openPerson = (item: ReceivedKudos) => {
    if (!item.connectionId) {
      return;
    }
    navigation.navigate('Chat', {
      connectionId: item.connectionId,
      otherId: item.senderId,
      otherName: item.senderName,
      otherLetters: item.senderLetters,
      role: 'partner',
    });
  };
  const openKudosSheet = (items: ReceivedKudos[]) => {
    setKudosSheet(items);
    markSeen(items);
  };
  const onReceivedBanner = () => {
    const first = unseenKudos[0];
    if (unseenKudos.length === 1 && first?.connectionId) {
      markSeen([first]);
      openPerson(first);
      return;
    }
    openKudosSheet(unseenKudos);
  };

  useFocusEffect(
    useCallback(() => {
      void load();
      void loadCodes();
      void loadGroups();
      void loadWins();
      void loadReceived();
      acknowledgeKudosDot();
    }, [load, loadCodes, loadGroups, loadWins, loadReceived, acknowledgeKudosDot]),
  );

  const startGroupAction = (action: () => void) => {
    void (async () => {
      try {
        const age = await getStoredAgeRange();
        if (isUnder13(age)) {
          Alert.alert('Groups are for ages 13 and up.');
          return;
        }
        if (!age) {
          afterAge.current = action;
          setAgeOpen(true);
          return;
        }
        action();
      } catch (error) {
        Alert.alert('Could not check your age range', groupErrorMessage(error, 'Try again.'));
      }
    })();
  };

  // Resend: the same code while it is valid, a new one (replacing it) once it has expired.
  const [resendingId, setResendingId] = useState<string | null>(null);
  const resend = async (invite: PendingCode) => {
    if (resendingId) {
      return;
    }
    setResendingId(invite.id);
    try {
      await resendPartnerInvite(invite);
    } catch (error) {
      Alert.alert('Could not resend the invite', errorMessage(error, 'Try again.'));
    } finally {
      setResendingId(null);
      void loadCodes();
    }
  };

  // Slice 12d-2: the invite sheet, and Cancel invite once cancel_partner_invite exists.
  const [inviteSheet, setInviteSheet] = useState<PendingCode | null>(null);
  const [canCancel, setCanCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let live = true;
    void canCancelPartnerInvites().then((ok) => {
      if (live) {
        setCanCancel(ok);
      }
    });
    return () => {
      live = false;
      if (toastTimer.current) {
        clearTimeout(toastTimer.current);
      }
    };
  }, []);

  const showToast = (text: string) => {
    if (toastTimer.current) {
      clearTimeout(toastTimer.current);
    }
    setToast(text);
    toastTimer.current = setTimeout(() => {
      setToast(null);
      toastTimer.current = null;
    }, 2200);
  };

  const cancelFromSheet = async (invite: PendingCode) => {
    if (cancelling) {
      return;
    }
    setCancelling(true);
    try {
      const result = await cancelPartnerInvite(invite.id);
      setInviteSheet(null);
      if (result === 'ok') {
        setCodeInvites((current) => current.filter((item) => item.id !== invite.id));
        showToast('Invite cancelled');
      } else {
        showToast('That invite was already used.');
        void loadCodes();
      }
    } catch (error) {
      Alert.alert('Could not cancel the invite', errorMessage(error, 'Try again.'));
    } finally {
      setCancelling(false);
    }
  };

  const respond = async (connection: Connection, accept: boolean) => {
    if (busyId) {
      return;
    }
    setBusyId(connection.id);
    try {
      await respondToInvite(connection.id, accept);
      await load();
    } catch (error) {
      Alert.alert('Could not update invite', errorMessage(error, 'The invite was not updated.'));
    } finally {
      setBusyId(null);
    }
  };

  const visible = connections.filter((connection) => !hiddenFromMe(connection) && isPartner(connection));
  // Email invites (version 1) are hidden; incoming ones stay as a simple row until 12d.
  const incoming = visible.filter(
    (connection) => statusOf(connection) === 'pending' && connection.incoming === true,
  );
  const partners = visible
    .filter((connection) => statusOf(connection) === 'accepted' || isV1BlockedByMe(connection))
    .sort((a, b) => partnerName(a).localeCompare(partnerName(b)));
  const today = new Date();
  const noPartners = partners.length === 0 && codeInvites.length === 0 && incoming.length === 0;

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: tabBarHeight + space.xl }]}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load();
              void loadCodes();
              void loadGroups();
              void loadWins();
              void loadReceived();
            }}
            tintColor={colors.muted}
          />
        }
      >
        <View style={styles.titleRow}>
          <Text style={styles.title} accessibilityRole="header">
            People
          </Text>
          <SharingPill onPress={() => navigation.navigate('Sharing')} />
        </View>

        {unseenKudos.length > 0 ? (
          <ReceivedKudosBanner items={unseenKudos} onPress={onReceivedBanner} />
        ) : bannerWin ? (
          <KudosBanner
            win={bannerWin}
            onOpen={() => kudos.open(bannerWin)}
            onHide={() => hideWin(bannerWin)}
          />
        ) : null}
        <PeopleCoachCardSlot />

        <SectionHeader
          label="ACCOUNTABILITY PARTNERS"
          action="+ Invite"
          actionLabel="Invite a partner"
          onAction={() => navigation.navigate('InvitePartner')}
        />
        {loading && connections.length === 0 ? (
          <ActivityIndicator color={colors.muted} style={styles.spinner} />
        ) : null}
        {loadError ? <Text style={styles.error}>{loadError}</Text> : null}

        {incoming.map((connection) => {
          const name = partnerName(connection);
          return (
            <View key={connection.id} style={styles.row}>
              <Avatar letters={avatarLetters(connection.iconLetters, name)} />
              <View style={styles.rowText}>
                <Text style={styles.rowTitle} numberOfLines={1}>
                  {name}
                </Text>
                <Text style={styles.rowSub} numberOfLines={1}>
                  Wants you as a partner
                </Text>
              </View>
              <Pill
                label="Decline"
                quiet
                disabled={busyId != null}
                onPress={() => void respond(connection, false)}
              />
              <Pill
                label="Accept"
                disabled={busyId != null}
                onPress={() => void respond(connection, true)}
              />
            </View>
          );
        })}

        {partners.map((connection) => {
          const name = partnerName(connection);
          // Board PeopleBlocked: a block either way shows "Paused"; only my block shows the pill.
          const blockState = blockStateOf(connection, blockStates);
          const sub =
            blockState === 'none'
              ? sharingLabel(shareCounts.get(connection.partnerId ?? '') ?? 0)
              : 'Paused';
          return (
            <Pressable
              key={connection.id}
              onPress={() =>
                navigation.navigate('Partner', {
                  connectionId: connection.id,
                  name,
                  partnerId: connection.partnerId,
                })
              }
              accessibilityRole="button"
              accessibilityLabel={
                blockState === 'by_me' ? `${name}, ${sub}, blocked` : `${name}, ${sub}`
              }
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            >
              <Avatar
                letters={avatarLetters(connection.iconLetters, name)}
                pending={blockState === 'by_me'}
              />
              <View style={styles.rowText}>
                <Text style={styles.rowTitle} numberOfLines={1}>
                  {name}
                </Text>
                <Text style={styles.rowSub} numberOfLines={1}>
                  {sub}
                </Text>
              </View>
              {blockState === 'by_me' ? (
                <BlockedPill />
              ) : (
                <Ionicons name="chevron-forward" size={18} color={colors.muted} />
              )}
            </Pressable>
          );
        })}

        {codeInvites.map((invite) => {
          const name = invite.inviteeName ?? 'Invite';
          const sent = inviteSentLabel(invite.createdAt, today);
          return (
            <Pressable
              key={invite.id}
              onPress={() => setInviteSheet(invite)}
              accessibilityRole="button"
              accessibilityLabel={`${name}, ${sent}`}
              style={({ pressed }) => [styles.row, pressed && styles.pressed]}
            >
              <Avatar letters={avatarLetters(null, name)} pending />
              <View style={styles.rowText}>
                <Text style={styles.rowTitle} numberOfLines={1}>
                  {name}
                </Text>
                <Text style={styles.rowSub} numberOfLines={1}>
                  {sent}
                </Text>
              </View>
              <Pill
                label="Resend"
                disabled={resendingId != null}
                onPress={() => void resend(invite)}
              />
            </Pressable>
          );
        })}

        {!loading && noPartners ? (
          <View style={styles.emptyCard}>
            <Text style={styles.emptyTitle}>No partners yet</Text>
            <Text style={styles.emptyBody}>
              A partner is someone who supports you, pushes you, and keeps you moving. They see the
              goals you choose to share.
            </Text>
          </View>
        ) : null}

        <TextLink label="Have a code?" onPress={() => navigation.navigate('InviteCode')} />

        <View style={styles.sectionGap} />
        <SectionHeader
          label="GROUPS"
          action="+ Start a group"
          actionLabel="Start a group"
          onAction={() => startGroupAction(() => setCreateGroupOpen(true))}
        />
        {groupsError ? <Text style={styles.error}>{groupsError}</Text> : null}
        {groups.map((group) => (
          <Pressable
            key={group.id}
            onPress={() => navigation.navigate('Group', { groupId: group.id })}
            accessibilityRole="button"
            accessibilityLabel={`${group.name}, ${groupSubLine(group.memberCount, group.unreadCount)}`}
            style={({ pressed }) => [
              styles.row,
              styles.groupRow,
              partners.length === 0 && styles.groupRowTall,
              pressed && styles.pressed,
            ]}
          >
            <View style={styles.groupIcon}>
              <Ionicons name="people-outline" size={22} color={colors.text} />
            </View>
            <View style={styles.rowText}>
              <Text style={styles.rowTitle} numberOfLines={1}>
                {group.name}
              </Text>
              <Text style={styles.rowSub} numberOfLines={1}>
                {groupSubLine(group.memberCount, group.unreadCount)}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.muted} />
          </Pressable>
        ))}
        <TextLink
          label="Have a group code?"
          onPress={() => startGroupAction(() => setJoinGroupOpen(true))}
        />
      </ScrollView>

      {codeSheet ? (
        <InviteCodeSheet
          title={codeSheet.title}
          goalId={codeSheet.goalId}
          goalTitle={codeSheet.goalTitle}
          onClose={() => {
            setCodeSheet(null);
            void loadCodes();
          }}
        />
      ) : null}
      <PartnerInviteSheet
        visible={inviteSheet != null}
        name={inviteSheet?.inviteeName ?? null}
        sentLine={inviteSentLabel(inviteSheet?.createdAt ?? null, today).replace(/^Invite sent/, 'Sent')}
        expired={inviteSheet ? isInviteExpired(inviteSheet) : false}
        canCancel={canCancel}
        busy={cancelling || resendingId != null}
        onResend={() => {
          const invite = inviteSheet;
          setInviteSheet(null);
          if (invite) {
            void resend(invite);
          }
        }}
        onCancelInvite={() => {
          if (inviteSheet) {
            void cancelFromSheet(inviteSheet);
          }
        }}
        onClose={() => setInviteSheet(null)}
      />
      {kudos.sheet}
      <KudosForYouSheet
        visible={kudosSheet != null}
        items={kudosSheet ?? []}
        onOpenPerson={(item) => {
          setKudosSheet(null);
          openPerson(item);
        }}
        onDone={() => setKudosSheet(null)}
      />
      <Toast text={kudos.toast} />
      {toast ? (
        <View pointerEvents="none" style={[styles.toastWrap, { bottom: tabBarHeight + space.lg }]}>
          <View style={styles.toast}>
            <Text style={styles.toastText}>{toast}</Text>
          </View>
        </View>
      ) : null}
      <GroupAgeSheet
        visible={ageOpen}
        onClose={() => {
          afterAge.current = null;
          setAgeOpen(false);
        }}
        onSaved={() => {
          const next = afterAge.current;
          afterAge.current = null;
          setAgeOpen(false);
          next?.();
        }}
      />
      <CreateGroupSheet
        visible={createGroupOpen}
        onClose={() => {
          setCreateGroupOpen(false);
          void loadGroups();
        }}
        onDone={(group) => {
          setCreateGroupOpen(false);
          void loadGroups();
          navigation.navigate('Group', { groupId: group.id });
        }}
      />
      <JoinGroupSheet
        visible={joinGroupOpen}
        onClose={() => {
          setJoinGroupOpen(false);
          void loadGroups();
        }}
        onOpen={(groupId) => {
          setJoinGroupOpen(false);
          void loadGroups();
          navigation.navigate('Group', { groupId });
        }}
      />
    </View>
  );
}

/** The Sharing pill beside the title (board People): opens the Sharing screen. */
function SharingPill({ onPress }: { onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="Sharing"
      style={({ pressed }) => [styles.pillTap, pressed && styles.pressed]}
    >
      <View style={styles.pill}>
        <Text style={styles.pillText}>Sharing</Text>
      </View>
    </Pressable>
  );
}

/** Hidden slot: the compact amber coach card (slice 14). */
function PeopleCoachCardSlot() {
  return null;
}

function SectionHeader({
  label,
  action,
  actionLabel,
  onAction,
}: {
  label: string;
  action: string;
  actionLabel: string;
  onAction: () => void;
}) {
  return (
    <View style={styles.sectionRow}>
      <Text style={styles.sectionLabel} accessibilityRole="header">
        {label}
      </Text>
      <Pressable
        onPress={onAction}
        accessibilityRole="button"
        accessibilityLabel={actionLabel}
        style={({ pressed }) => [styles.pillTap, pressed && styles.pressed]}
      >
        <View style={styles.pill}>
          <Text style={styles.pillText}>{action}</Text>
        </View>
      </Pressable>
    </View>
  );
}

function Pill({
  label,
  onPress,
  quiet = false,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  quiet?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [styles.pillTap, styles.rowPillTap, pressed && styles.pressed]}
    >
      <View style={[styles.pill, quiet && styles.pillQuiet]}>
        <Text style={[styles.pillText, quiet && styles.pillQuietText]}>{label}</Text>
      </View>
    </Pressable>
  );
}

function Avatar({ letters, pending = false }: { letters: string; pending?: boolean }) {
  return (
    <View style={[styles.avatar, pending && styles.avatarPending]}>
      <Text style={[styles.avatarText, pending && styles.avatarTextPending]}>{letters}</Text>
    </View>
  );
}

function TextLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.textLink, pressed && styles.pressed]}
    >
      <Text style={styles.textLinkText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    paddingHorizontal: space.lg,
  },
  titleRow: {
    height: tap,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontSize: 28,
    fontWeight: fonts.bold,
    color: colors.text,
  },
  spinner: {
    marginVertical: space.lg,
  },
  error: {
    fontSize: 14,
    color: colors.muted,
    marginTop: space.sm,
  },
  sectionRow: {
    height: tap,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sectionGap: {
    height: space.lg,
  },
  sectionLabel: {
    fontSize: 13,
    fontWeight: fonts.semibold,
    color: colors.muted,
    letterSpacing: 13 * 0.04,
  },
  pillTap: {
    height: tap,
    justifyContent: 'center',
    marginRight: -6,
    paddingHorizontal: 6,
  },
  rowPillTap: {
    marginRight: 0,
    paddingHorizontal: 2,
  },
  pill: {
    height: 32,
    borderRadius: 16,
    paddingHorizontal: 14,
    backgroundColor: colors.blueTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillText: {
    fontSize: 13,
    fontWeight: fonts.semibold,
    color: colors.blueText,
  },
  pillQuiet: {
    backgroundColor: colors.fill,
  },
  pillQuietText: {
    color: colors.text,
  },
  row: {
    marginTop: space.sm,
    height: ROW_HEIGHT,
    borderRadius: radius.card,
    backgroundColor: colors.card,
    paddingHorizontal: space.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
  },
  groupRow: {
    paddingLeft: space.md,
    paddingRight: space.lg,
  },
  groupRowTall: {
    height: 64,
  },
  rowText: {
    flex: 1,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  rowSub: {
    fontSize: 13,
    color: colors.muted,
    marginTop: 2,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: colors.avatar,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarPending: {
    backgroundColor: colors.fill,
  },
  avatarText: {
    fontSize: 16,
    fontWeight: fonts.bold,
    color: colors.text,
  },
  avatarTextPending: {
    color: colors.muted,
  },
  groupIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: colors.fill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyCard: {
    marginTop: space.sm,
    borderRadius: radius.card,
    backgroundColor: colors.card,
    padding: space.lg,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: fonts.semibold,
    color: colors.text,
  },
  emptyBody: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.muted,
    marginTop: space.xs,
  },
  textLink: {
    minHeight: tap,
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  textLinkText: {
    fontSize: 14,
    fontWeight: fonts.semibold,
    color: colors.blueText,
  },
  pressed: {
    opacity: 0.7,
  },
  toastWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  toast: {
    borderRadius: radius.pill,
    backgroundColor: colors.text,
    paddingVertical: space.sm,
    paddingHorizontal: space.lg,
  },
  toastText: {
    fontSize: 14,
    color: colors.card,
  },
});
