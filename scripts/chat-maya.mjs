// Chat with Maya in the terminal, with the same code as the maya-goal Edge Function
// (supabase/functions/maya-goal/core.ts): request checks, moderation, instructions and limits.
//
//   $env:OPENAI_API_KEY = "<your key>"
//   node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/chat-maya.mjs <model> [--age=adult|under18] [--coach=on|off]
//
// /fields prints the goal so far, /reset starts over, /quit ends (Ctrl+C works too). On the way
// out the chat is saved to maya-session-<timestamp>.txt in the current folder (git ignores it).
// Nothing goes to Supabase, and the key is never printed.

import { writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

// Loaded by URL so the app's tsc (which excludes supabase/functions) does not follow it.
const load = (file) => import(new URL(`../supabase/functions/maya-goal/${file}`, import.meta.url).href);
const { askMaya, EMPTY_FIELDS, MESSAGE_MAX, moderationFlagsSelfHarm, parseRequest } =
  await load('core.ts');
const { MAYA_NAME } = await load('instructions.ts');

const USAGE = 'Usage: node scripts/chat-maya.mjs <model> [--age=adult|under18] [--coach=on|off]';
const [model, ...options] = process.argv.slice(2);
const settings = { age: 'adult', coach: 'on' };
const CHOICES = { age: ['adult', 'under18'], coach: ['on', 'off'] };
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

const OPENING = `I'm ${MAYA_NAME}, your AI assistant. What do you want to work toward?`;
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
const transcript = [`Model: ${model}, age: ${settings.age}, coach: ${settings.coach}`, ''];

/** Prints a line and keeps it for the transcript. */
function say(line) {
  console.log(line);
  transcript.push(line);
}

function open() {
  messages = [{ role: 'maya', text: OPENING }];
  fields = { ...EMPTY_FIELDS };
  say(`${MAYA_NAME}: ${OPENING}`);
}

function summary(reply) {
  return [
    `name: ${reply.fields.name ?? '-'}`,
    `why: ${reply.fields.why ?? '-'}`,
    `type: ${reply.fields.type ?? '-'}`,
    `notes: ${reply.fields.notes.length}`,
    `milestones: ${reply.fields.milestones.length}`,
    `ready: ${reply.readyToConfirm}`,
    `crisis: ${reply.crisis}`,
  ].join(' | ');
}

/** Sends his line with the whole chat, as the app does. Returns false when the chat is over. */
async function send(text) {
  transcript.push(`You: ${text}`);
  const body = {
    messages: [...messages, { role: 'user', text }],
    fields,
    firstGoal: true,
    today: localStamp().date,
    coachBookable: settings.coach === 'on',
  };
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
  const reply = await askMaya({ apiKey, model, request: parsed.request, under18 });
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
  say(`${MAYA_NAME}: ${reply.message}`);
  if (reply.showSuccessTeamChoice) {
    say('[buttons: Invite a partner, Book a coach call, Skip for now]'.replace(
      under18 || settings.coach === 'off' ? 'Book a coach call, ' : '',
      '',
    ));
  }
  console.log(dim(summary(reply)));
  return true;
}

const terminal = createInterface({ input: process.stdin, output: process.stdout, prompt: 'You: ' });
let closed = false;
terminal.on('close', () => {
  closed = true;
});

open();
terminal.prompt();
for await (const line of terminal) {
  const text = line.trim();
  if (text === '/quit') break;
  if (text === '/fields') {
    console.log(JSON.stringify(fields, null, 2));
  } else if (text === '/reset') {
    say('\n--- started over ---\n');
    open();
  } else if (text.startsWith('/')) {
    console.log('Commands: /fields, /reset, /quit');
  } else if (text && !(await send(text))) {
    break;
  }
  if (!closed) terminal.prompt();
}
terminal.close();

const { date, time } = localStamp();
const file = `maya-session-${date}-${time}.txt`;
writeFileSync(file, `${transcript.join('\n')}\n\nFields:\n${JSON.stringify(fields, null, 2)}\n`, 'utf8');
console.log(`\nSaved ${file}`);
