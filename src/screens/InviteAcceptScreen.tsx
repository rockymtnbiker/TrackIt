import type {
  NativeStackNavigationProp,
  NativeStackScreenProps,
} from '@react-navigation/native-stack';
import { useEffect, useLayoutEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { inviteCodeError, PINNED_BOTTOM, PrimaryButton, TextLinkButton } from '../components/InviteParts';
import { useCommunity } from '../context/CommunityContext';
import { getAllGoals } from '../lib/goalTreeApi';
import { acceptPartnerInvite } from '../lib/invitesApi';
import { avatarLetters, partnerName } from '../lib/partners';
import type { CommunityStackParamList } from '../navigation/CommunityStackNavigator';
import { colors, fonts, radius, space } from '../theme';
import type { Connection } from '../types/community';

type Props = NativeStackScreenProps<CommunityStackParamList, 'InviteAccept'>;
type Navigation = Pick<NativeStackNavigationProp<CommunityStackParamList>, 'navigate' | 'popTo'>;

async function hasNoGoals(): Promise<boolean> {
  try {
    return (await getAllGoals()).length === 0;
  } catch {
    return false;
  }
}

/**
 * Slice 5 hook: a new user (no goals yet) sets up a first goal after accepting. Until slice 5 it
 * returns to People.
 */
function continueToFirstGoal(navigation: Navigation, _partner: { id: string | null; name: string }) {
  navigation.popTo('CommunityMain');
}

/**
 * After a partner invite is accepted: an existing user picks what to share ("Share with Sam?"),
 * then People; a new user goes on to the first-goal hook. inviterId is null on the build 3 path,
 * where the new partner is found by name among my connections.
 */
export async function afterPartnerAccepted(
  navigation: Navigation,
  refreshConnections: () => Promise<Connection[]>,
  input: { inviterId: string | null; inviterName: string | null; newUser?: boolean },
): Promise<void> {
  const connections = await refreshConnections().catch(() => [] as Connection[]);
  const name = input.inviterName?.trim() || 'your partner';
  let partnerId = input.inviterId;
  if (!partnerId && input.inviterName) {
    const match = connections
      .filter(
        (connection) =>
          connection.status.toLowerCase() === 'accepted' &&
          partnerName(connection) === input.inviterName,
      )
      .sort((a, b) =>
        (b.acceptedAt ?? b.createdAt).localeCompare(a.acceptedAt ?? a.createdAt),
      )[0];
    partnerId = match?.partnerId ?? null;
  }
  const newUser = input.newUser ?? (await hasNoGoals());
  if (newUser) {
    continueToFirstGoal(navigation, { id: partnerId, name });
    return;
  }
  navigation.popTo('CommunityMain');
  if (partnerId) {
    navigation.navigate('ShareGoals', {
      partnerId,
      name,
      firstTime: true,
      showShareNothing: true,
    });
  }
}

/**
 * Boards InviteAccept (new user) and InviteAcceptExisting. Task screen: no bar. Shown only for a
 * code that looked up as ok. "Not now" leaves the invite valid.
 */
export default function InviteAcceptScreen({ navigation, route }: Props) {
  const { refreshConnections } = useCommunity();
  const [newUser, setNewUser] = useState<boolean | null>(null);

  useLayoutEffect(() => {
    navigation.setOptions({ headerShown: false });
  }, [navigation]);

  useEffect(() => {
    let live = true;
    void hasNoGoals().then((none) => {
      if (live) {
        setNewUser(none);
      }
    });
    return () => {
      live = false;
    };
  }, []);

  return (
    <InviteAcceptView
      code={route.params.code}
      inviterName={route.params.inviterName}
      inviterLetters={route.params.inviterLetters}
      newUser={newUser}
      onNotNow={() => navigation.popTo('CommunityMain')}
      onAccepted={(acceptedName) =>
        afterPartnerAccepted(navigation, refreshConnections, {
          inviterId: route.params.inviterId,
          inviterName: acceptedName ?? route.params.inviterName,
          newUser: newUser ?? undefined,
        })
      }
    />
  );
}

/**
 * The accept screen itself, shared by People (above) and onboarding. newUser picks the info line;
 * null hides it while unknown. A code that changed since the look-up shows why, and Accept turns off.
 */
export function InviteAcceptView({
  code,
  inviterName,
  inviterLetters,
  newUser,
  onAccepted,
  onNotNow,
}: {
  code: string;
  inviterName: string | null;
  inviterLetters: string | null;
  newUser: boolean | null;
  onAccepted: (inviterName: string | null) => Promise<void>;
  onNotNow: () => void;
}) {
  const insets = useSafeAreaInsets();
  const name = inviterName?.trim() || 'Your friend';
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [closed, setClosed] = useState(false);
  const bottom = Math.max(insets.bottom, PINNED_BOTTOM);

  const accept = async () => {
    if (busy || closed) {
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const result = await acceptPartnerInvite(code);
      if (result.status !== 'ok') {
        // The code changed since the look-up (used, expired, blocked): show why instead.
        setMessage(inviteCodeError(result.status, result.inviterName));
        setClosed(true);
        return;
      }
      await onAccepted(result.inviterName ?? inviterName);
    } catch {
      setMessage('Could not accept the invite. Check your connection and try again.');
    } finally {
      setBusy(false);
    }
  };

  const info = newUser
    ? `Next we will set up your first goal so you have something to share with ${name}.`
    : `You choose which goals ${name} can see. Nothing is shared until you say so.`;

  return (
    <View style={[styles.screen, { paddingTop: insets.top }]}>
      <ScrollView contentContainerStyle={[styles.content, { paddingBottom: bottom + 56 + 48 + space.xl }]}>
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{avatarLetters(inviterLetters, name)}</Text>
        </View>
        <Text style={styles.title} accessibilityRole="header">
          {name} wants you as a partner
        </Text>
        <Text style={styles.lead}>
          Partners support and push each other, and each of you decides which goals to share.
        </Text>
        {newUser == null ? null : (
          <View style={styles.info}>
            <Text style={styles.infoText}>{info}</Text>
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
        <PrimaryButton label="Accept" onPress={() => void accept()} disabled={closed} busy={busy} />
      </View>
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
  avatar: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: colors.avatar,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'center',
  },
  avatarText: {
    fontSize: 36,
    fontWeight: fonts.bold,
    color: colors.text,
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
  info: {
    marginTop: 28,
    borderRadius: radius.card,
    backgroundColor: colors.blueTint,
    paddingVertical: space.md,
    paddingHorizontal: 14,
  },
  infoText: {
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
