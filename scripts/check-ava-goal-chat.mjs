// Checks Ava's goal chat on the Create sheet (slice 15a2-2): src/lib/mayaGoalChat.ts and
// src/lib/useAvaGoalChat.ts. Offline: the function's replies are fakes, and React is a small stand-in
// that runs the hook once. The screens themselves are checked on the phone.
// Run from the project folder: node scripts/check-ava-goal-chat.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import Module, { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
// Resolved, not a fixed path: in a git worktree node_modules is further up.
const tsc = join(require.resolve('typescript/package.json'), '../bin/tsc');
const out = mkdtempSync(join(tmpdir(), 'ava-goal-chat-'));
const FILES = ['avaAgreement', 'clock', 'goalShape', 'goalTree', 'localDate', 'mayaGoalApi', 'mayaGoalChat', 'mayaGoalLink', 'mayaGoalPlan', 'mayaGoalReview', 'newGoal', 'settingsApi', 'statusDates', 'useAvaGoalChat', 'week'];
execFileSync(
  process.execPath,
  [
    tsc,
    '--ignoreConfig', '--rootDir', 'src', '--outDir', out,
    '--module', 'commonjs', '--target', 'es2020',
    // Only the files the check runs; types are already checked by `npx tsc --noEmit`.
    '--noResolve', '--noCheck',
    ...FILES.map((name) => `src/lib/${name}.ts`),
    'src/constants/maya/goalChat.ts',
    'src/utils/date.ts',
  ],
  { stdio: 'inherit', cwd: fileURLToPath(new URL('..', import.meta.url)) },
);

globalThis.__DEV__ = true;
let invoke;
const phone = new Map();
let phoneBroken = false;
let shown;
const STUBS = {
  './supabase': { supabase: { functions: { invoke: (...args) => invoke(...args) } } },
  // Saving is checked in check-ava-goal-summary.mjs.
  './goalTreeApi': { createGoalTree: () => assert.fail('saved') },
  '@react-native-async-storage/async-storage': {
    default: {
      getItem: async (key) => { if (phoneBroken) throw new Error('storage'); return phone.get(key) ?? null; },
      setItem: async (key, value) => { if (phoneBroken) throw new Error('storage'); phone.set(key, value); },
    },
    __esModule: true,
  },
  'expo-crypto': { randomUUID: () => 'chat-id' },
  react: {
    useState: (first) => { shown = first; return [first, (next) => { shown = next; }]; },
    useRef: (current) => ({ current }),
    useCallback: (callback) => callback,
    useEffect: () => {},
  },
};
const load = Module._load;
Module._load = (request, ...rest) => STUBS[request] ?? load(request, ...rest);

const { AVA_OPENING } = require(join(out, 'constants/maya/goalChat.js'));
const { draftFromChat, fieldsFromDraft, formNote, openMayaGoalChat, opensOnAva } = require(join(out, 'lib/mayaGoalChat.js'));
const { EMPTY_MAYA_GOAL_FIELDS } = require(join(out, 'lib/mayaGoalApi.js'));
const { newGoalDraft } = require(join(out, 'lib/newGoal.js'));
const agreementFile = join(out, 'lib/avaAgreement.js');
/** As after the app is closed and opened again: only what is on the phone is known. */
const freshApp = () => { delete require.cache[require.resolve(agreementFile)]; return require(agreementFile); };
const { useAvaGoalChat } = require(join(out, 'lib/useAvaGoalChat.js'));

const TODAY = '2026-12-23';
const FIELDS = { ...EMPTY_MAYA_GOAL_FIELDS, name: 'Run a 5K', why: 'Prove I can', type: 'one_time' };
const reply = (over = {}) => ({
  data: { message: 'Which one?', fields: FIELDS, readyToConfirm: false, showSuccessTeamChoice: false, crisis: false, ...over },
  error: null,
});
const unavailable = (reason) => ({ data: { unavailable: true, reason }, error: null });
const OFFLINE = { data: null, error: Object.assign(new Error('no connection'), { name: 'FunctionsFetchError' }) };
const settle = () => new Promise((resolve) => setImmediate(resolve));

/** An open chat with these replies waiting, in order. */
function start(answers, fields = {}, firstMessage) {
  const sent = [];
  const fallbacks = [];
  invoke = async (_name, { body }) => {
    sent.push(body);
    assert.ok(answers.length, 'more requests than expected');
    return answers.shift();
  };
  const ava = useAvaGoalChat({
    firstGoal: true,
    coachBookable: false,
    onUnavailable: (chat, text) => fallbacks.push({ chat, text }),
  });
  ava.open(fields, firstMessage);
  const say = async (text) => {
    ava.setInput(text);
    ava.send();
    await settle();
  };
  return { ava, say, sent, fallbacks };
}
const texts = () => shown.chat.messages.map((message) => message.text);

const CHECKS = {
  "it opens with the chat tool's opening line, with no request": async () => {
    const tool = readFileSync(new URL('./chat-maya.mjs', import.meta.url), 'utf8');
    assert.equal(tool.match(/const OPENING = `(.*)`;/)[1].replace('${MAYA_NAME}', 'Ava'), AVA_OPENING);
    const { sent } = start([]);
    await settle();
    assert.deepEqual(texts(), [AVA_OPENING]);
    assert.equal(sent.length, 0);
  },
  'his message shows while the request is out, then her reply': async () => {
    const { ava, sent } = start([reply()]);
    ava.setInput('  I want to run ');
    ava.send();
    assert.equal(shown.phase, 'sending');
    assert.equal(shown.outgoing, 'I want to run');
    assert.equal(shown.input, '');
    // A second send while waiting does nothing.
    ava.setInput('Hello?');
    ava.send();
    await settle();
    assert.deepEqual(texts(), [AVA_OPENING, 'I want to run', 'Which one?']);
    assert.equal(shown.phase, 'idle');
    assert.equal(shown.input, 'Hello?');
    assert.equal(sent.length, 1);
  },
  'every request has the whole chat, the fields so far and the same chat ID': async () => {
    const { say, sent } = start([reply(), reply()]);
    await say('One');
    await say('Two');
    assert.deepEqual(sent[1].messages.map((message) => message.text), [AVA_OPENING, 'One', 'Which one?', 'Two']);
    assert.deepEqual(sent[1].fields, FIELDS);
    assert.equal(sent[0].chatId, sent[1].chatId);
  },
  'ready: her message shows and the goal is ready, and the chat goes on': async () => {
    const { say, sent } = start([reply({ message: 'Take a look.', readyToConfirm: true }), reply()]);
    await say('Looks good');
    assert.equal(shown.chat.readyToConfirm, true);
    assert.equal(texts().at(-1), 'Take a look.');
    await say('Wait');
    assert.equal(sent[1].readyToConfirm, true);
  },
  'unavailable: the form opens at once, with what he typed': async () => {
    for (const reason of ['quota', 'not_configured', 'error']) {
      const { say, fallbacks } = start([unavailable(reason)]);
      await say('Make varsity');
      assert.equal(fallbacks.length, 1);
      const draft = draftFromChat(fallbacks[0].chat, newGoalDraft(), TODAY, fallbacks[0].text);
      assert.equal(draft.title, 'Make varsity');
    }
  },
  'a network failure gets one retry, then the form': async () => {
    const { ava, say, sent, fallbacks } = start([OFFLINE, reply(), OFFLINE, OFFLINE]);
    await say('One');
    assert.equal(shown.phase, 'retry');
    assert.equal(shown.outgoing, 'One');
    assert.equal(fallbacks.length, 0);
    ava.retry();
    await settle();
    // Sent again, not twice in the chat.
    assert.deepEqual(texts(), [AVA_OPENING, 'One', 'Which one?']);
    assert.deepEqual(sent[1].messages, sent[0].messages);
    await say('Two');
    assert.equal(shown.phase, 'retry');
    ava.retry();
    await settle();
    assert.equal(fallbacks.length, 1);
    assert.equal(shown.input, 'Two');
  },
  'limit: his message stays, and nothing more is sent': async () => {
    const { say, sent, fallbacks } = start([unavailable('limit')]);
    await say('One more');
    assert.equal(shown.phase, 'limit');
    assert.equal(texts().at(-1), 'One more');
    await say('And another');
    assert.equal(sent.length, 1);
    assert.equal(fallbacks.length, 0);
  },
  'crisis: the chat is dropped, her text never shows, and it stops': async () => {
    const { ava, say, sent, fallbacks } = start([reply({ message: 'SECRET', crisis: true })]);
    await say('I feel unsafe');
    assert.equal(shown.phase, 'crisis');
    assert.equal(shown.chat, null);
    assert.ok(!JSON.stringify(shown).includes('SECRET'));
    await say('Hello');
    ava.retry();
    await settle();
    assert.equal(sent.length, 1);
    assert.equal(fallbacks.length, 0);
  },
  'Skip while waiting: the late reply is ignored and his text is kept': async () => {
    const { ava, fallbacks } = start([OFFLINE]);
    ava.setInput('Make varsity');
    ava.send();
    const left = ava.pause();
    await settle();
    assert.equal(shown.phase, 'idle');
    assert.equal(shown.input, 'Make varsity');
    assert.equal(fallbacks.length, 0);
    assert.equal(draftFromChat(left.chat, newGoalDraft(), TODAY, left.unsent).title, 'Make varsity');
  },
  'Set up with Ava carries the form over, and what he typed is his first message': async () => {
    const form = { ...newGoalDraft(), title: 'Read more', why: 'I want this so that I can wind down', cadence: 'daily', amount: '10', unit: 'pages', targetDate: '2027-01-31' };
    const { sent } = start([reply()], fieldsFromDraft(form), form.title);
    await settle();
    assert.deepEqual(sent[0].messages.at(-1), { role: 'user', text: 'Read more' });
    assert.deepEqual(sent[0].fields, { ...EMPTY_MAYA_GOAL_FIELDS, name: 'Read more', why: form.why, type: 'repeats', amount: 10, unit: 'pages', period: 'day', targetDate: '2027-01-31' });
    // An untouched form carries nothing.
    assert.deepEqual(fieldsFromDraft(newGoalDraft()), {});
  },
  'going back to Ava keeps the same chat': async () => {
    const { ava, say } = start([reply()]);
    await say('One');
    ava.pause();
    ava.open({ name: 'Run a 10K' }, 'Run a 10K');
    await settle();
    assert.deepEqual(texts(), [AVA_OPENING, 'One', 'Which one?']);
    assert.equal(shown.chat.fields.name, 'Run a 10K');
  },
  "the form gets Ava's fields, and keeps what she doesn't have": () => {
    const chat = { ...openMayaGoalChat({ ...FIELDS, type: 'repeats', amount: 3, unit: 'times', period: 'week', targetDate: '2026-01-01' }) };
    const base = { ...newGoalDraft(), title: 'Old', plannedDays: [1, 3], targetDate: '2027-02-01' };
    const draft = draftFromChat(chat, base, TODAY);
    assert.deepEqual(draft, { title: 'Run a 5K', why: 'Prove I can', kind: 'repeats', cadence: 'weekly', amount: '3', unit: 'times', plannedDays: [1, 3], targetDate: '2027-02-01' });
    // Once she has answered without a name, his first words were not the goal.
    const vague = { ...openMayaGoalChat(), messages: [{ role: 'maya', text: AVA_OPENING }, { role: 'user', text: 'idk' }, { role: 'maya', text: 'What matters?' }] };
    assert.equal(draftFromChat(vague, newGoalDraft(), TODAY).title, '');
  },
  "the note says steps aren't in the form, only when there are some": () => {
    assert.equal(formNote(openMayaGoalChat(), false), null);
    assert.match(formNote(openMayaGoalChat(), true), /form/);
    assert.match(formNote(openMayaGoalChat({ firstStep: 'Buy shoes' }), false), /steps/);
  },
  '+ opens on Ava only for a first goal, and never with Ava Off': () => {
    const first = { enabled: true, level: 'occasional', goalCount: 0, fromWrapUp: false };
    assert.equal(opensOnAva(first), true);
    for (const change of [{ level: 'self' }, { enabled: false }, { goalCount: 1 }, { goalCount: null }, { fromWrapUp: true }]) {
      assert.equal(opensOnAva({ ...first, ...change }), false, JSON.stringify(change));
    }
  },
  'the agreement is asked once per account, and remembered after a restart': async () => {
    assert.equal(await freshApp().hasAgreedToAva('rich'), false);
    await freshApp().agreeToAva('rich');
    assert.equal(await freshApp().hasAgreedToAva('rich'), true);
    assert.equal(await freshApp().hasAgreedToAva('someone else'), false);
  },
  'a phone that cannot store it: it holds until the app closes, then he is asked again': async () => {
    phoneBroken = true;
    const app = freshApp();
    await app.agreeToAva('sam');
    assert.equal(await app.hasAgreedToAva('sam'), true);
    assert.equal(await freshApp().hasAgreedToAva('sam'), false);
    phoneBroken = false;
  },
  "her chat opens in one place, behind the agreement": () => {
    const screen = readFileSync(new URL('../src/screens/CreateGoalScreen.tsx', import.meta.url), 'utf8').replace(/\r/g, '');
    assert.equal(screen.match(/openAva\(/g).length, 1);
    assert.equal(screen.match(/setView\('ava'\)/g).length, 1);
    assert.match(screen, /if \(view !== 'agree' \|\| !agreed\) \{\n      return;\n    \}\n[^}]*openAva\([^}]*setView\('ava'\)/);
  },
  'an untouched form opens the same new chat as before, with nothing sent': async () => {
    assert.deepEqual(fieldsFromDraft(newGoalDraft()), {});
    const { sent } = start([], fieldsFromDraft(newGoalDraft()), '');
    await settle();
    assert.equal(sent.length, 0);
  },
};

let failed = 0;
for (const [name, check] of Object.entries(CHECKS)) {
  try {
    await check();
    console.log(`PASS  ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`FAIL  ${name}: ${error.message}`);
  }
}
rmSync(out, { recursive: true, force: true });
if (failed > 0) {
  console.error(`${failed} failed`);
  process.exit(1);
}
console.log('All passed');
