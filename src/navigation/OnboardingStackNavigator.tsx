import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import GoalSetupScreen from '../screens/GoalSetupScreen';
import MayaFlowScreen from '../screens/MayaFlowScreen';
import type { CommunityStackParamList } from './CommunityStackNavigator';
import FirstGoalScreen from '../screens/onboarding/FirstGoalScreen';
import HowItWorksScreen from '../screens/onboarding/HowItWorksScreen';
import BirthdayScreen from '../screens/onboarding/BirthdayScreen';
import ScreenNameScreen from '../screens/onboarding/ScreenNameScreen';
import {
  OnboardingInviteAcceptScreen,
  OnboardingInviteCodeScreen,
  OnboardingShareGoalsScreen,
} from '../screens/onboarding/InviteSteps';
import type { GoalsStackParamList } from './GoalsStackNavigator';

export type OnboardingStackParamList = {
  ScreenName: undefined;
  /** Board InviteCode, from "Have an invite code?". */
  InviteCode: undefined;
  Birthday: undefined;
  /** Board InviteAccept for a new user; reads the code held in onboardingHandoff. */
  InviteAccept: undefined;
  HowItWorks: undefined;
  FirstGoal: undefined;
  GoalSetup: undefined;
  Maya: undefined;
  /** Board ShareGoals after an invited friend's first goal. */
  ShareGoals: { partnerId: string; name: string };
};

const Stack = createNativeStackNavigator<OnboardingStackParamList>();

function OnboardingMaya(
  props: NativeStackScreenProps<OnboardingStackParamList, 'Maya'>,
) {
  return (
    <MayaFlowScreen
      {...(props as NativeStackScreenProps<CommunityStackParamList, 'Maya'>)}
    />
  );
}

function OnboardingGoalSetup(
  props: NativeStackScreenProps<OnboardingStackParamList, 'GoalSetup'>,
) {
  return (
    <GoalSetupScreen
      {...(props as NativeStackScreenProps<GoalsStackParamList, 'GoalSetup'>)}
    />
  );
}

export default function OnboardingStackNavigator() {
  return (
    <Stack.Navigator screenOptions={{ headerTitleAlign: 'center' }}>
      <Stack.Screen
        name="ScreenName"
        component={ScreenNameScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="InviteCode"
        component={OnboardingInviteCodeScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen name="Birthday" component={BirthdayScreen} options={{ headerShown: false }} />
      <Stack.Screen
        name="InviteAccept"
        component={OnboardingInviteAcceptScreen}
        options={{ headerShown: false, gestureEnabled: false }}
      />
      <Stack.Screen
        name="HowItWorks"
        component={HowItWorksScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="FirstGoal"
        component={FirstGoalScreen}
        options={{ headerShown: false }}
      />
      <Stack.Screen
        name="GoalSetup"
        component={OnboardingGoalSetup}
        options={{ title: 'Step 1 of 3', headerBackTitle: 'Back' }}
      />
      <Stack.Screen
        name="Maya"
        component={OnboardingMaya}
        options={{
          presentation: 'fullScreenModal',
          title: 'Maya',
          headerTitleAlign: 'center',
          headerBackVisible: false,
        }}
      />
      <Stack.Screen
        name="ShareGoals"
        component={OnboardingShareGoalsScreen}
        options={{ headerShown: false, gestureEnabled: false }}
      />
    </Stack.Navigator>
  );
}
