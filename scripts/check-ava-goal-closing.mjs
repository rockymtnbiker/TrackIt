// Checks what happens after Ava's goal is saved (slice 15a2-4): src/lib/mayaGoalClosing.ts,
// useAvaGoalClosing.ts and the returnTo of startCoachBooking.ts. Offline: the function's replies, the
// calls he has and React are fakes. Leaving the screens is checked on the phone.
// Run from the project folder: node scripts/check-ava-goal-closing.mjs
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
const out = mkdtempSync(join(tmpdir(), 'ava-goal-closing-'));
const FILES = ['clock', 'localDate', 'mayaGoalApi', 'mayaGoalClosing', 'startCoachBooking', 'useAvaGoalClosing'];
execFileSync(
  process.execPath,
  [
    tsc,
    '--ignoreConfig', '--rootDir', 'src', '--outDir', out,
    '--module', 'commonjs', '--target', 'es2020',
    // Only the files the check runs; types are already checked by `npx tsc --noEmit`.
    '--noResolve', '--noCheck',
    ...FILES.map((name) => `src/lib/${name}.ts`),
    'src/constants/coach.ts',
    'src/constants/maya/goalChat.ts',
    'src/utils/date.ts',
  ],
  { stdio: 'inherit', cwd: fileURLToPath(new URL('..', import.meta.url)) },
);

globalThis.__DEV__ = true;
let invoke;
let shown;
let unmount;
let history;
let weekFull;
let went;
const STUBS = {
  './supabase': { supabase: { functions: { invoke: (...args) => invoke(...args) } } },
  'expo-crypto': { randomUUID: () => 'chat-id' },
  './coachBookingApi': { getMyCoachHistory: async () => history, isCoachWeekFull: async () => weekFull },
  '../navigation/navigationRef': { navigationRef: { isReady: () => true, navigate: (_tab, to) => went.push(to) } },
  react: {
    useState: (first) => { shown = first; return [first, (next) => { shown = next; }]; },
    useRef: (current) => ({ current }),
    useCallback: (callback) => callback,
    useEffect: (effect) => { unmount = effect(); },
  },
};
const load = Module._load;
Module._load = (request, ...rest) => STUBS[request] ?? load(request, ...rest);

const { AVA_CLOSING_FALLBACK } = require(join(out, 'constants/maya/goalChat.js'));
const { bookableCall, closingChoices } = require(join(out, 'lib/mayaGoalClosing.js'));
const { EMPTY_MAYA_GOAL_FIELDS } = require(join(out, 'lib/mayaGoalApi.js'));
const { startCoachBooking } = require(join(out, 'lib/startCoachBooking.js'));
const { useAvaGoalClosing } = require(join(out, 'lib/useAvaGoalClosing.js'));

const FIELDS = { ...EMPTY_MAYA_GOAL_FIELDS, name: 'Run a 5K', type: 'one_time' };
const CHAT = {
  chatId: 'chat-id',
  messages: [{ role: 'maya', text: 'Hi' }, { role: 'user', text: 'Run' }, { role: 'maya', text: 'Take a look.' }],
  fields: FIELDS,
  readyToConfirm: true,
};
const goal = (id) => ({ id, title: 'Run a 5K' });
const reply = (over = {}) => ({
  data: { message: 'Nice work.', fields: FIELDS, readyToConfirm: false, showSuccessTeamChoice: true, crisis: false, ...over },
  error: null,
});
const OFFLINE = { data: null, error: Object.assign(new Error('no connection'), { name: 'FunctionsFetchError' }) };
const NO_REPLY = { data: { unavailable: true, reason: 'error' }, error: null };
const BACKUP = { kind: 'message', message: AVA_CLOSING_FALLBACK, showChoice: true };

function open(answers, coachBookable = true) {
  const sent = [];
  invoke = async (_name, { body }) => {
    sent.push(body);
    assert.ok(answers.length, 'more requests than expected');
    return answers.shift();
  };
  return { closing: useAvaGoalClosing({ firstGoal: true, coachBookable }), sent };
}
const keys = (choices) => choices.map(({ key }) => key);

const CHECKS = {
  'one request, with the whole chat, the saved fields and coachBookable': async () => {
    const { closing, sent } = open([reply()]);
    await closing.start(goal('a'), CHAT);
    assert.equal(sent.length, 1);
    const { goalSaved, coachBookable, messages, fields, chatId } = sent[0];
    assert.deepEqual({ goalSaved, coachBookable, messages, fields, chatId }, { goalSaved: true, coachBookable: true, messages: CHAT.messages, fields: FIELDS, chatId: 'chat-id' });
    assert.deepEqual(shown.closing, { kind: 'message', message: 'Nice work.', showChoice: true });
  },
  'still one request on a double tap or another start; the next goal gets its own': async () => {
    const { closing, sent } = open([reply(), reply({ message: 'Second.' })]);
    await Promise.all([closing.start(goal('a'), CHAT), closing.start(goal('a'), CHAT)]);
    await closing.start(goal('a'), CHAT);
    assert.equal(sent.length, 1);
    await closing.start(goal('b'), CHAT);
    assert.equal(sent.length, 2);
    assert.deepEqual([shown.goal.id, shown.closing.message], ['b', 'Second.']);
  },
  'the goal shows as saved at once, before she answers': async () => {
    const { closing } = open([reply()]);
    const waiting = closing.start(goal('a'), CHAT);
    assert.deepEqual(shown, { goal: goal('a'), closing: null });
    await waiting;
  },
  'one retry after a failure': async () => {
    const { closing, sent } = open([OFFLINE, reply()]);
    await closing.start(goal('a'), CHAT);
    assert.equal(sent.length, 2);
    assert.equal(shown.closing.message, 'Nice work.');
  },
  'two failures, or two empty messages: the fixed backup with the buttons': async () => {
    for (const answers of [[OFFLINE, OFFLINE], [NO_REPLY, OFFLINE], [reply({ message: ' ' }), reply({ message: '' })]]) {
      const { closing, sent } = open(answers);
      await closing.start(goal('a'), CHAT);
      assert.equal(sent.length, 2);
      assert.deepEqual(shown.closing, BACKUP);
    }
  },
  "the backup is the server's own": () => {
    const core = readFileSync(new URL('../supabase/functions/maya-goal/core.ts', import.meta.url), 'utf8');
    assert.equal(core.match(/CLOSING_FALLBACK =\s*'(.*)';/)[1], AVA_CLOSING_FALLBACK);
  },
  'an answer after he left changes nothing': async () => {
    const { closing } = open([reply()]);
    const waiting = closing.start(goal('a'), CHAT);
    unmount();
    await waiting;
    assert.equal(shown.closing, null);
  },
  'crisis: her text is dropped': async () => {
    const { closing } = open([reply({ message: 'SECRET', crisis: true })]);
    await closing.start(goal('a'), CHAT);
    assert.deepEqual(shown.closing, { kind: 'crisis' });
  },
  'no buttons when showSuccessTeamChoice is false': async () => {
    const { closing } = open([reply({ showSuccessTeamChoice: false })]);
    await closing.start(goal('a'), CHAT);
    assert.equal(shown.closing.showChoice, false);
    assert.deepEqual(closingChoices(false, 'first'), []);
  },
  'the coach button is hidden for under 18, and when he cannot book': () => {
    assert.equal(bookableCall(false, 'none'), null);
    assert.equal(bookableCall(false, 'past'), null);
    assert.equal(bookableCall(true, 'upcoming'), null);
    assert.equal(bookableCall(true, null), null);
    assert.deepEqual(keys(closingChoices(true, null)), ['invite', 'skip']);
  },
  'the lines under the buttons, by kind of call': () => {
    const lines = (call) => closingChoices(true, call).map(({ line }) => line);
    const invite = 'Invite someone to cheer you on. You choose what they see.';
    const skip = 'You can do this later from the goal.';
    assert.deepEqual(lines(bookableCall(true, 'none')), [invite, 'A 20-minute call with an Achievement Coach.', skip]);
    assert.deepEqual(lines(bookableCall(true, 'past')), [invite, 'A 30-minute coaching call.', skip]);
  },
  'the invite creates an invite with no goal': () => {
    const screen = readFileSync(new URL('../src/screens/InvitePartnerScreen.tsx', import.meta.url), 'utf8');
    assert.match(screen, /createPartnerInvite\(trimmedName\)/);
  },
  'booking opens with this goal chosen and knows where to return': async () => {
    const returnTo = { to: 'home', addedGoalId: 'a' };
    history = { kind: 'none' };
    await startCoachBooking('a', { returnTo });
    history = { kind: 'past', last: { goalId: 'old' } };
    await startCoachBooking('a', { returnTo });
    history = { kind: 'none' };
    weekFull = true;
    await startCoachBooking('a', { returnTo });
    assert.deepEqual(went, [
      { screen: 'CoachBooking', params: { kind: 'first', preselectGoalIds: ['a'], returnTo } },
      { screen: 'CoachBooking', params: { kind: 'follow_up', preselectGoalIds: ['a', 'old'], returnTo } },
      { screen: 'CoachWeekFull', params: { returnTo } },
    ]);
  },
  'booking does not open once he has left': async () => {
    for (const kind of ['none', 'upcoming', 'past']) {
      history = { kind, last: { goalId: null } };
      await startCoachBooking('a', { beforeOpen: () => false });
    }
    assert.deepEqual(went, []);
  },
};

let failed = 0;
for (const [name, check] of Object.entries(CHECKS)) {
  went = [];
  weekFull = false;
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
