import { callMinutes } from '../constants/coach';
import { AVA_CLOSING_COPY, AVA_CLOSING_FALLBACK } from '../constants/maya/goalChat';
import { askMayaGoal, type MayaGoalChat } from './mayaGoalApi';

/** After the goal is saved, without the screen (docs/ava-goal-chat.md). */

/** Shorter than a chat turn: the goal is saved, so nothing depends on this answer. */
const CLOSING_TIMEOUT_MS = 30_000;

/** The coach call he can book now, or null when he can't book one. */
export type BookableCall = 'first' | 'follow_up' | null;

export type MayaClosing =
  | { kind: 'message'; message: string; showChoice: boolean }
  /** 18c. The goal stays saved; her text is dropped. */
  | { kind: 'crisis' };

/** Her closing message. Never fails: one retry, then the fixed backup with the same buttons. */
export async function askMayaClosing(
  chat: MayaGoalChat,
  options: { firstGoal: boolean; coachBookable: boolean },
): Promise<MayaClosing> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const reply = await askMayaGoal(chat, {
      ...options,
      goalSaved: true,
      timeoutMs: CLOSING_TIMEOUT_MS,
    });
    if ('unavailable' in reply) {
      continue;
    }
    if (reply.crisis) {
      return { kind: 'crisis' };
    }
    const message = reply.message.trim();
    if (message) {
      return { kind: 'message', message, showChoice: reply.showSuccessTeamChoice };
    }
  }
  // The backup asks about sharing, so the buttons that answer it come along, as on the server.
  return { kind: 'message', message: AVA_CLOSING_FALLBACK, showChoice: true };
}

export type ClosingChoice = { key: 'invite' | 'coach' | 'skip'; label: string; line: string };

function coachLine(call: 'first' | 'follow_up'): string {
  const minutes = callMinutes(call);
  return call === 'follow_up'
    ? `A ${minutes}-minute coaching call.`
    : `A ${minutes}-minute call with an Achievement Coach.`;
}

/** The Success Team buttons. Empty: only Done shows. */
export function closingChoices(showChoice: boolean, call: BookableCall): ClosingChoice[] {
  if (!showChoice) {
    return [];
  }
  return [
    { key: 'invite', label: AVA_CLOSING_COPY.invite, line: AVA_CLOSING_COPY.inviteLine },
    ...(call
      ? [{ key: 'coach' as const, label: AVA_CLOSING_COPY.coach, line: coachLine(call) }]
      : []),
    { key: 'skip', label: AVA_CLOSING_COPY.skip, line: AVA_CLOSING_COPY.skipLine },
  ];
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
