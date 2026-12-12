// GET /api/shop/cards also brings, per card, the customer's rating and the server's
// message history, and a rating or a message moves the card's server_seq.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, newShop, makeCard, requestMessage, client, keysOf } from './helpers.js';

let env, S;
before(async () => {
  env = await startApp({ now: () => Date.parse('2026-12-13T10:35:00Z') });
  S = await newShop(env.base, { name: 'Pull Extras' });
});
after(() => env.close());

const pull = async (since = 0) => (await S.c.get(`/api/shop/cards?since=${since}`)).body;
const find = (body, id) => body.cards.find((x) => x.id === id);

test('a new card has no rating and no messages', async () => {
  const card = makeCard();
  await S.c.put(`/api/shop/cards/${card.id}`, card);
  const got = find(await pull(), card.id);
  assert.equal(got.rating, null);
  assert.deepEqual(got.messages, []);
});

test('after a receipt request the pull lists the message, and the request moved the seq', async () => {
  const card = makeCard();
  await S.c.put(`/api/shop/cards/${card.id}`, card);
  const { seq } = await pull();
  const { res } = await requestMessage(S.c, card.id);
  assert.equal(res.status, 200);
  const after1 = await pull(seq);
  const got = find(after1, card.id);
  assert.ok(got, 'the card comes again after the message');
  assert.deepEqual(got.messages.map((m) => [m.kind, m.state]), [['receipt', 'manual']]);
  assert.ok(!Number.isNaN(Date.parse(got.messages[0].at)));
  // Asking again for the same message changes nothing, so the card does not come again.
  await requestMessage(S.c, card.id);
  assert.equal(find(await pull(after1.seq), card.id), undefined);
  // No link, text or number in what the history returns.
  for (const k of keysOf(got.messages)) assert.ok(['kind', 'state', 'at'].includes(k), k);
});

test('after a rating, a pull since the old seq brings the card with the rating', async () => {
  const card = makeCard({
    customer: { phone: '9811122233', name: 'Ravi' },
    garment: 'shirt', measurements: { chest: 40 }, notes: [],
    items: [
      { garment: 'shirt', qty: 1, unit: 'in', measurements: { chest: 40 }, notes: [], price: 800 },
      { garment: 'pant', qty: 1, unit: 'in', measurements: { waist: 34 }, notes: [], price: 500 },
    ],
  });
  await S.c.put(`/api/shop/cards/${card.id}`, card);
  const { token } = await requestMessage(S.c, card.id);
  await S.c.put(`/api/shop/cards/${card.id}`, { ...card, rev: 2, status: 'delivered' });
  const { seq } = await pull();
  assert.equal(find(await pull(), card.id).rating, null);

  const rated = await client(env.base).post(`/api/r/${token}/rating`, { fit: { shirt: 5, pant: 3 }, onTime: true, experience: 4 });
  assert.equal(rated.status, 200, JSON.stringify(rated.body));

  const got = find(await pull(seq), card.id);
  assert.ok(got, 'the rating moved the card past the old seq');
  assert.equal(got.rating.fit, 4, 'fit is one number for the order (the old shape: the rounded mean)');
  assert.equal(got.rating.onTime, true);
  assert.equal(got.rating.service, 4);
  assert.equal(got.rating.experience, 4);
  assert.equal(got.rating.stars, 4, 'stars: the average of fit and service');
  assert.ok(!Number.isNaN(Date.parse(got.rating.ratedAt)));
  assert.deepEqual(got.messages.map((m) => m.kind), ['receipt']);
});
