import { createNativeStackNavigator } from '@react-navigation/native-stack';
import FirstGoalScreen from '../screens/onboarding/FirstGoalScreen';
import NotifyAskScreen from '../screens/onboarding/NotifyAskScreen';
import HowItWorksScreen from '../screens/onboarding/HowItWorksScreen';
import BirthdayScreen from '../screens/onboarding/BirthdayScreen';
import ScreenNameScreen from '../screens/onboarding/ScreenNameScreen';
import {
  OnboardingGroupJoinScreen,
  OnboardingInviteAcceptScreen,
  OnboardingInviteCodeScreen,
  OnboardingShareGoalsScreen,
} from '../screens/onboarding/InviteSteps';

export type OnboardingStackParamList = {
  ScreenName: undefined;
  /** Board InviteCode, from "Have an invite code?". */
  InviteCode: undefined;
  Birthday: undefined;
  /** Board InviteAccept for a new user; reads the code held in onboardingHandoff. */
  InviteAccept: undefined;
  /** Board 47c for a new user; reads the group code held in onboardingHandoff (slice 14c). */
  GroupJoin: undefined;
  HowItWorks: undefined;
  FirstGoal: undefined;
  /** Board ShareGoals after an invited friend's first goal. */
  ShareGoals: { partnerId: string; name: string; goalId: string };
  /** Board NotifyAsk, after the first goal (null: a new group member skipped it, slice 14c). */
  NotifyAsk: { goalId: string | null };
};

const Stack = createNativeStackNavigator<OnboardingStackParamList>();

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
        name="GroupJoin"
        component={OnboardingGroupJoinScreen}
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
        name="NotifyAsk"
        component={NotifyAskScreen}
        options={{ headerShown: false, gestureEnabled: false }}
      />
      <Stack.Screen
        name="ShareGoals"
        component={OnboardingShareGoalsScreen}
        options={{ headerShown: false, gestureEnabled: false }}
      />
    </Stack.Navigator>
  );
}
