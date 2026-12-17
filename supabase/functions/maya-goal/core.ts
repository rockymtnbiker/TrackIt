/**
 * The maya-goal logic without Supabase or Deno: request checks, the moderation check and the
 * OpenAI call. index.ts (the Edge Function) and scripts/test-maya-goal.mjs (Node) both use it,
 * so the test chats run the same code the app will.
 *
 * Nothing here logs or stores chat text. OpenAI is asked not to store the completion either.
 */

import { ADULT_NOTE, APP_RULES, MAYA_INSTRUCTIONS, UNDER_18_NOTE } from './instructions.ts';

/** One exchange is one message from him plus her reply. */
export const MAX_EXCHANGES = 8;
/** From this exchange on, Maya wraps up with what she has. */
export const WRAP_UP_EXCHANGE = 7;
export const MESSAGE_MAX = 1000;
export const FIELD_MAX = 300;
const OPENAI_TIMEOUT_MS = 25_000;
const MODERATION_TIMEOUT_MS = 8_000;

export type GoalType = 'repeats' | 'one_time' | 'adds_up';
export type GoalPeriod = 'day' | 'week' | 'month';

export type GoalFields = {
  name: string | null;
  why: string | null;
  type: GoalType | null;
  amount: number | null;
  unit: string | null;
  period: GoalPeriod | null;
  targetDate: string | null;
  firstStep: string | null;
};

export type ChatMessage = { role: 'user' | 'maya'; text: string };

export type MayaRequest = {
  messages: ChatMessage[];
  fields: GoalFields;
  firstGoal: boolean;
  /** The phone's local date, YYYY-MM-DD. */
  today: string;
};

export type MayaReply = {
  message: string;
  fields: GoalFields;
  readyToConfirm: boolean;
  crisis: boolean;
};

export type Unavailable = {
  unavailable: true;
  reason: 'quota' | 'not_configured' | 'error';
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
};

const TYPES: GoalType[] = ['repeats', 'one_time', 'adds_up'];
const PERIODS: GoalPeriod[] = ['day', 'week', 'month'];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function cleanText(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null;
  }
  const text = value.trim().slice(0, FIELD_MAX);
  return text ? text : null;
}

/** Coerces any object into GoalFields; unknown or bad values become null. */
export function cleanFields(raw: unknown): GoalFields {
  const input = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const type = TYPES.includes(input.type as GoalType) ? (input.type as GoalType) : null;
  const amount =
    typeof input.amount === 'number' && Number.isFinite(input.amount) && input.amount > 0
      ? input.amount
      : null;
  const period = PERIODS.includes(input.period as GoalPeriod) ? (input.period as GoalPeriod) : null;
  const targetDate =
    typeof input.targetDate === 'string' && DATE_RE.test(input.targetDate) ? input.targetDate : null;
  return {
    name: cleanText(input.name),
    why: cleanText(input.why),
    type,
    amount: type === 'one_time' ? null : amount,
    unit: type === 'one_time' ? null : cleanText(input.unit),
    period: type === 'repeats' ? period : null,
    targetDate,
    // A first step only for one-time goals: goals with steps can't connect to group goals.
    firstStep: type === 'one_time' ? cleanText(input.firstStep) : null,
  };
}

/** The number of exchanges in the chat, counting the message he is sending now. */
export function exchangeCount(messages: ChatMessage[]): number {
  return messages.filter((message) => message.role === 'user').length;
}

export type ParseResult =
  | { ok: true; request: MayaRequest }
  | { ok: false; error: 'bad_request' | 'too_many_exchanges' };

/** Checks the app's request body. The chat must end with his message (or be empty, to open). */
export function parseRequest(body: unknown, fallbackToday: string): ParseResult {
  if (!body || typeof body !== 'object') {
    return { ok: false, error: 'bad_request' };
  }
  const input = body as Record<string, unknown>;
  if (!Array.isArray(input.messages) || input.messages.length > MAX_EXCHANGES * 2) {
    return { ok: false, error: 'bad_request' };
  }
  const messages: ChatMessage[] = [];
  for (const item of input.messages) {
    const raw = (item ?? {}) as Record<string, unknown>;
    if ((raw.role !== 'user' && raw.role !== 'maya') || typeof raw.text !== 'string') {
      return { ok: false, error: 'bad_request' };
    }
    const text = raw.text.trim();
    if (!text || text.length > MESSAGE_MAX) {
      return { ok: false, error: 'bad_request' };
    }
    messages.push({ role: raw.role, text });
  }
  if (messages.length > 0 && messages[messages.length - 1].role !== 'user') {
    return { ok: false, error: 'bad_request' };
  }
  if (exchangeCount(messages) > MAX_EXCHANGES) {
    return { ok: false, error: 'too_many_exchanges' };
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
  required: ['message', 'fields', 'readyToConfirm', 'crisis'],
  properties: {
    message: { type: 'string' },
    fields: {
      type: 'object',
      additionalProperties: false,
      required: ['name', 'why', 'type', 'amount', 'unit', 'period', 'targetDate', 'firstStep'],
      properties: {
        name: NULLABLE_STRING,
        why: NULLABLE_STRING,
        type: { type: ['string', 'null'], enum: ['repeats', 'one_time', 'adds_up', null] },
        amount: { type: ['number', 'null'] },
        unit: NULLABLE_STRING,
        period: { type: ['string', 'null'], enum: ['day', 'week', 'month', null] },
        targetDate: NULLABLE_STRING,
        firstStep: NULLABLE_STRING,
      },
    },
    readyToConfirm: { type: 'boolean' },
    crisis: { type: 'boolean' },
  },
};

function contextNote(request: MayaRequest, under18: boolean, exchange: number): string {
  const lines = [
    under18 ? UNDER_18_NOTE : ADULT_NOTE,
    `Today is ${request.today}.`,
    request.firstGoal
      ? 'This is their first goal in TrackIt.'
      : 'They already have other goals in TrackIt.',
    `Fields already filled in: ${JSON.stringify(request.fields)}`,
  ];
  if (exchange >= MAX_EXCHANGES) {
    lines.push(
      `This is exchange ${exchange} of ${MAX_EXCHANGES}, the last one. Set readyToConfirm to true with what you have and ask no question.`,
    );
  } else if (exchange >= WRAP_UP_EXCHANGE) {
    lines.push(
      `This is exchange ${exchange} of ${MAX_EXCHANGES}. Wrap up now: set readyToConfirm to true with what you have and ask no more questions.`,
    );
  } else if (exchange > 0) {
    lines.push(`This is exchange ${exchange} of ${MAX_EXCHANGES}.`);
  }
  return lines.join('\n');
}

/** Reasoning models take reasoning_effort; others refuse it. */
function isReasoningModel(model: string): boolean {
  return /^(gpt-5|o\d)/i.test(model);
}

/** A copy-rule safety net: "habit" never reaches the app. */
function withoutHabit(text: string): string {
  return text.replace(/\bhabits\b/gi, 'routines').replace(/\bhabit\b/gi, 'routine');
}

/** OpenAI echoes part of a bad key in its error message: drop anything key-shaped. */
function withoutKey(text: string): string {
  return text.replace(/\bsk-[A-Za-z0-9_*.-]+/g, '[key hidden]');
}

/** Asks the chat model for Maya's next reply. Never throws. */
export async function askMaya(input: {
  apiKey: string;
  model: string;
  request: MayaRequest;
  under18: boolean;
}): Promise<MayaReply | Unavailable> {
  const { apiKey, model, request, under18 } = input;
  const exchange = exchangeCount(request.messages);

  const body: Record<string, unknown> = {
    model,
    store: false,
    max_completion_tokens: isReasoningModel(model) ? 4000 : 600,
    response_format: {
      type: 'json_schema',
      json_schema: { name: 'maya_goal_reply', strict: true, schema: REPLY_SCHEMA },
    },
    messages: [
      { role: 'system', content: `${MAYA_INSTRUCTIONS}\n\n${APP_RULES}` },
      { role: 'system', content: contextNote(request, under18, exchange) },
      ...request.messages.map((message) => ({
        role: message.role === 'user' ? 'user' : 'assistant',
        content: message.text,
      })),
    ],
  };
  if (isReasoningModel(model)) {
    body.reasoning_effort = 'low';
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
    if (!content) {
      const refused = choice?.message?.refusal ? ', model refused' : '';
      return {
        unavailable: true,
        reason: 'error',
        detail: `no reply content (finish_reason ${choice?.finish_reason ?? 'none'}${refused})`,
      };
    }
    parsed = JSON.parse(content) as Record<string, unknown>;
  } catch {
    return { unavailable: true, reason: 'error', detail: 'reply was not valid JSON' };
  }

  if (parsed.crisis === true) {
    return { message: '', fields: request.fields, readyToConfirm: false, crisis: true };
  }

  const message = typeof parsed.message === 'string' ? withoutHabit(parsed.message.trim()) : '';
  if (!message) {
    return { unavailable: true, reason: 'error', detail: 'reply had an empty message' };
  }
  const fields = cleanFields(parsed.fields);
  fields.name = fields.name ? withoutHabit(fields.name) : null;
  fields.why = fields.why ? withoutHabit(fields.why) : null;
  fields.firstStep = fields.firstStep ? withoutHabit(fields.firstStep) : null;

  // From the 7th exchange the chat wraps up, as long as there is a goal to show.
  const wrapUp = exchange >= WRAP_UP_EXCHANGE && fields.name !== null;
  return {
    message,
    fields,
    readyToConfirm: parsed.readyToConfirm === true || wrapUp,
    crisis: false,
  };
}

/** The reply for a crisis raised by the moderation check: no AI text. */
export function crisisReply(fields: GoalFields): MayaReply {
  return { message: '', fields, readyToConfirm: false, crisis: true };
}
