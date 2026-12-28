import { useCallback, useEffect, useRef, useState } from 'react';
import type { Goal } from '../types/goal';
import { createGoalTree, updateGoalTree, type LinkedGoal } from './goalTreeApi';
import { todayLocal } from './localDate';
import type { MayaGoalChat, MayaGoalFields } from './mayaGoalApi';
import { goalChanged, messagesLeft, openMayaGoalChat, sendMayaTurn } from './mayaGoalChat';
import { linkPlan, sameGoal, withNewIds } from './mayaGoalLink';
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
  /** 'saved' only while the summary is as it was saved. */
  saving: 'no' | 'saving' | 'failed' | 'saved';
  /** The goal, from the first save on. */
  savedGoal: Goal | null;
  /** He tapped Done: nothing changes any more. */
  finished: boolean;
};

/** What the first save made, and how it was last saved. */
type SavedGoal = {
  /** Dates are read as on the day of the first save, so midnight is not a change. */
  day: string;
  tree: LinkedGoal;
  /** The goal as it is now, each step with its row. */
  current: LinkedGoal;
  /** Every row this chat may have made; only these are ever deleted. */
  created: Set<string>;
  /** A save of changes failed, so the rows may be neither as before nor as now. */
  unsure: boolean;
  fields: MayaGoalFields;
  review: GoalReview;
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
  savedGoal: null,
  finished: false,
};

/** A message that got no reply, back in the input before anything typed since. */
function unsentText(outgoing: string | null, input: string): string {
  return [outgoing, input.trim()].filter(Boolean).join('\n');
}

function idsOf(tree: LinkedGoal): string[] {
  return [tree.id, ...tree.steps.flatMap(idsOf)];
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
  /** After every save, also of changes. */
  onSaved: (goal: Goal) => void;
  /** Done, after a save. chat: the whole chat, with the fields that were saved. */
  onFinished: (goal: Goal, chat: MayaGoalChat) => void;
}) {
  const [state, setState] = useState<AvaChatState>(CLOSED);
  const stateRef = useRef(state);
  const optionsRef = useRef(options);
  optionsRef.current = options;
  /** Replies to an earlier turn are ignored. */
  const turnRef = useRef(0);
  /**
   * While it saves and after Done. Set at once, before React draws the button as off, so a double
   * tap saves one goal.
   */
  const lockedRef = useRef(false);
  const savedRef = useRef<SavedGoal | null>(null);

  const update = useCallback((changes: Partial<AvaChatState>) => {
    stateRef.current = { ...stateRef.current, ...changes };
    setState(stateRef.current);
  }, []);

  /** After the goal changed: which step is which row now, and whether there is something to save. */
  const track = useCallback(() => {
    const saved = savedRef.current;
    const fields = withEdits(stateRef.current)?.fields;
    if (!saved || !fields) {
      return;
    }
    saved.current = linkPlan(saved.current, mayaGoalPlan(fields, saved.day), saved.tree);
    if (saved.unsure) {
      return; // Still 'failed' until a save gets through.
    }
    update({ saving: sameGoal(saved.current, saved.tree) ? 'saved' : 'no' });
  }, [update]);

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
          // Once there is a summary it stays, also when she asks one more thing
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
              ...(savedRef.current ? null : { saving: 'no' }),
            });
            track();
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
          update({ ...CLOSED, phase: 'crisis', savedGoal: stateRef.current.savedGoal });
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
    [track, update],
  );

  const setInput = useCallback((input: string) => update({ input }), [update]);

  const send = useCallback(() => {
    const text = stateRef.current.input.trim();
    if (text && stateRef.current.phase === 'idle' && !lockedRef.current) {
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
        track();
      }
    },
    [track, update],
  );

  /** Saves the goal the first time and its changes after that. False: nothing was saved. */
  const save = useCallback(async (): Promise<boolean> => {
    const chat = withEdits(stateRef.current);
    const { review, phase } = stateRef.current;
    if (!chat?.fields.name || !review || phase === 'sending' || lockedRef.current) {
      return false;
    }
    const saved = savedRef.current;
    if (saved && stateRef.current.saving === 'saved') {
      return true;
    }
    lockedRef.current = true;
    update({ saving: 'saving' });
    const day = saved?.day ?? todayLocal();
    const tree = saved?.current ?? withNewIds(mayaGoalPlan(chat.fields, day));
    const created = new Set([...(saved?.created ?? []), ...idsOf(tree)]);
    let goal: Goal;
    try {
      goal = saved
        ? await updateGoalTree(tree, { saved: saved.unsure ? null : saved.tree, created })
        : await createGoalTree(tree);
    } catch {
      if (saved) {
        savedRef.current = { ...saved, created, unsure: true };
      }
      lockedRef.current = false;
      update({ saving: 'failed' });
      return false;
    }
    const { fields } = chat;
    savedRef.current = { day, tree, current: tree, created, unsure: false, fields, review };
    lockedRef.current = false;
    update({ chat, saving: 'saved', savedGoal: goal });
    optionsRef.current.onSaved(goal);
    return true;
  }, [update]);

  /**
   * Done, after a save: ends the chat with the goal as it was saved. Changes since then are dropped,
   * and so is a message still waiting for its reply.
   */
  const finish = useCallback(() => {
    const saved = savedRef.current;
    const { chat, savedGoal } = stateRef.current;
    if (!saved || !chat || !savedGoal || lockedRef.current) {
      return;
    }
    lockedRef.current = true;
    turnRef.current += 1;
    if (saved.unsure) {
      // Changes that only partly got through go back to how the goal was saved.
      const { tree, created } = saved;
      void updateGoalTree(tree, { saved: null, created }).catch(() => undefined);
    }
    const { fields, review } = saved;
    const ended = { ...chat, fields };
    update({
      chat: ended,
      review,
      outgoing: null,
      phase: 'idle',
      away: false,
      saving: 'saved',
      finished: true,
    });
    optionsRef.current.onFinished(savedGoal, ended);
  }, [update]);

  /** Drops a message still waiting for its reply back into the input, so a save can go ahead. */
  const stopWaiting = useCallback(() => {
    const { outgoing, input, phase } = stateRef.current;
    if (phase === 'sending') {
      turnRef.current += 1;
      update({ outgoing: null, input: unsentText(outgoing, input), phase: 'idle' });
    }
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

  return { ...state, open, setInput, send, retry, edit, save, stopWaiting, finish, pause };
}
