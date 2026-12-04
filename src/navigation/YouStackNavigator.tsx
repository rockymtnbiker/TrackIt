import { createNativeStackNavigator } from '@react-navigation/native-stack';
import BlockedScreen from '../screens/BlockedScreen';
import DeleteAccountScreen from '../screens/DeleteAccountScreen';
import BadgesScreen from '../screens/you/BadgesScreen';
import LearnVideosScreen from '../screens/you/LearnVideosScreen';
import PastGoalScreen from '../screens/you/PastGoalScreen';
import PastGoalsScreen from '../screens/you/PastGoalsScreen';
import HelpFeedbackScreen from '../screens/you/HelpFeedbackScreen';
import MayaLevelScreen from '../screens/you/MayaLevelScreen';
import ScreenNameEditScreen from '../screens/you/ScreenNameEditScreen';
import SettingsScreen from '../screens/you/SettingsScreen';
import YouScreen from '../screens/you/YouScreen';

/** You (the J circle): a small stack so its screens go back to You. */
export type YouStackParamList = {
  YouMain: undefined;
  ScreenName: undefined;
  Settings: undefined;
  MayaLevel: undefined;
  HelpFeedback: undefined;
  Badges: undefined;
  LearnVideos: undefined;
  // Version 1 screens, reused as they are.
  Blocked: undefined;
  DeleteAccount: undefined;
  PastGoals: undefined;
  PastGoal: { goalId: string };
};

const Stack = createNativeStackNavigator<YouStackParamList>();

export default function YouStackNavigator() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="YouMain" component={YouScreen} />
      <Stack.Screen name="ScreenName" component={ScreenNameEditScreen} />
      <Stack.Screen name="Settings" component={SettingsScreen} />
      <Stack.Screen name="MayaLevel" component={MayaLevelScreen} />
      <Stack.Screen name="HelpFeedback" component={HelpFeedbackScreen} />
      <Stack.Screen name="Badges" component={BadgesScreen} />
      <Stack.Screen name="LearnVideos" component={LearnVideosScreen} />
      <Stack.Screen
        name="Blocked"
        component={BlockedScreen}
        options={{ headerShown: true, title: 'Blocked people', headerTitleAlign: 'center' }}
      />
      <Stack.Screen
        name="DeleteAccount"
        component={DeleteAccountScreen}
        options={{ headerShown: true, title: 'Delete account', headerTitleAlign: 'center' }}
      />
      <Stack.Screen name="PastGoals" component={PastGoalsScreen} />
      <Stack.Screen name="PastGoal" component={PastGoalScreen} />
    </Stack.Navigator>
  );
}
