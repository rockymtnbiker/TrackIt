import { createNativeStackNavigator } from '@react-navigation/native-stack';
import CommunityGuidelinesScreen from '../screens/CommunityGuidelinesScreen';
import DeleteAccountScreen from '../screens/DeleteAccountScreen';
import BadgesScreen from '../screens/you/BadgesScreen';
import ChangeEmailScreen from '../screens/you/ChangeEmailScreen';
import ChangePasswordScreen from '../screens/you/ChangePasswordScreen';
import LoginMethodScreen from '../screens/you/LoginMethodScreen';
import LearnVideosScreen from '../screens/you/LearnVideosScreen';
import PastGoalScreen from '../screens/you/PastGoalScreen';
import PastGoalsScreen from '../screens/you/PastGoalsScreen';
import PastGroupGoalScreen from '../screens/you/PastGroupGoalScreen';
import HelpFeedbackScreen from '../screens/you/HelpFeedbackScreen';
import MayaLevelScreen from '../screens/you/MayaLevelScreen';
import ScreenNameEditScreen from '../screens/you/ScreenNameEditScreen';
import SettingsScreen from '../screens/you/SettingsScreen';
import TesterQuestionnaireScreen from '../screens/you/TesterQuestionnaireScreen';
import BlockedPeopleScreen from '../screens/you/BlockedPeopleScreen';
import NotificationSettingsScreen from '../screens/you/NotificationSettingsScreen';
import YouScreen from '../screens/you/YouScreen';

/** You (the J circle): a small stack so its screens go back to You. */
export type YouStackParamList = {
  YouMain: undefined;
  ScreenName: undefined;
  Settings: undefined;
  /** Settings > Login: 67 for email sign-ins, 67a for Apple and Google. */
  Login: undefined;
  /** Login (67) > Change for the email and the password. */
  ChangeEmail: undefined;
  ChangePassword: undefined;
  MayaLevel: undefined;
  HelpFeedback: undefined;
  /** The feedback card on You, and its reminders: a Google Form in a WebView. */
  TesterQuestionnaire: undefined;
  Badges: undefined;
  LearnVideos: undefined;
  Blocked: undefined;
  // Version 1 screens, reused as they are.
  DeleteAccount: undefined;
  // Settings > Notifications (slice 17).
  Notifications: undefined;
  CommunityGuidelines: undefined;
  PastGoals: undefined;
  PastGoal: { goalId: string };
  /** Slice C: a group goal in Past goals. */
  PastGroupGoal: { entryId: string };
};

/**
 * The one place that says which You screens keep the bottom bar. Browsing screens keep it with
 * their back arrow; focused tasks with their own Save, Send or Delete button hide it. The bar also
 * hides while the keyboard is open (FloatingTabBar). Screens that keep it pad their content by
 * useFloatingTabBarHeight().
 */
const YOU_ROUTE_SHOWS_BAR: Record<keyof YouStackParamList, boolean> = {
  YouMain: true,
  PastGoals: true,
  PastGoal: true,
  PastGroupGoal: true,
  Badges: true,
  LearnVideos: true,
  Settings: true,
  Login: true,
  ChangeEmail: false,
  ChangePassword: false,
  MayaLevel: true,
  ScreenName: false,
  HelpFeedback: false,
  TesterQuestionnaire: false,
  DeleteAccount: false,
  Blocked: true,
  Notifications: true,
  CommunityGuidelines: true,
};

export function youRouteShowsBar(name: string | undefined): boolean {
  return name == null || YOU_ROUTE_SHOWS_BAR[name as keyof YouStackParamList] !== false;
}

const Stack = createNativeStackNavigator<YouStackParamList>();

export default function YouStackNavigator() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="YouMain" component={YouScreen} />
      <Stack.Screen name="ScreenName" component={ScreenNameEditScreen} />
      <Stack.Screen name="Settings" component={SettingsScreen} />
      <Stack.Screen name="Login" component={LoginMethodScreen} />
      <Stack.Screen name="ChangeEmail" component={ChangeEmailScreen} />
      <Stack.Screen name="ChangePassword" component={ChangePasswordScreen} />
      <Stack.Screen name="MayaLevel" component={MayaLevelScreen} />
      <Stack.Screen name="HelpFeedback" component={HelpFeedbackScreen} />
      {/* No swipe back: it would throw away answers typed into the form. */}
      <Stack.Screen
        name="TesterQuestionnaire"
        component={TesterQuestionnaireScreen}
        options={{ gestureEnabled: false }}
      />
      <Stack.Screen name="Badges" component={BadgesScreen} />
      <Stack.Screen name="LearnVideos" component={LearnVideosScreen} />
      <Stack.Screen name="Blocked" component={BlockedPeopleScreen} />
      <Stack.Screen name="Notifications" component={NotificationSettingsScreen} />
      <Stack.Screen name="CommunityGuidelines" component={CommunityGuidelinesScreen} />
      <Stack.Screen name="DeleteAccount" component={DeleteAccountScreen} />
      <Stack.Screen name="PastGoals" component={PastGoalsScreen} />
      <Stack.Screen name="PastGoal" component={PastGoalScreen} />
      <Stack.Screen name="PastGroupGoal" component={PastGroupGoalScreen} />
    </Stack.Navigator>
  );
}
