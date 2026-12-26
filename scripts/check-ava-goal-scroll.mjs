// Checks where Ava's chat scrolls (slice 15a2-8): src/lib/chatAnchor.ts. Offline: the scroll view is
// a fake that clamps like iOS. How it looks and the measuring are checked on the phone.
// Run from the project folder: node scripts/check-ava-goal-scroll.mjs
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
// Resolved, not a fixed path: in a git worktree node_modules is further up.
const tsc = join(require.resolve('typescript/package.json'), '../bin/tsc');
const out = mkdtempSync(join(tmpdir(), 'ava-goal-scroll-'));
execFileSync(
  process.execPath,
  [
    tsc,
    '--ignoreConfig', '--rootDir', 'src', '--outDir', out,
    '--module', 'commonjs', '--target', 'es2020',
    '--noResolve', '--noCheck',
    'src/lib/chatAnchor.ts',
  ],
  { stdio: 'inherit', cwd: fileURLToPath(new URL('..', import.meta.url)) },
);
const { createChatAnchor, turnOffset } = require(join(out, 'lib/chatAnchor.js'));

const VIEW = 500;
const GAP = 8;

/** A chat with a thread of the given height, opened at its end. */
function open(height = 1000) {
  const screen = { y: 0, view: VIEW, content: height, more: false };
  const anchor = createChatAnchor({
    scrollTo: (to) => {
      screen.y = Math.min(Math.max(0, to), Math.max(0, screen.content - screen.view));
      anchor.onScroll(screen.y);
      anchor.onScrollEnd();
    },
    onMore: (more) => { screen.more = more; },
  });
  const chat = {
    screen,
    anchor,
    content: (next, editing) => { screen.content = next; anchor.onContent(next, editing); },
    viewport: (next, editing) => { screen.view = next; anchor.onViewport(next, editing); },
    drag: (y) => { anchor.onDrag(); screen.y = y; anchor.onScroll(y); anchor.onDragEnd(); anchor.onScrollEnd(); },
    send: () => { anchor.follow(); chat.content(screen.content + 100); },
    /** Her message starts at top; the thread is then next high. */
    reply: (top, next) => {
      anchor.expectReply();
      anchor.replyAt(top, next);
      if (next !== screen.content) chat.content(next);
    },
  };
  chat.viewport(VIEW);
  chat.content(height);
  return chat;
}

const CHECKS = {
  'the shared rule: top of a long turn, bottom of one that fits': () => {
    assert.deepEqual(turnOffset(900, 2000, VIEW), { y: 900, fits: false });
    assert.deepEqual(turnOffset(1600, 2000, VIEW), { y: 1500, fits: true });
    assert.deepEqual(turnOffset(1500, 2000, VIEW), { y: 1500, fits: true });
    assert.deepEqual(turnOffset(10, 300, VIEW), { y: 0, fits: true });
  },
  'opens at the end': () => {
    const { screen } = open();
    assert.equal(screen.y, 500);
    assert.equal(screen.more, false);
  },
  'his message: the end is in view': () => {
    const chat = open();
    chat.drag(100);
    chat.send();
    assert.equal(chat.screen.y, 600);
    assert.equal(chat.screen.more, false);
  },
  'a long reply anchors to its top, with ↓': () => {
    const chat = open();
    chat.send();
    chat.reply(1040, 1900);
    assert.equal(chat.screen.y, 1040 - GAP);
    assert.equal(chat.screen.more, true);
  },
  'a short reply shows the bottom, without ↓': () => {
    const chat = open();
    chat.send();
    chat.reply(1040, 1200);
    assert.equal(chat.screen.y, 700);
    assert.equal(chat.screen.more, false);
  },
  'a reply as high as the typing dots, so no new size comes': () => {
    const chat = open();
    chat.send();
    chat.reply(1040, 1100);
    assert.equal(chat.screen.y, 600);
    chat.content(1500);
    assert.equal(chat.screen.y, 600);
  },
  'nothing moves before the reply is measured': () => {
    const chat = open();
    chat.send();
    chat.anchor.expectReply();
    chat.content(1900);
    assert.equal(chat.screen.y, 600);
    chat.anchor.replyAt(1040, 1900);
    assert.equal(chat.screen.y, 1032);
  },
  'a short reply with a summary that does not fit anchors to the reply': () => {
    const chat = open();
    chat.send();
    chat.reply(1040, 1100 + 600);
    assert.equal(chat.screen.y, 1032);
  },
  'a summary appearing or changing does not move the scroll': () => {
    for (const height of [1900, 1200]) {
      const chat = open();
      chat.send();
      chat.reply(1040, height);
      const { y } = chat.screen;
      chat.content(height + 600);
      assert.equal(chat.screen.y, y);
      assert.equal(chat.screen.more, true);
      chat.content(height + 550);
      assert.equal(chat.screen.y, y);
    }
  },
  '↓ goes to the bottom and hides; it comes back when he scrolls up': () => {
    const chat = open();
    chat.send();
    chat.reply(1040, 1900);
    chat.drag(1200);
    assert.equal(chat.screen.more, true);
    chat.anchor.jump();
    assert.equal(chat.screen.y, 1400);
    assert.equal(chat.screen.more, false);
    chat.drag(1300);
    assert.equal(chat.screen.more, true);
    chat.drag(1400);
    assert.equal(chat.screen.more, false);
  },
  'the keyboard: the bottom stays in view, a long reply stays where it is': () => {
    const short = open();
    short.viewport(200);
    assert.equal(short.screen.y, 800);
    const long = open();
    long.send();
    long.reply(1040, 1900);
    long.viewport(200);
    assert.equal(long.screen.y, 1032);
    long.viewport(VIEW);
    assert.equal(long.screen.y, 1032);
  },
  'a scroll cut short by the keyboard is finished once it is up': () => {
    const chat = open();
    // The layout event arrives while the scroll view still has its old height.
    chat.anchor.onViewport(200);
    assert.equal(chat.screen.y, 500);
    chat.screen.view = 200;
    chat.anchor.settle();
    assert.equal(chat.screen.y, 800);
  },
  'nothing moves the thread while his finger is on it': () => {
    const chat = open();
    chat.viewport(200);
    assert.equal(chat.screen.y, 800);
    chat.anchor.onDrag();
    chat.screen.y = 795;
    chat.anchor.onScroll(795);
    // The keyboard goes away under his finger, and she reaches the limit.
    chat.viewport(VIEW);
    chat.anchor.follow();
    chat.content(1100);
    chat.anchor.settle();
    assert.equal(chat.screen.y, 795);
    chat.anchor.onDragEnd();
    chat.drag(100);
    assert.equal(chat.screen.y, 100);
    chat.anchor.settle();
    assert.equal(chat.screen.y, 100);
  },
  'editing a line: only the line moves the scroll': () => {
    const chat = open();
    chat.anchor.hold();
    chat.viewport(200, true);
    assert.equal(chat.screen.y, 500);
    chat.anchor.revealBy(60);
    assert.equal(chat.screen.y, 560);
    chat.content(1020, true);
    chat.anchor.settle();
    assert.equal(chat.screen.y, 560);
  },
  'Save moves nothing; her closing message anchors to its top, buttons under it': () => {
    const chat = open();
    chat.send();
    chat.reply(1040, 1900);
    chat.anchor.jump();
    chat.drag(1380);
    chat.anchor.hold();
    chat.content(1910);
    assert.equal(chat.screen.y, 1380);
    chat.reply(1850, 2600);
    assert.equal(chat.screen.y, 1842);
    assert.equal(chat.screen.more, true);
  },
  'a thread that gets shorter leaves no empty space at the end': () => {
    const chat = open();
    chat.content(900);
    assert.equal(chat.screen.y, 400);
  },
};

try {
  for (const [name, check] of Object.entries(CHECKS)) {
    check();
    console.log(`ok  ${name}`);
  }
  console.log(`${Object.keys(CHECKS).length} checks passed`);
} finally {
  rmSync(out, { recursive: true, force: true });
}
