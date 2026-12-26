import { AVA_CHAT_COPY, AVA_OPENING } from '../constants/maya/goalChat';
import { formatAmount, isCountUnit, parseAmount, type Cadence } from './goalShape';
import {
  askMayaGoal,
  newMayaGoalChat,
  type MayaGoalChat,
  type MayaGoalFields,
  type MayaGoalPeriod,
} from './mayaGoalApi';
import { newGoalDraft, WHY_START, type NewGoalDraft } from './newGoal';
import type { MayaLevel } from './settingsApi';

/**
 * What Ava's goal chat does, without the screen (docs/ava-goal-chat.md): when it opens, what each
 * turn leads to, and carrying what he typed between the chat and the Create form.
 */

/** The server refuses a longer message. */
export const MAYA_MESSAGE_MAX = 1000;
/** She replies to this many of his messages. The same as MAX_USER_MESSAGES in maya-goal. */
export const MAYA_MESSAGES_PER_CHAT = 30;
/** From this many left, the chat says so. */
export const MESSAGES_LEFT_NOTE = 3;
const TITLE_MAX = 300;

/** How many more messages he can send in this chat. */
export function messagesLeft({ messages }: Pick<MayaGoalChat, 'messages'>): number {
  const sent = messages.filter(({ role }) => role === 'user').length;
  return Math.max(0, MAYA_MESSAGES_PER_CHAT - sent);
}

/** The + opens on Ava only for a first goal, and never when Ava is set to Off ('self'). */
export function opensOnAva(input: {
  enabled: boolean;
  level: MayaLevel;
  /** null: not known (the goals could not be loaded). */
  goalCount: number | null;
  fromWrapUp: boolean;
}): boolean {
  return input.enabled && input.level !== 'self' && input.goalCount === 0 && !input.fromWrapUp;
}

export function openMayaGoalChat(fields: Partial<MayaGoalFields> = {}): MayaGoalChat {
  return { ...newMayaGoalChat(fields), messages: [{ role: 'maya', text: AVA_OPENING }] };
}

export type MayaTurn =
  | { kind: 'reply'; chat: MayaGoalChat }
  /** 18c. Her text and the chat are dropped. */
  | { kind: 'crisis' }
  /** The chat is at its last message: no reply to this one, and no more can be sent. */
  | { kind: 'limit'; chat: MayaGoalChat }
  /** The first network failure for this message: offer one retry. */
  | { kind: 'retry' }
  | { kind: 'unavailable' };

/** Sends his message. The chat passed in is not changed, so a failed message can be sent again. */
export async function sendMayaTurn(
  chat: MayaGoalChat,
  text: string,
  options: { firstGoal: boolean; coachBookable: boolean; retried: boolean },
): Promise<MayaTurn> {
  const sent: MayaGoalChat = { ...chat, messages: [...chat.messages, { role: 'user', text }] };
  const reply = await askMayaGoal(sent, options);
  if ('unavailable' in reply) {
    if (reply.reason === 'limit') {
      return { kind: 'limit', chat: sent };
    }
    return { kind: reply.reason === 'network' && !options.retried ? 'retry' : 'unavailable' };
  }
  if (reply.crisis) {
    return { kind: 'crisis' };
  }
  const message = reply.message.trim();
  if (!message) {
    return { kind: 'unavailable' };
  }
  return {
    kind: 'reply',
    chat: {
      ...sent,
      messages: [...sent.messages, { role: 'maya', text: message }],
      fields: reply.fields,
      readyToConfirm: reply.readyToConfirm,
    },
  };
}

const PERIOD: Record<Cadence, MayaGoalPeriod> = { daily: 'day', weekly: 'week', monthly: 'month' };
const CADENCE: Record<MayaGoalPeriod, Cadence> = { day: 'daily', week: 'weekly', month: 'monthly' };

function shapeFields(draft: NewGoalDraft): Partial<MayaGoalFields> {
  if (draft.kind === 'once') {
    return { type: 'one_time', amount: null, unit: null, period: null };
  }
  return {
    type: draft.kind === 'repeats' ? 'repeats' : 'adds_up',
    amount: parseAmount(draft.amount),
    unit: isCountUnit(draft.unit) ? 'times' : draft.unit.trim(),
    period: draft.kind === 'repeats' ? PERIOD[draft.cadence] : null,
  };
}

/**
 * What he typed on the form, for Ava. The form starts as "once a week": that is not something he
 * chose, so it goes along only when he changed it or Ava already has a type.
 */
export function fieldsFromDraft(
  draft: NewGoalDraft,
  known?: MayaGoalFields,
): Partial<MayaGoalFields> {
  const start = newGoalDraft();
  const changed =
    draft.kind !== start.kind ||
    draft.cadence !== start.cadence ||
    draft.amount !== start.amount ||
    draft.unit !== start.unit;
  const why = draft.why.trim();
  return {
    ...(draft.title.trim() ? { name: draft.title.trim() } : {}),
    ...(why && why !== WHY_START.trim() ? { why } : {}),
    ...(changed || known?.type ? shapeFields(draft) : {}),
    ...(draft.targetDate || known ? { targetDate: draft.targetDate } : {}),
  };
}

/**
 * The form filled in from the chat. unsent is a message that got no reply. Until Ava has answered
 * once there is no goal name, so his own first words are the name.
 */
export function draftFromChat(
  chat: MayaGoalChat,
  base: NewGoalDraft,
  today: string,
  unsent = '',
): NewGoalDraft {
  const { fields, messages } = chat;
  const answered = messages.slice(1).some((message) => message.role === 'maya');
  const firstWords =
    messages.find((message) => message.role === 'user')?.text ?? unsent.trim();
  return {
    ...base,
    title: fields.name ?? (base.title.trim() || answered ? base.title : firstWords.slice(0, TITLE_MAX)),
    why: fields.why ?? base.why,
    ...(fields.type === 'one_time' ? { kind: 'once' as const } : {}),
    ...(fields.type === 'repeats' || fields.type === 'adds_up'
      ? {
          kind: fields.type === 'repeats' ? ('repeats' as const) : ('addsUp' as const),
          cadence: fields.period ? CADENCE[fields.period] : base.cadence,
          amount: fields.amount == null ? '' : formatAmount(fields.amount),
          unit: fields.unit ?? 'times',
        }
      : {}),
    targetDate:
      fields.targetDate && fields.targetDate >= today ? fields.targetDate : base.targetDate,
  };
}

/** Whether her reply changed the goal itself; her own notes don't count. */
export function goalChanged(before: MayaGoalFields, after: MayaGoalFields): boolean {
  const goal = (fields: MayaGoalFields) => JSON.stringify({ ...fields, notes: '' });
  return goal(before) !== goal(after);
}

/** The line above the form after the chat, or null when there is nothing to say. */
export function formNote(chat: MayaGoalChat, unavailable: boolean): string | null {
  const hasSteps = chat.fields.firstStep !== null || chat.fields.milestones.length > 0;
  const lines = [
    ...(unavailable ? [AVA_CHAT_COPY.unavailable] : []),
    ...(hasSteps ? [AVA_CHAT_COPY.stepsNotCarried] : []),
  ];
  return lines.length > 0 ? lines.join(' ') : null;
}
