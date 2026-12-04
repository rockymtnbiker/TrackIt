// Checks the Reflect hub's week math and system line (src/lib/reflect/weekReflect.ts) on fixture
// goals: last week, a full week, the current week, an earlier week, and a week with no steps.
// Also the Steps tab caption count, which shares its step counter with the hub.
// Run from the project folder: node scripts/check-week-reflect.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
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
  ['last week later arrow greyed', results[last].canGoLater === false],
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
