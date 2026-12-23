// Checks what happens when Ava's goal is first ready to save (supabase/functions/maya-goal/core.ts):
// her own message shows, the fixed line is only a fallback, and the why can be empty.
// Offline: OpenAI's replies are fake and no key is needed. Run from the project folder:
// node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON scripts/check-maya-ready.mjs
import assert from 'node:assert/strict';

const { askMaya, CONFIRM_MESSAGE, EMPTY_FIELDS, EMPTY_MESSAGE, EMPTY_READY_MESSAGE } = await import(
  new URL('../supabase/functions/maya-goal/core.ts', import.meta.url).href
);

const FIELDS = { ...EMPTY_FIELDS, name: 'Read 10 pages a day', type: 'repeats', amount: 10, unit: 'pages', period: 'day' };
const OWN = 'Read 10 pages a day, every day. Take a look, adjust anything that’s off, and save it when it feels right.';
const fake = (over = {}) => ({
  message: OWN,
  fields: FIELDS,
  readyToConfirm: true,
  showSuccessTeamChoice: false,
  crisis: false,
  ...over,
});
const FAILS = { status: 400 };
const CUT_OFF = { cutOff: true };

/** Asks with these fake replies, in order. Every one must be used, and no more. */
async function ask(replies, { text = 'Every day', ...request } = {}) {
  const left = [...replies];
  globalThis.fetch = async () => {
    assert.ok(left.length, 'more calls than expected');
    const next = left.shift();
    if (next.status) return new Response('{}', { status: next.status });
    const choice = next.cutOff
      ? { finish_reason: 'length', message: { content: '' } }
      : { finish_reason: 'stop', message: { content: JSON.stringify(next) } };
    return new Response(JSON.stringify({ choices: [choice] }));
  };
  const reply = await askMaya({
    apiKey: 'fake',
    model: 'fake',
    under18: false,
    request: {
      messages: [{ role: 'user', text }],
      fields: EMPTY_FIELDS,
      firstGoal: true,
      today: '2026-12-23',
      coachBookable: false,
      readyToConfirm: false,
      goalSaved: false,
      ...request,
    },
  });
  assert.equal(left.length, 0, 'fewer calls than expected');
  return reply;
}

const whyFrom = async (why) => (await ask([fake({ fields: { ...FIELDS, why } })])).fields.why;
const empty = fake({ message: '' });
const showing = { fields: FIELDS, readyToConfirm: true };

const CHECKS = {
  'filler is left out of the why': async () => {
    assert.equal(await whyFrom('To feel better for sure'), 'To feel better');
    assert.equal(await whyFrom('For sure, to feel better'), 'to feel better');
    assert.equal(await whyFrom('I for sure want more energy.'), 'I want more energy.');
    assert.equal(await whyFrom('I guess I want more energy'), 'I want more energy');
    assert.equal(await whyFrom('More energy, I guess.'), 'More energy.');
    assert.equal(await whyFrom('For sure'), null);
  },
  'words that carry meaning stay in the why': async () => {
    for (const why of ['I want to know for sure that I can', 'I love it when I guess right', 'To feel better']) {
      assert.equal(await whyFrom(why), why);
    }
  },
  'a ready goal with no why passes': async () => {
    for (const why of [null, '']) {
      const reply = await ask([fake({ fields: { ...FIELDS, why } })], { text: 'just because' });
      assert.equal(reply.readyToConfirm, true);
      assert.equal(reply.fields.why, null);
      assert.equal(reply.message, OWN);
    }
  },
  'the first ready shows her own message, also after a question': async () => {
    for (const text of ['Every day', 'Is 10 pages too much?']) {
      assert.equal((await ask([fake()], { text })).message, OWN);
    }
  },
  'an empty message at the first ready is asked for once more': async () => {
    assert.equal((await ask([empty, fake()])).message, OWN);
  },
  'empty twice, or a failed retry, falls back to the fixed line': async () => {
    for (const second of [empty, FAILS, CUT_OFF]) {
      const reply = await ask([empty, second]);
      assert.equal(reply.message, CONFIRM_MESSAGE);
      assert.equal(reply.readyToConfirm, true);
      assert.deepEqual(reply.fields, FIELDS);
    }
  },
  'the fixed line never comes once the goal is showing, or before it is ready': async () => {
    assert.equal((await ask([empty, empty], showing)).message, EMPTY_READY_MESSAGE);
    const notReady = fake({ message: '', readyToConfirm: false });
    assert.equal((await ask([notReady, notReady])).message, EMPTY_MESSAGE);
  },
  'a goal without a step is asked about once, only at the first ready': async () => {
    const fields = { ...EMPTY_FIELDS, name: 'Get promoted', type: 'one_time' };
    const question = fake({ message: 'Want to start by asking your manager?', fields, readyToConfirm: false });
    assert.equal((await ask([fake({ fields }), question])).message, question.message);
    assert.equal((await ask([fake({ fields })], { fields, readyToConfirm: true })).message, OWN);
  },
};

let failed = 0;
for (const [name, check] of Object.entries(CHECKS)) {
  try {
    await check();
    console.log(`PASS ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`FAIL ${name}: ${error.message}`);
  }
}
if (failed) process.exit(1);
