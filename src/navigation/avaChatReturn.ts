import { StackActions, type NavigationProp, type ParamListBase } from '@react-navigation/native';
import type { InviteChoice } from '../lib/avaInvite';

/**
 * Invite a partner and coach booking also open on top of Ava's goal chat (the Create sheet). Back to
 * that chat, which is still there as he left it. completed: what he finished, so the chat stops
 * offering it. False: opened from somewhere else, and nothing happened.
 */
export function returnToAvaChat(
  navigation: Pick<NavigationProp<ParamListBase>, 'getState' | 'dispatch'>,
  completed?: InviteChoice,
): boolean {
  if (!navigation.getState().routes.some(({ name }) => name === 'CreateGoal')) {
    return false;
  }
  navigation.dispatch(
    StackActions.popTo('CreateGoal', completed ? { completed } : undefined, { merge: true }),
  );
  return true;
}
