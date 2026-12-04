// Checks how Home shows an Achieved goal in the week before, the week of and the week after it
// was achieved (src/lib/homeWeek.ts). Run from the project folder: node scripts/check-home-week.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const out = mkdtempSync(join(tmpdir(), 'home-week-'));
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
    'src/lib/homeWeek.ts',
    'src/lib/goalStatus.ts',
    'src/lib/week.ts',
    'src/lib/localDate.ts',
    'src/utils/date.ts',
  ],
  { stdio: 'inherit' },
);
const require = createRequire(import.meta.url);
const { nodesForWeek, achievedInWeekOf } = require(join(out, 'lib/homeWeek.js'));
const { statusFromDb } = require(join(out, 'lib/goalStatus.js'));

// Week starts Sunday. Achieved Wed Dec 2, 2026 (week Nov 29 – Dec 5).
const weekStart = 0;
const goal = (id, extra) => ({
  id,
  parentId: null,
  title: id,
  actualStartDate: '2026-11-01',
  actualEndDate: '2026-12-02',
  skippedOn: null,
  ...extra,
});
const goals = [
  // Repeating, saved by build 3 as 'done'.
  goal('repeating', { status: statusFromDb('done'), repeatPeriod: 'week' }),
  // One time, saved as 'achieved'.
  goal('oneTime', { status: statusFromDb('achieved'), repeatPeriod: null }),
  // A goal with a step left open ("Leave them").
  goal('withSteps', { status: statusFromDb('done'), repeatPeriod: null }),
  goal('step', { parentId: 'withSteps', status: 'active', actualEndDate: null, repeatPeriod: null }),
];

const weeks = { 'week before': '2026-11-25', 'achievement week': '2026-12-04', 'week after': '2026-12-09' };
const expect = {
  'week before': { card: 'normal', step: true },
  'achievement week': { card: 'Achieved badge', step: false },
  'week after': { card: 'not shown', step: false },
};

let failed = 0;
for (const [label, day] of Object.entries(weeks)) {
  const view = nodesForWeek(goals, day, weekStart);
  for (const id of ['repeating', 'oneTime', 'withSteps']) {
    const shown = view.find((item) => item.id === id);
    const card = !shown
      ? 'not shown'
      : achievedInWeekOf(shown, day, weekStart)
        ? 'Achieved badge'
        : shown.status === 'active'
          ? 'normal'
          : `unexpected (${shown.status})`;
    const ok = card === expect[label].card;
    failed += ok ? 0 : 1;
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${label.padEnd(16)} ${id.padEnd(10)} ${card}`);
  }
  const stepShown = view.some((item) => item.id === 'step');
  const ok = stepShown === expect[label].step;
  failed += ok ? 0 : 1;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label.padEnd(16)} step       ${stepShown ? 'shown' : 'hidden'}`);
}
rmSync(out, { recursive: true, force: true });
console.log(failed === 0 ? 'All checks passed.' : `${failed} check(s) failed.`);
process.exitCode = failed === 0 ? 0 : 1;
