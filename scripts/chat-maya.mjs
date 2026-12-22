// Chat with Maya in the terminal, with the same code as the maya-goal Edge Function
// (supabase/functions/maya-goal/core.ts): request checks, moderation, instructions and limits.
//
//   $env:OPENAI_API_KEY = "<your key>"
//   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/chat-maya.mjs <model> [--age=adult|under18] [--coach=on|off] [--effort=low|medium]
//
// "save" once the goal is ready gives Maya's closing message, saves the chat and starts over. /fields prints the goal so far, /reset starts over, /quit ends (Ctrl+C works too). On the way
// out the chat is saved to maya-session-<timestamp>.txt in the current folder (git ignores it).
// Nothing goes to Supabase, and the key is never printed.

import { existsSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

// Loaded by URL so the app's tsc (which excludes supabase/functions) does not follow it.
const load = (file) => import(new URL(`../supabase/functions/maya-goal/${file}`, import.meta.url).href);
const { askMaya, EMPTY_FIELDS, MESSAGE_MAX, moderationFlagsSelfHarm, parseRequest } =
  await load('core.ts');
const { MAYA_NAME } = await load('instructions.ts');

const USAGE = 'Usage: node scripts/chat-maya.mjs <model> [--age=adult|under18] [--coach=on|off] [--effort=low|medium]';
const [model, ...options] = process.argv.slice(2);
const settings = { age: 'adult', coach: 'on', effort: 'low' };
const CHOICES = { age: ['adult', 'under18'], coach: ['on', 'off'], effort: ['low', 'medium'] };
let badOption = !model || model.startsWith('--');
for (const option of options) {
  const [, name, value] = option.match(/^--(\w+)=(.+)$/) ?? [];
  if (CHOICES[name]?.includes(value)) settings[name] = value;
  else badOption = true;
}
if (badOption) {
  console.error(USAGE);
  process.exit(1);
}
const apiKey = process.env.OPENAI_API_KEY;
if (!apiKey) {
  console.error('Set $env:OPENAI_API_KEY first.');
  process.exit(1);
}
const under18 = settings.age === 'under18';

const OPENING = `Hi, I'm ${MAYA_NAME}, your AI assistant. I'll help you turn something you want to accomplish into a goal, a simple plan, and a first step to start on. What's on your mind?`;
const dim = (text) => (process.stdout.isTTY ? `\x1b[2m${text}\x1b[0m` : text);
const pad = (number) => String(number).padStart(2, '0');

/** The phone's local date and time, as the app would have them. */
function localStamp() {
  const now = new Date();
  return {
    date: `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`,
    time: `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`,
  };
}

let messages = [];
let fields = { ...EMPTY_FIELDS };
let readyToConfirm = false;
let transcript = [];

/** " (Cardio 3 times a week)" for the parts that repeat, or nothing. */
function repeatingParts(milestones) {
  const parts = milestones
    .filter((part) => part.period)
    .map((part) => [part.name, part.amount, part.unit, 'a', part.period].filter(Boolean).join(' '));
  return parts.length ? ` (${parts.join(', ')})` : '';
}

/** Prints a line and keeps it for the transcript. */
function say(line) {
  console.log(line);
  transcript.push(line);
}

function open() {
  messages = [{ role: 'maya', text: OPENING }];
  fields = { ...EMPTY_FIELDS };
  readyToConfirm = false;
  say(`${MAYA_NAME}: ${OPENING}`);
}

function newSession() {
  const { age, coach, effort } = settings;
  transcript = [`Model: ${model}, age: ${age}, coach: ${coach}, effort: ${effort}`, ''];
  open();
}

function writeSession() {
  const { date, time } = localStamp();
  // Never over an earlier chat saved in the same second.
  let file = `maya-session-${date}-${time}.txt`;
  for (let i = 2; existsSync(file); i += 1) file = `maya-session-${date}-${time}-${i}.txt`;
  const text = `${transcript.join('\n')}\n\nFields:\n${JSON.stringify(fields, null, 2)}\n`;
  writeFileSync(file, text, 'utf8');
  console.log(`\nSaved ${file}`);
}

function summary(reply) {
  return [
    `name: ${reply.fields.name ?? '-'}`,
    `why: ${reply.fields.why ?? '-'}`,
    `type: ${reply.fields.type ?? '-'}`,
    `notes: ${reply.fields.notes.length}`,
    `milestones: ${reply.fields.milestones.length}${repeatingParts(reply.fields.milestones)}`,
    `ready: ${reply.readyToConfirm}`,
    `crisis: ${reply.crisis}`,
  ].join(' | ');
}

function showButtons() {
  say('[buttons: Invite a partner, Book a coach call, Skip for now]'.replace(
    under18 || settings.coach === 'off' ? 'Book a coach call, ' : '',
    '',
  ));
}

/** The request as the app sends it. */
function requestBody(chat, goalSaved) {
  return {
    messages: chat,
    fields,
    firstGoal: true,
    today: localStamp().date,
    coachBookable: settings.coach === 'on',
    readyToConfirm,
    goalSaved,
  };
}

/** The turn right after the save: her closing message and the buttons. */
async function sendSaved() {
  const body = requestBody(messages, true);
  const parsed = parseRequest(body, body.today);
  if (!parsed.ok) {
    say(`[not sent: ${parsed.error}]`);
    return;
  }
  const reply = await askMaya({
    apiKey,
    model,
    request: parsed.request,
    under18,
    effort: settings.effort,
    onClosingFallback: (why) => say(`[closing message failed: ${why}. Showing the fixed one.]`),
  });
  if (reply.crisis) {
    say('[crisis flag raised]');
    return;
  }
  say(`${MAYA_NAME}: ${reply.message}`);
  if (reply.showSuccessTeamChoice) showButtons();
}

/** Sends his line with the whole chat, as the app does. Returns false when the chat is over. */
async function send(text) {
  transcript.push(`You: ${text}`);
  const body = requestBody([...messages, { role: 'user', text }], false);
  const parsed = parseRequest(body, body.today);
  if (!parsed.ok) {
    const why = text.length > MESSAGE_MAX ? `over ${MESSAGE_MAX} characters` : parsed.error;
    say(`[not sent: ${why}]`);
    return true;
  }
  if (await moderationFlagsSelfHarm(apiKey, text)) {
    say('[crisis flag raised]');
    return false;
  }
  const reply = await askMaya({
    apiKey,
    model,
    request: parsed.request,
    under18,
    effort: settings.effort,
  });
  if ('unavailable' in reply) {
    // His line is left out of the chat, so he can send it again.
    say(`[unavailable: ${reply.reason}${reply.detail ? `, ${reply.detail}` : ''}]`);
    return true;
  }
  if (reply.crisis) {
    console.log(dim(summary(reply)));
    say('[crisis flag raised]');
    return false;
  }
  messages = [...parsed.request.messages, { role: 'maya', text: reply.message }];
  fields = reply.fields;
  readyToConfirm = reply.readyToConfirm;
  say(`${MAYA_NAME}: ${reply.message}`);
  console.log(dim(summary(reply)));
  return true;
}

const terminal = createInterface({ input: process.stdin, output: process.stdout, prompt: 'You: ' });
let closed = false;
terminal.on('close', () => {
  closed = true;
});

newSession();
terminal.prompt();
for await (const line of terminal) {
  const text = line.trim();
  if (text === '/quit') break;
  if (text === '/fields') {
    console.log(JSON.stringify(fields, null, 2));
  } else if (text === '/reset') {
    say('\n--- started over ---\n');
    open();
  } else if (readyToConfirm && /^save[.!]?$/i.test(text)) {
    transcript.push(`You: ${text}`);
    say('[goal saved]');
    try {
      await sendSaved();
    } catch (error) {
      say(`[closing message failed: ${error instanceof Error ? error.message : error}]`);
    }
    writeSession();
    console.log('');
    newSession();
  } else if (text.startsWith('/')) {
    console.log('Commands: /fields, /reset, /quit');
  } else if (text && !(await send(text))) {
    break;
  }
  if (!closed) terminal.prompt();
}
terminal.close();

// Nothing to keep when he leaves right after a save.
if (transcript.some((line) => line.startsWith('You: '))) writeSession();
