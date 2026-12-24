import { createNativeStackNavigator } from '@react-navigation/native-stack';
import BlockedMembersScreen from '../screens/BlockedMembersScreen';
import ChatScreen from '../screens/ChatScreen';
import CoachGoalPickScreen from '../screens/coach/CoachGoalPickScreen';
import CoachBookedScreen from '../screens/coach/CoachBookedScreen';
import CoachChangeTimeScreen from '../screens/coach/CoachChangeTimeScreen';
import CoachPickTimeScreen from '../screens/coach/CoachPickTimeScreen';
import CoachWeekFullScreen from '../screens/coach/CoachWeekFullScreen';
import CommunityGuidelinesScreen from '../screens/CommunityGuidelinesScreen';
import PeopleScreen from '../screens/PeopleScreen';
import DeleteAccountScreen from '../screens/DeleteAccountScreen';
import LearnArticleScreen from '../screens/LearnArticleScreen';
import LearnScreen from '../screens/LearnScreen';
import GoalScreen from '../screens/goal/GoalScreenV2';
import GoalAchievedScreen from '../screens/goal/GoalAchievedScreen';
import GoalClosedScreen from '../screens/goal/GoalClosedScreen';
import GroupScreen from '../screens/GroupScreen';
import GroupGoalScreen from '../screens/group/GroupGoalScreen';
import GroupHomeScreen from '../screens/group/GroupHomeScreen';
import GroupInviteScreen from '../screens/group/GroupInviteScreen';
import GroupGoalFormScreen from '../screens/group/GroupGoalFormScreen';
import GroupJoinScreen from '../screens/group/GroupJoinScreen';
import GroupMembersScreen from '../screens/group/GroupMembersScreen';
import GroupReadyScreen from '../screens/group/GroupReadyScreen';
import GroupSettingsScreen from '../screens/group/GroupSettingsScreen';
import GroupWhoScreen from '../screens/group/GroupWhoScreen';
import StartGroupScreen from '../screens/group/StartGroupScreen';
import PartnerScreen from '../screens/PartnerScreen';
import InviteAcceptScreen from '../screens/InviteAcceptScreen';
import InviteCodeScreen from '../screens/InviteCodeScreen';
import InvitePartnerScreen from '../screens/InvitePartnerScreen';
import ShareGoalsScreen from '../screens/ShareGoalsScreen';
import SharingScreen from '../screens/SharingScreen';
import MayaFlowScreen from '../screens/MayaFlowScreen';
import MayaHomeScreen from '../screens/MayaHomeScreen';
import { HowItWorksReplayScreen } from '../screens/onboarding/HowItWorksScreen';
import ProfileScreen from '../screens/ProfileScreen';
import type { LearnTab } from '../constants/learn';
import type { CoachCallKind } from '../lib/coachBookingApi';
import type { BookingReturn } from '../lib/useReturnAfterBooking';
import type { GroupInviteInfo } from '../lib/invitesApi';
import type {
  ChatParams,
  FinishParams,
  GoalRouteParams,
  InvitePartnerParams,
} from './GoalsStackNavigator';

export type CommunityStackParamList = {
  CommunityMain:
    | {
        openInvite?: boolean;
        openCodeInvite?: { goalId: string; goalTitle: string; title: string };
      }
    | undefined;
  Learn: { tab?: LearnTab } | undefined;
  LearnArticle: { id: string };
  MayaHome: undefined;
  Maya: undefined;
  /** Slice 14g: which tab opens; Overview when left out. */
  Partner: { connectionId: string; name: string; partnerId: string | null; tab?: 'overview' | 'chat' };
  Chat: ChatParams;
  /** Board Sharing: every goal and who sees it (browse screen). */
  Sharing: undefined;
  /**
   * Screen 23b, the goal and note for the Achievement Coach. Book a call opens it for a first
   * call or a follow-up (startCoachBooking). The first of preselectGoalIds that is an active
   * personal goal starts chosen.
   */
  CoachBooking:
    | { kind?: CoachCallKind; preselectGoalIds?: string[]; returnTo?: BookingReturn }
    | undefined;
  /** Screen 23c: this week's call times are full. Done returns to People, or to returnTo. */
  CoachWeekFull: { returnTo?: BookingReturn } | undefined;
  /** Screen 23: the Cal.com page for the pending booking (bookingId is sent as trackit_ref). */
  CoachPickTime: { bookingId: string; kind?: CoachCallKind };
  /** Screen 24, after Cal.com confirms. Done returns to People; no back. */
  CoachBooked: { bookingId: string };
  /** Booked card's Change time (24a): Cal.com's reschedule page. Back to People when confirmed. */
  CoachChangeTime: { bookingId: string };
  /**
   * Board ShareGoals: what I share with one partner (task screen). firstTime and
   * showShareNothing are for the first connection (slice 12d).
   */
  ShareGoals: { partnerId: string; name: string; firstTime?: boolean; showShareNothing?: boolean };
  /** "Invite a partner" (board InviteSettings, manual form). Task screen. */
  InvitePartner: InvitePartnerParams;
  /** Board InviteCode: "Got an invite code?". Task screen. */
  InviteCode: undefined;
  /** Boards InviteAccept and InviteAcceptExisting, for a code that looked up as ok. Task screen. */
  InviteAccept: {
    code: string;
    inviterName: string | null;
    inviterLetters: string | null;
    inviterId: string | null;
  };
  Goal: GoalRouteParams;
  GoalAchieved: FinishParams['GoalAchieved'];
  GoalClosed: FinishParams['GoalClosed'];
  Profile: undefined;
  CommunityGuidelines: undefined;
  BlockedMembers: undefined;
  DeleteAccount: undefined;
  HowItWorks: undefined;
  /** Group home (board Group). */
  /** Slice 14g: which tab opens; Overview when left out. */
  Group: { groupId: string; tab?: 'overview' | 'chat' | 'members' };
  /** Board GroupGoal. */
  GroupGoal: { groupId: string; groupGoalId: string };
  /** Boards GroupWho and GroupWhoPrivate. */
  GroupWho: { groupId: string; groupGoalId: string };
  /** The version 1 group chat on its own screen (slice 14a). */
  GroupSection: { groupId: string; section: 'chat' };
  /** Board 21d (slice 14b). */
  GroupMembers: { groupId: string };
  /** Board 21e, admins only (slice 14b). */
  GroupSettings: { groupId: string };
  /** Invite one person to a group (board 20c with group wording; slice 14c). Admins only. */
  GroupInvite: { groupId: string; groupName: string };
  /** Board 47c: a group code that looked up as ok (slice 14c). Task screen. */
  GroupJoin: { code: string; group: GroupInviteInfo };
  /** Board 22: Start a group (slice 14d). Task screen. */
  StartGroup: undefined;
  /** Board 22b: the new group is ready (slice 14d). No back. */
  GroupReady: { groupId: string; groupName: string };
  /**
   * Add a group goal (boards 10 to 43b with group wording), or edit one when groupGoalId is set
   * (slice 14d). Admins only. after 'home': the group home replaces this screen when it is done.
   */
  GroupGoalForm: { groupId: string; groupName: string; groupGoalId?: string; after?: 'home' };
};

const Stack = createNativeStackNavigator<CommunityStackParamList>();

export default function CommunityStackNavigator() {
  return (
    <Stack.Navigator>
      <Stack.Screen
        name="CommunityMain"
        component={PeopleScreen}
        options={{
          headerShown: false,
          title: 'Connect',
          headerBackTitle: 'Connect',
        }}
      />
      <Stack.Screen
        name="Learn"
        component={LearnScreen}
        options={{
          title: 'Learn',
          headerTitleAlign: 'center',
        }}
      />
      <Stack.Screen
        name="LearnArticle"
        component={LearnArticleScreen}
        options={{
          title: 'Learn',
          headerBackTitle: 'Learn',
          headerTitleAlign: 'center',
        }}
      />
      <Stack.Screen name="Group" component={GroupHomeScreen} options={{ headerShown: false }} />
      <Stack.Screen name="GroupGoal" component={GroupGoalScreen} options={{ headerShown: false }} />
      <Stack.Screen name="GroupWho" component={GroupWhoScreen} options={{ headerShown: false }} />
      <Stack.Screen
        name="GroupMembers"
        component={GroupMembersScreen}
        options={{ headerShown: false, animation: 'none' }}
      />
      <Stack.Screen name="GroupSettings" component={GroupSettingsScreen} options={{ headerShown: false }} />
      <Stack.Screen name="GroupInvite" component={GroupInviteScreen} options={{ headerShown: false }} />
      <Stack.Screen
        name="GroupJoin"
        component={GroupJoinScreen}
        options={{ headerShown: false, gestureEnabled: false }}
      />
      <Stack.Screen name="StartGroup" component={StartGroupScreen} options={{ headerShown: false }} />
      <Stack.Screen
        name="GroupReady"
        component={GroupReadyScreen}
        options={{ headerShown: false, gestureEnabled: false }}
      />
      <Stack.Screen name="GroupGoalForm" component={GroupGoalFormScreen} options={{ headerShown: false }} />
      <Stack.Screen name="GroupSection" component={GroupScreen} options={{ headerShown: false, animation: 'none' }} />
      <Stack.Screen
        name="MayaHome"
        component={MayaHomeScreen}
        options={{
          title: 'Ava',
          headerTitleAlign: 'center',
          headerBackTitle: 'Connect',
        }}
      />
      <Stack.Screen
        name="Maya"
        component={MayaFlowScreen}
        options={{
          presentation: 'fullScreenModal',
          title: 'Ava',
          headerTitleAlign: 'center',
          headerBackVisible: false,
        }}
      />
      <Stack.Screen
        name="Profile"
        component={ProfileScreen}
        options={{
          title: 'Settings',
          headerTitleAlign: 'center',
          headerBackTitle: 'Connect',
        }}
      />
      <Stack.Screen
        name="CommunityGuidelines"
        component={CommunityGuidelinesScreen}
        options={{ title: 'Guidelines', headerTitleAlign: 'center' }}
      />
      <Stack.Screen
        name="BlockedMembers"
        component={BlockedMembersScreen}
        options={{ title: 'Blocked members', headerTitleAlign: 'center' }}
      />
      <Stack.Screen
        name="DeleteAccount"
        component={DeleteAccountScreen}
        options={{ title: 'Delete account', headerTitleAlign: 'center' }}
      />
      <Stack.Screen
        name="HowItWorks"
        component={HowItWorksReplayScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen name="Sharing" component={SharingScreen} options={{ headerShown: false }} />
      <Stack.Screen
        name="CoachBooking"
        component={CoachGoalPickScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="CoachWeekFull"
        component={CoachWeekFullScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="CoachPickTime"
        component={CoachPickTimeScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="CoachBooked"
        component={CoachBookedScreen}
        options={{ headerShown: false, gestureEnabled: false }}
      />
      <Stack.Screen
        name="CoachChangeTime"
        component={CoachChangeTimeScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="InvitePartner"
        component={InvitePartnerScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen name="InviteCode" component={InviteCodeScreen} options={{ headerShown: false }} />
      <Stack.Screen
        name="InviteAccept"
        component={InviteAcceptScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="ShareGoals"
        component={ShareGoalsScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="Chat"
        component={ChatScreen}
        options={{
          headerTitleAlign: 'center',
          headerBackTitle: 'Connect',
        }}
      />
      <Stack.Screen
        name="Partner"
        component={PartnerScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="Goal"
        component={GoalScreen}
        options={{ title: '', headerTitleAlign: 'center' }}
      />
      <Stack.Screen name="GoalAchieved" component={GoalAchievedScreen} options={{ presentation: 'fullScreenModal', headerShown: false, gestureEnabled: false }} />
      <Stack.Screen name="GoalClosed" component={GoalClosedScreen} options={{ presentation: 'fullScreenModal', headerShown: false, gestureEnabled: false }} />
    </Stack.Navigator>
  );
}
