import { useCallback, useEffect, useRef, useState } from 'react';
import { AVA_KEEP_GOING } from '../constants/maya/goalChat';
import type { Goal } from '../types/goal';
import { createGoalTree } from './goalTreeApi';
import { todayLocal } from './localDate';
import type { MayaGoalChat } from './mayaGoalApi';
import { goalChanged, messagesLeft, openMayaGoalChat, sendMayaTurn } from './mayaGoalChat';
import { mayaGoalPlan } from './mayaGoalPlan';
import {
  fieldsFromReview,
  reviewFromFields,
  withoutRemovedFirstStep,
  type GoalReview,
} from './mayaGoalReview';

export type AvaChatState = {
  /** The whole chat, or null before it opens and after a crisis. */
  chat: MayaGoalChat | null;
  /** His message that has no reply yet. */
  outgoing: string | null;
  input: string;
  phase: 'idle' | 'sending' | 'retry' | 'limit' | 'crisis';
  /** The goal summary in the thread, with his edits. From when the goal is first ready to save. */
  review: GoalReview | null;
  /** How many messages come before the summary. */
  reviewAt: number;
  /** She stopped answering, but the summary can still be saved. */
  away: boolean;
  saving: 'no' | 'saving' | 'failed' | 'saved';
};

const CLOSED: AvaChatState = {
  chat: null,
  outgoing: null,
  input: '',
  phase: 'idle',
  review: null,
  reviewAt: 0,
  away: false,
  saving: 'no',
};

/** A message that got no reply, back in the input before anything typed since. */
function unsentText(outgoing: string | null, input: string): string {
  // The Keep going button's words are not something he typed.
  const mine = outgoing === AVA_KEEP_GOING.message ? null : outgoing;
  return [mine, input.trim()].filter(Boolean).join('\n');
}

/** The chat with his edits to the summary as its saved fields. */
function withEdits({ chat, review }: AvaChatState): MayaGoalChat | null {
  return chat && review ? { ...chat, fields: fieldsFromReview(review, chat.fields) } : chat;
}

/**
 * Ava's goal chat for the Create sheet. It lives with the sheet, not the chat view, so going to
 * the form and back keeps the chat. Never logs anything.
 */
export function useAvaGoalChat(options: {
  firstGoal: boolean;
  coachBookable: boolean;
  /** Ava can't answer and there is nothing to save yet: open the form. text got no reply. */
  onUnavailable: (chat: MayaGoalChat, text: string) => void;
  /** chat: the whole chat, with the fields that were saved. */
  onSaved: (goal: Goal, chat: MayaGoalChat) => void;
}) {
  const [state, setState] = useState<AvaChatState>(CLOSED);
  const stateRef = useRef(state);
  const optionsRef = useRef(options);
  optionsRef.current = options;
  /** Replies to an earlier turn are ignored. */
  const turnRef = useRef(0);
  /** Set at once, before React draws the button as off, so a double tap saves one goal. */
  const lockedRef = useRef(false);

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
      const { phase } = stateRef.current;
      const chat = withEdits(stateRef.current);
      if (
        !chat ||
        !text ||
        lockedRef.current ||
        phase === 'sending' ||
        phase === 'limit' ||
        phase === 'crisis'
      ) {
        return;
      }
      turnRef.current += 1;
      const turn = turnRef.current;
      update({ chat, outgoing: text, phase: 'sending', away: false });
      const { firstGoal, coachBookable } = optionsRef.current;
      const result = await sendMayaTurn(chat, text, { firstGoal, coachBookable, retried });
      if (turn !== turnRef.current) {
        return;
      }
      switch (result.kind) {
        case 'reply': {
          const { messages } = result.chat;
          // Once there is a summary it stays until the save, also when she asks one more thing
          // about a change: otherwise a changed amount or date would take it away.
          const readyToConfirm = result.chat.readyToConfirm || stateRef.current.review !== null;
          const fields = withoutRemovedFirstStep(chat.fields, result.chat.fields);
          const answered = { ...result.chat, fields, readyToConfirm };
          update({
            chat: answered,
            outgoing: null,
            phase: messagesLeft(answered) === 0 ? 'limit' : 'idle',
          });
          if (!readyToConfirm) {
            update({ review: null, saving: 'no' });
          } else {
            // A new summary, under this message. One she didn't change stays where it is; both sides
            // are compared as the summary has them, so other words for the same first step don't count.
            const next = reviewFromFields(fields, todayLocal());
            if (
              stateRef.current.review &&
              !goalChanged(chat.fields, fieldsFromReview(next, fields))
            ) {
              break;
            }
            update({
              review: next,
              reviewAt: messages.length,
              saving: 'no',
            });
          }
          break;
        }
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
          update({
            input: unsentText(text, stateRef.current.input),
            outgoing: null,
            phase: 'idle',
          });
          if (stateRef.current.review) {
            update({ away: true });
          } else {
            optionsRef.current.onUnavailable(chat, text);
          }
          break;
      }
    },
    [update],
  );

  const setInput = useCallback((input: string) => update({ input }), [update]);

  const send = useCallback(() => {
    const text = stateRef.current.input.trim();
    if (text && stateRef.current.phase === 'idle' && !lockedRef.current) {
      update({ input: '' });
      void run(text, false);
    }
  }, [run, update]);

  /** The button next to Save goal. What he has typed stays in the input. */
  const keepGoing = useCallback(() => {
    if (stateRef.current.review && stateRef.current.phase === 'idle') {
      void run(AVA_KEEP_GOING.message, false);
    }
  }, [run]);

  const retry = useCallback(() => {
    if (stateRef.current.phase === 'retry') {
      void run(stateRef.current.outgoing ?? '', true);
    }
  }, [run]);

  /** Opens a new chat, or the same one again. firstMessage is sent only in a new chat. */
  const open = useCallback(
    (fields: Partial<MayaGoalChat['fields']>, firstMessage = '') => {
      const { chat, review } = stateRef.current;
      if (chat) {
        const merged = { ...chat.fields, ...fields };
        update({
          chat: { ...chat, fields: merged },
          review: review && reviewFromFields(merged, todayLocal()),
        });
        return;
      }
      update({ ...CLOSED, chat: openMayaGoalChat(fields) });
      if (firstMessage) {
        void run(firstMessage, false);
      }
    },
    [run, update],
  );

  /** An edit to the summary. Not while she answers (her reply has the goal) or while it saves. */
  const edit = useCallback(
    (change: (review: GoalReview) => GoalReview) => {
      const { review, phase } = stateRef.current;
      if (review && phase !== 'sending' && !lockedRef.current) {
        update({ review: change(review) });
      }
    },
    [update],
  );

  const save = useCallback(async () => {
    const chat = withEdits(stateRef.current);
    const { review, phase } = stateRef.current;
    if (!chat?.fields.name || !review || phase === 'sending' || lockedRef.current) {
      return;
    }
    lockedRef.current = true;
    update({ saving: 'saving' });
    let goal: Goal;
    try {
      goal = await createGoalTree(mayaGoalPlan(chat.fields, todayLocal()));
    } catch {
      lockedRef.current = false;
      update({ saving: 'failed' });
      return;
    }
    // Stays locked: this goal is saved. A message that never got through is dropped.
    update({ chat, outgoing: null, phase: 'idle', away: false, saving: 'saved' });
    optionsRef.current.onSaved(goal, chat);
  }, [update]);

  /** Leaves for the form. A message still waiting for its reply goes back into the input. */
  const pause = useCallback((): { chat: MayaGoalChat; unsent: string } | null => {
    turnRef.current += 1;
    const { outgoing, input, phase } = stateRef.current;
    const chat = withEdits(stateRef.current);
    if (!chat) {
      return null;
    }
    const unsent = unsentText(outgoing, input);
    update({ chat, input: unsent, outgoing: null, phase: phase === 'limit' ? 'limit' : 'idle' });
    return { chat, unsent };
  }, [update]);

  return { ...state, open, setInput, send, keepGoing, retry, edit, save, pause };
}
