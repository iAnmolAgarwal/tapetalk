// English and Hindi display forms of names and notes (src/server/forms.js, public/forms.js).
// The model is always a fake here: no network.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { createVault } from '../../src/server/vault.js';
import { createForms, validForms, keyText } from '../../src/server/forms.js';
import { addForms, shown, matches, variants, swapIn } from '../../public/forms.js';
import { startApp, client } from './helpers.js';

const DICT = {
  'गीता': { en: 'Geeta', hi: 'गीता' },
  'Sunita Hegde': { en: 'Sunita Hegde', hi: 'सुनीता हेगड़े' },
  'Sharma Tailors': { en: 'Sharma Tailors', hi: 'शर्मा टेलर्स' },
  Koramangala: { en: 'Koramangala', hi: 'कोरमंगला' },
  'high neck': { en: 'high neck', hi: 'ऊँचा गला' },
  'side slit 8 inch': { en: 'side slit 8 inch', hi: 'साइड स्लिट 8 इंच' },
};

// A completeFn like llm.complete: answers from DICT, in the strict JSON shape.
function fakeModel({ bad = {} } = {}) {
  const calls = [];
  const fn = async ({ user }) => {
    const { items } = JSON.parse(user);
    calls.push(items.map((i) => i.text));
    return JSON.stringify({ items: items.map((it) => ({ i: it.i, ...(bad[it.text] ?? DICT[it.text] ?? { en: '', hi: '' }) })) });
  };
  return { fn, calls };
}

function setup(opts = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'tapetalk-forms-'));
  const db = new DatabaseSync(join(dir, 'tapetalk.db'));
  const vault = createVault({ dataDir: dir });
  const make = (more = {}) => createForms(db, vault, { settings: { keys: { anthropic: 'k' } }, gapMs: 0, ...opts, ...more });
  return { dir, db, vault, make, done: () => { db.close(); rmSync(dir, { recursive: true, force: true }); } };
}

test('validForms: checks script, digits and length; text already in a script keeps that form', () => {
  assert.deepEqual(validForms('गीता', 'name', 'Geeta', 'गीता'), { en: 'Geeta', hi: 'गीता' });
  assert.deepEqual(validForms('Sunita Hegde', 'name', 'Sunita H.', 'सुनीता हेगड़े'), { en: 'Sunita Hegde', hi: 'सुनीता हेगड़े' });
  assert.equal(validForms('गीता', 'name', 'गीता', 'गीता'), null, 'en with Devanagari');
  assert.equal(validForms('Sunita', 'name', 'Sunita', 'Sunita'), null, 'hi without Devanagari');
  assert.equal(validForms('Sunita', 'name', 'Sunita', 'सुनीता S'), null, 'a name in Hindi has no Latin letters');
  assert.equal(validForms('side slit 8 inch', 'note', 'side slit 8 inch', 'साइड स्लिट 9 इंच'), null, 'digits must survive');
  assert.ok(validForms('side slit 8 inch', 'note', 'side slit 8 inch', 'साइड स्लिट ८ इंच'), 'Devanagari digits count as the same digits');
  assert.ok(validForms('send on WhatsApp', 'note', 'send on WhatsApp', 'WhatsApp पर भेजें'), 'brand words may stay in a Hindi note');
  assert.equal(validForms('Ram', 'name', 'Ram', 'र'.repeat(60)), null, 'too long');
  assert.equal(validForms('Ram', 'name', 42, 'राम'), null);
  assert.equal(keyText('  12345 '), null, 'numbers only: nothing to convert');
  assert.equal(keyText(' Geeta '), 'Geeta');
});

test('forms: one batched call, cached encrypted, read back by a new instance, no second call', async () => {
  const s = setup();
  const m = fakeModel();
  const forms = s.make({ completeFn: m.fn });
  assert.equal(forms.on, true);
  forms.want([{ text: 'गीता', kind: 'name' }, { text: 'Sunita Hegde', kind: 'name' }, { text: 'high neck', kind: 'note' }, { text: '  ', kind: 'name' }]);
  await forms.idle();
  assert.equal(m.calls.length, 1);
  assert.deepEqual(m.calls[0], ['गीता', 'Sunita Hegde', 'high neck']);
  assert.deepEqual(forms.lookup(['गीता', 'high neck', 'unknown']), {
    'गीता': { en: 'Geeta', hi: 'गीता' }, 'high neck': { en: 'high neck', hi: 'ऊँचा गला' },
  });
  // Nothing readable at rest.
  const raw = JSON.stringify(s.db.prepare('SELECT * FROM text_forms').all());
  for (const word of ['Geeta', 'गीता', 'Sunita', 'neck', 'गला']) assert.ok(!raw.includes(word), `${word} stored in the clear`);
  const again = s.make({ completeFn: m.fn });
  again.want([{ text: 'गीता', kind: 'name' }]);
  await again.idle();
  assert.equal(m.calls.length, 1, 'cached: no new call');
  assert.equal(again.lookup(['गीता'])['गीता'].en, 'Geeta');
  s.done();
});

test('forms: a failing or timed-out model, or a bad answer, leaves the original text alone', async () => {
  const s = setup();
  const lines = [];
  const down = s.make({ completeFn: async () => { throw new Error('model timed out'); }, log: (l) => lines.push(l) });
  down.want([{ text: 'गीता', kind: 'name' }]);
  await down.idle();
  assert.deepEqual(down.lookup(['गीता']), {});
  assert.ok(lines.some((l) => /timed out/.test(l)));
  const payload = { orders: [{ shop: { name: 'गीता' } }] };
  assert.equal(down.attach(payload), payload, 'no forms: the answer is unchanged');

  const m = fakeModel({ bad: { 'Sunita Hegde': { en: 'Sunita Hegde', hi: 'Sunita Hegde' } } });
  const wrong = s.make({ completeFn: m.fn });
  wrong.want([{ text: 'Sunita Hegde', kind: 'name' }, { text: 'Koramangala', kind: 'name' }]);
  await wrong.idle();
  assert.deepEqual(Object.keys(wrong.lookup(['Sunita Hegde', 'Koramangala'])), ['Koramangala']);

  const garbage = s.make({ completeFn: async () => 'sorry, no JSON here' });
  garbage.want([{ text: 'high neck', kind: 'note' }]);
  await garbage.idle();
  assert.deepEqual(garbage.lookup(['high neck']), {});
  // Two failures: given up on, so it is not asked for again and again.
  garbage.want([{ text: 'high neck', kind: 'note' }]);
  await garbage.idle();
  const calls = [];
  const later = s.make({ completeFn: async (a) => { calls.push(a); return '{}'; } });
  later.want([{ text: 'high neck', kind: 'note' }]);
  await later.idle();
  assert.equal(calls.length, 0);
  s.done();
});

test('forms: off with no model key; attach, want and localize do nothing', async () => {
  const s = setup();
  const forms = createForms(s.db, s.vault, { settings: { keys: {} } });
  assert.equal(forms.on, false);
  const p = { shop: { name: 'Sharma Tailors' } };
  assert.equal(forms.attach(p), p);
  forms.want([{ text: 'गीता', kind: 'name' }]);
  assert.equal(forms.pending(), 0);
  assert.equal(forms.localize(p, 'hi'), p);
  s.done();
});

test('forms: the voice state gets names in the reply language, inside sentences too', async () => {
  const s = setup();
  const forms = s.make({ completeFn: fakeModel().fn });
  forms.want([{ text: 'Sharma Tailors', kind: 'name' }, { text: 'गीता', kind: 'name' }]);
  await forms.idle();
  const state = { customer: 'गीता', orders: [{ shop: 'Sharma Tailors', n: 1 }], readyAnswers: { where: 'Your kurta at Sharma Tailors is ready.' } };
  const hi = forms.localize(state, 'hi');
  assert.equal(hi.orders[0].shop, 'शर्मा टेलर्स');
  assert.equal(hi.readyAnswers.where, 'Your kurta at शर्मा टेलर्स is ready.');
  assert.equal(hi.customer, 'गीता');
  assert.equal(forms.localize(state, 'en').customer, 'Geeta');
  assert.equal(state.customer, 'गीता', 'the original state is not changed');
  s.done();
});

test('API: saved cards queue their names and notes; answers carry forms; POST /api/forms needs a session', async () => {
  const replies = [];
  const fetch = async (_url, init) => {
    const { items } = JSON.parse(JSON.parse(init.body).messages[0].content);
    replies.push(items.length);
    const text = JSON.stringify({ items: items.map((it) => ({ i: it.i, ...(DICT[it.text] ?? { en: '', hi: '' }) })) });
    return { ok: true, status: 200, json: async () => ({ content: [{ type: 'text', text }] }) };
  };
  const env = await startApp({ agent: { provider: 'anthropic', model: 'claude-sonnet-5-5', keys: { anthropic: 'k' }, fallback: null }, formsFetch: fetch, formsBackfill: false });
  try {
    const c = client(env.base);
    const made = await c.req('POST', '/api/shops', { name: 'Sharma Tailors', phone: '9876543210', pin: '482913', areaName: 'Koramangala' });
    assert.equal(made.status, 201);
    const id = '6f1c2a10-1111-4222-8333-944455556666';
    const put = await c.req('PUT', `/api/shop/cards/${id}`, {
      rev: 1, customer: { name: 'गीता', phone: '9123456780' },
      items: [{ garment: 'kurta', qty: 1, unit: 'in', measurements: { chest: 36 }, notes: ['side slit 8 inch'] }],
    });
    assert.equal(put.status, 200);
    await env.app.app.forms.idle();
    assert.ok(replies.length >= 1);
    const pull = await c.req('GET', '/api/shop/cards?since=0');
    assert.deepEqual(pull.body.forms['गीता'], { en: 'Geeta', hi: 'गीता' });
    assert.equal(pull.body.forms['side slit 8 inch'].hi, 'साइड स्लिट 8 इंच');
    assert.equal(pull.body.cards[0].card.customer.name, 'गीता', 'the saved name is never changed');
    const asked = await c.req('POST', '/api/forms', { texts: ['गीता', { text: 'Sunita Hegde', kind: 'name' }] });
    assert.equal(asked.status, 200);
    assert.equal(asked.body.forms['गीता'].en, 'Geeta');
    await env.app.app.forms.idle();
    assert.equal((await c.req('POST', '/api/forms', { texts: ['Sunita Hegde'] })).body.forms['Sunita Hegde'].hi, 'सुनीता हेगड़े');
    assert.equal((await client(env.base).req('POST', '/api/forms', { texts: ['गीता'] })).status, 401);
    assert.equal((await c.req('POST', '/api/forms', { texts: 'गीता' })).status, 400);
  } finally {
    await env.close();
  }
});

test('client: shown, search and on-screen swap use the original and both forms', () => {
  addForms({ 'गीता': { en: 'Geeta', hi: 'गीता' }, 'Sunita Hegde': { en: 'Sunita Hegde', hi: 'सुनीता हेगड़े' }, 'high neck': { en: 'high neck', hi: 'ऊँचा गला' } });
  assert.equal(shown('गीता', 'en'), 'Geeta');
  assert.equal(shown('गीता', 'hi'), 'गीता');
  assert.equal(shown('Sunita Hegde', 'hi'), 'सुनीता हेगड़े');
  assert.equal(shown('Nobody Known', 'hi'), 'Nobody Known', 'no form: the original');
  assert.deepEqual(variants('गीता'), ['गीता', 'Geeta', 'गीता']);
  assert.ok(matches('गीता', 'geeta'));
  assert.ok(matches('गीता', 'गी'));
  assert.ok(matches('Sunita Hegde', 'सुनीता'));
  assert.ok(!matches('गीता', 'sunita'));
  assert.equal(swapIn('Next: send Sunita the message', 'hi'), 'Next: send सुनीता the message', 'a first name on its own');
  assert.equal(swapIn('high neck, lining', 'hi'), 'ऊँचा गला, lining');
  assert.equal(swapIn('Geetanjali', 'hi'), 'Geetanjali', 'whole words only');
  assert.equal(swapIn('सुनीता हेगड़े', 'en'), 'Sunita Hegde', 'flips back after a language change');
});
