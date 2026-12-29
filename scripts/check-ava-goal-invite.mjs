// Checks the invitation card in Ava's goal chat and the way back to the chat (slice 15a2-11):
// src/lib/avaInvite.ts, startCoachBooking.ts and src/navigation/avaChatReturn.ts. Offline: the calls he
// has are fakes; the navigation state is React Navigation's own. How it looks is checked on the phone.
// Run from the project folder: node scripts/check-ava-goal-invite.mjs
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
const out = mkdtempSync(join(tmpdir(), 'ava-goal-invite-'));
const FILES = ['avaInvite', 'startCoachBooking'];
execFileSync(
  process.execPath,
  [
    tsc,
    '--ignoreConfig', '--rootDir', 'src', '--outDir', out,
    '--module', 'commonjs', '--target', 'es2020',
    // Only the files the check runs; types are already checked by `npx tsc --noEmit`.
    '--noResolve', '--noCheck',
    ...FILES.map((name) => `src/lib/${name}.ts`),
    'src/constants/coach.ts',
    'src/constants/maya/goalChat.ts',
    'src/navigation/avaChatReturn.ts',
  ],
  { stdio: 'inherit', cwd: fileURLToPath(new URL('..', import.meta.url)) },
);

globalThis.__DEV__ = true;
let history;
let weekFull;
let went;
const { StackActions, StackRouter } = require('@react-navigation/routers');
const STUBS = {
  './coachBookingApi': { getMyCoachHistory: async () => { if (!history) throw new Error('offline'); return history; }, isCoachWeekFull: async () => weekFull },
  '../navigation/navigationRef': { navigationRef: { isReady: () => true, navigate: (_tab, to) => went.push(to) } },
  '@react-navigation/native': { StackActions },
};
const load = Module._load;
Module._load = (request, ...rest) => STUBS[request] ?? load(request, ...rest);

const { bookableCall, inviteChoices } = require(join(out, 'lib/avaInvite.js'));
const { coachBookingStart, startCoachBooking } = require(join(out, 'lib/startCoachBooking.js'));
const { returnToAvaChat } = require(join(out, 'navigation/avaChatReturn.js'));

const labels = (...args) => inviteChoices(...args).map(({ label }) => label);
const source = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');

/** A stack with these screens open, the last on top. */
function stack(...routes) {
  const router = StackRouter({});
  let state = { type: 'stack', stale: false, key: 'stack', index: routes.length - 1, preloadedRoutes: [], routeNames: routes.map(({ name }) => name), routes: routes.map((route) => ({ key: `${route.name}-key`, ...route })) };
  return {
    getState: () => state,
    dispatch: (action) => { state = router.getStateForAction(state, action, { routeNames: state.routeNames, routeParamList: {}, routeGetIdList: {} }); },
  };
}

const CHECKS = {
  'a finished choice is gone, and with none left there is no card': () => {
    assert.deepEqual(labels('first', []), ['Invite a partner', 'Book a coach call']);
    assert.deepEqual(labels('first', ['invite']), ['Book a coach call']);
    assert.deepEqual(labels('follow_up', ['coach']), ['Invite a partner']);
    assert.deepEqual(labels('first', ['coach', 'invite']), []);
    assert.deepEqual(labels(null, ['invite']), []);
  },
  'the coach button is hidden for under 18, and when he cannot book': () => {
    assert.equal(bookableCall(false, 'none'), null);
    assert.equal(bookableCall(false, 'past'), null);
    assert.equal(bookableCall(true, 'upcoming'), null);
    assert.equal(bookableCall(true, null), null);
    assert.deepEqual([bookableCall(true, 'none'), bookableCall(true, 'past')], ['first', 'follow_up']);
    assert.deepEqual(labels(null, []), ['Invite a partner']);
  },
  'the invite creates an invite with no goal': () => {
    assert.match(source('screens/InvitePartnerScreen.tsx'), /createPartnerInvite\(trimmedName\)/);
  },
  'booking starts on the right screen, with this goal chosen': async () => {
    const start = (kind, preselectGoalIds) => ({ screen: 'CoachBooking', params: { kind, preselectGoalIds } });
    history = { kind: 'none' };
    assert.deepEqual(await coachBookingStart('a'), start('first', ['a']));
    history = null;
    assert.deepEqual(await coachBookingStart('a'), start('first', ['a']));
    history = { kind: 'past', last: { goalId: 'old' } };
    assert.deepEqual(await coachBookingStart('a'), start('follow_up', ['a', 'old']));
    history = { kind: 'upcoming' };
    assert.deepEqual(await coachBookingStart('a'), { screen: 'booked' });
    history = { kind: 'none' };
    weekFull = true;
    assert.deepEqual(await coachBookingStart('a'), { screen: 'CoachWeekFull' });
    assert.deepEqual(went, []);
  },
  'everywhere else booking still opens in People': async () => {
    history = { kind: 'none' };
    await startCoachBooking('a');
    history = { kind: 'upcoming' };
    await startCoachBooking();
    assert.deepEqual(went, [{ screen: 'CoachBooking', params: { kind: 'first', preselectGoalIds: ['a'] } }, { screen: 'CommunityMain' }]);
  },
  'back from Invite or booking: the same chat screen, told what he finished': () => {
    const chat = { name: 'CreateGoal', key: 'chat', params: { fromWrapUp: '2026-12-21' } };
    let nav = stack({ name: 'WrapUp' }, chat, { name: 'InvitePartner' });
    assert.equal(returnToAvaChat(nav, 'invite'), true);
    assert.deepEqual(nav.getState().routes.map(({ key }) => key), ['WrapUp-key', 'chat']);
    assert.deepEqual(nav.getState().routes[1].params, { fromWrapUp: '2026-12-21', completed: 'invite' });
    nav = stack({ name: 'TodayMain' }, { ...chat, params: undefined }, { name: 'CoachBooking' }, { name: 'CoachBooked' });
    assert.equal(returnToAvaChat(nav, 'coach'), true);
    assert.deepEqual([nav.getState().routes.length, nav.getState().routes[1].key, nav.getState().routes[1].params], [2, 'chat', { completed: 'coach' }]);
    nav = stack({ name: 'TodayMain' }, chat, { name: 'CoachWeekFull' });
    returnToAvaChat(nav);
    assert.deepEqual(nav.getState().routes[1].params, chat.params);
  },
  'opened from People, there is no chat to go back to': () => {
    const nav = stack({ name: 'CommunityMain' }, { name: 'InvitePartner' });
    assert.equal(returnToAvaChat(nav, 'invite'), false);
    assert.equal(nav.getState().routes.length, 2);
  },
  'every screen he can open from the chat is in the stacks that hold it': () => {
    const tabs = source('navigation/TabNavigator.tsx');
    for (const name of ['CreateGoal', 'InvitePartner', 'CoachBooking', 'CoachWeekFull', 'CoachPickTime', 'CoachBooked']) {
      assert.equal(tabs.match(new RegExp(`<TodayStack\\.Screen\\s+name="${name}"`, 'g'))?.length, 2, name);
    }
  },
};

let failed = 0;
for (const [name, check] of Object.entries(CHECKS)) {
  went = [];
  weekFull = false;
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
