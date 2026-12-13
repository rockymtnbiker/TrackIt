import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import type {
  NativeStackNavigationProp,
  NativeStackScreenProps,
} from '@react-navigation/native-stack';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  BottomSheet,
  RadioRow,
  SheetPrimaryButton,
  SheetQuietButton,
  SheetSecondaryButton,
} from '../../components/BottomSheet';
import { Toast } from '../../components/Kudos';
import { BlockedPill, BlockPersonSheet, ReportPersonSheet } from '../../components/PersonSheets';
import { useAuth } from '../../context/AuthContext';
import { blockMember, listBlockedMembers, unblockMember } from '../../lib/blocksApi';
import {
  cancelGroupInvite,
  countMyGroupCopies,
  getGroup,
  groupErrorMessage,
  leaveGroup,
  listGroupInvites,
  listGroupMembers,
  removeMember,
  resendGroupInvite,
  setMemberRole,
  type GroupDetail,
  type GroupInvite,
  type GroupMember,
} from '../../lib/groupsApi';
import { initials } from '../../lib/groupWeekApi';
import type { CommunityStackParamList } from '../../navigation/CommunityStackNavigator';
import { colors, fonts, radius, space, tap, text } from '../../theme';
import { Initial, parts } from './groupParts';

type Props = NativeStackScreenProps<CommunityStackParamList, 'GroupMembers'>;

/** Sheets that share one BottomSheet, so moving between them never stacks two modals. */
type Sheet =
  | { kind: 'member'; member: GroupMember }
  | { kind: 'remove'; member: GroupMember }
  | { kind: 'pick' }
  | { kind: 'leave' }
  | { kind: 'invite'; invite: GroupInvite };

/** Block and Report open their own sheets; they wait for the shared one to finish closing. */
const SHEET_SWAP_MS = 400;

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

function letters(member: GroupMember): string {
  return initials({ letters: member.iconLetters, screenName: member.displayName });
}

function memberSince(iso: string): string | null {
  const date = new Date(iso);
  if (!iso || Number.isNaN(date.getTime())) {
    return null;
  }
  return `Member since ${date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}`;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Slice 14c: the second line of a pending invite row. */
function inviteLine(invite: GroupInvite, now: number = Date.now()): string {
  if (invite.state === 'joined') {
    return 'Joined';
  }
  if (invite.state === 'expired') {
    return 'No response';
  }
  const expires = Date.parse(invite.expiresAt);
  const days = Number.isFinite(expires) ? Math.max(1, Math.ceil((expires - now) / DAY_MS)) : 14;
  return `Invitation expires in ${plural(days, 'day', 'days')}`;
}

function inviteName(invite: GroupInvite): string {
  if (invite.state === 'joined') {
    return invite.joinedName ?? invite.inviteeName ?? 'New member';
  }
  return invite.inviteeName ?? 'Invitation';
}

/** The member who has been in the group longest, leaving me out. */
function longestStanding(members: GroupMember[], myId: string | undefined): GroupMember | null {
  const others = members.filter((member) => member.userId !== myId);
  if (others.length === 0) {
    return null;
  }
  return [...others].sort((a, b) => {
    const byDate = a.joinedAt.localeCompare(b.joinedAt);
    return byDate !== 0 ? byDate : a.userId.localeCompare(b.userId);
  })[0];
}

/**
 * Slice 14g: the old Members route opens the Group screen on its Members tab instead, so any
 * link that still points here keeps working.
 */
export default function GroupMembersScreen({ navigation, route }: Props) {
  const { groupId } = route.params;
  useEffect(() => {
    navigation.replace('Group', { groupId, tab: 'members' });
  }, [navigation, groupId]);
  return <View style={parts.screen} />;
}

/**
 * The Members tab of the Group screen (slice 14g; boards 21d, 21g and 21g2 and the leave
 * sheets from slice 14b). Loads when the tab opens and each time the screen comes back.
 */
export function GroupMembersPanel({ groupId, bottomPad }: { groupId: string; bottomPad: number }) {
  const navigation = useNavigation<NativeStackNavigationProp<CommunityStackParamList>>();
  const { user } = useAuth();
  const [group, setGroup] = useState<GroupDetail | null>(null);
  const [members, setMembers] = useState<GroupMember[]>([]);
  const [blockedIds, setBlockedIds] = useState<Set<string>>(new Set());
  const [invites, setInvites] = useState<GroupInvite[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [blockTarget, setBlockTarget] = useState<GroupMember | null>(null);
  const [reportTarget, setReportTarget] = useState<GroupMember | null>(null);
  const [heirId, setHeirId] = useState<string | null>(null);
  const [copies, setCopies] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(
    () => () => {
      timers.current.forEach(clearTimeout);
    },
    [],
  );

  const later = (run: () => void, ms: number) => {
    timers.current.push(setTimeout(run, ms));
  };

  const showToast = (line: string) => {
    setToast(line);
    later(() => setToast(null), 2500);
  };

  const load = useCallback(async () => {
    setError(null);
    try {
      const [nextGroup, nextMembers, blocked] = await Promise.all([
        getGroup(groupId),
        listGroupMembers(groupId),
        listBlockedMembers().catch(() => []),
      ]);
      setGroup(nextGroup);
      setMembers(nextMembers);
      setBlockedIds(new Set(blocked.map((member) => member.userId)));
      // Slice 14c: admins see the invitations. Before the 14c migration there are none to list.
      setInvites(nextGroup.role === 'admin' ? await listGroupInvites(groupId).catch(() => []) : []);
    } catch (cause) {
      setError(groupErrorMessage(cause, 'Could not load the members.'));
    } finally {
      setLoading(false);
    }
  }, [groupId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const myId = user?.id;
  const admin = group?.role === 'admin';
  const me = members.find((member) => member.userId === myId) ?? null;
  const others = useMemo(() => members.filter((member) => member.userId !== myId), [members, myId]);
  const heirByDefault = useMemo(() => longestStanding(members, myId), [members, myId]);
  const lastMember = members.length <= 1;

  const openSheet = (next: Sheet) => {
    setSheetError(null);
    setSheet(next);
  };

  const closeSheet = () => {
    if (!busy) {
      setSheet(null);
    }
  };

  /** Closes the shared sheet, then opens Block or Report once it has gone. */
  const swapTo = (open: () => void) => {
    setSheet(null);
    later(open, SHEET_SWAP_MS);
  };

  const run = async (work: () => Promise<void>, fallback: string) => {
    if (busy) {
      return;
    }
    setBusy(true);
    setSheetError(null);
    try {
      await work();
    } catch (cause) {
      setSheetError(groupErrorMessage(cause, fallback));
    } finally {
      setBusy(false);
    }
  };

  const changeRole = (member: GroupMember, role: 'admin' | 'member') =>
    run(async () => {
      await setMemberRole(groupId, member.userId, role);
      setSheet(null);
      await load();
    }, 'Could not change the role.');

  const remove = (member: GroupMember) =>
    run(async () => {
      await removeMember(groupId, member.userId);
      setSheet(null);
      showToast(`${member.displayName} was removed`);
      await load();
    }, 'Could not remove this member.');

  const unblock = (member: GroupMember) =>
    run(async () => {
      await unblockMember(member.userId);
      setBlockedIds((current) => {
        const next = new Set(current);
        next.delete(member.userId);
        return next;
      });
      setSheet(null);
    }, 'Could not unblock.');

  const block = async () => {
    const member = blockTarget;
    if (!member || busy) {
      return;
    }
    setBusy(true);
    try {
      await blockMember(member.userId);
      setBlockedIds((current) => new Set(current).add(member.userId));
      setBlockTarget(null);
      showToast(`${member.displayName} is blocked`);
    } catch (cause) {
      setBlockTarget(null);
      showToast(groupErrorMessage(cause, 'Could not block.'));
    } finally {
      setBusy(false);
    }
  };

  const resend = (invite: GroupInvite) =>
    run(async () => {
      await resendGroupInvite(groupId, group?.name ?? 'the group', invite);
      setSheet(null);
      await load();
    }, 'Could not resend the invite.');

  /** The Resend pill on a row: no sheet open, so a failure shows as a toast. */
  const resendFromRow = async (invite: GroupInvite) => {
    if (busy) {
      return;
    }
    setBusy(true);
    try {
      await resendGroupInvite(groupId, group?.name ?? 'the group', invite);
      await load();
    } catch (cause) {
      showToast(groupErrorMessage(cause, 'Could not resend the invite.'));
    } finally {
      setBusy(false);
    }
  };

  const cancelInvite = (invite: GroupInvite) =>
    run(async () => {
      await cancelGroupInvite(invite.id);
      setSheet(null);
      showToast('Invitation cancelled');
      await load();
    }, 'Could not cancel the invitation.');

  const startLeave = async () => {
    let count = 0;
    try {
      count = await countMyGroupCopies(groupId);
    } catch {
      count = 0;
    }
    setCopies(count);
    setHeirId(null);
    const otherAdmins = others.filter((member) => member.role === 'admin').length;
    openSheet(me?.role === 'admin' && others.length > 0 && otherAdmins === 0 ? { kind: 'pick' } : { kind: 'leave' });
  };

  const leave = (keepCopies: boolean) =>
    run(async () => {
      await leaveGroup(groupId, keepCopies, heirId);
      setSheet(null);
      navigation.popToTop();
    }, 'Could not leave the group.');

  const progressNote = group?.showMemberProgress
    ? 'Individual progress is shared in this group. Everyone sees who logged what on group goals.'
    : 'Individual progress is off in this group. You see group totals and your own results.';

  const renderSheet = () => {
    if (!sheet) {
      return null;
    }
    if (sheet.kind === 'member') {
      const member = sheet.member;
      const name = member.displayName;
      const blocked = blockedIds.has(member.userId);
      const since = memberSince(member.joinedAt);
      return (
        <>
          <View style={styles.sheetHead}>
            <Initial letters={letters(member)} size={56} />
            <Text style={styles.sheetName} accessibilityRole="header">
              {name}
            </Text>
            {since ? <Text style={styles.sheetSince}>{since}</Text> : null}
          </View>
          {blocked && !admin ? (
            <>
              <Text style={styles.sheetLine}>{`You blocked ${name}. One-on-one messages are off.`}</Text>
              <SheetPrimaryButton label="Unblock" onPress={() => void unblock(member)} disabled={busy} />
              <SheetSecondaryButton label="Report" onPress={() => swapTo(() => setReportTarget(member))} />
            </>
          ) : admin ? (
            <>
              {blocked ? (
                <Text style={styles.sheetLine}>{`You blocked ${name}. One-on-one messages are off.`}</Text>
              ) : null}
              {member.role === 'member' ? (
                <SheetPrimaryButton
                  label="Make admin"
                  onPress={() => void changeRole(member, 'admin')}
                  disabled={busy}
                />
              ) : group?.everyoneAdmin ? null : (
                <SheetSecondaryButton label="Remove admin" onPress={() => void changeRole(member, 'member')} />
              )}
              <SheetSecondaryButton label="Remove from group" onPress={() => openSheet({ kind: 'remove', member })} />
              <View style={styles.links}>
                <LinkButton label="Report" onPress={() => swapTo(() => setReportTarget(member))} />
                {blocked ? (
                  <LinkButton label="Unblock" onPress={() => void unblock(member)} />
                ) : (
                  <LinkButton label="Block" onPress={() => swapTo(() => setBlockTarget(member))} />
                )}
              </View>
            </>
          ) : (
            <>
              <SheetSecondaryButton label={`Report ${name}`} onPress={() => swapTo(() => setReportTarget(member))} />
              <SheetSecondaryButton label={`Block ${name}`} onPress={() => swapTo(() => setBlockTarget(member))} />
            </>
          )}
          {sheetError ? <Text style={styles.sheetError}>{sheetError}</Text> : null}
          <SheetQuietButton label="Cancel" onPress={closeSheet} />
        </>
      );
    }
    if (sheet.kind === 'remove') {
      return (
        <>
          <SheetPrimaryButton label="Remove from group" onPress={() => void remove(sheet.member)} disabled={busy} />
          {sheetError ? <Text style={styles.sheetError}>{sheetError}</Text> : null}
          <SheetQuietButton label="Cancel" onPress={closeSheet} />
        </>
      );
    }
    if (sheet.kind === 'invite') {
      return (
        <>
          <SheetPrimaryButton label="Resend" onPress={() => void resend(sheet.invite)} disabled={busy} />
          <SheetSecondaryButton label="Cancel invitation" onPress={() => void cancelInvite(sheet.invite)} />
          {sheetError ? <Text style={styles.sheetError}>{sheetError}</Text> : null}
          <SheetQuietButton label="Close" onPress={closeSheet} />
        </>
      );
    }
    if (sheet.kind === 'pick') {
      return (
        <>
          <View style={styles.radios}>
            {others.map((member) => (
              <RadioRow
                key={member.userId}
                label={member.displayName}
                selected={heirId === member.userId}
                onPress={() => setHeirId(member.userId)}
              />
            ))}
          </View>
          <SheetPrimaryButton
            label="Continue"
            onPress={() => openSheet({ kind: 'leave' })}
            disabled={heirId == null}
          />
          <SheetQuietButton
            link
            label="Skip"
            onPress={() => {
              setHeirId(null);
              openSheet({ kind: 'leave' });
            }}
          />
          {heirByDefault ? (
            <Text style={styles.skipNote}>
              {`If you skip, ${heirByDefault.displayName}, the longest-standing member, becomes admin.`}
            </Text>
          ) : null}
        </>
      );
    }
    return (
      <>
        {copies > 0 ? (
          <>
            <SheetPrimaryButton label="Keep as my own goals" onPress={() => void leave(true)} disabled={busy} />
            <SheetSecondaryButton label="Remove them" onPress={() => void leave(false)} />
          </>
        ) : (
          <SheetPrimaryButton label="Leave group" onPress={() => void leave(true)} disabled={busy} />
        )}
        {sheetError ? <Text style={styles.sheetError}>{sheetError}</Text> : null}
        <SheetQuietButton label="Cancel" onPress={closeSheet} />
      </>
    );
  };

  const groupName = group?.name ?? 'this group';
  const lastLine = "You're the last member, so leaving deletes the group and its chat.";
  const copiesLine = 'What should happen to your copies of the group goals?';
  let sheetTitle = '';
  let sheetSubtitle: string | undefined;
  if (sheet?.kind === 'remove') {
    sheetTitle = `Remove ${sheet.member.displayName} from ${groupName}?`;
    sheetSubtitle = 'Their copies of the group goals stay with them as their own goals.';
  } else if (sheet?.kind === 'pick') {
    sheetTitle = 'Pick a new admin';
    sheetSubtitle = "You're the only admin. Choose who takes over when you leave.";
  } else if (sheet?.kind === 'leave') {
    sheetTitle = `Leave ${groupName}?`;
    sheetSubtitle =
      [lastMember ? lastLine : null, copies > 0 ? copiesLine : null].filter(Boolean).join(' ') || undefined;
  } else if (sheet?.kind === 'invite') {
    sheetTitle = inviteName(sheet.invite);
    sheetSubtitle = inviteLine(sheet.invite);
  }

  return (
    <View style={styles.panel}>
      <ScrollView contentContainerStyle={[parts.content, { paddingBottom: bottomPad }]}>
        {group ? <Text style={parts.subtitle}>{plural(members.length, 'member', 'members')}</Text> : null}

        {loading && !group ? (
          <ActivityIndicator color={colors.blue} style={styles.loading} />
        ) : error && !group ? (
          <>
            <Text style={parts.error}>{error}</Text>
            <Pressable onPress={() => void load()} style={parts.retry} accessibilityRole="button">
              <Text style={parts.retryText}>Try again</Text>
            </Pressable>
          </>
        ) : (
          <>
            <View style={styles.note}>
              <Text style={styles.noteText}>{progressNote}</Text>
            </View>

            <View style={styles.sectionHead}>
              <Text style={styles.section}>MEMBERS</Text>
              {admin && group ? (
                <Pressable
                  onPress={() => navigation.navigate('GroupInvite', { groupId, groupName: group.name })}
                  style={({ pressed }) => [styles.inviteHit, pressed && parts.pressed]}
                  accessibilityRole="button"
                  accessibilityLabel="Invite"
                >
                  <Text style={styles.invitePill}>+ Invite</Text>
                </Pressable>
              ) : null}
            </View>

            {members.map((member) => {
              const mine = member.userId === myId;
              const blocked = blockedIds.has(member.userId);
              const content = (
                <>
                  <Initial letters={letters(member)} />
                  <View style={parts.rowText}>
                    <Text style={parts.rowTitle} numberOfLines={1}>
                      {member.displayName}
                      {mine ? <Text style={styles.you}> (you)</Text> : null}
                    </Text>
                  </View>
                  {member.role === 'admin' ? <Text style={styles.adminTag}>Admin</Text> : null}
                  {blocked ? <BlockedPill /> : null}
                </>
              );
              if (mine) {
                return (
                  <View key={member.userId} style={parts.row}>
                    {content}
                  </View>
                );
              }
              return (
                <Pressable
                  key={member.userId}
                  onPress={() => openSheet({ kind: 'member', member })}
                  accessibilityRole="button"
                  accessibilityLabel={`${member.displayName}${member.role === 'admin' ? ', admin' : ''}${blocked ? ', blocked' : ''}`}
                  style={({ pressed }) => [parts.row, pressed && parts.pressed]}
                >
                  {content}
                  <Ionicons name="chevron-forward" size={18} color={colors.muted} />
                </Pressable>
              );
            })}

            {invites.map((invite) => {
              const name = inviteName(invite);
              const line = inviteLine(invite);
              const circle = (
                <View style={styles.inviteCircle}>
                  <Text style={styles.inviteLetters}>{(name.trim()[0] ?? '?').toUpperCase()}</Text>
                </View>
              );
              if (invite.state === 'joined') {
                return (
                  <View key={invite.id} style={parts.row}>
                    {circle}
                    <View style={parts.rowText}>
                      <Text style={parts.rowTitle} numberOfLines={1}>
                        {name}
                      </Text>
                      <Text style={parts.rowSub}>{line}</Text>
                    </View>
                  </View>
                );
              }
              return (
                <Pressable
                  key={invite.id}
                  onPress={() => openSheet({ kind: 'invite', invite })}
                  accessibilityRole="button"
                  accessibilityLabel={`${name}, ${line}`}
                  style={({ pressed }) => [parts.row, pressed && parts.pressed]}
                >
                  {circle}
                  <View style={parts.rowText}>
                    <Text style={parts.rowTitle} numberOfLines={1}>
                      {name}
                    </Text>
                    <Text style={parts.rowSub}>{line}</Text>
                  </View>
                  <Pressable
                    onPress={() => void resendFromRow(invite)}
                    disabled={busy}
                    accessibilityRole="button"
                    accessibilityLabel={`Resend to ${name}`}
                    style={({ pressed }) => [styles.inviteHit, pressed && parts.pressed]}
                  >
                    <Text style={styles.invitePill}>Resend</Text>
                  </Pressable>
                </Pressable>
              );
            })}

            <Text style={styles.footNote}>Tap a member to report, block or manage them.</Text>
            <Pressable
              onPress={() => void startLeave()}
              style={({ pressed }) => [styles.leaveHit, pressed && parts.pressed]}
              accessibilityRole="button"
            >
              <Text style={styles.leaveText}>Leave group</Text>
            </Pressable>
          </>
        )}
      </ScrollView>

      <BottomSheet
        visible={sheet != null}
        people
        scroll={sheet?.kind === 'pick'}
        title={sheetTitle}
        subtitle={sheetSubtitle}
        onClose={closeSheet}
      >
        {renderSheet()}
      </BottomSheet>

      <BlockPersonSheet
        visible={blockTarget != null}
        name={blockTarget?.displayName ?? ''}
        busy={busy}
        subtitle={
          blockTarget
            ? `You can't message each other one-on-one. You both stay in the group and still see each other's posts and progress. ${blockTarget.displayName} won't get a notification, and only you can unblock.`
            : undefined
        }
        onBlock={() => void block()}
        onClose={() => setBlockTarget(null)}
      />
      {reportTarget ? (
        <ReportPersonSheet
          visible
          name={reportTarget.displayName}
          reportedId={reportTarget.userId}
          onSent={(result) => {
            setReportTarget(null);
            showToast("Thanks. We'll take a look.");
            if (result.blocked) {
              setBlockedIds((current) => new Set(current).add(reportTarget.userId));
            }
          }}
          onClose={() => setReportTarget(null)}
        />
      ) : null}
      <Toast text={toast} />
    </View>
  );
}

function LinkButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [styles.link, pressed && parts.pressed]}
    >
      <Text style={styles.linkText}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  panel: {
    flex: 1,
  },
  loading: {
    marginTop: space.xxl,
  },
  note: {
    marginTop: space.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.blueTint,
    paddingVertical: space.md,
    paddingHorizontal: space.lg,
  },
  noteText: {
    ...text.rowSub,
    color: colors.blueText,
  },
  sectionHead: {
    marginTop: space.md,
    height: tap,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  section: {
    fontSize: 13,
    fontWeight: fonts.semibold,
    letterSpacing: 0.5,
    color: colors.muted,
  },
  inviteHit: {
    height: tap,
    justifyContent: 'center',
    marginRight: -6,
  },
  invitePill: {
    height: 32,
    lineHeight: 32,
    paddingHorizontal: 14,
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: colors.blueTint,
    color: colors.blueText,
    fontSize: 13,
    fontWeight: fonts.semibold,
  },
  inviteCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: colors.fill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  inviteLetters: {
    fontSize: 15,
    fontWeight: fonts.bold,
    color: colors.muted,
  },
  you: {
    fontWeight: fonts.regular,
    color: colors.muted,
  },
  adminTag: {
    fontSize: 12,
    fontWeight: fonts.semibold,
    color: colors.blueText,
    backgroundColor: colors.blueTint,
    borderRadius: radius.md,
    overflow: 'hidden',
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  footNote: {
    ...text.rowSub,
    color: colors.muted,
    textAlign: 'center',
    marginTop: space.lg,
  },
  leaveHit: {
    minHeight: tap,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: space.xs,
  },
  leaveText: {
    ...text.rowTitle,
    color: colors.blueText,
  },
  sheetHead: {
    alignItems: 'center',
    marginBottom: space.lg,
  },
  sheetName: {
    fontSize: 22,
    fontWeight: fonts.bold,
    color: colors.text,
    marginTop: space.md,
  },
  sheetSince: {
    ...text.rowSub,
    color: colors.muted,
    marginTop: space.xs,
  },
  sheetLine: {
    fontSize: 14,
    lineHeight: 22,
    color: colors.muted,
    textAlign: 'center',
    marginBottom: space.sm,
  },
  links: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: space.xl,
    marginTop: space.xs,
  },
  link: {
    minHeight: tap,
    minWidth: tap,
    alignItems: 'center',
    justifyContent: 'center',
  },
  linkText: {
    fontSize: 14,
    fontWeight: fonts.semibold,
    color: colors.blueText,
  },
  radios: {
    gap: space.sm,
    marginBottom: space.md,
  },
  skipNote: {
    ...text.rowSub,
    color: colors.muted,
    textAlign: 'center',
  },
  sheetError: {
    fontSize: 13,
    color: colors.muted,
    textAlign: 'center',
    marginTop: space.sm,
  },
});
