// Tailor-side money and sign-in rules found in the finale review:
// - POST /api/auth/code with a purpose checks the number before any code is made (M1).
// - A receipt made after the balance was collected at the counter says paid in full (F03).
// - Counter collection cannot count again what the customer already reported paying (F05).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, newShop, makeCard, client, freshPhone, requestMessage } from './helpers.js';
import { dueOf, mergePulled } from '../../src/core/order.js';
import { messageText } from '../../src/server/receipt.js';
import { SPEECH_DAILY_PER_SHOP, loadConfig } from '../../src/server/index.js';

let env, sms, sent;
before(async () => {
  sent = [];
  // A provider that never shows the code, so "no code was made" is seen as "nothing sent".
  const fake = { name: 'fake', showsCode: false, async send(phone, code) { sent.push({ phone, code }); } };
  sms = await startApp({ codeSender: fake });
  env = await startApp({ now: () => Date.parse('2026-12-10T06:00:00Z') });
});
after(async () => { await sms.close(); await env.close(); });

async function shopWith(phone) {
  const c = client(sms.base);
  await c.post('/api/auth/code', { phone, purpose: 'create' });
  const code = sent.at(-1).code;
  const { token } = (await c.post('/api/auth/verify', { phone, code })).body;
  const res = await c.post('/api/shops', { name: 'Asha Tailors', phone, pin: '123456', area: 'jayanagar', codeToken: token });
  assert.equal(res.status, 201);
  return c;
}

test('sign in with a number that has no shop: refused before any code is sent', async () => {
  const phone = freshPhone();
  const before = sent.length;
  const res = await client(sms.base).post('/api/auth/code', { phone, purpose: 'signin' });
  assert.equal(res.status, 404);
  assert.equal(res.body.code, 'no_shop');
  assert.equal(sent.length, before, 'no code sent');
});

test('create with a number that already has a shop: refused before any code is sent', async () => {
  const phone = freshPhone();
  await shopWith(phone);
  const before = sent.length;
  const res = await client(sms.base).post('/api/auth/code', { phone, purpose: 'create' });
  assert.equal(res.status, 409);
  assert.equal(res.body.code, 'shop_exists');
  assert.equal(sent.length, before, 'no code sent');
  // The same number signing in gets its code.
  const ok = await client(sms.base).post('/api/auth/code', { phone, purpose: 'signin' });
  assert.equal(ok.status, 200);
  assert.equal(sent.length, before + 1);
});

test('create with a new number gets a code; a bad purpose is 400; no purpose works as before', async () => {
  const c = client(sms.base);
  const before = sent.length;
  assert.equal((await c.post('/api/auth/code', { phone: freshPhone(), purpose: 'create' })).status, 200);
  assert.equal((await c.post('/api/auth/code', { phone: freshPhone(), purpose: 'other' })).status, 400);
  assert.equal((await c.post('/api/auth/code', { phone: freshPhone() })).status, 200);
  assert.equal(sent.length, before + 2);
});

test('the later checks stay: a code got without a purpose still cannot create a second shop', async () => {
  const phone = freshPhone();
  await shopWith(phone);
  const c = client(sms.base);
  await c.post('/api/auth/code', { phone });
  const { token, hasShop } = (await c.post('/api/auth/verify', { phone, code: sent.at(-1).code })).body;
  assert.equal(hasShop, true);
  const res = await c.post('/api/shops', { name: 'Again', phone, pin: '123456', area: 'x', codeToken: token });
  assert.equal(res.status, 409);
});

test("the customer app's code route is unchanged: any number gets a code, purpose or not", async () => {
  const before = sent.length;
  const res = await client(sms.base).post('/api/me/code', { phone: freshPhone(), purpose: 'signin' });
  assert.equal(res.status, 200);
  assert.equal(sent.length, before + 1);
});

const bill = (extra = {}) => makeCard({
  customer: { phone: '9877700011', name: 'Loop Shah' }, advance: 500,
  items: [{ garment: 'kurta', qty: 1, unit: 'in', measurements: { chest: 38 }, notes: [], price: 2000 }], ...extra,
});

test('receipt after the balance was collected at the counter says paid in full', async () => {
  const card = bill({ status: 'delivered', collected: 1500 });
  const text = messageText('receipt', { shop: { name: 'Asha Tailors' }, card, link: 'https://x/r/t' });
  assert.match(text, /Paid in full/);
  assert.doesNotMatch(text, /Balance/);
  const hi = messageText('receipt', { shop: { name: 'Asha Tailors' }, card, link: 'https://x/r/t', lang: 'hi' });
  assert.match(hi, /पूरा भुगतान/);
  // Part collected: the balance left, not the whole.
  const part = messageText('receipt', { shop: { name: 'A' }, card: bill({ collected: 1000 }), link: '' });
  assert.match(part, /Balance \*₹500\*/);
  // Through the API, for a card the shop backed up.
  const A = await newShop(env.base);
  const saved = bill({ status: 'delivered', collected: 1500 });
  await A.c.put(`/api/shop/cards/${saved.id}`, saved);
  const { res } = await requestMessage(A.c, saved.id);
  assert.equal(res.status, 200);
  assert.match(res.body.text, /Paid in full/);
});

test('"paid at the counter" after the customer reported paying by link counts once', async () => {
  const A = await newShop(env.base);
  let card = bill();
  await A.c.put(`/api/shop/cards/${card.id}`, card);
  const { token } = await requestMessage(A.c, card.id);
  assert.equal((await client(env.base).post(`/api/r/${token}/paid`)).body.paid.amount, 1500);

  // The phone had not pulled the report: it says the whole ₹1,500 was taken at the counter.
  card = { ...card, rev: 2, status: 'delivered', collected: 1500 };
  const put = await A.c.put(`/api/shop/cards/${card.id}`, card);
  assert.equal(put.status, 200);
  assert.equal(put.body.applied, true);
  assert.equal(put.body.collected, null, 'nothing was left to collect');

  const entry = (await A.c.get('/api/shop/cards')).body.cards.find((x) => x.id === card.id);
  assert.equal(entry.card.collected, null);
  assert.equal(entry.status, 'delivered');
  assert.equal(dueOf(mergePulled(null, entry)), 0);
  const page = (await client(env.base).get(`/api/r/${token}`)).body.order;
  assert.equal(page.paid, 2000, 'paid once, not ₹3,500');
  assert.equal(page.balance, 0);
});

test('counter collection is capped at what was still owed, and a plain collection is kept', async () => {
  const A = await newShop(env.base);
  // Reported ₹1,500 on a ₹2,000 bill, then the bill went up to ₹2,500: ₹500 is still owed.
  let card = bill();
  await A.c.put(`/api/shop/cards/${card.id}`, card);
  const { token } = await requestMessage(A.c, card.id);
  await client(env.base).post(`/api/r/${token}/paid`);
  card = { ...card, rev: 2, items: [{ ...card.items[0], price: 2500 }], status: 'delivered', collected: 2000 };
  const put = await A.c.put(`/api/shop/cards/${card.id}`, card);
  assert.equal(put.body.collected, 500);
  // An honest collection is left alone (and the answer carries no correction).
  const other = bill();
  await A.c.put(`/api/shop/cards/${other.id}`, other);
  const ok = await A.c.put(`/api/shop/cards/${other.id}`, { ...other, rev: 2, status: 'delivered', collected: 1500 });
  assert.equal(ok.body.applied, true);
  assert.equal('collected' in ok.body, false);
  const entry = (await A.c.get('/api/shop/cards')).body.cards.find((x) => x.id === other.id);
  assert.equal(entry.card.collected, 1500);
});

test('speech caps for the finale: 20000 a day for the server, 3000 a day per shop', () => {
  assert.equal(loadConfig({}).transcribeDailyLimit, 20000);
  assert.equal(SPEECH_DAILY_PER_SHOP, 3000);
});
