// "I've paid" when the bill changes afterwards: each report is for the balance at that
// moment, the stored figure is the sum of the reports, and the customer page, the
// customer's Orders list and the shop's pull (GET /api/shop/cards) agree on what is left.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, newShop, makeCard, client, requestMessage } from './helpers.js';
import { dueOf, mergePulled } from '../../src/core/order.js';

const ME = '9877700042';
let env, A, me;

before(async () => {
  env = await startApp({ now: () => Date.parse('2026-12-10T06:00:00Z') });
  A = await newShop(env.base, { name: 'Asha Tailors' });
  await A.c.put('/api/shop/me', { areaName: 'Indiranagar', upiId: 'asha@okaxis' });
  me = client(env.base);
  const asked = await me.post('/api/me/code', { phone: ME });
  assert.equal((await me.post('/api/me/verify', { phone: ME, code: asked.body.code })).status, 200);
});
after(() => env.close());

const billOf = (price, extra = {}) => makeCard({
  customer: { phone: ME, name: 'Meera Shah' }, advance: 500,
  items: [{ garment: 'kurta', qty: 1, unit: 'in', measurements: { chest: 38 }, notes: [], price }], ...extra,
});

/** The three places that show what is left, for one order. */
async function where(card, token) {
  const page = (await client(env.base).get(`/api/r/${token}`)).body.order;
  const own = (await me.get(`/api/me/orders/${card.id}`)).body.order;
  const listed = (await me.get('/api/me/orders')).body.orders.find((o) => o.id === card.id);
  const entry = (await A.c.get('/api/shop/cards')).body.cards.find((x) => x.id === card.id);
  const shopDue = dueOf(mergePulled(null, entry));
  assert.equal(own.balance, page.balance, 'signed-in page = receipt link page');
  assert.equal(listed.balance, page.balance, 'orders list = order page');
  assert.equal(listed.total, page.total);
  assert.equal(shopDue, page.balance, "tailor's due = customer's balance");
  return { page, listed, entry, shopDue };
}

test('raised bill: report again for the difference only; repeat taps add nothing', async () => {
  let card = billOf(2000);
  await A.c.put(`/api/shop/cards/${card.id}`, card);
  const { token } = await requestMessage(A.c, card.id);
  const link = client(env.base);

  // First report: the whole balance.
  const first = await link.post(`/api/r/${token}/paid`);
  assert.equal(first.status, 200);
  assert.equal(first.body.already, false);
  assert.equal(first.body.added, 1500);
  assert.equal(first.body.paid.amount, 1500);
  let w = await where(card, token);
  assert.equal(w.page.balance, 0);
  assert.equal(w.page.paid, 2000);
  assert.equal(w.entry.paid.amount, 1500);

  // Repeat tap with nothing left: idempotent.
  const again = await link.post(`/api/r/${token}/paid`);
  assert.equal(again.body.already, true);
  assert.equal(again.body.added, 0);
  assert.equal(again.body.paid.amount, 1500);

  // The tailor raises the bill to 2500: ₹500 is left, and the earlier report still shows.
  card = { ...card, rev: 2, items: [{ ...card.items[0], price: 2500 }] };
  assert.equal((await A.c.put(`/api/shop/cards/${card.id}`, card)).status, 200);
  w = await where(card, token);
  assert.equal(w.page.total, 2500);
  assert.equal(w.page.balance, 500);
  assert.equal(w.page.paidReport.amount, 1500);
  assert.equal(w.shopDue, 500);

  // Second report (signed-in route this time): only the difference is added.
  const second = await me.post(`/api/me/orders/${card.id}/paid`);
  assert.equal(second.status, 200);
  assert.equal(second.body.already, false);
  assert.equal(second.body.added, 500);
  assert.equal(second.body.paid.amount, 2000);
  w = await where(card, token);
  assert.equal(w.page.balance, 0);
  assert.equal(w.page.paid, 2500);
  assert.equal(w.page.paidReport.amount, 2000);
  assert.equal(w.entry.paid.amount, 2000);

  // And another tap adds nothing.
  for (const r of [await link.post(`/api/r/${token}/paid`), await me.post(`/api/me/orders/${card.id}/paid`)]) {
    assert.equal(r.body.already, true);
    assert.equal(r.body.paid.amount, 2000);
  }
  assert.equal((await where(card, token)).entry.paid.amount, 2000);
});

test('bill lowered after a report: no negative balance anywhere, nothing more to report', async () => {
  let card = billOf(2000);
  await A.c.put(`/api/shop/cards/${card.id}`, card);
  const { token } = await requestMessage(A.c, card.id);
  const link = client(env.base);
  assert.equal((await link.post(`/api/r/${token}/paid`)).body.paid.amount, 1500);

  card = { ...card, rev: 2, items: [{ ...card.items[0], price: 1600 }] };
  assert.equal((await A.c.put(`/api/shop/cards/${card.id}`, card)).status, 200);
  const w = await where(card, token);
  assert.equal(w.page.total, 1600);
  assert.equal(w.page.balance, 0);
  assert.equal(w.listed.balance, 0);
  assert.equal(w.shopDue, 0);
  const r = await link.post(`/api/r/${token}/paid`);
  assert.equal(r.body.already, true);
  assert.equal(r.body.paid.amount, 1500);
});

test('a raised bill with no earlier report and money collected at the counter still adds up', async () => {
  let card = billOf(2000, { collected: 1500 });
  await A.c.put(`/api/shop/cards/${card.id}`, card);
  const { token } = await requestMessage(A.c, card.id);
  const link = client(env.base);
  assert.equal((await link.post(`/api/r/${token}/paid`)).status, 409, 'nothing left: no report');
  card = { ...card, rev: 2, items: [{ ...card.items[0], price: 2300 }] };
  await A.c.put(`/api/shop/cards/${card.id}`, card);
  assert.equal((await where(card, token)).page.balance, 300);
  const r = await link.post(`/api/r/${token}/paid`);
  assert.equal(r.body.added, 300);
  assert.equal(r.body.paid.amount, 300);
  assert.equal((await where(card, token)).page.balance, 0);
});
