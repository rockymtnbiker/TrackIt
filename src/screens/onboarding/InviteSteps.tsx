import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { InviteCodeForm } from '../../components/InviteCodeForm';
import { BackCircle } from '../../components/InviteParts';
import { KeyboardSafe } from '../../components/KeyboardSafe';
import {
  getPendingGroupInvite,
  getPendingInvite,
  setGroupLanding,
  setPartnerLanding,
  setPendingGroupInvite,
  setPendingInvite,
} from '../../navigation/onboardingHandoff';
import type { OnboardingStackParamList } from '../../navigation/OnboardingStackNavigator';
import { colors, space } from '../../theme';
import { InviteAcceptView } from '../InviteAcceptScreen';
import { ShareGoalsView } from '../ShareGoalsScreen';
import { GroupJoinView } from '../group/GroupJoinScreen';

/**
 * The invited friend's onboarding steps (slice 4b/5): code (from "Have an invite code?"),
 * Birthday, Accept, First goal, Share goals, the Notification ask, then the Partner screen. The code is only looked up
 * here; it is accepted after Birthday, so someone under 13 never connects.
 */

/** Board InviteCode, from the screen-name step. */
export function OnboardingInviteCodeScreen({
  navigation,
}: NativeStackScreenProps<OnboardingStackParamList, 'InviteCode'>) {
  const insets = useSafeAreaInsets();
  return (
    <KeyboardSafe style={styles.screen} keyboardVerticalOffset={0}>
      <View style={[styles.topBar, { paddingTop: insets.top + space.sm }]}>
        <BackCircle onPress={() => navigation.goBack()} />
      </View>
      <InviteCodeForm
        onNoCode={() => {
          setPendingInvite(null);
          setPendingGroupInvite(null);
          navigation.navigate('Birthday');
        }}
        onResult={(result) => {
          setPendingGroupInvite(null);
          if (result.kind === 'group') {
            // Slice 14c: board 47c after Birthday, so the age rule applies first.
            setPendingInvite(null);
            setPendingGroupInvite({ code: result.code, group: result.group });
          } else if (result.kind === 'found') {
            setPendingInvite({
              code: result.code,
              inviterId: result.lookup.inviterId,
              inviterName: result.lookup.inviterName,
              inviterLetters: result.lookup.inviterLetters,
            });
          } else {
            // Before the 12d migration the build 3 redeem has already connected the two people;
            // the new user carries on as without a code.
            setPendingInvite(null);
          }
          navigation.navigate('Birthday');
        }}
      />
    </KeyboardSafe>
  );
}

/** Board InviteAccept for a new user, after Birthday. "Not now" goes on to How it works. */
export function OnboardingInviteAcceptScreen({
  navigation,
}: NativeStackScreenProps<OnboardingStackParamList, 'InviteAccept'>) {
  const invite = getPendingInvite();
  if (!invite) {
    return <View style={styles.screen} />;
  }
  return (
    <InviteAcceptView
      code={invite.code}
      inviterName={invite.inviterName}
      inviterLetters={invite.inviterLetters}
      newUser
      onNotNow={() => {
        setPendingInvite(null);
        navigation.navigate('HowItWorks');
      }}
      onAccepted={async (acceptedName) => {
        setPendingInvite(null);
        setPartnerLanding({
          partnerId: invite.inviterId,
          name: acceptedName?.trim() || invite.inviterName?.trim() || 'your partner',
        });
        navigation.navigate('FirstGoal');
      }}
    />
  );
}

/**
 * Board 47c for a new user, after Birthday (slice 14c). Join group goes on to First goal, then the
 * notification ask, then the group's home. "Not now" goes on to How it works.
 */
export function OnboardingGroupJoinScreen({
  navigation,
}: NativeStackScreenProps<OnboardingStackParamList, 'GroupJoin'>) {
  const invite = getPendingGroupInvite();
  if (!invite) {
    return <View style={styles.screen} />;
  }
  return (
    <GroupJoinView
      code={invite.code}
      group={invite.group}
      onNotNow={() => {
        setPendingGroupInvite(null);
        navigation.navigate('HowItWorks');
      }}
      onJoined={(groupId) => {
        setPendingGroupInvite(null);
        setGroupLanding({ groupId });
        navigation.navigate('FirstGoal');
      }}
    />
  );
}

/** Board ShareGoals after the first goal: no back circle; Done or "Share nothing" go to the ask. */
export function OnboardingShareGoalsScreen({
  navigation,
  route,
}: NativeStackScreenProps<OnboardingStackParamList, 'ShareGoals'>) {
  return (
    <ShareGoalsView
      partnerId={route.params.partnerId}
      name={route.params.name}
      firstTime
      showShareNothing
      onDone={() => navigation.navigate('NotifyAsk', { goalId: route.params.goalId })}
    />
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bg,
  },
  topBar: {
    paddingHorizontal: space.lg,
    paddingBottom: space.sm,
  },
});
