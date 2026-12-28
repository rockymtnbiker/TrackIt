// Checks the app side of Ava's goal chat (slice 15a2-1): the request (src/lib/mayaGoalApi.ts), how
// her fields become a goal with steps (src/lib/mayaGoalPlan.ts), and the bulk save with its cleanup
// (createGoalTree in src/lib/goalTreeApi.ts). Offline: the database and function are fakes.
// Run from the project folder: node scripts/check-ava-goal-save.mjs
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
const out = mkdtempSync(join(tmpdir(), 'ava-goal-save-'));
const FILES = ['clock', 'goalShape', 'goalStatus', 'goalTables', 'goalTree', 'goalTreeApi', 'localDate', 'mayaGoalApi', 'mayaGoalPlan', 'settingsApi', 'statusDates', 'week'];
execFileSync(
  process.execPath,
  [
    tsc,
    '--ignoreConfig', '--rootDir', 'src', '--outDir', out,
    '--module', 'commonjs', '--target', 'es2020',
    // Only the files the check runs; types are already checked by `npx tsc --noEmit`.
    '--noResolve', '--noCheck',
    ...FILES.map((name) => `src/lib/${name}.ts`),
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
const STUBS = {
  './supabase': { supabase },
  'expo-crypto': { randomUUID: () => `id-${(ids += 1)}` },
  './badgeCelebration': {},
  './reminders': { rebuildReminders: async () => {}, cancelTodayIfDone: async () => {} },
};
const load = Module._load;
Module._load = (request, ...rest) => STUBS[request] ?? load(request, ...rest);

const { createGoalTree } = require(join(out, 'lib/goalTreeApi.js'));
const { mayaGoalPlan } = require(join(out, 'lib/mayaGoalPlan.js'));
const { askMayaGoal, EMPTY_MAYA_GOAL_FIELDS, newMayaGoalChat } = require(join(out, 'lib/mayaGoalApi.js'));

const TODAY = '2026-12-23';
const plan = (fields) => mayaGoalPlan({ ...EMPTY_MAYA_GOAL_FIELDS, ...fields }, TODAY);
const part = (name, steps = [], amount = null, unit = null, period = null, targetDate = null) => ({ name, steps, amount, unit, period, targetDate });
/** "Title*" is Active, "Title" is Not started, "(5/week)" repeats; steps follow in brackets. */
const outline = (node) => {
  const repeat = node.repeatPeriod ? `(${node.targetAmount ?? node.timesPerDay}/${node.repeatPeriod})` : '';
  const steps = node.steps?.length ? ` [${node.steps.map(outline).join(', ')}]` : '';
  return `${node.title}${repeat}${node.status === 'active' ? '*' : ''}${steps}`;
};
const has = (actual, expected) => {
  for (const [key, value] of Object.entries(expected)) assert.deepEqual(actual[key], value, key);
};
const repeats = (amount, unit, period) => ({ name: 'Goal', type: 'repeats', amount, unit, period });

const BIG = {
  name: 'Play pro soccer',
  why: 'I feel most like myself there',
  type: 'one_time',
  targetDate: '2028-06-01',
  notes: 'Gets nervous at tryouts',
  milestones: [
    part('Get ready for tryouts', ['Train my weak foot', 'Play in front of a crowd']),
    part('Sprints', [], 2, 'times', 'week'),
    part('Get seen', ['Make a highlight video', 'Email five programs']),
  ],
};

const CHECKS = {
  'the three goal types map as the Create form saves them': () => {
    has(plan(repeats(3, 'times', 'week')), { repeatPeriod: 'week', plannedDays: [], unit: null, targetAmount: 3, steps: [] });
    has(plan(repeats(2, 'times', 'day')), { repeatPeriod: 'week', plannedDays: [0, 1, 2, 3, 4, 5, 6], timesPerDay: 2, targetAmount: null });
    has(plan(repeats(10, 'pages', 'day')), { repeatPeriod: 'week', unit: 'pages', targetAmount: 70 });
    has(plan(repeats(100, '$', 'month')), { repeatPeriod: 'month', unit: '$', targetAmount: 100 });
    has(plan({ name: 'Save $500', type: 'adds_up', amount: 500, unit: '$' }), { repeatPeriod: null, unit: '$', targetAmount: 500 });
    has(plan({ name: 'Run a 5K', type: 'one_time' }), { repeatPeriod: null, unit: null, targetAmount: null, status: 'active' });
    has(plan({ name: 'No type yet' }), { repeatPeriod: null, unit: null, steps: [] });
  },
  'counts are capped at 12 a day, 21 a week, 60 a month; amounts are not': () => {
    assert.equal(plan(repeats(40, 'times', 'day')).timesPerDay, 12);
    assert.equal(plan(repeats(40, 'times', 'week')).targetAmount, 21);
    assert.equal(plan(repeats(99, 'times', 'month')).targetAmount, 60);
    assert.equal(plan(repeats(99, 'miles', 'month')).targetAmount, 99);
    const step = plan({ name: 'Work out', milestones: [part('Cardio', [], 50, 'times', 'week')] }).steps[0];
    assert.equal(step.targetAmount, 21);
  },
  'at most 6 milestones with 6 steps each; blank ones are left out': () => {
    const many = Array.from({ length: 8 }, (_, i) => part(`M${i}`, Array.from({ length: 8 }, (_, j) => `S${j}`)));
    const { steps } = plan({ name: 'Goal', milestones: [part(' ', ['x']), ...many] });
    assert.equal(steps.length, 6);
    assert.ok(steps.every((step) => step.steps.length === 6));
  },
  'milestones become steps and sub-steps, with one Active at a time': () => {
    assert.equal(
      outline(plan(BIG)),
      'Play pro soccer* [Get ready for tryouts* [Train my weak foot*, Play in front of a crowd], Sprints(2/week)*, Get seen [Make a highlight video, Email five programs]]',
    );
  },
  'a repeating goal with milestones becomes one time with a repeating step': () => {
    const goal = plan({ ...repeats(3, 'times', 'week'), milestones: [part('Buy shoes')] });
    assert.equal(goal.repeatPeriod, null);
    assert.equal(outline(goal), 'Goal* [Goal(3/week)*, Buy shoes*]');
  },
  'a repeating milestone with steps becomes a plain step with the repeat inside': () => {
    const goal = plan({ name: 'Work out', milestones: [part('Cardio', ['Find a route'], 3, 'times', 'week')] });
    assert.equal(outline(goal), 'Work out* [Cardio* [Cardio(3/week)*, Find a route*]]');
  },
  'a milestone without all three of amount, unit and period does not repeat': () => {
    assert.equal(outline(plan({ name: 'Goal', milestones: [part('Cardio', [], 3, null, 'week')] })), 'Goal* [Cardio*]');
  },
  'the first step comes first, and is not added twice': () => {
    const milestones = [part('Plan it', ['Pick a date']), part('Train', ['Jog a mile', 'Jog two'])];
    assert.equal(
      outline(plan({ name: 'Run', milestones, firstStep: 'Buy shoes' })),
      'Run* [Buy shoes*, Plan it [Pick a date], Train [Jog a mile, Jog two]]',
    );
    assert.equal(
      outline(plan({ name: 'Run', milestones, firstStep: 'jog TWO ' })),
      'Run* [Plan it [Pick a date], Train* [Jog a mile, Jog two*]]',
    );
  },
  'a target date that has passed is left out, and an empty why stays empty': () => {
    has(plan({ name: 'Goal', targetDate: '2026-12-22', why: ' ' }), { targetEndDate: null, why: null });
    assert.equal(plan({ name: 'Goal', targetDate: TODAY }).targetEndDate, TODAY);
  },
  'step dates are saved on the step; not when passed, and never on a part that repeats': async () => {
    resetDb();
    const dated = (name, date, ...rest) => ({ ...part(name, ...rest), targetDate: date });
    await createGoalTree(plan({ name: 'Goal', milestones: [
      dated('Apply', '2027-03-01', ['Update resume']), dated('Late', '2026-12-22'),
      dated('Cardio', '2027-03-01', [], 2, 'times', 'week'), dated('Lift', '2027-03-01', ['Find a gym'], 2, 'times', 'week'),
    ] }));
    assert.deepEqual(db.goals.filter((row) => row.target_end_date).map((row) => [row.title, row.target_end_date]), [['Apply', '2027-03-01']]);
  },
  "the function tells the model today's date, asks for step dates, and keeps only real ones": async () => {
    const { askMaya, cleanFields, parseRequest } = await import(new URL('../supabase/functions/maya-goal/core.ts', import.meta.url).href);
    const dates = cleanFields({ targetDate: '2027-02-30', milestones: [
      { name: 'A', targetDate: '2027-02-28' }, { name: 'B', targetDate: '2027-02-30' }, { name: 'C', targetDate: 'soon' }, { name: 'D' },
      { name: 'E', targetDate: '2027-02-28', amount: 2, unit: 'times', period: 'week' },
    ] });
    assert.equal(dates.targetDate, null);
    assert.deepEqual(dates.milestones.map(({ targetDate }) => targetDate), ['2027-02-28', null, null, null, null]);
    const { request } = parseRequest({ messages: [{ role: 'user', text: 'Hi' }], fields: { milestones: [{ name: 'A', targetDate: '2027-02-28' }] }, today: '2026-12-27' }, '2000-01-01');
    const realFetch = globalThis.fetch;
    let body;
    globalThis.fetch = async (_url, options) => {
      body = JSON.parse(options.body);
      return Response.json({ choices: [{ message: { content: JSON.stringify({ message: 'Hi', fields: request.fields, readyToConfirm: false, showSuccessTeamChoice: false, crisis: false }) } }] });
    };
    try {
      const reply = await askMaya({ apiKey: 'x', model: 'x', request, under18: false });
      assert.equal(reply.fields.milestones[0].targetDate, '2027-02-28');
    } finally {
      globalThis.fetch = realFetch;
    }
    assert.match(body.messages[1].content, /Today is 2026-12-27\./);
    assert.match(body.messages[1].content, /"targetDate":"2027-02-28"/);
    const { items } = body.response_format.json_schema.schema.properties.fields.properties.milestones;
    assert.deepEqual([...items.required].sort(), Object.keys(items.properties).sort());
    assert.ok(items.required.includes('targetDate'));
  },
  'a reply from the older function, without step dates, still works': async () => {
    const { targetDate, ...old } = part('A');
    db.invoke = async () => ({ data: { message: 'Hi', fields: { ...EMPTY_MAYA_GOAL_FIELDS, milestones: [old] }, readyToConfirm: false, crisis: false }, error: null });
    const reply = await askMayaGoal(newMayaGoalChat(), { firstGoal: false, coachBookable: false });
    assert.equal(reply.fields.milestones[0].targetDate, null);
  },
  'the whole goal is saved in one insert, in order, after the other goals': async () => {
    resetDb([{ id: 'old', parent_id: null, sort_order: 4 }]);
    const root = await createGoalTree(plan(BIG));
    assert.deepEqual(db.calls, ['goals.select', 'goals.insert', 'goal_targets.upsert']);
    const rows = db.goals.slice(1);
    assert.equal(rows.length, 8);
    has(rows[0], { id: root.id, parent_id: null, sort_order: 5, title: 'Play pro soccer', user_id: 'rich', target_end_date: '2028-06-01' });
    const top = rows.filter((row) => row.parent_id === root.id);
    assert.deepEqual(top.map((row) => [row.title, row.sort_order]), [['Get ready for tryouts', 0], ['Sprints', 1], ['Get seen', 2]]);
    assert.equal(rows.filter((row) => row.parent_id === top[0].id).length, 2);
    assert.deepEqual(db.goal_targets.map((row) => [row.goal_id, row.target_amount]), [[top[1].id, 2]]);
    // One insert needs the same columns in every row.
    assert.equal(new Set(rows.map((row) => Object.keys(row).join())).size, 1);
  },
  "Ava's notes are not saved anywhere": async () => {
    resetDb();
    await createGoalTree(plan(BIG));
    assert.ok(db.goals.every((row) => row.description === null));
    assert.ok(!JSON.stringify(db.goals).includes('nervous'));
  },
  'a failed save leaves nothing behind': async () => {
    for (const [call, mode] of [['goals.insert', 'before'], ['goals.insert', 'after'], ['goal_targets.upsert', 'before'], ['goal_targets.upsert', 'after']]) {
      resetDb([{ id: 'old', parent_id: null, sort_order: 0 }]);
      db.fail[call] = mode;
      await assert.rejects(createGoalTree(plan(BIG)), /offline/);
      assert.deepEqual(db.goals.map((row) => row.id), ['old'], `${call} ${mode}`);
      assert.deepEqual(db.goal_targets, []);
    }
  },
  'when the cleanup fails too, the next save finishes it first': async () => {
    resetDb();
    db.fail = { 'goal_targets.upsert': 'before', 'goals.delete': 'before' };
    await assert.rejects(createGoalTree(plan(BIG)), /offline/);
    assert.equal(db.goals.length, 8);
    db.fail = {};
    await createGoalTree(plan(BIG));
    assert.equal(db.goals.length, 8);
    assert.equal(db.goals.filter((row) => row.parent_id === null).length, 1);
  },
  'no name, or steps under a repeating goal: nothing is sent': async () => {
    resetDb();
    await assert.rejects(createGoalTree(plan({})), /name/);
    await assert.rejects(createGoalTree({ ...plan(repeats(3, 'times', 'week')), steps: [{ title: 'x' }] }));
    assert.ok(!db.calls.includes('goals.insert'));
  },
  'each request carries the whole chat, the chat ID and no age': async () => {
    const chat = { ...newMayaGoalChat({ name: 'Run a 5K' }), messages: [{ role: 'user', text: 'Hi' }] };
    assert.notEqual(chat.chatId, newMayaGoalChat().chatId);
    let sent;
    const reply = { message: 'Hello', fields: chat.fields, readyToConfirm: false, showSuccessTeamChoice: false, crisis: false };
    db.invoke = async (name, options) => { sent = { name, ...options.body }; return { data: reply, error: null }; };
    assert.deepEqual(await askMayaGoal(chat, { firstGoal: true, coachBookable: true }), reply);
    assert.match(sent.today, /^\d{4}-\d{2}-\d{2}$/);
    delete sent.today;
    assert.deepEqual(sent, { name: 'maya-goal', ...chat, firstGoal: true, coachBookable: true, goalSaved: false });
    await askMayaGoal(chat, { firstGoal: true, coachBookable: true, goalSaved: true });
    assert.equal(sent.goalSaved, true);
  },
  'anything that goes wrong is unavailable, never an error': async () => {
    const answers = [
      [async () => ({ data: { unavailable: true, reason: 'limit' }, error: null }), 'limit'],
      [async () => ({ data: { unavailable: true, reason: 'new one' }, error: null }), 'error'],
      [async () => ({ data: null, error: new Error('401') }), 'error'],
      [async () => ({ data: { message: 'half a reply' }, error: null }), 'error'],
      [async () => { throw new Error('offline'); }, 'error'],
    ];
    for (const [invoke, reason] of answers) {
      db.invoke = invoke;
      assert.deepEqual(await askMayaGoal(newMayaGoalChat(), { firstGoal: false, coachBookable: false }), { unavailable: true, reason });
    }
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
