import { Ionicons } from '@expo/vector-icons';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GroupAgeSheet } from '../../components/GroupSheets';
import {
  groupInviteError,
  PINNED_BOTTOM,
  PRIMARY_HEIGHT,
  PrimaryButton,
  TextLinkButton,
} from '../../components/InviteParts';
import {
  acceptGroupInvite,
  GROUP_UNDER_13,
  groupErrorMessage,
  isAgeRangeMissing,
} from '../../lib/groupsApi';
import { getStoredAgeRange, isUnder13 } from '../../lib/profileApi';
import type { GroupInviteInfo } from '../../lib/invitesApi';
import type { CommunityStackParamList } from '../../navigation/CommunityStackNavigator';
import { colors, fonts, radius, space } from '../../theme';

type Props = NativeStackScreenProps<CommunityStackParamList, 'GroupJoin'>;

const PROGRESS_ON =
  'In this group, everyone can see who logged what on group goals. Your other goals stay private unless you share them.';
const PROGRESS_OFF =
  'In this group, you see the group totals and your own results. Your other goals stay private unless you share them.';

function people(count: number): string {
  return count === 1 ? '1 person' : `${count} people`;
}

/** Board 47c from People's "Have a code?": Join opens the group, Not now goes back to People. */
export default function GroupJoinScreen({ navigation, route }: Props) {
  return (
    <GroupJoinView
      code={route.params.code}
      group={route.params.group}
      onNotNow={() => navigation.popTo('CommunityMain')}
      onJoined={(groupId) => {
        navigation.popTo('CommunityMain');
        navigation.navigate('Group', { groupId });
      }}
    />
  );
}

/**
 * Board 47c, shared by People and onboarding (slice 14c). No back button. The blue note is the
 * disclosure of Share individual progress, from the look-up made when the screen opened.
 */
export function GroupJoinView({
  code,
  group,
  onJoined,
  onNotNow,
}: {
  code: string;
  group: GroupInviteInfo;
  onJoined: (groupId: string) => void | Promise<void>;
  onNotNow: () => void;
}) {
  const insets = useSafeAreaInsets();
  const bottom = Math.max(insets.bottom, PINNED_BOTTOM);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [closed, setClosed] = useState(false);
  const [ageOpen, setAgeOpen] = useState(false);
  const inviter = group.inviterName?.trim();
  const title = inviter
    ? `${inviter} invited you to ${group.groupName}`
    : `You're invited to ${group.groupName}`;

  // Groups are 13+ and the server needs an age range (assert_group_age). Ask for it here, the way
  // People does before Start a group, and join as soon as it is saved.
  const join = async (ageChecked = false) => {
    if (busy || closed) {
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      if (!ageChecked) {
        const age = await getStoredAgeRange();
        if (isUnder13(age)) {
          setMessage(GROUP_UNDER_13);
          setClosed(true);
          return;
        }
        if (!age) {
          setAgeOpen(true);
          return;
        }
      }
      const result = await acceptGroupInvite(code, group.legacy);
      if (result.status === 'ok' && result.groupId) {
        await onJoined(result.groupId);
        return;
      }
      if (result.status === 'already' && result.groupId) {
        await onJoined(result.groupId);
        return;
      }
      // The code changed since the look-up (used, expired, full, cancelled): say why.
      setMessage(groupInviteError(result.status));
      setClosed(true);
    } catch (cause) {
      if (isAgeRangeMissing(cause)) {
        setAgeOpen(true);
        return;
      }
      if (groupErrorMessage(cause, '') === GROUP_UNDER_13) {
        setClosed(true);
      }
      setMessage(groupErrorMessage(cause, 'Could not join the group. Check your connection and try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: bottom + PRIMARY_HEIGHT + 48 + space.xl }]}
      >
        <View style={styles.icon}>
          <Ionicons name="people-outline" size={44} color={colors.text} />
        </View>
        <Text style={styles.title} accessibilityRole="header">
          {title}
        </Text>
        <Text style={styles.lead}>
          {`${people(group.memberCount)} working on goals together. The admin adds group goals, and you get your own copy to log.`}
        </Text>
        {group.showMemberProgress == null ? null : (
          <View style={styles.note}>
            <Text style={styles.noteText}>{group.showMemberProgress ? PROGRESS_ON : PROGRESS_OFF}</Text>
          </View>
        )}
        {message ? (
          <Text style={styles.message} accessibilityLiveRegion="polite">
            {message}
          </Text>
        ) : null}
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: bottom }]}>
        <TextLinkButton label="Not now" muted onPress={onNotNow} />
        <View style={styles.footerGap} />
        <PrimaryButton label="Join group" onPress={() => void join()} disabled={closed} busy={busy} />
      </View>

      <GroupAgeSheet
        visible={ageOpen}
        onClose={() => setAgeOpen(false)}
        onSaved={() => {
          setAgeOpen(false);
          void join(true);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: space.lg,
  },
  icon: {
    width: 96,
    height: 96,
    borderRadius: radius.card,
    backgroundColor: colors.avatar,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  title: {
    fontSize: 28,
    fontWeight: fonts.bold,
    color: colors.text,
    textAlign: 'center',
    marginTop: space.xl,
  },
  lead: {
    fontSize: 15,
    lineHeight: 22,
    color: colors.muted,
    textAlign: 'center',
    marginTop: space.sm,
  },
  note: {
    marginTop: 28,
    borderRadius: radius.card,
    backgroundColor: colors.blueTint,
    paddingVertical: space.md,
    paddingHorizontal: 14,
  },
  noteText: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.blueText,
  },
  message: {
    fontSize: 14,
    lineHeight: 20,
    color: colors.text,
    textAlign: 'center',
    marginTop: space.lg,
  },
  footer: {
    position: 'absolute',
    left: space.lg,
    right: space.lg,
    bottom: 0,
  },
  footerGap: {
    height: 4,
  },
});
