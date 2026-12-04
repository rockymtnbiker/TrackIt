import { StackActions, type NavigationProp, type ParamListBase } from '@react-navigation/native';

export type LeaveTarget = 'home' | 'create' | 'people' | 'pastGoals';

/**
 * End a finish or close flow: clear the stack it ran in, then open Home, the Create sheet, People
 * or Past goals (on You, so Back from Past goals returns to You). Works from any stack that has
 * the Goal route (Home, Plan, Reflect, People).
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
  if (target === 'pastGoals') {
    tabs.navigate('You', {
      state: { routes: [{ name: 'YouMain' }, { name: 'PastGoals' }] },
    });
    return;
  }
  tabs.navigate('Today', { screen: target === 'create' ? 'CreateGoal' : 'TodayMain' });
}

/**
 * Open a goal on Home's stack at its Details tab, with Home under it (Reopen from Past goals).
 * The Home stack is replaced so an older copy of the goal screen is not reused.
 */
export function openGoalDetailsOnHome(
  navigation: NavigationProp<ParamListBase>,
  goalId: string,
): void {
  const tabs = navigation.getParent();
  navigation.dispatch(StackActions.popToTop());
  tabs?.navigate('Today', {
    state: {
      routes: [{ name: 'TodayMain' }, { name: 'Goal', params: { goalId, openTab: 'details' } }],
    },
  });
}
