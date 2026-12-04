// Checks the 7 day streak badge rule (src/lib/dayStreak.ts): 6 days in a row is not enough,
// 7 is, and a missed day starts the count again. Run from the project folder:
// node scripts/check-day-streak.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const out = mkdtempSync(join(tmpdir(), 'day-streak-'));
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
    'src/lib/dayStreak.ts',
    'src/constants/badges.ts',
    'src/utils/streak.ts',
    'src/lib/localDate.ts',
    'src/utils/date.ts',
  ],
  { stdio: 'inherit' },
);
const require = createRequire(import.meta.url);
const { earnedDayStreak } = require(join(out, 'lib/dayStreak.js'));

// Consecutive days starting Nov 1, 2026.
const days = (from, count) =>
  Array.from({ length: count }, (_, i) => `2026-11-${String(from + i).padStart(2, '0')}`);

const cases = [
  ['no logs', [], false],
  ['6 days in a row', days(1, 6), false],
  ['7 days in a row', days(1, 7), true],
  ['7 days, several logs a day, out of order', [...days(1, 7), ...days(3, 2)].reverse(), true],
  ['6 days, a gap, then 6 days', [...days(1, 6), ...days(8, 6)], false],
  ['3 days, a gap, then 7 days', [...days(1, 3), ...days(5, 7)], true],
  ['7 days across a month end', ['2026-10-29', '2026-10-30', '2026-10-31', ...days(1, 4)], true],
];

let failed = 0;
for (const [name, dates, expected] of cases) {
  const actual = earnedDayStreak(dates);
  const ok = actual === expected;
  if (!ok) {
    failed += 1;
  }
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${actual}`);
}
rmSync(out, { recursive: true, force: true });
if (failed > 0) {
  console.error(`${failed} failed`);
  process.exit(1);
}
console.log('All passed');
