import * as Crypto from 'expo-crypto';
import { todayLocal } from './localDate';
import { supabase } from './supabase';

/**
 * Ava's goal-creation chat: one request per turn to the maya-goal Edge Function (see its index.ts
 * for the contract). The chat is not saved anywhere, so every request carries all of it. The
 * server reads the age range from the profile itself; the app never sends it. Never log chat text.
 */

export type MayaGoalType = 'repeats' | 'one_time' | 'adds_up';
export type MayaGoalPeriod = 'day' | 'week' | 'month';

export type MayaMilestone = {
  name: string;
  steps: string[];
  /** Only for a part that repeats on its own (Cardio, 2, times, week); otherwise null. */
  amount: number | null;
  unit: string | null;
  period: MayaGoalPeriod | null;
  /** Never on a part that repeats. */
  targetDate: string | null;
};

export type MayaGoalFields = {
  name: string | null;
  why: string | null;
  type: MayaGoalType | null;
  amount: number | null;
  unit: string | null;
  period: MayaGoalPeriod | null;
  targetDate: string | null;
  firstStep: string | null;
  /** Ava's own summary for the chat. Never saved to the goal: a partner could read it there. */
  notes: string;
  milestones: MayaMilestone[];
};

export type MayaGoalMessage = { role: 'user' | 'maya'; text: string };

/** Everything about one chat, in one object, so it can be kept and resumed later. */
export type MayaGoalChat = {
  /** One per chat. The server ignores it for now; daily limits will count by it. */
  chatId: string;
  messages: MayaGoalMessage[];
  fields: MayaGoalFields;
  /** From her last reply: the goal is showing, ready to save. */
  readyToConfirm: boolean;
};

export type MayaGoalReply = {
  message: string;
  fields: MayaGoalFields;
  readyToConfirm: boolean;
  /** True only on her closing message after the save. */
  showSuccessTeamChoice: boolean;
  /** Show the fixed crisis screen (18c) and stop the chat; message is empty. */
  crisis: boolean;
};

export type MayaGoalUnavailable = {
  unavailable: true;
  /**
   * limit: the chat reached its last message. network: the request didn't get through or timed
   * out, so trying again can help. error: anything else.
   */
  reason: 'quota' | 'not_configured' | 'error' | 'limit' | 'network';
};

const REASONS: MayaGoalUnavailable['reason'][] = ['quota', 'not_configured', 'error', 'limit'];
/** The server may ask the model more than once, so this is longer than one model call. */
const TIMEOUT_MS = 60_000;

export const EMPTY_MAYA_GOAL_FIELDS: MayaGoalFields = {
  name: null,
  why: null,
  type: null,
  amount: null,
  unit: null,
  period: null,
  targetDate: null,
  firstStep: null,
  notes: '',
  milestones: [],
};

/** A new chat with its own ID. Anything already typed on the Create form can go in fields. */
export function newMayaGoalChat(fields: Partial<MayaGoalFields> = {}): MayaGoalChat {
  return {
    chatId: Crypto.randomUUID(),
    messages: [],
    fields: { ...EMPTY_MAYA_GOAL_FIELDS, ...fields },
    readyToConfirm: false,
  };
}

function isReply(data: unknown): data is MayaGoalReply {
  const reply = data as Partial<MayaGoalReply> | null;
  return (
    typeof reply?.message === 'string' &&
    typeof reply.fields === 'object' &&
    reply.fields !== null &&
    Array.isArray(reply.fields.milestones) &&
    typeof reply.readyToConfirm === 'boolean' &&
    typeof reply.crisis === 'boolean'
  );
}

/**
 * Sends the chat and returns her reply. Never throws: anything that goes wrong is unavailable.
 * goalSaved: the one turn right after the save, which returns her closing message.
 */
export async function askMayaGoal(
  chat: MayaGoalChat,
  options: {
    firstGoal: boolean;
    coachBookable: boolean;
    goalSaved?: boolean;
    timeoutMs?: number;
  },
): Promise<MayaGoalReply | MayaGoalUnavailable> {
  try {
    const { data, error } = await supabase.functions.invoke('maya-goal', {
      body: {
        chatId: chat.chatId,
        messages: chat.messages,
        fields: chat.fields,
        readyToConfirm: chat.readyToConfirm,
        firstGoal: options.firstGoal,
        coachBookable: options.coachBookable,
        goalSaved: options.goalSaved === true,
        today: todayLocal(),
      },
      timeout: options.timeoutMs ?? TIMEOUT_MS,
    });
    if (!error && isReply(data)) {
      return {
        ...data,
        fields: {
          ...data.fields,
          // A function deployed before slice 15a2-7 sends no step dates.
          milestones: data.fields.milestones.map((milestone) => ({
            ...milestone,
            targetDate: milestone.targetDate ?? null,
          })),
        },
        showSuccessTeamChoice: data.showSuccessTeamChoice === true,
      };
    }
    // supabase-js's error for no connection and for the timeout above.
    if ((error as Error | null)?.name === 'FunctionsFetchError') {
      return { unavailable: true, reason: 'network' };
    }
    const reason = (data as { reason?: MayaGoalUnavailable['reason'] } | null)?.reason;
    return { unavailable: true, reason: reason && REASONS.includes(reason) ? reason : 'error' };
  } catch {
    return { unavailable: true, reason: 'error' };
  }
}
