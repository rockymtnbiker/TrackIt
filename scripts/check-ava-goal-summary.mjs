// Checks Ava's goal summary, Save and what follows in the chat thread (slice 15a2-5):
// src/lib/mayaGoalReview.ts, useAvaGoalChat.ts, useAvaGoalClosing.ts and AvaGoalChatView.tsx.
// Offline: the database, the function's replies, React and React Native are fakes. The thread is
// drawn as a list of its texts and buttons; how it looks and the keyboard are checked on the phone.
// Run from the project folder: node scripts/check-ava-goal-summary.mjs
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
const out = mkdtempSync(join(tmpdir(), 'ava-goal-summary-'));
const FILES = ['chatAnchor', 'clock', 'goalShape', 'goalStatus', 'goalTables', 'goalTree', 'goalTreeApi', 'localDate', 'mayaGoalApi', 'mayaGoalChat', 'mayaGoalClosing', 'mayaGoalLink', 'mayaGoalPlan', 'mayaGoalReview', 'newGoal', 'settingsApi', 'statusDates', 'useAvaGoalChat', 'useAvaGoalClosing', 'week'];
execFileSync(
  process.execPath,
  [
    tsc,
    '--ignoreConfig', '--rootDir', 'src', '--outDir', out,
    '--jsx', 'react-jsx', '--module', 'commonjs', '--target', 'es2020',
    // Only the files the check runs; types are already checked by `npx tsc --noEmit`.
    '--noResolve', '--noCheck',
    ...FILES.map((name) => `src/lib/${name}.ts`),
    'src/constants/coach.ts',
    'src/constants/maya/goalChat.ts',
    ...['colors', 'index', 'spacing', 'type'].map((name) => `src/theme/${name}.ts`),
    ...['AvaGoalChatView', 'AvaGoalSummary', 'AvaSuccessTeam'].map((name) => `src/components/${name}.tsx`),
    'src/lib/mayaTurnScroll.tsx',
    'src/utils/date.ts',
  ],
  { stdio: 'inherit', cwd: fileURLToPath(new URL('..', import.meta.url)) },
);

/** The fake database: what is saved, every call, and which calls fail. */
let db;
const resetDb = (goals = []) => {
  db = { goals, goal_targets: [], goal_entries: [], calls: [], fail: {}, invoke: null };
};
resetDb();
const FAILED = { data: null, error: new Error('offline') };

function table(name) {
  const query = { op: 'select', filters: [] };
  const matches = (row) => query.filters.every((test) => test(row));
  const run = () => {
    db.calls.push(`${name}.${query.op}`);
    const mode = db.fail[`${name}.${query.op}`];
    if (mode === 'before') return FAILED;
    let data = null;
    if (query.op === 'select') {
      data = db[name].filter(matches).sort((a, b) => b.sort_order - a.sort_order).map((row) => ({ ...row }));
      if (query.one) data = data[0] ?? null;
    } else if (query.op === 'delete') {
      const gone = new Set(db.goals.filter(matches).map(({ id }) => id));
      // As the database does: steps and targets go with their goal.
      for (const row of db.goals) if (gone.has(row.parent_id)) gone.add(row.id);
      db.goals = db.goals.filter((row) => !gone.has(row.id));
      db.goal_targets = db.goal_targets.filter((row) => !gone.has(row.goal_id));
      db.goal_entries = db.goal_entries.filter((row) => !gone.has(row.goal_id));
    } else if (query.op === 'update') {
      for (const row of db[name].filter(matches)) Object.assign(row, query.rows);
    } else if (query.op === 'upsert') {
      for (const row of [query.rows].flat()) {
        db[name] = db[name].filter((old) => old.goal_id !== row.goal_id || old.effective_from !== row.effective_from);
        db[name].push(row);
      }
    } else {
      data = [query.rows].flat();
      for (const row of data) {
        assert.ok(!db.goals.some(({ id }) => id === row.id), 'the same id twice');
        assert.ok(row.parent_id === null || [...db.goals, ...data].some(({ id }) => id === row.parent_id), 'no such parent');
      }
      db[name].push(...data);
    }
    // 'after': saved, but the reply is lost.
    return mode === 'after' ? FAILED : { data, error: null };
  };
  const chain = {
    insert: (rows) => Object.assign(query, { op: 'insert', rows }) && chain,
    upsert: (rows) => Object.assign(query, { op: 'upsert', rows }) && chain,
    delete: () => Object.assign(query, { op: 'delete' }) && chain,
    update: (rows) => Object.assign(query, { op: 'update', rows }) && chain,
    maybeSingle: () => Object.assign(query, { one: true }) && chain,
    in: (column, values) => { query.filters.push((row) => values.includes(row[column])); return chain; },
    lt: (column, value) => { query.filters.push((row) => row[column] < value); return chain; },
    gt: (column, value) => { query.filters.push((row) => row[column] > value); return chain; },
    lte: (column, value) => { query.filters.push((row) => row[column] <= value); return chain; },
    is: (column, value) => { query.filters.push((row) => (row[column] ?? null) === value); return chain; },
    eq: (column, value) => { query.filters.push((row) => row[column] === value); return chain; },
    then: (resolve, reject) => Promise.resolve().then(run).then(resolve, reject),
  };
  for (const name of ['select', 'order', 'limit']) chain[name] = () => chain;
  return chain;
}

const supabase = {
  auth: { getUser: async () => ({ data: { user: { id: 'rich' } }, error: null }) },
  from: table,
  functions: { invoke: (...args) => db.invoke(...args) },
};
let ids = 0;
globalThis.__DEV__ = true;
/** The state of the hook that ran last, held as it changes. */
let slot;
const element = (type, props) => ({ type, props });
const STUBS = {
  'react/jsx-runtime': { jsx: element, jsxs: element, Fragment: 'Fragment' },
  'react-native': {
    ActivityIndicator: 'Spinner', Pressable: 'Pressable', ScrollView: 'ScrollView', Text: 'Text', TextInput: 'TextInput', View: 'View',
    Animated: { View: 'View', Value: class {} },
    Keyboard: {},
    StyleSheet: { create: (styles) => styles },
  },
  'react-native-safe-area-context': { useSafeAreaInsets: () => ({ bottom: 0 }) },
  '@expo/vector-icons': { Ionicons: 'Icon' },
  './goal/TargetDateField': { TargetDateField: 'TargetDateField' },
  react: {
    Fragment: 'Fragment',
    useState: (first) => {
      const own = { value: typeof first === 'function' ? first() : first };
      slot = own;
      return [own.value, (next) => { own.value = next; }];
    },
    useRef: (current) => ({ current }),
    useCallback: (callback) => callback,
    useEffect: () => {},
    useLayoutEffect: () => {},
    createContext: () => ({}),
  },
  './supabase': { supabase },
  'expo-crypto': { randomUUID: () => `id-${(ids += 1)}` },
  './badgeCelebration': {},
  './reminders': { rebuildReminders: async () => {}, cancelTodayIfDone: async () => {} },
};
const load = Module._load;
Module._load = (request, ...rest) => STUBS[request] ?? load(request, ...rest);

const { MAYA_MESSAGES_PER_CHAT } = require(join(out, 'lib/mayaGoalChat.js'));
const { AvaGoalChatView } = require(join(out, 'components/AvaGoalChatView.js'));
const { AVA_CLOSING_FALLBACK } = require(join(out, 'constants/maya/goalChat.js'));
const { EMPTY_MAYA_GOAL_FIELDS } = require(join(out, 'lib/mayaGoalApi.js'));
const { closingChoices } = require(join(out, 'lib/mayaGoalClosing.js'));
const { dateStep, fieldsFromReview, goalAmountText, removeStep, renameStep, reviewFromFields, stepRepeatText, withoutRemovedFirstStep } = require(join(out, 'lib/mayaGoalReview.js'));
const { useAvaGoalChat } = require(join(out, 'lib/useAvaGoalChat.js'));
const { useAvaGoalClosing } = require(join(out, 'lib/useAvaGoalClosing.js'));

const TODAY = '2026-12-23';
const part = (name, steps = [], amount = null, unit = null, period = null, targetDate = null) => ({ name, steps, amount, unit, period, targetDate });
const FIELDS = {
  ...EMPTY_MAYA_GOAL_FIELDS,
  name: 'Run a 5K',
  why: 'Prove I can',
  type: 'one_time',
  targetDate: '2099-06-01',
  firstStep: 'Work out daily',
  notes: 'PRIVATE NOTE',
  milestones: [part('Workout', [], 1, 'times', 'day'), part('Get ready', ['Buy shoes', 'Pick a plan']), part('Sign up')],
};
const said = (over = {}) => ({ data: { message: 'Take a look.', fields: FIELDS, readyToConfirm: true, showSuccessTeamChoice: false, crisis: false, ...over }, error: null });
const CLOSING = said({ message: 'Nice work.', showSuccessTeamChoice: true });
const DOWN = { data: { unavailable: true, reason: 'error' }, error: null };
const OFFLINE = { data: null, error: Object.assign(new Error('no connection'), { name: 'FunctionsFetchError' }) };
const settle = async () => { for (let i = 0; i < 10; i += 1) await new Promise((resolve) => setImmediate(resolve)); };

/** The chat with these replies waiting, wired to the closing turn as the Create sheet does. */
function openChat(replies) {
  const sent = [];
  const saves = [];
  const forms = [];
  db.invoke = async (_name, { body }) => {
    sent.push(body);
    assert.ok(replies.length, 'more requests than expected');
    return replies.shift();
  };
  const closing = useAvaGoalClosing({ firstGoal: true, coachBookable: true });
  const closingSlot = slot;
  const ava = useAvaGoalChat({
    firstGoal: true,
    coachBookable: true,
    onUnavailable: () => forms.push('form'),
    onSaved: (goal) => saves.push(goal),
    onFinished: (goal, chat) => void closing.start(goal, chat),
  });
  const own = slot;
  ava.open({});
  const say = async (text) => { ava.setInput(text); ava.send(); await settle(); };
  const save = async () => { await ava.save(); await settle(); };
  const done = async () => { ava.finish(); await settle(); };
  const thread = () => {
    const result = closingSlot.value.closing;
    return draw(AvaGoalChatView({ ava: { ...ava, ...own.value }, closing: result, choices: closingChoices(result?.showChoice ?? false, 'first') }));
  };
  return { ava, say, save, done, sent, saves, forms, thread, state: () => own.value };
}

/** Everything shown, top to bottom. Buttons are "[label]", or "(label)" when off. */
function draw(node) {
  if (node == null || typeof node === 'boolean') return [];
  if (Array.isArray(node)) return node.flatMap(draw);
  if (typeof node !== 'object') return [String(node)];
  const { type, props } = node;
  if (typeof type === 'function') return draw(type(props));
  if (type === 'Text') return [draw(props.children).join('')];
  if (type === 'Icon') return props.name === 'pencil' ? ['<pencil>'] : [];
  if (type === 'TextInput') return ['<input>'];
  if (type === 'Pressable') {
    const label = draw(typeof props.children === 'function' ? props.children({}) : props.children).join(' ') || props.accessibilityLabel;
    return [props.disabled ? `(${label})` : `[${label}]`];
  }
  return draw(props.children);
}
const titles = () => db.goals.map((row) => row.title);
const at = (list, text) => { const i = list.findIndex((item) => item.includes(text)); assert.ok(i >= 0, `not shown: ${text}`); return i; };
const hidden = (list, text) => assert.ok(!list.some((item) => item.includes(text)), `shown: ${text}`);

const CHECKS = {
  "the summary is in the thread, under her message, in the app's own words": async () => {
    const { say, thread } = openChat([said()]);
    await say('Run');
    const shown = thread();
    const order = ['Take a look.', 'Run a 5K', 'Prove I can', 'Workout, once a day', 'Get ready', 'Buy shoes', 'Sign up', '[Save goal]', '<input>'].map((text) => at(shown, text));
    assert.deepEqual(order, [...order].sort((a, b) => a - b));
    for (const word of ['ilestone', 'irst step', 'ind of goal', 'Work out daily', 'PRIVATE']) hidden(shown.slice(at(shown, 'Take a look.')), word);
  },
  'no why and no target date: neither line is there': async () => {
    const { say, thread } = openChat([said({ fields: { ...FIELDS, why: null, targetDate: null } })]);
    await say('Run');
    assert.ok(!thread().includes('Why'));
    assert.ok(!thread().includes('Target date'));
  },
  'nothing to save yet: no summary': async () => {
    const { say, thread } = openChat([said({ readyToConfirm: false })]);
    await say('Run');
    hidden(thread(), 'Save goal');
  },
  'a changed goal replaces the summary; an answer leaves it in place': async () => {
    const { say, thread, state } = openChat([said(), said({ message: 'Not hard.' }), said({ message: 'Changed.', fields: { ...FIELDS, name: 'Run far' } })]);
    await say('Run');
    await say('Is it hard?');
    let shown = thread();
    assert.ok(at(shown, 'Sign up') < at(shown, 'Not hard.'));
    assert.ok(at(shown, 'Not hard.') < at(shown, 'Save goal'));
    await say('Change it');
    shown = thread();
    assert.equal(shown.filter((item) => item.includes('Save goal')).length, 1);
    assert.ok(at(shown, 'Changed.') < at(shown, 'Run far'));
    hidden(shown, 'Run a 5K');
    assert.equal(state().review.title, 'Run far');
  },
  'a change to a step, sub-step, amount or date always gives a new card, ready or not': async () => {
    const [workout, ready, signUp] = FIELDS.milestones;
    const changes = [
      { milestones: [...FIELDS.milestones, part('Race day', ['Pack a bag'])] },
      { milestones: [workout, { ...ready, steps: [...ready.steps, 'Join a group'] }, signUp] },
      { milestones: [{ ...workout, amount: 2 }, ready, signUp] },
      { milestones: [workout, { ...ready, targetDate: '2099-03-01' }, signUp] },
      { targetDate: '2099-07-01' },
      { targetDate: null },
      { type: 'adds_up', amount: 20000, unit: '$', firstStep: null },
    ];
    for (const change of changes) {
      for (const readyToConfirm of [true, false]) {
        const { say, thread, state, sent } = openChat([said(), said({ message: 'Changed.', readyToConfirm, fields: { ...FIELDS, ...change } }), said({ message: 'Hi.' })]);
        await say('Run');
        await say('Change it');
        const label = JSON.stringify(change);
        assert.equal(state().reviewAt, 5, label);
        assert.ok(at(thread(), 'Changed.') < at(thread(), 'Workout'), label);
        at(thread(), '[Save goal]');
        await say('More');
        assert.equal(sent[2].readyToConfirm, true);
      }
    }
  },
  'a step date shows on its step, can be changed and removed, and is saved': async () => {
    const dated = { ...FIELDS, milestones: [part('Workout', [], 1, 'times', 'day', '2099-02-01'), part('Get ready', ['Buy shoes'], null, null, null, '2099-03-01'), part('Sign up', [], null, null, null, '2099-04-01'), part('Old', [], null, null, null, '2020-01-01')] };
    const { ava, say, save, done, state, thread } = openChat([said({ fields: dated }), CLOSING]);
    await say('Run');
    assert.deepEqual(state().review.steps.map(({ targetDate }) => targetDate), [null, '2099-03-01', '2099-04-01', null]);
    ava.edit((review) => dateStep(dateStep(review, '1', '2099-03-15'), '2', null));
    await save();
    await done();
    at(thread(), 'Target date: Mar 15, 99');
    assert.deepEqual(db.goals.map((row) => [row.title, row.target_end_date]), [['Run a 5K', '2099-06-01'], ['Workout', null], ['Get ready', '2099-03-15'], ['Buy shoes', null], ['Sign up', null], ['Old', null]]);
  },
  'edits go out with his next message, and survive an answer': async () => {
    const { ava, say, sent, state } = openChat([said(), said({ readyToConfirm: true })]);
    await say('Run');
    ava.edit((review) => ({ ...review, title: ' Run a 10K ', targetDate: null }));
    ava.edit((review) => removeStep(renameStep(review, '1.0', 'Borrow shoes'), '2'));
    const pending = say('What next?');
    const { fields } = sent[1];
    assert.deepEqual([fields.name, fields.targetDate, fields.milestones.map(({ name }) => name), fields.milestones[1].steps], ['Run a 10K', null, ['Workout', 'Get ready'], ['Borrow shoes', 'Pick a plan']]);
    // Locked while she answers.
    ava.edit((review) => ({ ...review, title: 'Other' }));
    assert.equal(state().review.title, ' Run a 10K ');
    await pending;
  },
  'edited wording is what saves; a removed step and her notes are not saved': async () => {
    const { ava, say, save } = openChat([said(), CLOSING]);
    await say('Run');
    ava.edit((review) => ({ ...review, title: 'Run a 10K' }));
    ava.edit((review) => removeStep(removeStep(renameStep(review, '1.0', 'Borrow shoes'), '1.1'), '2'));
    await save();
    assert.deepEqual(titles(), ['Run a 10K', 'Workout', 'Get ready', 'Borrow shoes']);
    assert.ok(!JSON.stringify(db.goals).includes('PRIVATE NOTE'));
  },
  'one Save and one goalSaved request per goal, on a double tap too': async () => {
    const { ava, say, save, done, sent, saves } = openChat([said(), CLOSING]);
    await say('Run');
    await Promise.all([ava.save(), ava.save()]);
    await save();
    assert.deepEqual(sent.map(({ goalSaved }) => goalSaved), [false]);
    ava.finish();
    await done();
    assert.equal(titles().filter((title) => title === 'Run a 5K').length, 1);
    assert.equal(saves.length, 1);
    assert.deepEqual(sent.map(({ goalSaved }) => goalSaved), [false, true]);
    assert.equal(sent[1].fields.name, 'Run a 5K');
  },
  'after a save the chat goes on; Done brings her closing and the buttons, and locks it': async () => {
    const { ava, say, save, done, thread, state, sent } = openChat([said(), said({ message: 'Sure.' }), CLOSING]);
    await say('Run');
    hidden(thread(), 'Done');
    await save();
    let shown = thread();
    assert.deepEqual(shown.slice(-3, -1), ['Saved ✓', '<input>']);
    for (const gone of ['Save goal', 'Save changes', 'Cancel', 'Skip', 'Nice work.']) hidden(shown, gone);
    at(shown, '[Done]');
    at(shown, '<pencil>');
    await say('Hello?');
    at(thread(), 'Sure.');
    at(thread(), 'Saved ✓');
    await done();
    ava.edit((review) => ({ ...review, title: 'Other' }));
    await say('Hello?');
    assert.equal(state().review.title, 'Run a 5K');
    assert.equal(sent.length, 3);
    shown = thread();
    for (const gone of ['Save goal', '<pencil>', '<input>', 'Remove', 'Cancel']) hidden(shown, gone);
    const order = ['[Done]', 'Take a look.', 'Saved ✓', 'Run a 5K', 'Nice work.', '[Invite a partner Invite someone to cheer you on. You choose what they see.]', '[Book a coach call A 20-minute call with an Achievement Coach.]', '[Skip for now You can do this later from the goal.]'].map((text) => at(shown, text));
    assert.deepEqual(order, [...order].sort((a, b) => a - b));
  },
  'he can leave with Done while her closing message is on its way': async () => {
    const { ava, say, save, thread } = openChat([said(), CLOSING]);
    await say('Run');
    await save();
    let answer;
    db.invoke = () => new Promise((resolve) => { answer = resolve; });
    ava.finish();
    at(thread(), '[Done]');
    answer(CLOSING);
    await settle();
    at(thread(), 'Nice work.');
  },
  'Save changes updates the same rows, and only what changed': async () => {
    const [workout, ready, signUp] = FIELDS.milestones;
    const { ava, say, save, saves, thread } = openChat([said(), said({ message: 'Changed.', fields: { ...FIELDS, milestones: [workout, part('Warm up'), { ...ready, steps: ['Buy running shoes', 'Pick a plan', 'Join a group'], targetDate: '2099-03-01' }, signUp] } })]);
    await say('Run');
    await save();
    const ids = Object.fromEntries(db.goals.map((row) => [row.title, row.id]));
    // Progress and a change made elsewhere since the save.
    Object.assign(db.goals.find((row) => row.title === 'Buy shoes'), { status: 'done', progress_pct: 100, actual_end_date: TODAY });
    db.goals.find((row) => row.title === 'Sign up').description = 'Mine';
    db.goals.find((row) => row.title === 'Run a 5K').why = 'Changed elsewhere';
    db.goal_entries.push({ id: 'e', goal_id: ids.Workout, user_id: 'rich', entry_date: TODAY });
    await say('Change it');
    at(thread(), '[Save changes]');
    ava.edit((review) => ({ ...review, title: 'Run a 10K' }));
    db.calls = [];
    await save();
    at(thread(), 'Saved ✓');
    assert.ok(!db.calls.includes('goals.delete'));
    const row = (title) => db.goals.find((item) => item.title === title);
    assert.deepEqual([row('Run a 10K').id, row('Workout').id, row('Get ready').id, row('Buy running shoes').id, row('Pick a plan').id, row('Sign up').id], [ids['Run a 5K'], ids.Workout, ids['Get ready'], ids['Buy shoes'], ids['Pick a plan'], ids['Sign up']]);
    assert.equal(db.goals.length, 8);
    assert.deepEqual([row('Run a 10K').why, row('Sign up').description, row('Get ready').target_end_date], ['Changed elsewhere', 'Mine', '2099-03-01']);
    assert.deepEqual([row('Buy running shoes').status, row('Buy running shoes').progress_pct, row('Buy running shoes').actual_end_date], ['done', 100, TODAY]);
    assert.deepEqual(db.goals.filter((item) => item.parent_id === ids['Run a 5K']).sort((a, b) => a.sort_order - b.sort_order).map(({ title }) => title), ['Workout', 'Warm up', 'Get ready', 'Sign up']);
    assert.equal(db.goal_entries[0].goal_id, ids.Workout);
    assert.deepEqual(saves.map(({ id }) => id), [ids['Run a 5K'], ids['Run a 5K']]);
  },
  'editing back to what was saved leaves nothing to save; a step put back keeps its row': async () => {
    const without = { ...FIELDS, milestones: FIELDS.milestones.slice(0, 2) };
    const { ava, say, save, state } = openChat([said(), said({ fields: without }), said()]);
    await say('Run');
    await save();
    ava.edit((review) => ({ ...review, title: 'Other' }));
    assert.equal(state().saving, 'no');
    ava.edit((review) => ({ ...review, title: 'Run a 5K' }));
    assert.equal(state().saving, 'saved');
    await say('Drop the sign up');
    assert.equal(state().saving, 'no');
    await say('Put it back');
    assert.equal(state().saving, 'saved');
  },
  'a removed step goes; one he added himself, and what is above it, stays': async () => {
    const { ava, say, save } = openChat([said()]);
    await say('Run');
    await save();
    const ready = db.goals.find((row) => row.title === 'Get ready');
    db.goals.push({ id: 'mine', user_id: 'rich', parent_id: ready.id, title: 'My own step', status: 'pending', sort_order: 9 });
    ava.edit((review) => removeStep(removeStep(review, '1'), '2'));
    await save();
    assert.deepEqual(titles(), ['Run a 5K', 'Workout', 'Get ready', 'My own step']);
  },
  'removing one step and rewording the next keeps the right rows': async () => {
    const { ava, say, save } = openChat([said()]);
    await say('Run');
    await save();
    const id = db.goals.find((row) => row.title === 'Pick a plan').id;
    ava.edit((review) => removeStep(review, '1.0'));
    ava.edit((review) => renameStep(review, '1.1', 'Find a coach'));
    await save();
    assert.equal(db.goals.find((row) => row.title === 'Find a coach').id, id);
    assert.ok(!titles().includes('Buy shoes'));
  },
  'a repeating step that gets steps keeps what was logged, and so when they go again': async () => {
    const [workout, ...rest] = FIELDS.milestones;
    const split = { ...FIELDS, milestones: [{ ...workout, steps: ['Find a gym'] }, ...rest] };
    const { say, save, state } = openChat([said(), said({ fields: split }), said()]);
    await say('Run');
    await save();
    const id = db.goals.find((row) => row.title === 'Workout').id;
    db.goal_entries.push({ id: 'e', goal_id: id, user_id: 'rich', entry_date: TODAY });
    const check = (count) => {
      const [parent, daily] = db.goals.filter((row) => row.title === 'Workout');
      assert.deepEqual([parent.id, parent.repeat_period, daily.parent_id, daily.repeat_period], [id, null, id, 'week']);
      assert.equal(db.goal_entries[0].goal_id, daily.id);
      assert.ok(db.goal_targets.every((row) => row.goal_id === daily.id));
      assert.equal(db.goals.filter((row) => row.parent_id === id).length, count);
    };
    await say('Add a step');
    await save();
    check(2);
    await say('Take it out');
    await save();
    assert.equal(state().saving, 'saved');
    check(1);
  },
  'a failed Save changes can be tried again, wherever it stopped, without duplicates': async () => {
    const changed = { ...FIELDS, name: 'Run far', firstStep: null, milestones: [part('Swim', [], 2, 'times', 'week'), part('Get ready', ['Buy shoes', 'Join a group', 'Warm up'], null, null, null, '2099-03-01')] };
    for (const call of ['goals.select', 'goals.insert', 'goal_targets.upsert', 'goals.update', 'goals.delete']) {
      for (const mode of ['before', 'after']) {
        resetDb();
        const { say, save, state, thread } = openChat([said(), said({ fields: changed }), said({ message: 'Ok.', fields: changed })]);
        await say('Run');
        await save();
        const root = db.goals[0].id;
        await say('Change it');
        db.fail[call] = mode;
        await save();
        assert.equal(state().saving, 'failed', call);
        at(thread(), "Your changes didn't save.");
        at(thread(), '[Try again]');
        db.fail = {};
        await say('Hm');
        assert.equal(state().saving, 'failed', call);
        await save();
        assert.equal(state().saving, 'saved', call);
        assert.equal(db.goals[0].id, root);
        assert.deepEqual(titles().sort(), ['Buy shoes', 'Get ready', 'Join a group', 'Run far', 'Swim', 'Warm up'], `${call} ${mode}`);
        const swim = db.goals.find((row) => row.title === 'Swim');
        assert.ok(db.goal_targets.some((row) => row.goal_id === swim.id && row.target_amount === 2), `${call} ${mode}`);
      }
    }
  },
  'Discard after changes that only partly saved puts the saved goal back': async () => {
    const { ava, say, save, done } = openChat([said(), CLOSING]);
    await say('Run');
    await save();
    const saved = titles();
    ava.edit((review) => removeStep({ ...review, title: 'Other' }, '2'));
    db.fail['goals.delete'] = 'after';
    await save();
    assert.deepEqual([titles()[0], db.goals.length], ['Other', 5]);
    db.fail = {};
    await done();
    assert.deepEqual(titles().sort(), saved.sort());
  },
  'Done with unsaved changes: Discard keeps the goal as it was saved': async () => {
    const { ava, say, save, done, sent, state } = openChat([said(), CLOSING]);
    await say('Run');
    await save();
    ava.edit((review) => removeStep({ ...review, title: 'Other' }, '2'));
    assert.equal(state().saving, 'no');
    await done();
    assert.deepEqual([state().review.title, state().saving, titles()[0], db.goals.length], ['Run a 5K', 'saved', 'Run a 5K', 6]);
    assert.deepEqual([sent[1].goalSaved, sent[1].fields.name, sent[1].fields.milestones.length], [true, 'Run a 5K', 3]);
  },
  'Done while she answers: the message is dropped, and her late reply changes nothing': async () => {
    const { ava, say, save, sent, state } = openChat([said()]);
    await say('Run');
    await save();
    const answers = [];
    db.invoke = (_name, { body }) => { sent.push(body); return new Promise((resolve) => answers.push(resolve)); };
    void say('Change it');
    await settle();
    ava.stopWaiting();
    assert.equal(state().input, 'Change it');
    ava.finish();
    answers[0](said({ fields: { ...FIELDS, name: 'Late' } }));
    answers[1](CLOSING);
    await settle();
    assert.equal(state().review.title, 'Run a 5K');
    assert.equal(sent.at(-1).goalSaved, true);
  },
  'a crisis after a save: the goal is still known, and nothing else is kept': async () => {
    const { say, save, state } = openChat([said(), said({ message: 'SECRET', crisis: true })]);
    await say('Run');
    await save();
    await say('...');
    assert.deepEqual([state().phase, state().chat, state().savedGoal.title], ['crisis', null, 'Run a 5K']);
  },
  'her messages never show YYYY-MM-DD': async () => {
    const { say, thread } = openChat([said({ message: 'By 2027-06-30, then?' })]);
    await say('Run');
    at(thread(), 'By Jun 30, 27, then?');
  },
  'no buttons when showSuccessTeamChoice is false; the backup when the request fails twice': async () => {
    let chat = openChat([said(), said({ message: 'Bye.' })]);
    await chat.say('Run');
    await chat.save();
    await chat.done();
    at(chat.thread(), 'Bye.');
    hidden(chat.thread(), 'Invite');
    resetDb();
    chat = openChat([said(), OFFLINE, OFFLINE]);
    await chat.say('Run');
    await chat.save();
    await chat.done();
    at(chat.thread(), AVA_CLOSING_FALLBACK);
    at(chat.thread(), 'Skip for now');
  },
  'a failed save keeps the chat, the summary and his edits, and can be tried again': async () => {
    for (const call of ['goals.insert', 'goal_targets.upsert']) {
      resetDb();
      const { ava, say, save, saves, thread } = openChat([said(), CLOSING]);
      await say('Run');
      ava.edit((review) => ({ ...review, title: 'Run a 10K' }));
      db.fail[call] = 'before';
      await save();
      assert.deepEqual([db.goals.length, saves.length], [0, 0]);
      for (const text of ['Take a look.', 'Run a 10K', "didn't save", '[Try again]', '<input>']) at(thread(), text);
      db.fail = {};
      await save();
      assert.equal(titles().filter((title) => title === 'Run a 10K').length, 1);
      assert.equal(saves.length, 1);
    }
  },
  'Ava unavailable: the summary stays and saves; without one the form opens': async () => {
    let chat = openChat([said(), DOWN, CLOSING]);
    await chat.say('Run');
    await chat.say('One more thing');
    assert.deepEqual(chat.forms, []);
    assert.equal(chat.state().input, 'One more thing');
    at(chat.thread(), 'You can still save your goal.');
    at(chat.thread(), '[Save goal]');
    await chat.save();
    assert.equal(chat.saves.length, 1);
    at(chat.thread(), 'Your goal is saved.');
    chat = openChat([DOWN]);
    await chat.say('Run');
    assert.deepEqual(chat.forms, ['form']);
  },
  'the message limit: the summary still saves': async () => {
    const { say, save, saves, thread } = openChat([said(), { data: { unavailable: true, reason: 'limit' }, error: null }, CLOSING]);
    await say('Run');
    await say('More');
    at(thread(), 'You can still save your goal.');
    hidden(thread(), 'Continue in the form');
    await save();
    assert.equal(saves.length, 1);
  },
  'the app and the function have the same limit': () => {
    const core = readFileSync(new URL('../supabase/functions/maya-goal/core.ts', import.meta.url), 'utf8');
    assert.equal(Number(core.match(/MAX_USER_MESSAGES = (\d+)/)[1]), MAYA_MESSAGES_PER_CHAT);
  },
  'the last messages are counted down; at the limit Save goal is pinned, and saves': async () => {
    const { ava, say, save, done, sent, saves, thread } = openChat([...Array.from({ length: 30 }, () => said()), CLOSING]);
    for (let i = 1; i <= 26; i += 1) await say(`Message ${i}`);
    hidden(thread(), 'left in this chat');
    await say('Message 27');
    at(thread(), "3 messages left in this chat. Save your goal when you're ready.");
    await say('Message 28');
    await say('Message 29');
    at(thread(), '1 message left in this chat.');
    at(thread(), '<input>');
    await say('Message 30');
    let shown = thread();
    for (const gone of ['<input>', 'left in this chat', '[Send]']) hidden(shown, gone);
    assert.equal(shown.filter((item) => item.includes('Save goal')).length, 1);
    // Under the thread, not in it.
    assert.equal(at(shown, '[Save goal]'), shown.length - 1);
    await say('Message 31');
    assert.equal(sent.length, 30);
    db.fail['goals.insert'] = 'before';
    await save();
    at(thread(), "didn't save");
    assert.equal(at(thread(), '[Try again]'), thread().length - 1);
    db.fail = {};
    await save();
    assert.equal(saves.length, 1);
    at(thread(), "Tap Done when you're ready.");
    ava.edit((review) => ({ ...review, title: 'Run a 10K' }));
    at(thread(), '[Save changes]');
    await save();
    assert.deepEqual([saves.length, titles()[0], db.goals.length], [2, 'Run a 10K', 6]);
    at(thread(), '[Done]');
    await done();
    assert.equal(sent.at(-1).goalSaved, true);
    shown = thread();
    hidden(shown, 'Save goal');
    for (const text of ['Nice work.', '[Invite a partner', '[Book a coach call', '[Skip for now']) at(shown, text);
  },
  'the limit with no summary: the form, with what was captured': async () => {
    const { ava, say, thread } = openChat(Array.from({ length: 30 }, () => said({ readyToConfirm: false })));
    for (let i = 1; i <= 27; i += 1) await say(`Message ${i}`);
    at(thread(), '3 messages left in this chat.');
    hidden(thread(), 'Save your goal');
    for (let i = 28; i <= 30; i += 1) await say(`Message ${i}`);
    at(thread(), '[Continue in the form]');
    for (const gone of ['<input>', 'Save goal']) hidden(thread(), gone);
    assert.equal(ava.pause().chat.fields.name, 'Run a 5K');
  },
  'a sub-step she removes leaves the summary, and is not saved': async () => {
    const steps = (list, firstStep = null) => ({ ...FIELDS, firstStep, milestones: [part('Get ready', list), part('Sign up')] });
    for (const [before, after] of [
      [steps(['Buy shoes', 'Buy shoes', 'Pick a plan']), steps(['Buy shoes', 'Pick a plan'])],
      [steps(['Buy shoes', 'Get running shoes']), steps(['Buy shoes'])],
      // The removed one was also her first step, and her reply still carries it there.
      [steps(['Buy shoes', 'Get running shoes'], 'Get running shoes'), steps(['Buy shoes'], 'Get running shoes')],
    ]) {
      resetDb();
      const { say, save, thread, state } = openChat([said({ fields: before }), said({ message: 'Removed.', fields: after }), CLOSING]);
      await say('Run');
      await say('Remove the duplicate');
      const shown = thread().filter((item) => /shoes/.test(item));
      assert.equal(shown.filter((item) => item.startsWith('[Buy shoes')).length, 1);
      assert.ok(!shown.some((item) => item.includes('Get running shoes')), shown.join());
      assert.ok(at(thread(), 'Removed.') < at(thread(), 'Buy shoes'));
      assert.equal(state().chat.fields.milestones[0].steps.filter((step) => /shoes/.test(step)).length, 1);
      await save();
      assert.equal(titles().filter((title) => /shoes/.test(title)).length, 1);
    }
  },
  'a first step she keeps on purpose stays': () => {
    const listed = { ...FIELDS, firstStep: 'Buy shoes' };
    const own = { ...FIELDS, firstStep: 'Call a friend' };
    assert.equal(withoutRemovedFirstStep(listed, { ...listed, milestones: [] }).firstStep, 'Buy shoes');
    assert.equal(withoutRemovedFirstStep(listed, own).firstStep, 'Call a friend');
    assert.equal(withoutRemovedFirstStep(own, own).firstStep, 'Call a friend');
    assert.equal(withoutRemovedFirstStep(listed, listed).firstStep, 'Buy shoes');
  },
  'her first step is shown and saved once when it is one of the steps': async () => {
    const shown = (firstStep) => reviewFromFields({ ...FIELDS, firstStep }, TODAY).steps.map(({ text }) => text);
    for (const same of ['Work out daily', 'Workout, once a day', 'work out every day.', 'Buy shoes']) {
      assert.deepEqual(shown(same), ['Workout', 'Get ready', 'Sign up'], same);
    }
    assert.deepEqual(shown('Call a friend'), ['Call a friend', 'Workout', 'Get ready', 'Sign up']);
    const { say, save } = openChat([said(), CLOSING]);
    await say('Run');
    await save();
    assert.deepEqual(titles(), ['Run a 5K', 'Workout', 'Get ready', 'Buy shoes', 'Pick a plan', 'Sign up']);
  },
  'an untouched summary gives back the same goal; removing the first step clears it': () => {
    const same = { ...FIELDS, firstStep: 'Workout' };
    assert.deepEqual(fieldsFromReview(reviewFromFields(same, TODAY), same), same);
    const own = { ...FIELDS, firstStep: 'Call a friend' };
    const review = reviewFromFields(own, TODAY);
    assert.deepEqual(fieldsFromReview(review, own), own);
    assert.equal(fieldsFromReview(renameStep(review, 'first', 'Call Sam'), own).firstStep, 'Call Sam');
    assert.equal(fieldsFromReview(removeStep(review, 'first'), own).firstStep, null);
  },
  'amounts and repeats in plain words': () => {
    assert.equal(stepRepeatText({ amount: 3, unit: 'times', period: 'week' }), '3 times a week');
    assert.equal(stepRepeatText({ amount: 10, unit: 'pages', period: 'day' }), '10 pages a day');
    assert.equal(stepRepeatText({ amount: null, unit: null, period: null }), null);
    assert.equal(goalAmountText({ type: 'repeats', amount: 100, unit: '$', period: 'month' }), '$100 a month');
    assert.equal(goalAmountText({ type: 'repeats', amount: 40, unit: 'times', period: 'day' }), '12 times a day');
    assert.equal(goalAmountText({ type: 'adds_up', amount: 500, unit: 'miles', period: null }), '500 miles in total');
    assert.equal(goalAmountText({ type: 'adds_up', amount: 1000, unit: 'miles', period: null }), '1,000 miles in total');
    for (const [amount, unit, shown] of [[20000, '$', '$20,000'], [20000, 'dollars', '$20,000'], [20000, '$ a year', '$20,000 a year'], [20000, 'dollars per year', '$20,000 per year'], [12.5, '$', '$12.50'], [900, '€', '€900']]) {
      assert.equal(goalAmountText({ type: 'adds_up', amount, unit, period: null }), shown);
    }
    assert.equal(goalAmountText(FIELDS), null);
  },
};

let failed = 0;
for (const [name, check] of Object.entries(CHECKS)) {
  resetDb();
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
