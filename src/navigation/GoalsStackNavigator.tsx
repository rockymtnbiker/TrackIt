import { createNativeStackNavigator } from '@react-navigation/native-stack';
import BlockedMembersScreen from '../screens/BlockedMembersScreen';
import ChatScreen from '../screens/ChatScreen';
import CommunityGuidelinesScreen from '../screens/CommunityGuidelinesScreen';
import DeleteAccountScreen from '../screens/DeleteAccountScreen';
import MayaFlowScreen from '../screens/MayaFlowScreen';
import GoalScreen from '../screens/goal/GoalScreenV2';
import GoalAchievedScreen from '../screens/goal/GoalAchievedScreen';
import GoalClosedScreen from '../screens/goal/GoalClosedScreen';
import GoalSetupScreen from '../screens/GoalSetupScreen';
import GoalsListScreen from '../screens/GoalsListScreen';
import InvitePartnerScreen from '../screens/InvitePartnerScreen';
import LearnArticleScreen from '../screens/LearnArticleScreen';
import LearnScreen from '../screens/LearnScreen';
import { HowItWorksReplayScreen } from '../screens/onboarding/HowItWorksScreen';
import type { InviteChoice } from '../lib/avaInvite';
import type { CommunityStackParamList } from './CommunityStackNavigator';
import type { LearnTab } from '../constants/learn';
import ProfileScreen from '../screens/ProfileScreen';

export type GoalRouteParams = {
  goalId: string;
  readOnly?: boolean;
  ownerId?: string;
  sharedByName?: string;
  /** Open the goal scrolled to the Reminder row. */
  editReminder?: boolean;
  /** Open on this tab (Reopen lands on Details). */
  openTab?: 'details';
  /** Show a bar that returns to the weekly reflection in progress. */
  fromReflection?: boolean;
  /** Goal page opened while the Reflect tab is in reflect mode. */
  reflect?: boolean;
  /** Reflecting (11b): the week being reflected (its first day); the normal page, tinted purple. */
  reflectWeek?: string;
};

/** Journey 8: the Achieved celebration (16) and Goal closed with Maya (11b). */
export type FinishParams = {
  GoalAchieved: { goalId: string };
  GoalClosed: { goalId: string; title: string };
};

/**
 * Invite a partner (slice 12d). returnTo 'back': after sending, go back (the goal share sheet).
 * overAva: opened on top of Ava's goal chat, which is a sheet, so this covers it.
 */
export type InvitePartnerParams = { returnTo?: 'back'; overAva?: boolean } | undefined;

export type ChatParams = {
  connectionId: string;
  otherId: string | null;
  otherName: string;
  /** His icon letters, when the caller has them (else the first letter of the name). */
  otherLetters?: string | null;
  role: 'partner' | 'coach';
  /** Top-level goal to tag on messages until the chip is removed. */
  goalId?: string;
  /** Opened from the weekly reflection's "Send a note". */
  fromReflection?: boolean;
};

export type GoalsStackParamList = {
  GoalsList: undefined;
  GoalSetup: undefined;
  Maya: undefined;
  Goal: GoalRouteParams;
  GoalAchieved: FinishParams['GoalAchieved'];
  GoalClosed: FinishParams['GoalClosed'];
  Chat: ChatParams;
  InvitePartner: InvitePartnerParams;
  Profile: undefined;
  CommunityGuidelines: undefined;
  BlockedMembers: undefined;
  DeleteAccount: undefined;
  HowItWorks: undefined;
  Learn: { tab?: LearnTab } | undefined;
  LearnArticle: { id: string };
};

export type TodayStackParamList = {
  TodayMain: { focusToday?: number; freshGoalId?: string } | undefined;
  /** The Progress tab's first screen (its stack shares these routes). */
  ProgressMain: undefined;
  GoalSetup: undefined;
  /** Version 2 Create sheet, opened by the bottom bar's +. */
  /** fromWrapUp: the reflected week; Create goal then returns to Wrap up instead of Home. */
  /** completed: set on the way back to Ava's chat from Invite a partner or coach booking. */
  CreateGoal: { fromWrapUp?: string; completed?: InviteChoice } | undefined;
  /** Coach booking on top of Ava's goal chat; everywhere else it opens in People. */
  CoachBooking: CommunityStackParamList['CoachBooking'];
  CoachWeekFull: CommunityStackParamList['CoachWeekFull'];
  CoachPickTime: CommunityStackParamList['CoachPickTime'];
  CoachBooked: CommunityStackParamList['CoachBooked'];
  Maya: undefined;
  Goal: GoalRouteParams;
  GoalAchieved: FinishParams['GoalAchieved'];
  GoalClosed: FinishParams['GoalClosed'];
  Chat: ChatParams;
  InvitePartner: InvitePartnerParams;
  Learn: { tab?: LearnTab } | undefined;
  LearnArticle: { id: string };
  HowItWorks: undefined;
  /** Reflect hub (11a). from 'You' sends Back to You; weekStart opens that week. */
  ReflectHub: { weekStart?: string } | undefined;
  /** After Finish reflection: the badges this Finish earned. */
  WeekReflected: { badgeKeys: string[] };
  /** Wrap up (board ReflectWrapOff): the hub's week and goals; saving happens on its Finish. */
  WrapUp: {
    weekStart: string;
    donePct: number;
    goals: { id: string; title: string; weekPct: number | null }[];
  };
};

const Stack = createNativeStackNavigator<GoalsStackParamList>();

export default function GoalsStackNavigator() {
  return (
    <Stack.Navigator>
      <Stack.Screen
        name="GoalsList"
        component={GoalsListScreen}
        options={{ headerShown: false, title: 'Plan', headerBackTitle: 'Plan' }}
      />
      <Stack.Screen
        name="GoalSetup"
        component={GoalSetupScreen}
        options={{ title: 'Step 1 of 3', headerTitleAlign: 'center' }}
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
        name="Goal"
        component={GoalScreen}
        options={{ title: '', headerTitleAlign: 'center' }}
      />
      <Stack.Screen name="GoalAchieved" component={GoalAchievedScreen} options={{ presentation: 'fullScreenModal', headerShown: false, gestureEnabled: false }} />
      <Stack.Screen name="GoalClosed" component={GoalClosedScreen} options={{ presentation: 'fullScreenModal', headerShown: false, gestureEnabled: false }} />
      <Stack.Screen
        name="InvitePartner"
        component={InvitePartnerScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="Chat"
        component={ChatScreen}
        options={{ headerTitleAlign: 'center' }}
      />
      <Stack.Screen
        name="Profile"
        component={ProfileScreen}
        options={{
          title: 'Settings',
          headerTitleAlign: 'center',
          headerBackTitle: 'Plan',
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
      <Stack.Screen
        name="Learn"
        component={LearnScreen}
        options={{ title: 'Learn', headerTitleAlign: 'center' }}
      />
      <Stack.Screen
        name="LearnArticle"
        component={LearnArticleScreen}
        options={{ title: 'Learn', headerBackTitle: 'Learn', headerTitleAlign: 'center' }}
      />
    </Stack.Navigator>
  );
}
