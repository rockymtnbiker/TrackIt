// Checks Ava's review card and Save (slice 15a2-3): src/lib/mayaGoalReview.ts, useAvaGoalReview.ts and
// its place in useAvaGoalChat.ts. Offline: the database, the function's replies and React are fakes.
// The card itself is checked on the phone. Run from the project folder: node scripts/check-ava-goal-review.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import Module, { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
// Resolved, not a fixed path: in a git worktree node_modules is further up.
const tsc = join(require.resolve('typescript/package.json'), '../bin/tsc');
const out = mkdtempSync(join(tmpdir(), 'ava-goal-review-'));
const FILES = ['clock', 'goalShape', 'goalStatus', 'goalTables', 'goalTree', 'goalTreeApi', 'localDate', 'mayaGoalApi', 'mayaGoalChat', 'mayaGoalPlan', 'mayaGoalReview', 'newGoal', 'settingsApi', 'statusDates', 'useAvaGoalChat', 'useAvaGoalReview', 'week'];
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

/** The fake database: what is saved, every call, and which calls fail. */
let db;
const resetDb = (goals = []) => {
  db = { goals, goal_targets: [], calls: [], fail: {}, invoke: null };
};
resetDb();
const FAILED = { data: null, error: new Error('offline') };

function table(name) {
  const query = { op: 'select', filters: {} };
  const run = () => {
    db.calls.push(`${name}.${query.op}`);
    const mode = db.fail[`${name}.${query.op}`];
    if (mode === 'before') return FAILED;
    let data = null;
    if (query.op === 'select') {
      data = db[name].filter((row) => row.parent_id === null).sort((a, b) => b.sort_order - a.sort_order);
    } else if (query.op === 'delete') {
      const gone = new Set([query.filters.id]);
      // As the database does: steps and targets go with their goal.
      for (const row of db.goals) if (gone.has(row.parent_id)) gone.add(row.id);
      db.goals = db.goals.filter((row) => !gone.has(row.id));
      db.goal_targets = db.goal_targets.filter((row) => !gone.has(row.goal_id));
    } else {
      data = [query.rows].flat();
      db[name].push(...data);
    }
    // 'after': saved, but the reply is lost.
    return mode === 'after' ? FAILED : { data, error: null };
  };
  const chain = {
    insert: (rows) => Object.assign(query, { op: 'insert', rows }) && chain,
    upsert: (rows) => Object.assign(query, { op: 'upsert', rows }) && chain,
    delete: () => Object.assign(query, { op: 'delete' }) && chain,
    eq: (column, value) => { query.filters[column] = value; return chain; },
    then: (resolve, reject) => Promise.resolve().then(run).then(resolve, reject),
  };
  for (const name of ['select', 'is', 'order', 'limit']) chain[name] = () => chain;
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
const STUBS = {
  react: {
    useState: (first) => {
      const own = { value: typeof first === 'function' ? first() : first };
      slot = own;
      return [own.value, (next) => { own.value = next; }];
    },
    useRef: (current) => ({ current }),
    useCallback: (callback) => callback,
    useEffect: () => {},
  },
  './supabase': { supabase },
  'expo-crypto': { randomUUID: () => `id-${(ids += 1)}` },
  './badgeCelebration': {},
  './reminders': { rebuildReminders: async () => {}, cancelTodayIfDone: async () => {} },
};
const load = Module._load;
Module._load = (request, ...rest) => STUBS[request] ?? load(request, ...rest);

const { EMPTY_MAYA_GOAL_FIELDS } = require(join(out, 'lib/mayaGoalApi.js'));
const { fieldsFromReview, removeItem, renameFirstStep, renameItem, repeatText, reviewBlocked, reviewFromFields } = require(join(out, 'lib/mayaGoalReview.js'));
const { useAvaGoalChat } = require(join(out, 'lib/useAvaGoalChat.js'));
const { useAvaGoalReview } = require(join(out, 'lib/useAvaGoalReview.js'));

const TODAY = '2026-12-23';
const part = (name, steps = [], amount = null, unit = null, period = null) => ({ name, steps, amount, unit, period });
const FIELDS = {
  ...EMPTY_MAYA_GOAL_FIELDS,
  name: 'Run a 5K',
  why: 'Prove I can',
  type: 'one_time',
  targetDate: '2099-06-01',
  firstStep: 'Buy shoes',
  notes: 'PRIVATE NOTE',
  milestones: [part('Get ready', ['Buy shoes', 'Pick a plan']), part('Cardio', [], 2, 'times', 'week'), part('Race day', ['Sign up'])],
};
const READY = { message: 'Take a look.', fields: FIELDS, readyToConfirm: true, showSuccessTeamChoice: false, crisis: false };
const settle = () => new Promise((resolve) => setImmediate(resolve));

/** An open chat with these replies waiting. sent has every request. */
function openChat(replies) {
  const sent = [];
  db.invoke = async (_name, { body }) => {
    sent.push(body);
    return { data: replies.shift(), error: null };
  };
  const ava = useAvaGoalChat({ firstGoal: true, coachBookable: false, onUnavailable: () => assert.fail('unavailable') });
  const own = slot;
  ava.open({});
  const say = async (text) => {
    ava.setInput(text);
    ava.send();
    await settle();
  };
  return { ava, say, sent, state: () => own.value };
}

function openCard(fields = FIELDS) {
  const saved = [];
  const card = useAvaGoalReview(fields, (goal) => saved.push(goal));
  const own = slot;
  return { card, saved, state: () => own.value };
}
const titles = () => db.goals.map((row) => row.title);

const CHECKS = {
  'the card opens when the goal is ready, with her fields filled in': async () => {
    const { say, state } = openChat([{ ...READY, readyToConfirm: false }, READY]);
    await say('Run');
    assert.equal(state().reviewing, false);
    await say('Yes');
    assert.equal(state().reviewing, true);
    const review = reviewFromFields(state().chat.fields, TODAY);
    assert.deepEqual([review.title, review.why, review.kind, review.targetDate, review.firstStep], ['Run a 5K', 'Prove I can', 'once', '2099-06-01', 'Buy shoes']);
  },
  'an untouched card gives back the same fields': () => {
    const weekly = { ...FIELDS, type: 'repeats', amount: 3, unit: 'times', period: 'week', firstStep: null };
    const total = { ...FIELDS, type: 'adds_up', amount: 500, unit: '$', firstStep: null };
    for (const fields of [FIELDS, weekly, total, { ...FIELDS, type: null, why: null }]) {
      assert.deepEqual(fieldsFromReview(reviewFromFields(fields, TODAY), fields), fields);
    }
  },
  'edits go back to the chat and out with his next message': async () => {
    const { ava, say, sent, state } = openChat([READY, READY]);
    await say('Run');
    const { card } = openCard(state().chat.fields);
    card.edit((review) => ({ ...review, title: ' Run a 10K ', why: '', targetDate: null }));
    card.edit((review) => removeItem(renameItem(review, '2', 'Big day'), '1'));
    ava.closeReview(card.currentFields());
    assert.equal(state().reviewing, false);
    await say('What next?');
    const { fields, readyToConfirm } = sent[1];
    assert.deepEqual([fields.name, fields.why, fields.targetDate, readyToConfirm], ['Run a 10K', null, null, true]);
    assert.deepEqual(fields.milestones.map(({ name }) => name), ['Get ready', 'Big day']);
    assert.equal(fields.notes, 'PRIVATE NOTE');
  },
  'a later answer leaves him in the chat; a changed goal opens the card again': async () => {
    const { ava, say, state } = openChat([READY, { ...READY, message: 'Sure.', fields: { ...FIELDS, notes: 'new' } }, { ...READY, fields: { ...FIELDS, name: 'Run far' } }]);
    await say('Run');
    ava.closeReview(state().chat.fields);
    await say('Is that hard?');
    assert.equal(state().reviewing, false);
    ava.review();
    assert.equal(state().reviewing, true);
    ava.closeReview(state().chat.fields);
    await say('Change it');
    assert.equal(state().reviewing, true);
  },
  'amount, unit and period can be edited, within the limits': () => {
    const fields = { ...FIELDS, type: 'repeats', amount: 3, unit: 'times', period: 'week', firstStep: null };
    const review = reviewFromFields(fields, TODAY);
    const edited = fieldsFromReview({ ...review, amount: '40', cadence: 'daily' }, fields);
    assert.deepEqual([edited.type, edited.amount, edited.unit, edited.period], ['repeats', 12, 'times', 'day']);
    const miles = fieldsFromReview({ ...review, amount: '40.5', unit: 'miles' }, fields);
    assert.deepEqual([miles.amount, miles.unit], [40.5, 'miles']);
  },
  'the first step and the same step in the list share one name': () => {
    const review = reviewFromFields(FIELDS, TODAY);
    const renamed = fieldsFromReview(renameFirstStep(review, 'Borrow shoes'), FIELDS);
    assert.deepEqual([renamed.firstStep, renamed.milestones[0].steps[0]], ['Borrow shoes', 'Borrow shoes']);
    assert.equal(renameItem(review, '0.0', 'Old shoes').firstStep, 'Old shoes');
    assert.equal(fieldsFromReview(removeItem(review, '0.0'), FIELDS).firstStep, null);
    assert.equal(fieldsFromReview(removeItem(review, '0'), FIELDS).firstStep, null);
    assert.equal(removeItem(review, '2').firstStep, 'Buy shoes');
  },
  'a removed milestone or step is not saved, and neither are her notes': async () => {
    const { card, saved } = openCard();
    card.edit((review) => removeItem(removeItem(review, '2'), '0.1'));
    await card.save();
    assert.equal(saved.length, 1);
    assert.deepEqual(titles(), ['Run a 5K', 'Get ready', 'Buy shoes', 'Cardio']);
    assert.ok(!JSON.stringify(db.goals).includes('PRIVATE NOTE'));
  },
  'an empty name blocks Save with a reason, and so does an empty step': async () => {
    const { card, saved, state } = openCard();
    card.edit((review) => ({ ...review, title: '  ' }));
    assert.match(reviewBlocked(state().review), /name/);
    await card.save();
    card.edit((review) => renameItem({ ...review, title: 'Run' }, '0.1', ''));
    assert.match(reviewBlocked(state().review), /step/);
    await card.save();
    assert.deepEqual([db.goals.length, saved.length], [0, 0]);
    // Back to chat keeps the step he emptied but didn't remove.
    assert.equal(card.currentFields().milestones[0].steps[1], 'Pick a plan');
    card.edit((review) => removeItem(review, '0.1'));
    assert.equal(reviewBlocked(state().review), null);
  },
  'a double tap saves one goal, also after it is saved': async () => {
    const { card, saved } = openCard();
    await Promise.all([card.save(), card.save()]);
    await card.save();
    assert.equal(titles().filter((title) => title === 'Run a 5K').length, 1);
    assert.equal(saved.length, 1);
  },
  'a failed save keeps the card and his edits, leaves nothing behind, and can be tried again': async () => {
    for (const call of ['goals.insert', 'goal_targets.upsert']) {
      resetDb();
      const { card, saved, state } = openCard();
      card.edit((review) => ({ ...review, title: 'Run a 10K' }));
      db.fail[call] = 'before';
      await card.save();
      assert.deepEqual([state().failed, state().saving, state().review.title], [true, false, 'Run a 10K']);
      assert.deepEqual([db.goals.length, saved.length], [0, 0]);
      db.fail = {};
      card.edit((review) => ({ ...review, why: 'Fun' }));
      await card.save();
      assert.equal(saved.length, 1);
      assert.equal(titles().filter((title) => title === 'Run a 10K').length, 1);
    }
  },
  'nothing can be edited while it is saving': async () => {
    const { card, state } = openCard();
    const saving = card.save();
    card.edit((review) => ({ ...review, title: 'Other' }));
    assert.deepEqual([state().saving, state().review.title], [true, 'Run a 5K']);
    await saving;
  },
  'a repeating milestone shows how often': () => {
    assert.equal(repeatText({ amount: 2, unit: 'times', period: 'week' }), '2 times a week');
    assert.equal(repeatText({ amount: 1, unit: 'times', period: 'day' }), '1 time a day');
    assert.equal(repeatText({ amount: null, unit: null, period: null }), null);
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
