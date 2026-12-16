// Checks the Reflect hub's week math and system line (src/lib/reflect/weekReflect.ts) on fixture
// goals: last week, a full week, the current week, an earlier week, and a week with no steps.
// Also the Steps tab caption count, which shares its step counter with the hub, and next week's
// target stepper's saves (slice 11b-2).
// Run from the project folder: node scripts/check-week-reflect.mjs
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const out = mkdtempSync(join(tmpdir(), 'week-reflect-'));
execFileSync(
  process.execPath,
  [
    'node_modules/typescript/bin/tsc',
    '--ignoreConfig',
    '--rootDir', 'src',
    '--outDir', out,
    '--module', 'commonjs',
    '--target', 'es2020',
    // Only the files the check runs; types are already checked by `npx tsc --noEmit`.
    '--noResolve',
    '--noCheck',
    'src/lib/reflect/weekReflect.ts',
    'src/lib/reflect/goalReflect.ts',
    'src/lib/reflect/weekSteps.ts',
    'src/lib/reflect/targetPlan.ts',
    'src/lib/reflect/targetSession.ts',
    'src/lib/reflect/wrapChanges.ts',
    'src/lib/reflect/pastReflect.ts',
    'src/lib/stepStatus.ts',
    'src/lib/weeklyReview.ts',
    'src/lib/goalTree.ts',
    'src/lib/asOfDate.ts',
    'src/lib/statusMessages.ts',
    'src/lib/week.ts',
    'src/lib/localDate.ts',
    'src/utils/date.ts',
  ],
  { stdio: 'inherit' },
);
// settingsApi talks to Supabase; the math only needs the week start.
writeFileSync(
  join(out, 'lib/settingsApi.js'),
  'exports.getActiveSettings = () => ({ weekStart: 0 });\n',
);
// targetSession's React hook is not used here.
mkdirSync(join(out, 'node_modules/react'), { recursive: true });
writeFileSync(join(out, 'node_modules/react/index.js'), 'exports.useSyncExternalStore = () => null;');
const require = createRequire(import.meta.url);
const { getWeekReflection } = require(join(out, 'lib/reflect/weekReflect.js'));
const { getGoalReflection } = require(join(out, 'lib/reflect/goalReflect.js'));
const { todayLocal } = require(join(out, 'lib/localDate.js'));
const { addDays } = require(join(out, 'utils/date.js'));
const { startOfWeek } = require(join(out, 'lib/week.js'));

const weekStartsOn = 0; // Sunday
const today = todayLocal();
const C = startOfWeek(today, weekStartsOn); // this week
const L = addDays(C, -7); // last week
const E = addDays(C, -14); // the week before
const Z = addDays(C, -70); // before any goal started

let order = 0;
const goal = (id, extra) => ({
  id,
  userId: 'me',
  parentId: null,
  title: id,
  description: null,
  why: null,
  category: null,
  sortOrder: (order += 1),
  status: 'active',
  targetStartDate: null,
  targetEndDate: null,
  actualStartDate: addDays(C, -35),
  actualEndDate: null,
  createdDate: addDays(C, -35),
  unit: null,
  targetAmount: null,
  repeatPeriod: null,
  plannedDays: null,
  timesPerDay: 1,
  reminderTime: null,
  starterKey: null,
  progressPct: null,
  targetHistory: [],
  groupGoalId: null,
  groupLink: null,
  connectedAt: null,
  closedAt: null,
  closeReason: null,
  progressAtClose: null,
  skippedOn: null,
  ...extra,
});
const timesPerWeek = (n) => ({ plannedDays: [], repeatPeriod: 'week', targetAmount: n });
const daily = { plannedDays: [0, 1, 2, 3, 4, 5, 6], repeatPeriod: 'week' };

let entryId = 0;
const logs = (goalId, weekStart, days, value = null) =>
  days
    .map((d) => addDays(weekStart, d))
    .filter((date) => date <= today)
    .map((date) => ({ id: `e${(entryId += 1)}`, goalId, entryDate: date, value, createdAt: `${date}T09:00:00Z` }));

const goals = [
  goal('Running', timesPerWeek(4)),
  goal('reading', daily),
  goal('Job applications', {}),
  goal('Send applications', { parentId: 'Job applications', ...timesPerWeek(5), unit: 'applications' }),
  goal('Savings', { unit: '$', targetAmount: 50, targetEndDate: addDays(C, 35) }),
  goal('Paint the shed', {
    status: 'achieved',
    actualStartDate: addDays(C, -20),
    createdDate: addDays(C, -20),
    actualEndDate: addDays(L, 3),
  }),
  goal('Learn guitar', {
    ...timesPerWeek(3),
    status: 'closed',
    actualEndDate: addDays(L, 2),
    closedAt: `${addDays(L, 2)}T12:00:00Z`,
  }),
  goal('Run a marathon', { status: 'pending', actualStartDate: null }),
  goal('Stretching', { ...timesPerWeek(3), actualStartDate: C, createdDate: C }),
  goal('Someone else', { userId: 'other' }),
  // Two planned steps last week: one done, one at 3 of 5 (60%). Averaged that is 80%, but only
  // 1 of 2 steps is done, so the goal is Behind.
  goal('Reduce waist size', { actualStartDate: L, createdDate: L }),
  goal('Walk 10k steps', {
    parentId: 'Reduce waist size',
    status: 'achieved',
    actualStartDate: L,
    createdDate: L,
    actualEndDate: addDays(L, 2),
  }),
  goal('Swim', { parentId: 'Reduce waist size', ...timesPerWeek(5), actualStartDate: L, createdDate: L }),
];
const entries = [
  ...logs('Running', E, [1, 3]),
  ...logs('Running', L, [1, 2, 4, 5]),
  ...logs('Running', C, [1]),
  ...logs('reading', E, [0, 1, 2, 3, 4, 5, 6]),
  ...logs('reading', L, [0, 1, 2, 3, 4, 5]),
  ...logs('reading', C, [0, 1, 2, 3, 4, 5]),
  ...logs('Send applications', E, [1], 5),
  ...logs('Send applications', L, [1], 1),
  ...logs('Send applications', L, [3], 2),
  ...logs('Savings', E, [1], 20),
  ...logs('Savings', L, [2], 20),
  ...logs('Learn guitar', E, [0, 2, 4]),
  ...logs('Stretching', C, [0]),
  ...logs('Swim', L, [0, 2, 4]),
];

// A second person whose last week was fully done.
const fullGoals = [
  goal('Running', { ...timesPerWeek(4), userId: 'full' }),
  goal('reading', { ...daily, userId: 'full' }),
];
const fullEntries = [
  ...logs('Running', L, [0, 1, 2, 3]),
  ...logs('reading', L, [0, 1, 2, 3, 4, 5, 6]),
];

// A third person who logged nothing last week.
const quietGoals = [goal('Running', { ...timesPerWeek(4), userId: 'quiet' })];

const base = { userId: 'me', goals, entries, today, weekStartsOn };
const cases = [
  ['Last week (default, nothing reflected)', { ...base, reflections: [], weekStart: null }],
  ['A full week', { ...base, userId: 'full', goals: fullGoals, entries: fullEntries, reflections: [], weekStart: null }],
  [
    'Current week (last week already reflected)',
    {
      ...base,
      reflections: [
        { weekStart: L, goalIds: ['Running'] },
        { weekStart: E, goalIds: [] },
      ],
      weekStart: null,
    },
  ],
  [
    'Week before waiting (last week reflected)',
    { ...base, reflections: [{ weekStart: L, goalIds: ['Running'] }], weekStart: null },
  ],
  ['Earlier week', { ...base, reflections: [], weekStart: E }],
  ['Quiet last week', { ...base, userId: 'quiet', goals: quietGoals, entries: [], reflections: [], weekStart: null }],
  ['Quiet older week', { ...base, reflections: [], weekStart: addDays(C, -21) }],
  ['Week with no steps', { ...base, reflections: [], weekStart: Z }],
];

const results = {};
for (const [name, input] of cases) {
  const r = getWeekReflection(input);
  results[name] = r;
  console.log(`\n=== ${name}: ${r.title} (${r.rangeLabel})`);
  console.log(`${r.cardLabel}: ${r.systemLine}`);
  console.log(
    `${r.percent}%, ${r.stepsDone} of ${r.stepsTotal} steps done; on pace ${
      r.goalsOnPace ? `${r.goalsOnPace.onPace} of ${r.goalsOnPace.total}` : '—'
    }; vs prior ${r.vsPrior ?? '—'}; streak ${r.streakWeeks} weeks`,
  );
  console.log(`reflected ${r.isReflected}, current ${r.isCurrentWeek}, later arrow ${r.canGoLater}`);
  for (const g of r.goals) {
    console.log(`  ${g.reflectedThisWeek ? '[x]' : '[ ]'} ${g.title} | ${g.subLine} | ${g.pill ?? 'no pill'}`);
  }
}

const titles = (name) => results[name].goals.map((g) => g.title);
const pill = (name, id) => results[name].goals.find((g) => g.id === id)?.pill;
const sub = (name, id) => results[name].goals.find((g) => g.id === id)?.subLine;
const last = 'Last week (default, nothing reflected)';
const cur = 'Current week (last week already reflected)';
const earlier = 'Earlier week';
const checks = [
  ['last week title', results[last].title === 'Reflect on last week' && results[last].cardLabel === 'Last week'],
  ['last week later arrow opens the current week, even unreflected', results[last].canGoLater === true],
  ['every week has its own progress', results[cur].progress.weekStart === C && results[last].progress.weekStart === L && results[earlier].progress.weekStart === E],
  ['last week reflected: opens on the week before', results['Week before waiting (last week reflected)'].weekStart === E],
  ['percent is partial credit, the saved percent is steps done over planned', results[last].savedPercent === Math.round((results[last].stepsDone / results[last].stepsTotal) * 100) && results[last].percent >= results[last].savedPercent],
  ['this week and the last two can be reflected, older ones cannot', results[last].canReflect && results[earlier].canReflect && results[cur].canReflect && !results['Quiet older week'].canReflect],
  ['current week progress is a percent with a day number', results[cur].progress.percent >= 0 && results[cur].progress.percent <= 100 && results[cur].progress.dayNumber >= 1 && results[cur].progress.dayNumber <= 7],
  ['closed during last week is left out', !titles(last).includes('Learn guitar')],
  ['pending, other people and later goals left out', ['Run a marathon', 'Someone else', 'Stretching'].every((t) => !titles(last).includes(t))],
  ['achieved during last week shows Achieved', pill(last, 'Paint the shed') === 'achieved'],
  ['sub-lines', sub(last, 'Running') === '4 of 4 this week' && sub(last, 'reading') === '6 of 7 days' && sub(last, 'Job applications') === '3 of 5 applications' && sub(last, 'Savings') === '$40 of $50'],
  ['pills', pill(last, 'Running') === 'on_target' && pill(last, 'reading') === 'on_target' && pill(last, 'Job applications') === 'behind' && pill(last, 'Savings') === 'on_target'],
  ['full week opener', results['A full week'].systemLine.startsWith('Way to go! 2 of 2 done.')],
  ['current week title and line', results[cur].title === "Start this week's reflection early" && results[cur].systemLine === "Here's where this week stands. So far, 0 of 6 done. Reading and Savings are on target. 4 goals have room to grow." && results[cur].canGoLater === false],
  ['one name takes "has", two take "have"', results[earlier].systemLine.endsWith('Running has room to grow.') && results[last].systemLine.endsWith('Job applications and Reduce waist size have room to grow.')],
  ['two steps, one done: Behind with "1 of 2 steps this week"', pill(last, 'Reduce waist size') === 'behind' && sub(last, 'Reduce waist size') === '1 of 2 steps this week'],
  ['quiet last week', results['Quiet last week'].systemLine === 'Last week was a quiet one. 0 of 1 done. Running has room to grow.'],
  ['quiet older week', results['Quiet older week'].systemLine.startsWith('That week was a quiet one. 0 of ')],
  ['no past week says "fresh start"', Object.values(results).every((r) => !r.systemLine.includes('fresh start'))],
  ['current week shows the new goal', titles(cur).includes('Stretching') && !titles(cur).includes('Paint the shed')],
  ['earlier week shows goals as they were', titles(earlier).includes('Learn guitar') && pill(earlier, 'Paint the shed') !== 'achieved' && results[earlier].title === 'Reflect on that week' && results[earlier].canGoLater === true],
  ['no-steps week', results['Week with no steps'].systemLine === 'No steps were planned this week.' && results['Week with no steps'].goals.length === 0],
  ['never negative words', Object.values(results).every((r) => !/\b(behind|missed|only|failed)\b|\?/i.test(r.systemLine))],
];

// Goals in reflect mode (11b): the goal's comment and its planned items.
const job = goal('Get a job', {});
const goalGoals = [
  job,
  goal('Send applications', { parentId: 'Get a job', ...timesPerWeek(5), unit: 'applications' }),
  goal('Resume update', { parentId: 'Get a job', status: 'achieved', actualEndDate: addDays(L, 4) }),
  goal('Learn Spanish', { progressPct: 40 }),
  goal('Get fit', {}),
  goal('Run', { parentId: 'Get fit', ...timesPerWeek(4) }),
  goal('Read', { parentId: 'Get fit', ...daily }),
  ...goals.filter((g) => ['Savings', 'Reduce waist size', 'Walk 10k steps', 'Swim'].includes(g.id)),
];
const goalEntries = [
  ...logs('Send applications', L, [1], 1),
  ...logs('Send applications', L, [3], 2),
  ...logs('Run', L, [0, 1, 2, 3]),
  ...logs('Read', L, [0, 1, 2, 3, 4, 5]),
  ...entries.filter((e) => ['Savings', 'Swim'].includes(e.goalId)),
];
const goalCase = (id, weekStart) =>
  getGoalReflection({
    goal: goalGoals.find((g) => g.id === id),
    goals: goalGoals,
    entries: goalEntries,
    weekStart,
    today,
    weekStartsOn,
  });
const goalCases = [
  ['Board example (last week)', 'Get a job', L],
  ['Estimate goal', 'Learn Spanish', L],
  ['Amount goal', 'Savings', L],
  ['Goal with a done step and a weekly step', 'Reduce waist size', L],
  ['Two weekly steps', 'Get fit', L],
  ['Current week', 'Get a job', C],
  ['Quiet week', 'Get a job', addDays(C, -21)],
];
const goalResults = {};
for (const [name, id, weekStart] of goalCases) {
  const r = goalCase(id, weekStart);
  goalResults[name] = r;
  console.log(`
--- ${name}: ${id} (${r.rangeLabel}), ${r.cardLabel}`);
  console.log(r.comment);
  for (const p of r.planned) {
    const detail =
      p.kind === 'repeating'
        ? `${p.result}${p.met ? ' (met)' : ''}, next week's target ${p.nextTarget}`
        : p.kind === 'oneTime'
          ? p.state
          : p.kind === 'estimate'
            ? `${p.pct}%`
            : `${p.result}${p.onPace ? ' (on pace)' : ''}`;
    console.log(`  ${p.kind}: ${p.title} | ${detail}`);
  }
}
const said = (name) => goalResults[name].comment;
checks.push(
  ['goal: board example', said('Board example (last week)') === "3 of 5 applications this week, that is 60%. Resume update is done. You got this! Check next week's target below."],
  ['goal: estimate', said('Estimate goal') === 'You put it at 40%. You got this! Update your estimate below.'],
  ['goal: amount', said('Amount goal') === '$40 of $50 so far. Nice work!'],
  ['goal: two weekly steps', said('Two weekly steps') === "1 of 2 steps done this week. You got this! Check next week's target below."],
  ['goal: current week', said('Current week').startsWith('0 of 5 applications so far this week, that is 0%.') && goalResults['Current week'].cardLabel === 'This week'],
  ['goal: quiet week', said('Quiet week').startsWith('0 of 5 applications this week, that is 0%.') && goalResults['Quiet week'].cardLabel === 'That week'],
  ['goal: label for last week', goalResults['Board example (last week)'].cardLabel === 'Last week'],
  ['goal: never negative words', Object.values(goalResults).every((r) => !/\b(behind|missed|only|failed)\b|\?/i.test(r.comment))],
);

// Steps tab caption (goalStepCount) and the hub's count (weekSteps, in play that week only).
const { goalStepCount } = require(join(out, 'lib/reflect/weekSteps.js'));
const stepCase = (title, roots, extraGoals, extraEntries, weekStart) => {
  const all = [...roots, ...extraGoals];
  const count = goalStepCount(roots[0], all, extraEntries, weekStart, null, weekStartsOn);
  const hub = getWeekReflection({ userId: 'steps', goals: all, entries: extraEntries, today, weekStartsOn, reflections: [], weekStart });
  const row = hub.goals.find((g) => g.id === roots[0].id);
  console.log(`\n${title} (week of ${weekStart})`);
  console.log(`  Steps tab caption: ${count.done} OF ${count.total} DONE`);
  console.log(`  Hub: ${hub.stepsDone} of ${hub.stepsTotal} steps done | sub-line: "${row?.subLine}"`);
  return { count, hub, row };
};
const mine = (id, extra) => goal(id, { userId: 'steps', ...extra });

// Rich's goal: two repeating and two one-time steps, nothing logged that week.
const waist = mine('Reduce waist size 2', {});
const waistCase = stepCase(
  'Two repeating plus two one-time steps',
  [waist],
  [
    mine('Skip lunch dessert ?', { parentId: waist.id, ...timesPerWeek(5), targetEndDate: addDays(C, 60) }),
    mine('Workout / Movement', { parentId: waist.id, ...daily }),
    mine('Djlffyy', { parentId: waist.id }),
    mine('Skibidy', { parentId: waist.id }),
  ],
  [],
  L,
);

// The board's Get a job: one step achieved two weeks ago, a weekly step short of 5, two open.
const jobGoal = mine('Get a job 2', {});
const boardCase = stepCase(
  "Board's Get a job",
  [jobGoal],
  [
    mine('Decide what job I want', { parentId: jobGoal.id, status: 'achieved', actualEndDate: addDays(E, 2) }),
    mine('Update resume', { parentId: jobGoal.id }),
    mine('Apply to 5 jobs a week', { parentId: jobGoal.id, ...timesPerWeek(5) }),
    mine('Practice interview answers', { parentId: jobGoal.id }),
  ],
  logs('Apply to 5 jobs a week', L, [1, 2, 3]),
  L,
);

// Sub-steps count through their parent; repeating steps outside the week by date are left out;
// a weekly step that reached its target is done; a step achieved after the week is not done yet.
const move = mine('Move house', {});
const subCase = stepCase(
  'Sub-steps, dates and a met weekly target',
  [move],
  [
    mine('Pack', { parentId: move.id }),
    mine('Kitchen', { parentId: 'Pack', status: 'achieved', actualEndDate: addDays(L, 1) }),
    mine('Books', { parentId: 'Pack' }),
    mine('Call movers', { parentId: move.id, status: 'achieved', actualEndDate: addDays(C, 0) }),
    mine('Walk the new area', { parentId: move.id, ...timesPerWeek(2) }),
    mine('Old weekly check', { parentId: move.id, ...timesPerWeek(1), status: 'closed', closedAt: addDays(E, 1), actualEndDate: addDays(E, 1) }),
    mine('Starts this week', { parentId: move.id, ...timesPerWeek(3), actualStartDate: C, createdDate: C }),
  ],
  logs('Walk the new area', L, [2, 4]),
  L,
);

checks.push(
  ['steps: two repeating plus two one-time = 0 OF 4', waistCase.count.done === 0 && waistCase.count.total === 4],
  ['steps: hub and sub-line agree (0 of 4)', waistCase.hub.stepsTotal === 4 && waistCase.hub.stepsDone === 0 && waistCase.row?.subLine === '0 of 4 steps this week'],
  ["steps: board's 1 OF 4", boardCase.count.done === 1 && boardCase.count.total === 4],
  ['steps: hub leaves out the step achieved before the week (0 of 3)', boardCase.hub.stepsTotal === 3 && boardCase.row?.subLine === '0 of 3 steps this week'],
  ['steps: sub-steps, dates, met target = 2 OF 4', subCase.count.done === 2 && subCase.count.total === 4],
);

// Next week's target (slice 11b-2), on fixed dates: today is Friday Dec 4, 2026; weeks start Sunday.
const plan = require(join(out, 'lib/reflect/targetPlan.js'));
const session = require(join(out, 'lib/reflect/targetSession.js'));
const { weekTargetFor } = require(join(out, 'lib/goalTree.js'));
const DEC4 = '2026-12-04';
const NOV22 = '2026-11-22';
const NOV29 = '2026-11-29';
const DEC6 = '2026-12-06';
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const jobs = () => goal('Get hired', { actualStartDate: '2026-11-01', createdDate: '2026-11-01' });
const apply5 = () =>
  goal('Apply to jobs', { parentId: 'Get hired', ...timesPerWeek(5), actualStartDate: '2026-11-01', createdDate: '2026-11-01' });
const applyLogs = logs('Apply to jobs', NOV22, [0, 1, 2]);
const reflectOn = (step, weekStart) =>
  getGoalReflection({ goal: jobs(), goals: [jobs(), step], entries: applyLogs, weekStart, today: DEC4, weekStartsOn });
const card = (r) => r.planned.find((p) => p.kind === 'repeating');
const rowsText = (state) => state.rows.map((r) => `${r.effectiveFrom}=${r.targetAmount}`).join(', ') || 'none';
const target = (step, week) => weekTargetFor(step, week, weekStartsOn).target;

// (a) Reflecting Nov 22 to 28 on Dec 4 and raising 5 to 6.
const stepA = apply5();
const beforeA = reflectOn(stepA, NOV22);
const stateA = plan.plannedTargetState(stepA, 6, beforeA.nextWeek, weekStartsOn);
const afterA = plan.withTargetState(stepA, stateA);
const reA = reflectOn(afterA, NOV22);
console.log('\n(a) Reflect Nov 22 to 28 on Dec 4, raise 5 to 6');
console.log(`  new version starts ${beforeA.nextWeek}; versions: ${rowsText(stateA)}; goals row ${stateA.goalTargetAmount}`);
console.log(`  Nov 22 to 28 result before "${card(beforeA).result}", after "${card(reA).result}"`);
console.log(`  week of Nov 29 target ${target(afterA, NOV29)} (Home this week); week of Nov 1 target ${target(afterA, '2026-11-01')}`);

// (b) Reflecting the current week early (Nov 29 to Dec 5) and raising 5 to 6.
const stepB = apply5();
const beforeB = reflectOn(stepB, NOV29);
const stateB = plan.plannedTargetState(stepB, 6, beforeB.nextWeek, weekStartsOn);
const afterB = plan.withTargetState(stepB, stateB);
console.log('\n(b) Reflect the current week (Nov 29 to Dec 5) early, raise 5 to 6');
console.log(`  new version starts ${beforeB.nextWeek}; versions: ${rowsText(stateB)}; goals row ${stateB.goalTargetAmount}`);
console.log(`  running week Nov 29 target ${target(afterB, NOV29)}; week of Dec 6 target ${target(afterB, DEC6)}; week of Nov 22 target ${target(afterB, NOV22)}`);

// The session: a recorder stands in for Supabase and keeps the stored state.
const calls = [];
const stored = new Map();
session.configureTargetSaver({
  delayMs: 30,
  apply: async (baseline, writes) => {
    calls.push(writes);
    const state = stored.get(baseline.id) ?? plan.targetStateOf(baseline);
    let rows = state.rows.filter((r) => !writes.deletes.includes(r.effectiveFrom));
    for (const up of writes.upserts) {
      rows = [...rows.filter((r) => r.effectiveFrom !== up.effectiveFrom), up];
    }
    rows.sort((x, y) => x.effectiveFrom.localeCompare(y.effectiveFrom));
    stored.set(baseline.id, {
      rows,
      goalTargetAmount: writes.goalTargetAmount !== undefined ? writes.goalTargetAmount : state.goalTargetAmount,
    });
  },
});
const writesText = (w) =>
  `upsert [${w.upserts.map((r) => `${r.effectiveFrom}=${r.targetAmount}`).join(', ')}] delete [${w.deletes.join(', ')}]` +
  (w.goalTargetAmount !== undefined ? ` goals row ${w.goalTargetAmount}` : '');
const startSession = (week) => {
  const step = apply5();
  stored.delete(step.id);
  calls.length = 0;
  session.clearTargetSession();
  session.beginTargetSession({ weekStart: week, goalId: 'Get hired', step, effectiveFrom: NOV29, weekStartsOn });
  return step;
};

// (c) Up then back down within the pause: nothing is written.
startSession(NOV22);
session.setTargetValue(NOV22, 'Apply to jobs', 6);
session.setTargetValue(NOV22, 'Apply to jobs', 5);
await sleep(80);
const callsC = calls.length;
const changedC = session.changedTargetGoals(NOV22).has('Get hired');
console.log('\n(c) Tap up then back down to 5');
console.log(`  writes: ${callsC}; target_changed: ${changedC}`);
// The same, with a pause in between: the second save takes back what the first wrote.
const stepC2 = startSession(NOV22);
session.setTargetValue(NOV22, 'Apply to jobs', 6);
await sleep(80);
session.setTargetValue(NOV22, 'Apply to jobs', 5);
await sleep(80);
const finalC2 = stored.get(stepC2.id);
console.log('  with a pause between the taps:');
calls.forEach((w, i) => console.log(`    save ${i + 1}: ${writesText(w)}`));
console.log(`    stored now: versions ${rowsText(finalC2)}; goals row ${finalC2.goalTargetAmount}`);
const restoredC2 = finalC2.rows.length === 0 && finalC2.goalTargetAmount === 5;

// (d) Five quick taps (5 to 10): one save, one version for Nov 29.
const stepD = startSession(NOV22);
for (const v of [6, 7, 8, 9, 10]) {
  session.setTargetValue(NOV22, 'Apply to jobs', v);
}
await sleep(80);
const callsD = calls.length;
const writesD = calls[0];
// Another tap after that save updates the same version.
session.setTargetValue(NOV22, 'Apply to jobs', 9);
await session.flushTargets(NOV22);
const finalD = stored.get(stepD.id);
console.log('\n(d) Five quick taps, 5 to 10');
calls.forEach((w, i) => console.log(`  save ${i + 1}: ${writesText(w)}`));
console.log(`  stored now: versions ${rowsText(finalD)}; goals row ${finalD.goalTargetAmount}; target_changed ${session.changedTargetGoals(NOV22).has('Get hired')}`);
session.clearTargetSession();

// A daily amount shows per day and stores x7; step sizes.
const minutes = goal('Read', { ...daily, unit: 'min', targetAmount: 140, actualStartDate: '2026-11-01' });
const dailyStepper = plan.stepperFor(minutes, NOV29, weekStartsOn);
const dailyState = plan.plannedTargetState(minutes, 21, NOV29, weekStartsOn);
console.log('\nDaily amount (140 min a week = 20 a day)');
console.log(`  stepper shows ${dailyStepper.value} per day; 21 a day stores ${dailyState.goalTargetAmount} a week`);
const ups = [];
for (let v = 18, i = 0; i < 9; i += 1) {
  v = plan.stepUp(v, null);
  ups.push(v);
}
const downs = [];
for (let v = 130, i = 0; i < 9; i += 1) {
  v = plan.stepDown(v);
  downs.push(v);
}
console.log(`  up from 18: ${ups.join(', ')}`);
console.log(`  down from 130: ${downs.join(', ')}`);

checks.push(
  ['target (a): reflected week unchanged, Nov 29 uses the new target', card(reA).result === card(beforeA).result && target(afterA, NOV22) === 5 && target(afterA, NOV29) === 6 && target(afterA, '2026-11-01') === 5 && beforeA.nextWeek === NOV29],
  ['target (b): running week keeps 5, Dec 6 uses 6', beforeB.nextWeek === DEC6 && target(afterB, NOV29) === 5 && target(afterB, DEC6) === 6 && target(afterB, NOV22) === 5],
  ['target (c): up and back down writes nothing', callsC === 0 && !changedC],
  ['target (c): a written change is taken back', restoredC2],
  ['target (d): several taps write one version', callsD === 1 && writesD.upserts.filter((r) => r.effectiveFrom === NOV29).length === 1 && finalD.rows.filter((r) => r.effectiveFrom === NOV29).length === 1],
  ['target: daily shows per day and stores x7', dailyStepper.value === 20 && dailyStepper.perDay && dailyState.goalTargetAmount === 147],
  ['target: step sizes 1 to 20, 5 to 100, then 10', ups.join(',') === '19,20,21,25,30,35,40,45,50' && downs.join(',') === '120,110,100,95,90,85,80,75,70'],
);

// The Steps tab caption must match the Summary's step count for the same goal and week. The
// caption text comes from stepsCaption, the exact function GoalStepsTab renders; the Summary's
// count from getGoalReflection, which the Summary tab renders.
const { stepsCaption, weekSteps } = require(join(out, 'lib/reflect/weekSteps.js'));
const agreeRows = [];
const compare = (label, top, nodes, entriesFor, weekStart, todayFor) => {
  const caption = stepsCaption({ goal: top, nodes, entries: entriesFor, weekStart, weekStartsOn, today: todayFor, nested: false });
  const summary = getGoalReflection({ goal: top, goals: nodes, entries: entriesFor, weekStart, today: todayFor, weekStartsOn });
  const kids = nodes.filter((n) => n.parentId === top.id);
  const outOfPlay = weekSteps(kids, nodes, entriesFor, weekStart, null, weekStartsOn).filter((s) => !s.inWeek);
  const sc = summary.stepCount;
  const same = sc != null && sc.done === caption.done && sc.total === caption.total;
  const status = sc == null ? 'no step count in Summary' : same ? 'AGREE' : outOfPlay.length > 0 ? `differ by design (${outOfPlay.map((s) => s.title).join(', ')} not in play that week)` : 'DISAGREE';
  agreeRows.push({ label, status, ok: status !== 'DISAGREE' });
  console.log(`  ${label}, week of ${weekStart} (${summary.rangeLabel}): caption "${caption.text}" | Summary ${sc ? `"${sc.done} of ${sc.total} steps"` : '—'} | ${status}`);
  return { caption, sc };
};

console.log('\nSteps caption vs Summary count');
// Rich's goal on fixed dates: Nov 15 to 21, viewed on Dec 4.
const waistTop = goal('Reduce waist size (Rich)', { actualStartDate: '2026-11-01', createdDate: '2026-11-01' });
const waistNodes = [
  waistTop,
  goal('Skip lunch dessert ?', { parentId: waistTop.id, ...timesPerWeek(5), actualStartDate: '2026-11-01', createdDate: '2026-11-01' }),
  goal('Workout / Movement', { parentId: waistTop.id, ...daily, actualStartDate: '2026-11-01', createdDate: '2026-11-01' }),
  goal('Djlffyy', { parentId: waistTop.id, actualStartDate: '2026-11-01', createdDate: '2026-11-01' }),
  goal('Skibidy', { parentId: waistTop.id, actualStartDate: '2026-11-01', createdDate: '2026-11-01' }),
];
const rich = compare('Reduce waist size', waistTop, waistNodes, [], '2026-11-15', '2026-12-04');
// What the caption counted before c45674b (one-time steps only), for comparison with the phone.
const oneTimeOnly = waistNodes.filter((n) => n.parentId === waistTop.id && n.plannedDays === null);
console.log(`  before c45674b the caption counted one-time steps only: "0 OF ${oneTimeOnly.length} STEPS DONE"`);

// Every goal fixture with steps, across four weeks.
const sweep = [
  ...goalGoals.filter((g) => g.parentId == null).map((g) => [g, goalGoals, goalEntries]),
  ...goals.filter((g) => g.parentId == null && g.userId === 'me').map((g) => [g, goals, entries]),
];
for (const [top, nodes, ents] of sweep) {
  if (!nodes.some((n) => n.parentId === top.id)) {
    continue;
  }
  for (const week of [E, L, C]) {
    compare(top.title, top, nodes, ents, week, today);
  }
}

checks.push(
  ['caption = Summary: Reduce waist size, Nov 15 to 21 is 0 OF 4', rich.caption.text === '0 OF 4 STEPS DONE' && rich.sc?.done === 0 && rich.sc?.total === 4],
  ['caption = Summary wherever every step is in play that week', agreeRows.every((row) => row.ok)],
);

// Not started (pending) and "No longer needed" (skipped) steps.
console.log('');
console.log('Not started and skipped steps');
const statusTop = goal('Status goal', { userId: 'steps' });
const statusNodes = [
  statusTop,
  goal('Weekly one', { userId: 'steps', parentId: statusTop.id, ...timesPerWeek(3) }),
  goal('Weekly two', { userId: 'steps', parentId: statusTop.id, ...timesPerWeek(2) }),
  goal('One-time active', { userId: 'steps', parentId: statusTop.id }),
  goal('Waiting', { userId: 'steps', parentId: statusTop.id, status: 'pending' }),
  goal('Dropped', { userId: 'steps', parentId: statusTop.id, skippedOn: addDays(E, 1) }),
];
const statusCaption = stepsCaption({ goal: statusTop, nodes: statusNodes, entries: [], weekStart: L, weekStartsOn, today, nested: false });
const statusHub = getWeekReflection({ userId: 'steps', goals: statusNodes, entries: [], today, weekStartsOn, reflections: [], weekStart: L });
const statusRow = statusHub.goals.find((g) => g.id === statusTop.id);
const statusSummary = getGoalReflection({ goal: statusTop, goals: statusNodes, entries: [], weekStart: L, today, weekStartsOn });
const plannedTitles = statusSummary.planned.map((p) => p.title);
const oneCaption = stepsCaption({ goal: statusTop, nodes: [statusTop, statusNodes[3]], entries: [], weekStart: L, weekStartsOn, today, nested: false });
console.log(`  caption "${statusCaption.text}" | hub ${statusHub.stepsDone} of ${statusHub.stepsTotal} | sub-line "${statusRow?.subLine}"`);
console.log(`  Planned this week: ${plannedTitles.join(', ')}`);
console.log(`  one step: "${oneCaption.text}"`);
checks.push(
  ['status: caption counts Not started, not skipped (0 OF 4)', statusCaption.text === '0 OF 4 STEPS DONE'],
  ['status: hub and sub-line leave Not started and skipped out (0 of 3)', statusHub.stepsTotal === 3 && statusRow?.subLine === '0 of 3 steps this week'],
  ['status: Not started and skipped not in Planned this week', !plannedTitles.includes('Waiting') && !plannedTitles.includes('Dropped') && plannedTitles.length === 3],
  ['status: one step reads "0 OF 1 STEP DONE"', oneCaption.text === '0 OF 1 STEP DONE'],
);

// New step status (Add a step) and Not started once progress is logged.
const stepStatus = require(join(out, 'lib/stepStatus.js'));
console.log('');
console.log('Add-step sequence');
const seqTop = goal('Sequence goal', {});
let seqNodes = [seqTop];
const addStep = (title, parentId = seqTop.id) => {
  const status = stepStatus.newStepStatus(parentId, seqNodes, false);
  seqNodes = [...seqNodes, goal(title, { parentId, status })];
  return status;
};
const seq = [];
seq.push(['first step added', addStep('First'), 'active']);
seq.push(['second step added', addStep('Second'), 'pending']);
seq.push(['third step added', addStep('Third'), 'pending']);
seqNodes = seqNodes.map((n) => (n.id === 'First' ? { ...n, status: 'achieved', actualEndDate: today } : n));
seq.push(['First achieved, fourth added', addStep('Fourth'), 'active']);
seq.push(['fifth added (Fourth is Active)', addStep('Fifth'), 'pending']);
seqNodes = seqNodes.map((n) => (n.id === 'Fourth' ? { ...n, skippedOn: today } : n));
seq.push(['Fourth skipped, sixth added', addStep('Sixth'), 'active']);
seq.push(['first sub-step under Second (per parent)', addStep('Second A', 'Second'), 'active']);
seq.push(['repeating step', stepStatus.newStepStatus(seqTop.id, seqNodes, true), 'active']);
for (const [what, got, want] of seq) {
  console.log(`  ${what}: ${stepStatus.STEP_STATUS_LABEL[got]}${got === want ? '' : ` (expected ${stepStatus.STEP_STATUS_LABEL[want]})`}`);
}
const seqCaption = stepsCaption({ goal: seqTop, nodes: seqNodes, entries: [], weekStart: C, weekStartsOn, today, nested: true });
console.log(`  Steps tab caption: "${seqCaption.text}" (Fourth is No longer needed and left out; Second counts through its sub-step)`);

console.log('');
console.log('Not started after progress');
const fresh = goal('Fresh step', { parentId: seqTop.id, status: 'pending' });
const logged = [{ id: 'x1', goalId: 'Fresh step', entryDate: today, value: null, createdAt: `${today}T09:00:00Z` }];
const estimated = { ...fresh, progressPct: 20 };
const np = [
  ['nothing logged', stepStatus.canSetNotStarted(fresh, []), true],
  ['an entry logged', stepStatus.canSetNotStarted(fresh, logged), false],
  ['a 20% estimate', stepStatus.canSetNotStarted(estimated, []), false],
];
for (const [what, got] of np) {
  console.log(`  ${what}: Not started ${got ? 'can be picked' : 'is shown disabled'}`);
}
checks.push(
  ['new steps: Active, Not started, Not started, then Active after the first is achieved', seq.every(([, got, want]) => got === want)],
  ['new steps: caption leaves the skipped step out', seqCaption.text === '1 OF 5 DONE'],
  ['Not started is disabled once progress is logged', np.every(([, got, want]) => got === want)],
);

// Home's "Last week's reflection is waiting" banner.
const { lastWeekWaiting } = require(join(out, 'lib/reflect/weekReflect.js'));
console.log('');
console.log("Home banner (last week's reflection)");
const bannerCases = [
  ['goals active last week, not reflected', { goals, userId: 'me', lastWeekCompletedAt: null }, L],
  ['last week reflected', { goals, userId: 'me', lastWeekCompletedAt: `${L}T20:00:00Z` }, null],
  ['no goal active last week', { goals: [goal('New this week', { userId: 'fresh', actualStartDate: C, createdDate: C })], userId: 'fresh', lastWeekCompletedAt: null }, null],
];
for (const [what, input, want] of bannerCases) {
  const got = lastWeekWaiting({ ...input, today, weekStartsOn });
  console.log(`  ${what}: ${got ? `shows (week of ${got})` : 'hidden'}`);
  checks.push([`banner: ${what}`, got === want]);
}

// Wrap up's NEXT WEEK lines (slice 11c-2): target up and down, a daily amount, a step started,
// a step added, an estimate, no change, and a goal created from Wrap up.
const wrap = require(join(out, 'lib/reflect/wrapChanges.js'));
const W = NOV22;
session.clearTargetSession();
wrap.clearWrapChanges();
const begin = (goalId, step) =>
  session.beginTargetSession({ weekStart: W, goalId, step, effectiveFrom: NOV29, weekStartsOn });
const upStep = goal('Apply to jobs', { parentId: 'Get hired', ...timesPerWeek(5), actualStartDate: '2026-11-01' });
const downStep = goal('Run', { parentId: 'Get fit', ...timesPerWeek(4), actualStartDate: '2026-11-01' });
const sameStep = goal('Stretch', { parentId: 'Get fit', ...timesPerWeek(3), actualStartDate: '2026-11-01' });
const readStep = goal('Read', { parentId: 'Read more', ...daily, unit: 'min', targetAmount: 140, actualStartDate: '2026-11-01' });
begin('Get hired', upStep);
begin('Get fit', downStep);
begin('Get fit', sameStep);
begin('Read more', readStep);
session.setTargetValue(W, 'Apply to jobs', 6);
session.setTargetValue(W, 'Run', 3);
session.setTargetValue(W, 'Stretch', 4);
session.setTargetValue(W, 'Stretch', 3); // back to where it started: no line
session.setTargetValue(W, 'Read', 25);
wrap.recordWrapChange(W, { kind: 'started', goalId: 'Get hired', stepId: 'Update resume', title: 'Update resume' });
wrap.recordWrapChange(W, { kind: 'added', goalId: 'Get fit', stepId: 'new-1', title: 'Sign up for a 5K' });
wrap.recordWrapChange(W, { kind: 'estimate', goalId: 'Learn Spanish', pct: 30 });
wrap.recordWrapChange(W, { kind: 'estimate', goalId: 'Learn Spanish', pct: 35.4 }); // a later estimate replaces it
wrap.recordWrapChange(W, { kind: 'newGoal', goalId: 'new-goal', title: 'Learn guitar' });
wrap.recordWrapChange('2026-11-15', { kind: 'started', goalId: 'Get hired', stepId: 'x', title: 'Other week' });
const hubGoals = [
  { id: 'Get hired', title: 'Get hired' },
  { id: 'Get fit', title: 'Get fit' },
  { id: 'Read more', title: 'Read more' },
  { id: 'Learn Spanish', title: 'Learn Spanish' },
  { id: 'Call mom', title: 'Call mom' },
];
const wrapRows = wrap.wrapUpRows(hubGoals, wrap.wrapChangesFor(W), session.targetChangesFor(W));
console.log('');
console.log('Wrap up, NEXT WEEK (week of Nov 22)');
for (const row of wrapRows) {
  console.log(`  ${row.title}`);
  for (const line of row.lines) {
    console.log(`    ${line.text}${line.muted ? '  (muted)' : ''}`);
  }
}
const linesOf = (id) => (wrapRows.find((r) => r.id === id)?.lines ?? []).map((l) => l.text).join(' | ');
session.clearTargetSession(W);
wrap.clearWrapChanges(W);
const afterClear = wrap.wrapUpRows(hubGoals, wrap.wrapChangesFor(W), session.targetChangesFor(W));
checks.push(
  ['wrap: target up', linesOf('Get hired').includes('Apply to jobs: now 6 a week')],
  ['wrap: target down', linesOf('Get fit').includes('Run: now 3 a week')],
  ['wrap: target moved and back shows nothing', !linesOf('Get fit').includes('Stretch')],
  ['wrap: daily amount per day', linesOf('Read more') === 'Read: now 25 a day'],
  ['wrap: started', linesOf('Get hired').includes('Update resume: started')],
  ['wrap: added', linesOf('Get fit').includes('Sign up for a 5K: added')],
  ['wrap: estimate (latest, rounded)', linesOf('Learn Spanish') === 'Estimate: now 35%'],
  ['wrap: no change is muted', linesOf('Call mom') === 'No change' && wrapRows.find((r) => r.id === 'Call mom').lines[0].muted],
  ['wrap: new goal gets its own last row', wrapRows[wrapRows.length - 1].title === 'Learn guitar' && linesOf('new-goal') === 'New goal'],
  ['wrap: other weeks are kept apart', !wrapRows.some((r) => r.lines.some((l) => l.text.includes('Other week')))],
  ['wrap: cleared on Finish or hub close', afterClear.every((r) => r.lines.length === 1 && r.lines[0].text === 'No change') && afterClear.length === hubGoals.length],
);

// Past weeks (slice 11d): the changes array saved at Finish, read back, and "What you decided".
const past = require(join(out, 'lib/reflect/pastReflect.js'));
const NOV15 = '2026-11-15';
const SAVED = '2026-11-22';
const findJob = goal('Find a job', { actualStartDate: '2026-11-01', createdDate: '2026-11-01' });
const jobSteps = [
  goal('Apply', { parentId: 'Find a job', ...timesPerWeek(5), actualStartDate: '2026-11-01' }),
  goal('Network', { parentId: 'Find a job', ...timesPerWeek(3), actualStartDate: '2026-11-01' }),
  goal('Send cover letter', { parentId: 'Find a job', actualStartDate: '2026-11-01' }),
  goal('Call recruiter', { parentId: 'Find a job', status: 'achieved', actualStartDate: '2026-11-01', actualEndDate: '2026-11-18' }),
];
const jobNodes = [findJob, ...jobSteps];
const jobEntries = [...logs('Apply', NOV15, [1, 3]), ...logs('Network', NOV15, [0, 2, 4])];
// What Wrap up held at Finish, as Wrap up records it.
wrap.clearWrapChanges();
wrap.recordWrapChange(NOV15, { kind: 'started', goalId: 'Find a job', stepId: 'Portfolio', title: 'Portfolio' });
wrap.recordWrapChange(NOV15, { kind: 'added', goalId: 'Find a job', stepId: 'Practice interview', title: 'Practice interview' });
const finishTargets = [{ goalId: 'Find a job', stepId: 'Apply', title: 'Apply', value: 6, perDay: false, unit: null, effectiveFrom: SAVED }];
const checkin = {
  goal_id: 'Find a job',
  week_pct: 50,
  target_changed: true,
  changes: wrap.savedChangesFor('Find a job', wrap.wrapChangesFor(NOV15), finishTargets),
};
const stored2 = JSON.parse(JSON.stringify([checkin, { maya: true }]));
const readBack = wrap.asSavedChanges(stored2[0].changes);
console.log('');
console.log('Saved goal_checkins entry (as stored):');
console.log('  ' + JSON.stringify(stored2[0]));
const roundTrip = JSON.stringify(readBack) === JSON.stringify(checkin.changes);
console.log(`  read back equal: ${roundTrip}; an older entry without changes reads as ${wrap.asSavedChanges(undefined)}`);
const jobPast = getGoalReflection({ goal: findJob, goals: jobNodes, entries: jobEntries, weekStart: NOV15, today: DEC4, weekStartsOn, savedOn: SAVED, past: true });
const decided = past.decidedRows({ goalId: findJob.id, goalTitle: findJob.title, planned: jobPast.planned, changes: readBack });
console.log('');
console.log('Past goal screen, Find a job, Nov 15 to 21 (saved Nov 22)');
console.log(`  That week: "${jobPast.comment}"`);
for (const item of jobPast.planned) {
  const shown = item.kind === 'repeating' ? item.result : item.kind === 'oneTime' ? (item.state === 'done' ? 'Done' : 'Not done') : '';
  console.log(`  THAT WEEK  ${item.title}: ${shown}`);
}
for (const row of decided) {
  console.log(`  DECIDED    ${row.title}: ${row.lines.join(' / ')}`);
}
const decidedOf = (id) => decided.find((r) => r.id === id)?.lines.join(' / ') ?? null;
const v1Rows = past.decidedRows({ goalId: findJob.id, goalTitle: findJob.title, planned: jobPast.planned, changes: null });
console.log(`  a reflection saved before 11d: What you decided ${v1Rows === null ? 'left out' : 'SHOWN'}`);
const spanish = goal('Learn Spanish', { progressPct: 35, actualStartDate: '2026-11-01' });
const spanishPast = getGoalReflection({ goal: spanish, goals: [spanish], entries: [], weekStart: NOV15, today: DEC4, weekStartsOn, savedOn: SAVED, past: true });
const spanishRows = past.decidedRows({ goalId: spanish.id, goalTitle: spanish.title, planned: spanishPast.planned, changes: [{ kind: 'estimate', pct: 35 }] });
console.log(`  Learn Spanish: ${spanishRows.map((r) => `${r.title}: ${r.lines.join(' / ')}`).join(' | ')}`);
console.log(`  footer: "${past.savedLine('Nov 22')}"`);
checks.push(
  ['past: changes array round trip', roundTrip && stored2[0].week_pct === 50 && stored2[0].target_changed === true],
  ['past: older reflection has no changes, section left out', wrap.asSavedChanges(undefined) === null && v1Rows === null],
  ['past: changed target shows the final value', decidedOf('Apply') === "Next week's target: 6"],
  ['past: unchanged target says no change', decidedOf('Network') === "Next week's target: 3, no change"],
  ['past: open one-time step not done is Carried over', decidedOf('Send cover letter') === past.CARRIED_OVER],
  ['past: one-time step done that week is not carried over', decidedOf('Call recruiter') === null],
  ['past: Started and Added', decidedOf('Portfolio') === 'Started' && decidedOf('Practice interview') === 'Added'],
  ['past: estimate', spanishRows.length === 1 && spanishRows[0].lines[0] === 'Estimate: now 35%'],
  ['past: comment points to nothing below', !/below/.test(jobPast.comment) && !/below/.test(spanishPast.comment)],
);

console.log('');
let failed = 0;
for (const [name, ok] of checks) {
  if (!ok) {
    failed += 1;
  }
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`);
}
rmSync(out, { recursive: true, force: true });
if (failed > 0) {
  console.error(`${failed} failed`);
  process.exit(1);
}
console.log('All passed');
