import { StackActions, type NavigationProp, type ParamListBase } from '@react-navigation/native';

export type LeaveTarget = 'home' | 'create' | 'people';

/**
 * End a finish or close flow: clear the stack it ran in, then open Home, the Create sheet or
 * People. Works from any stack that has the Goal route (Home, Plan, Reflect, People).
 */
export function leaveGoalFlow(
  navigation: NavigationProp<ParamListBase>,
  target: LeaveTarget,
): void {
  const tabs = navigation.getParent();
  navigation.dispatch(StackActions.popToTop());
  if (!tabs) {
    return;
  }
  if (target === 'people') {
    tabs.navigate('Community');
    return;
  }
  tabs.navigate('Today', { screen: target === 'create' ? 'CreateGoal' : 'TodayMain' });
}
