import { useCallback, useEffect, useRef, useState } from 'react';
import type { MayaGoalChat } from './mayaGoalApi';
import { goalChanged, openMayaGoalChat, sendMayaTurn } from './mayaGoalChat';

export type AvaChatState = {
  /** The whole chat, or null before it opens and after a crisis. */
  chat: MayaGoalChat | null;
  /** His message that has no reply yet. */
  outgoing: string | null;
  input: string;
  phase: 'idle' | 'sending' | 'retry' | 'limit' | 'crisis';
  /** The review card is over the chat. */
  reviewing: boolean;
};

const CLOSED: AvaChatState = { chat: null, outgoing: null, input: '', phase: 'idle', reviewing: false };

/**
 * Ava's goal chat for the Create sheet. It lives with the sheet, not the chat view, so going to
 * the form and back keeps the chat. Never logs anything.
 */
export function useAvaGoalChat(options: {
  firstGoal: boolean;
  coachBookable: boolean;
  /** Ava can't answer: open the form. text is his message that got no reply. */
  onUnavailable: (chat: MayaGoalChat, text: string) => void;
}) {
  const [state, setState] = useState<AvaChatState>(CLOSED);
  const stateRef = useRef(state);
  const optionsRef = useRef(options);
  optionsRef.current = options;
  /** Replies to an earlier turn are ignored. */
  const turnRef = useRef(0);

  const update = useCallback((changes: Partial<AvaChatState>) => {
    stateRef.current = { ...stateRef.current, ...changes };
    setState(stateRef.current);
  }, []);

  useEffect(
    () => () => {
      turnRef.current += 1;
    },
    [],
  );

  const run = useCallback(
    async (text: string, retried: boolean) => {
      const { chat, phase } = stateRef.current;
      if (!chat || !text || phase === 'sending' || phase === 'limit' || phase === 'crisis') {
        return;
      }
      turnRef.current += 1;
      const turn = turnRef.current;
      update({ outgoing: text, phase: 'sending' });
      const { firstGoal, coachBookable } = optionsRef.current;
      const result = await sendMayaTurn(chat, text, { firstGoal, coachBookable, retried });
      if (turn !== turnRef.current) {
        return;
      }
      switch (result.kind) {
        case 'reply':
          update({
            chat: result.chat,
            outgoing: null,
            phase: 'idle',
            // Not when she only answered a question about a goal he has already seen.
            reviewing:
              result.chat.readyToConfirm &&
              (!chat.readyToConfirm || goalChanged(chat.fields, result.chat.fields)),
          });
          break;
        case 'limit':
          update({ chat: result.chat, outgoing: null, phase: 'limit' });
          break;
        case 'retry':
          update({ phase: 'retry' });
          break;
        case 'crisis':
          update({ ...CLOSED, phase: 'crisis' });
          break;
        case 'unavailable':
          // Kept in the input, in case he opens the chat again.
          update({ input: text, outgoing: null, phase: 'idle' });
          optionsRef.current.onUnavailable(chat, text);
          break;
      }
    },
    [update],
  );

  const setInput = useCallback((input: string) => update({ input }), [update]);

  const send = useCallback(() => {
    const text = stateRef.current.input.trim();
    if (text && stateRef.current.phase === 'idle') {
      update({ input: '' });
      void run(text, false);
    }
  }, [run, update]);

  const retry = useCallback(() => {
    if (stateRef.current.phase === 'retry') {
      void run(stateRef.current.outgoing ?? '', true);
    }
  }, [run]);

  /** Opens a new chat, or the same one again. firstMessage is sent only in a new chat. */
  const open = useCallback(
    (fields: Partial<MayaGoalChat['fields']>, firstMessage = '') => {
      const { chat } = stateRef.current;
      if (chat) {
        update({ chat: { ...chat, fields: { ...chat.fields, ...fields } } });
        return;
      }
      update({ ...CLOSED, chat: openMayaGoalChat(fields) });
      if (firstMessage) {
        void run(firstMessage, false);
      }
    },
    [run, update],
  );

  const review = useCallback(() => {
    if (stateRef.current.chat?.readyToConfirm && stateRef.current.phase !== 'sending') {
      update({ reviewing: true });
    }
  }, [update]);

  /** Back to chat, with his edits as the saved fields for his next message. */
  const closeReview = useCallback(
    (fields: MayaGoalChat['fields']) => {
      const { chat } = stateRef.current;
      update({ chat: chat && { ...chat, fields }, reviewing: false });
    },
    [update],
  );

  /** Leaves for the form. A message still waiting for its reply goes back into the input. */
  const pause = useCallback((): { chat: MayaGoalChat; unsent: string } | null => {
    turnRef.current += 1;
    const { chat, outgoing, input, phase } = stateRef.current;
    if (!chat) {
      return null;
    }
    const unsent = [outgoing, input.trim()].filter(Boolean).join('\n');
    update({ input: unsent, outgoing: null, phase: phase === 'limit' ? 'limit' : 'idle' });
    return { chat, unsent };
  }, [update]);

  return { ...state, open, setInput, send, retry, review, closeReview, pause };
}
