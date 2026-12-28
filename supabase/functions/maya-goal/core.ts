/**
 * The maya-goal logic without Supabase or Deno: request checks, the moderation check and the
 * OpenAI call. index.ts (the Edge Function) and scripts/test-maya-goal.mjs (Node) both use it,
 * so the test chats run the same code the app will.
 *
 * Nothing here logs or stores chat text. OpenAI is asked not to store the completion either.
 */

import { ADULT_NOTE, appRules, MAYA_INSTRUCTIONS, UNDER_18_NOTE } from './instructions.ts';

/** She replies to this many of his messages. The next one ends the chat with 'limit'. */
export const MAX_USER_MESSAGES = 30;
/** The longest message he can send. */
export const MESSAGE_MAX = 1000;
/** Her messages come back with the chat. */
export const MAYA_MESSAGE_MAX = 3000;
export const FIELD_MAX = 300;
export const NOTES_MAX = 1200;
export const MILESTONES_MAX = 6;
export const SUB_STEPS_MAX = 6;
export const MILESTONE_TEXT_MAX = 100;
/** Only a fallback: the first time the goal is ready to confirm and the model wrote no message. */
export const CONFIRM_MESSAGE =
  'That’s a solid start, and you can build it out as you go. Take a look, adjust it, and save it when it feels right.';
const FIRST_STEP_NOTE =
  "Do not set readyToConfirm yet. The user has not agreed to a first step. Suggest one concrete first step as a question. If they just asked to save or stop, don't ask for a first step; leave it as is.";
/** The goalSaved turn: added to the instructions, and sent as the last message. */
const GOAL_SAVED_NOTE = 'The goal was just saved. Give your closing message now.';
const GOAL_SAVED_MESSAGE = '[The app: the goal was just saved.]';
const CLOSING_RETRY_NOTE =
  'Give your closing message now. The message must not be empty, and showSuccessTeamChoice must be true.';
/** Her closing message when the model can't give one. */
export const CLOSING_FALLBACK =
  'Congratulations, your goal is in place and ready for you to act on. Want to share it with someone who can help keep you going?';
const EMPTY_NOTE = 'Your last reply had an empty message. Write the message this time.';
/** When the model writes nothing twice: the goal is already showing, or is not ready yet. */
export const EMPTY_READY_MESSAGE =
  "Sounds good. Save it whenever you're ready, or tell me what you'd change.";
export const EMPTY_MESSAGE = 'Tell me a little more about that.';
const OPENAI_TIMEOUT_MS = 25_000;
const RETRY_STATUSES = [429, 500, 502, 503, 504];
const RETRY_DELAY_MS = 1_500;
/** Credit and spending-limit errors: a retry can't help. */
const SPEND_CODES = ['insufficient_quota', 'billing_hard_limit_reached', 'billing_not_active'];
const MODERATION_TIMEOUT_MS = 8_000;

export type GoalType = 'repeats' | 'one_time' | 'adds_up';
export type GoalPeriod = 'day' | 'week' | 'month';

export type Milestone = {
  name: string;
  steps: string[];
  /** Only for a part that repeats on its own (Cardio, 2, times, week); otherwise null. */
  amount: number | null;
  unit: string | null;
  period: GoalPeriod | null;
  /** When he wants to finish it. Never on a part that repeats. */
  targetDate: string | null;
};

export type GoalFields = {
  name: string | null;
  why: string | null;
  type: GoalType | null;
  amount: number | null;
  unit: string | null;
  period: GoalPeriod | null;
  targetDate: string | null;
  firstStep: string | null;
  /** What he's tried, where he is, how he feels, his obstacles. Empty until there is something. */
  notes: string;
  /** Only ones the user gave or agreed to; can be rough. */
  milestones: Milestone[];
};

export type ChatMessage = { role: 'user' | 'maya'; text: string };

export type MayaRequest = {
  messages: ChatMessage[];
  fields: GoalFields;
  firstGoal: boolean;
  /** The phone's local date, YYYY-MM-DD. */
  today: string;
  /** The app can book coach calls now. Counts only for adults (askMaya checks). */
  coachBookable: boolean;
  /** readyToConfirm from her last reply: the goal is already showing to him. */
  readyToConfirm: boolean;
  /** The goal was just saved: this turn is her closing message, and no message of the user's. */
  goalSaved: boolean;
};

export type MayaReply = {
  message: string;
  fields: GoalFields;
  readyToConfirm: boolean;
  /** True only on her closing message after the save: the app shows the Success Team buttons. */
  showSuccessTeamChoice: boolean;
  crisis: boolean;
};

export type Unavailable = {
  unavailable: true;
  /** limit: the chat went past MAX_USER_MESSAGES. */
  reason: 'quota' | 'not_configured' | 'error' | 'limit';
  /** OpenAI's HTTP status and error code, when the call returned an error. */
  status?: number;
  code?: string;
  /**
   * Why, for the test script: status, code and OpenAI's error message, or what went wrong with
   * the reply. Never the request body, never chat text, never the key. Not sent to the app.
   */
  detail?: string;
};

export const EMPTY_FIELDS: GoalFields = {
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

const TYPES: GoalType[] = ['repeats', 'one_time', 'adds_up'];
const PERIODS: GoalPeriod[] = ['day', 'week', 'month'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** A real date: the app saves it as one, and "2027-02-30" would make the save fail. */
function cleanDate(value: unknown): string | null {
  if (typeof value !== 'string' || !DATE_RE.test(value)) {
    return null;
  }
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value) ? value : null;
}

function cleanAmount(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}

function cleanPeriod(value: unknown): GoalPeriod | null {
  return PERIODS.includes(value as GoalPeriod) ? (value as GoalPeriod) : null;
}

function cleanText(value: unknown, max = FIELD_MAX): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const text = value.trim().slice(0, max).trim();
  return text ? text : null;
}

/** "I want to be a doctor" becomes "Be a doctor". */
function cleanName(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const name = cleanText(value.trim().replace(/^(i want to|i['\u2019]d like to|i wanna)\s+/i, ''));
  return name ? name.charAt(0).toUpperCase() + name.slice(1) : null;
}

function cleanMilestones(value: unknown): Milestone[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const milestones: Milestone[] = [];
  for (const item of value) {
    const raw = (item ?? {}) as Record<string, unknown>;
    const name = cleanText(raw.name, MILESTONE_TEXT_MAX);
    if (!name) {
      continue;
    }
    const steps = (Array.isArray(raw.steps) ? raw.steps : [])
      .map((step) => cleanText(step, MILESTONE_TEXT_MAX))
      .filter((step): step is string => step !== null)
      .slice(0, SUB_STEPS_MAX);
    const amount = cleanAmount(raw.amount);
    const unit = cleanText(raw.unit);
    const period = cleanPeriod(raw.period);
    const repeats = amount !== null && unit !== null && period !== null;
    milestones.push({
      name,
      steps,
      amount,
      unit,
      period,
      targetDate: repeats ? null : cleanDate(raw.targetDate),
    });
  }
  return milestones.slice(0, MILESTONES_MAX);
}

/** Coerces any object into GoalFields; unknown or bad values become null. */
export function cleanFields(raw: unknown): GoalFields {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const type = TYPES.includes(input.type as GoalType) ? (input.type as GoalType) : null;
  const amount = cleanAmount(input.amount);
  const period = cleanPeriod(input.period);
  return {
    name: cleanName(input.name),
    why: cleanText(input.why),
    type,
    amount: type === 'one_time' ? null : amount,
    unit: type === 'one_time' ? null : cleanText(input.unit),
    period: type === 'repeats' ? period : null,
    targetDate: cleanDate(input.targetDate),
    // A first step only for one-time goals: goals with steps can't connect to group goals.
    firstStep: type === 'one_time' ? cleanText(input.firstStep) : null,
    notes: cleanText(input.notes, NOTES_MAX) ?? '',
    milestones: cleanMilestones(input.milestones),
  };
}

/** How many messages he has sent, counting the one he is sending now. */
export function userMessageCount(messages: ChatMessage[]): number {
  return messages.filter((message) => message.role === 'user').length;
}

export type ParseResult =
  | { ok: true; request: MayaRequest }
  | { ok: false; error: 'bad_request' };

/**
 * Checks the app's request body. The chat must end with the user's message (or be empty, to open),
 * except on the goalSaved turn, which adds its own last message.
 */
export function parseRequest(body: unknown, fallbackToday: string): ParseResult {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'bad_request' };
  }
  const input = body as Record<string, unknown>;
  if (!Array.isArray(input.messages)) {
    return { ok: false, error: 'bad_request' };
  }
  const messages: ChatMessage[] = [];
  for (const item of input.messages) {
    const raw = (item ?? {}) as Record<string, unknown>;
    if ((raw.role !== 'user' && raw.role !== 'maya') || typeof raw.text !== 'string') {
      return { ok: false, error: 'bad_request' };
    }
    const text = raw.text.trim();
    if (!text || text.length > (raw.role === 'user' ? MESSAGE_MAX : MAYA_MESSAGE_MAX)) {
      return { ok: false, error: 'bad_request' };
    }
    messages.push({ role: raw.role, text });
  }
  const goalSaved = input.goalSaved === true;
  if (!goalSaved && messages.length > 0 && messages[messages.length - 1].role !== 'user') {
    return { ok: false, error: 'bad_request' };
  }
  // A chat past his message limit passes here, so the moderation check still sees his last message;
  // askMaya then answers with reason 'limit'.
  if (messages.length > MAX_USER_MESSAGES * 2 && userMessageCount(messages) < MAX_USER_MESSAGES) {
    return { ok: false, error: 'bad_request' };
  }
  const today =
    typeof input.today === 'string' && DATE_RE.test(input.today) ? input.today : fallbackToday;
  return {
    ok: true,
    request: {
      messages,
      fields: cleanFields(input.fields),
      firstGoal: input.firstGoal === true,
      today,
      coachBookable: input.coachBookable === true,
      readyToConfirm: input.readyToConfirm === true,
      goalSaved,
    },
  };
}

/**
 * OpenAI's free moderation check on his latest message. True only when it flags self-harm.
 * A failed check returns false: the chat model's own crisis flag still applies.
 */
export async function moderationFlagsSelfHarm(apiKey: string, text: string): Promise<boolean> {
  try {
    const response = await fetch('https://api.openai.com/v1/moderations', {
      method: 'POST',
      signal: AbortSignal.timeout(MODERATION_TIMEOUT_MS),
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model: 'omni-moderation-latest', input: text }),
    });
    if (!response.ok) {
      return false;
    }
    const payload = (await response.json()) as {
      results?: { categories?: Record<string, boolean> }[];
    };
    const categories = payload.results?.[0]?.categories ?? {};
    return (
      categories['self-harm'] === true ||
      categories['self-harm/intent'] === true ||
      categories['self-harm/instructions'] === true
    );
  } catch {
    return false;
  }
}

const NULLABLE_STRING = { type: ['string', 'null'] };

/** Strict JSON schema for the model's reply. */
const REPLY_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['message', 'fields', 'readyToConfirm', 'showSuccessTeamChoice', 'crisis'],
  properties: {
    message: { type: 'string' },
    fields: {
      type: 'object',
      additionalProperties: false,
      required: [
        'name',
        'why',
        'type',
        'amount',
        'unit',
        'period',
        'targetDate',
        'firstStep',
        'notes',
        'milestones',
      ],
      properties: {
        name: NULLABLE_STRING,
        why: NULLABLE_STRING,
        type: { type: ['string', 'null'], enum: ['repeats', 'one_time', 'adds_up', null] },
        amount: { type: ['number', 'null'] },
        unit: NULLABLE_STRING,
        period: { type: ['string', 'null'], enum: ['day', 'week', 'month', null] },
        targetDate: NULLABLE_STRING,
        firstStep: NULLABLE_STRING,
        notes: { type: 'string' },
        // The caps are applied in cleanFields.
        milestones: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['name', 'steps', 'amount', 'unit', 'period', 'targetDate'],
            properties: {
              name: { type: 'string' },
              steps: { type: 'array', items: { type: 'string' } },
              amount: { type: ['number', 'null'] },
              unit: NULLABLE_STRING,
              period: { type: ['string', 'null'], enum: ['day', 'week', 'month', null] },
              targetDate: {
                ...NULLABLE_STRING,
                description:
                  'YYYY-MM-DD: when the user wants to finish this milestone, only if they gave or agreed to it; otherwise null. Always null for one that repeats.',
              },
            },
          },
        },
      },
    },
    readyToConfirm: { type: 'boolean' },
    showSuccessTeamChoice: { type: 'boolean' },
    crisis: { type: 'boolean' },
  },
};

function contextNote(request: MayaRequest, under18: boolean): string {
  return [
    under18 ? UNDER_18_NOTE : ADULT_NOTE,
    `Today is ${request.today}.`,
    request.firstGoal
      ? 'This is their first goal in TrackIt.'
      : 'They already have other goals in TrackIt.',
    `Fields already filled in: ${JSON.stringify(request.fields)}`,
    ...(request.readyToConfirm && !request.goalSaved
      ? ['The goal is already showing to them, ready to save.']
      : []),
    ...(request.goalSaved ? [GOAL_SAVED_NOTE] : []),
  ].join('\n');
}

/** Reasoning models take reasoning_effort; others refuse it. */
function isReasoningModel(model: string): boolean {
  return /^(gpt-5|o\d)/i.test(model);
}

/** A copy-rule safety net: "habit" never reaches the app. */
function withoutHabit(text: string): string {
  return text.replace(/\bhabits\b/gi, 'routines').replace(/\bhabit\b/gi, 'routine');
}

/**
 * A safety net for the why: filler the model left in. Kept where it carries meaning ("know for
 * sure"). "I guess" goes only at the start or end of a clause. Null when nothing else is left.
 */
function withoutFiller(text: string): string | null {
  const cleaned = text
    .replace(/,?\s*\b(?<!\b(?:know|knowing|knew|known|tell|say|find out)\s+)for sure\b/gi, '')
    .replace(/,?\s+i guess(?=\s*(?:[.!?,;]|$))/gi, '')
    .replace(/(^|[.!?,;]\s*)i guess\b(?!\s+(?:so|not)\b),?\s*/gi, '$1')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s,;.!?]+|[\s,;]+$/g, '');
  return cleaned || null;
}

/** OpenAI echoes part of a bad key in its error message: drop anything key-shaped. */
function withoutKey(text: string): string {
  return text.replace(/\bsk-[A-Za-z0-9_*.-]+/g, '[key hidden]');
}

type AskInput = {
  apiKey: string;
  model: string;
  request: MayaRequest;
  under18: boolean;
  /** For reasoning models. Low unless the test tools ask for more. */
  effort?: 'low' | 'medium';
  /** For the test tools: why the closing message is the fixed one. Never chat text, never the key. */
  onClosingFallback?: (why: string) => void;
};

/** Asks the chat model for Maya's next reply. Never throws. */
export async function askMaya(input: AskInput): Promise<MayaReply | Unavailable> {
  if (input.request.goalSaved) {
    return askClosing(input);
  }
  const reply = await askFilled(input);
  if ('unavailable' in reply || reply.crisis) {
    return reply;
  }
  // The goal is about to be shown for the first time without any step: one retry, then whatever
  // she says. Repeats and adds_up goals can't hold a first step, so they are skipped.
  const firstReady = reply.readyToConfirm && !input.request.readyToConfirm;
  const canHoldStep = reply.fields.type === 'one_time' || reply.fields.type === null;
  if (firstReady && canHoldStep && !hasSteps(reply.fields)) {
    const second = await askFilled(input, FIRST_STEP_NOTE);
    return 'unavailable' in second ? reply : second;
  }
  return reply;
}

/**
 * Her closing message, right after the goal is saved: one retry when it is empty or comes without
 * the buttons, then the fixed one. The goal is already saved, so this turn is never unavailable.
 */
async function askClosing(input: AskInput): Promise<MayaReply> {
  let why = 'no message or no buttons, twice';
  for (const note of [undefined, CLOSING_RETRY_NOTE]) {
    const reply = await askWithRetry(input, note);
    if ('unavailable' in reply) {
      why = reply.detail ?? reply.reason;
      break;
    }
    if (reply.crisis || (reply.message && reply.showSuccessTeamChoice)) {
      return reply;
    }
  }
  input.onClosingFallback?.(why);
  return {
    message: CLOSING_FALLBACK,
    fields: input.request.fields,
    readyToConfirm: false,
    showSuccessTeamChoice: true,
    crisis: false,
  };
}

/** A first step, or a milestone with something to do in it. A milestone's name alone is not a step. */
export function hasSteps(fields: GoalFields): boolean {
  return (
    fields.firstStep !== null ||
    fields.milestones.some(
      ({ steps, amount, unit, period }) =>
        steps.length > 0 || (amount !== null && unit !== null && period !== null),
    )
  );
}

/** Never an empty message: one retry, then a fixed line. A crisis reply is empty on purpose. */
async function askFilled(input: AskInput, note?: string): Promise<MayaReply | Unavailable> {
  const isEmpty = (reply: MayaReply) => !reply.message && !reply.crisis;
  const first = await askWithRetry(input, note);
  if ('unavailable' in first || !isEmpty(first)) {
    return first;
  }
  const second = await askWithRetry(input, note ? `${note} ${EMPTY_NOTE}` : EMPTY_NOTE);
  if (!('unavailable' in second) && !isEmpty(second)) {
    return second;
  }
  // Nothing written twice, or the retry failed. A goal either reply found ready stays ready.
  const reply = 'unavailable' in second || first.readyToConfirm ? first : second;
  const readyMessage = input.request.readyToConfirm ? EMPTY_READY_MESSAGE : CONFIRM_MESSAGE;
  return {
    ...reply,
    message: reply.readyToConfirm ? readyMessage : EMPTY_MESSAGE,
    showSuccessTeamChoice: false,
  };
}

/** One retry when OpenAI is busy. */
async function askWithRetry(input: AskInput, note?: string): Promise<MayaReply | Unavailable> {
  const reply = await askOnce(input, note);
  if (
    !('unavailable' in reply) ||
    !RETRY_STATUSES.includes(reply.status ?? 0) ||
    SPEND_CODES.includes(reply.code ?? '')
  ) {
    return reply;
  }
  await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
  return askOnce(input, note);
}

/** He changed what the goal is or how it is measured (not its why, notes or steps). */
function changedMaterially(before: GoalFields, after: GoalFields): boolean {
  return (
    before.name?.toLowerCase() !== after.name?.toLowerCase() ||
    before.type !== after.type ||
    before.amount !== after.amount ||
    before.unit !== after.unit ||
    before.period !== after.period ||
    before.targetDate !== after.targetDate
  );
}

/** One call. The message may come back empty: askFilled handles that. */
async function askOnce(input: AskInput, note?: string): Promise<MayaReply | Unavailable> {
  const { apiKey, model, request, under18 } = input;
  if (!request.goalSaved && userMessageCount(request.messages) > MAX_USER_MESSAGES) {
    return { unavailable: true, reason: 'limit' };
  }

  // Never for under 18 or an unknown age, whatever the app sent.
  const coachBookable = request.coachBookable === true && !under18;
  const body: Record<string, unknown> = {
    model,
    store: false,
    max_completion_tokens: isReasoningModel(model) ? 6000 : 2000,
    response_format: {
      type: 'json_schema',
      json_schema: { name: 'maya_goal_reply', strict: true, schema: REPLY_SCHEMA },
    },
    messages: [
      { role: 'system', content: `${MAYA_INSTRUCTIONS}\n\n${appRules(coachBookable)}` },
      { role: 'system', content: contextNote(request, under18) },
      ...request.messages.map((message) => ({
        role: message.role === 'user' ? 'user' : 'assistant',
        content: message.text,
      })),
      ...(request.goalSaved ? [{ role: 'user', content: GOAL_SAVED_MESSAGE }] : []),
      ...(note ? [{ role: 'system', content: note }] : []),
    ],
  };
  if (isReasoningModel(model)) {
    body.reasoning_effort = input.effort ?? 'low';
  }

  let response: Response;
  try {
    response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      signal: AbortSignal.timeout(OPENAI_TIMEOUT_MS),
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch (error) {
    const name = error instanceof Error ? error.name : 'unknown';
    return { unavailable: true, reason: 'error', detail: `request failed (${name})` };
  }

  if (!response.ok) {
    // The monthly spending limit shows up as 429 insufficient_quota.
    let code = '';
    let errorMessage = '';
    try {
      const payload = (await response.json()) as {
        error?: { code?: string | null; type?: string | null; message?: string | null };
      };
      code = payload.error?.code ?? payload.error?.type ?? '';
      errorMessage = payload.error?.message ?? '';
    } catch {
      // Ignore: the status alone decides.
    }
    return {
      unavailable: true,
      reason: code === 'insufficient_quota' ? 'quota' : 'error',
      status: response.status,
      code: code || undefined,
      detail: `HTTP ${response.status}${code ? ` ${code}` : ''}${
        errorMessage ? `: ${withoutKey(errorMessage).slice(0, 500)}` : ''
      }`,
    };
  }

  let parsed: Record<string, unknown>;
  try {
    const payload = (await response.json()) as {
      choices?: {
        finish_reason?: string | null;
        message?: { content?: string | null; refusal?: string | null };
      }[];
    };
    const choice = payload.choices?.[0];
    const content = choice?.message?.content;
    if (choice?.message?.refusal) {
      return { unavailable: true, reason: 'error', detail: 'model refused' };
    }
    // Nothing written, or cut off at the token limit: an empty message, with the goal as it was.
    if (!content || choice?.finish_reason === 'length') {
      return {
        message: '',
        fields: request.fields,
        readyToConfirm: request.readyToConfirm,
        showSuccessTeamChoice: false,
        crisis: false,
      };
    }
    parsed = JSON.parse(content) as Record<string, unknown>;
  } catch {
    return { unavailable: true, reason: 'error', detail: 'reply was not valid JSON' };
  }

  if (parsed.crisis === true) {
    return { message: '', fields: request.fields, readyToConfirm: false, showSuccessTeamChoice: false, crisis: true };
  }

  const written = typeof parsed.message === 'string' ? withoutHabit(parsed.message.trim()) : '';
  if (request.goalSaved) {
    // The goal is saved: nothing she returns changes it.
    return {
      message: written,
      fields: request.fields,
      readyToConfirm: false,
      showSuccessTeamChoice: parsed.showSuccessTeamChoice === true,
      crisis: false,
    };
  }

  const fields = cleanFields(parsed.fields);
  fields.name = fields.name ? withoutHabit(fields.name) : null;
  fields.why = fields.why ? withoutFiller(withoutHabit(fields.why)) : null;
  fields.firstStep = fields.firstStep ? withoutHabit(fields.firstStep) : null;
  fields.notes = withoutHabit(fields.notes);
  fields.milestones = fields.milestones.map((milestone) => ({
    ...milestone,
    name: withoutHabit(milestone.name),
    steps: milestone.steps.map(withoutHabit),
  }));

  // Once the goal is showing, it stays ready unless he changed it.
  const readyToConfirm =
    parsed.readyToConfirm === true ||
    (request.readyToConfirm && !changedMaterially(request.fields, fields));
  // The Success Team buttons come only after the save.
  return { message: written, fields, readyToConfirm, showSuccessTeamChoice: false, crisis: false };
}

/** The reply for a crisis raised by the moderation check: no AI text. */
export function crisisReply(fields: GoalFields): MayaReply {
  return { message: '', fields, readyToConfirm: false, showSuccessTeamChoice: false, crisis: true };
}
