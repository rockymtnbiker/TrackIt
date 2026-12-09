// Checks that the screen-name field keeps every letter a-z and A-Z, the digits 0-9 and "_", and
// drops only spaces (src/lib/screenNameInput.ts). Run from the project folder:
// node scripts/check-screen-name-input.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const out = mkdtempSync(join(tmpdir(), 'screen-name-input-'));
try {
  execFileSync(
    process.execPath,
    [
      'node_modules/typescript/bin/tsc',
      '--ignoreConfig',
      '--rootDir', 'src',
      '--outDir', out,
      '--module', 'commonjs',
      '--target', 'es2020',
      '--noResolve',
      '--noCheck',
      'src/lib/screenNameInput.ts',
    ],
    { stdio: 'inherit' },
  );
  const require = createRequire(import.meta.url);
  const { cleanScreenNameInput } = require(join(out, 'lib/screenNameInput.js'));

  const keep = 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_';
  let failures = 0;
  for (const char of keep) {
    const typed = `a${char}b`;
    if (cleanScreenNameInput(typed) !== typed) {
      console.error(`FAIL: "${char}" is dropped`);
      failures += 1;
    }
  }
  if (cleanScreenNameInput(' Sam s ') !== 'Sams') {
    console.error('FAIL: spaces are not dropped');
    failures += 1;
  }
  if (failures) {
    process.exitCode = 1;
  } else {
    console.log(`OK: all ${keep.length} letters, digits and "_" kept; spaces dropped.`);
  }
} finally {
  rmSync(out, { recursive: true, force: true });
}
