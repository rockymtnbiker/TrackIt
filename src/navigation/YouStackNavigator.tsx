import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { YouPlaceholderScreen } from '../screens/PlaceholderScreens';
import PastGoalScreen from '../screens/you/PastGoalScreen';
import PastGoalsScreen from '../screens/you/PastGoalsScreen';

/** You (the J circle): a small stack so Past goals and a past goal's detail go back to You. */
export type YouStackParamList = {
  YouMain: undefined;
  PastGoals: undefined;
  PastGoal: { goalId: string };
};

const Stack = createNativeStackNavigator<YouStackParamList>();

export default function YouStackNavigator() {
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      <Stack.Screen name="YouMain" component={YouPlaceholderScreen} />
      <Stack.Screen name="PastGoals" component={PastGoalsScreen} />
      <Stack.Screen name="PastGoal" component={PastGoalScreen} />
    </Stack.Navigator>
  );
}
