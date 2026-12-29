import { AVA_INVITE_COPY } from '../constants/maya/goalChat';

/** The invitation card in Ava's goal chat, without the screen (docs/ava-goal-chat.md). */

/** The coach call he can book now, or null when he can't book one. */
export type BookableCall = 'first' | 'follow_up' | null;

export type InviteChoice = 'invite' | 'coach';

/** The card's buttons. One he has completed is gone; with none left there is no card. */
export function inviteChoices(
  call: BookableCall,
  completed: readonly InviteChoice[],
): { key: InviteChoice; label: string }[] {
  const all: { key: InviteChoice; label: string }[] = [
    { key: 'invite', label: AVA_INVITE_COPY.invite },
    ...(call ? [{ key: 'coach' as const, label: AVA_INVITE_COPY.coach }] : []),
  ];
  return all.filter(({ key }) => !completed.includes(key));
}

/** adult: useCoachAvailable(). history: null until it is known, and when it can't be read. */
export function bookableCall(
  adult: boolean,
  history: 'none' | 'upcoming' | 'past' | null,
): BookableCall {
  // One call at a time: with a call booked, there is nothing to book.
  if (!adult || history === null || history === 'upcoming') {
    return null;
  }
  return history === 'past' ? 'follow_up' : 'first';
}
