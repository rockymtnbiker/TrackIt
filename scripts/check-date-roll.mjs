// Checks the target-date wheel's roll-forward and day clamp (src/lib/dateRollForward.ts).
// Run from the project folder: node scripts/check-date-roll.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const out = mkdtempSync(join(tmpdir(), 'date-roll-'));
execFileSync(
  process.execPath,
  [
    'node_modules/typescript/bin/tsc',
    '--ignoreConfig',
    '--rootDir', 'src',
    '--outDir', out,
    '--module', 'commonjs',
    '--target', 'es2020',
    '--strict',
    'src/lib/dateRollForward.ts',
  ],
  { stdio: 'inherit' },
);
const require = createRequire(import.meta.url);
const { rollForward, clampedDate, firstDayOfYear } = require(join(out, 'lib/dateRollForward.js'));

const show = (date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const day = (y, m, d) => new Date(y, m - 1, d);
const today = day(2026, 12, 4);
const tomorrow = day(2026, 12, 5);

const cases = [
  ['Feb picked (Feb 4, 2026), earliest today', rollForward(day(2026, 2, 4), today), '2027-02-04'],
  ['Jan picked (Jan 4, 2026), earliest today', rollForward(day(2026, 1, 4), today), '2027-01-04'],
  ['Dec picked (Dec 4, 2026), earliest today', rollForward(day(2026, 12, 4), today), '2026-12-04'],
  ['Nov picked (Nov 4, 2026), earliest today', rollForward(day(2026, 11, 4), today), '2027-11-04'],
  ['Dec 2, 2026 (day moved back), earliest today', rollForward(day(2026, 12, 2), today), '2027-12-02'],
  ['Dec 4, 2026, earliest tomorrow (sheet 55)', rollForward(day(2026, 12, 4), tomorrow), '2027-12-04'],
  ['Later year kept (Mar 10, 2029)', rollForward(day(2029, 3, 10), today), '2029-03-10'],
  ['Feb 29 in 2027 (not a leap year)', clampedDate(2027, 1, 29), '2027-02-28'],
  ['Feb 29 in 2028 (leap year)', clampedDate(2028, 1, 29), '2028-02-29'],
  ['Feb 30 in 2028', clampedDate(2028, 1, 30), '2028-02-29'],
  ['Feb 29, 2024 rolled past today', rollForward(day(2024, 2, 29), today), '2027-02-28'],
  ['Year wheel starts Jan 1 of this year', firstDayOfYear(today), '2026-01-01'],
];

let failed = 0;
for (const [label, got, want] of cases) {
  const ok = show(got) === want;
  failed += ok ? 0 : 1;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label.padEnd(46)} ${show(got)}${ok ? '' : ` (want ${want})`}`);
}
rmSync(out, { recursive: true, force: true });
console.log(failed === 0 ? 'All checks passed.' : `${failed} check(s) failed.`);
process.exitCode = failed === 0 ? 0 : 1;
