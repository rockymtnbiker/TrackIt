import { createNativeStackNavigator } from '@react-navigation/native-stack';
import type { LearnTab } from '../constants/learn';
import LearnArticleScreen from '../screens/LearnArticleScreen';
import LearnScreen from '../screens/LearnScreen';
import { HowItWorksReplayScreen } from '../screens/onboarding/HowItWorksScreen';
import PastGoalScreen from '../screens/you/PastGoalScreen';
import PastGoalsScreen from '../screens/you/PastGoalsScreen';
import ScreenNameEditScreen from '../screens/you/ScreenNameEditScreen';
import YouScreen from '../screens/you/YouScreen';

/** You (the J circle): a small stack so its screens go back to You. */
export type YouStackParamList = {
  YouMain: undefined;
  ScreenName: undefined;
  PastGoals: undefined;
  PastGoal: { goalId: string };
  // TEMP: version 1's Learn until the Learn videos (slice 16b).
  Learn: { tab?: LearnTab } | undefined;
  LearnArticle: { id: string };
  HowItWorks: undefined;
};

const Stack = createNativeStackNavigator<YouStackParamList>();

export default function YouStackNavigator() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="YouMain" component={YouScreen} />
      <Stack.Screen name="ScreenName" component={ScreenNameEditScreen} />
      <Stack.Screen name="PastGoals" component={PastGoalsScreen} />
      <Stack.Screen name="PastGoal" component={PastGoalScreen} />
      <Stack.Screen
        name="Learn"
        component={LearnScreen}
        options={{ headerShown: true, title: 'Learn', headerTitleAlign: 'center' }}
      />
      <Stack.Screen
        name="LearnArticle"
        component={LearnArticleScreen}
        options={{
          headerShown: true,
          title: 'Learn',
          headerBackTitle: 'Learn',
          headerTitleAlign: 'center',
        }}
      />
      <Stack.Screen name="HowItWorks" component={HowItWorksReplayScreen} />
    </Stack.Navigator>
  );
}
