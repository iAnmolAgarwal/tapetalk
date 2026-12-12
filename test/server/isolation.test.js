import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, newShop, makeCard } from './helpers.js';

let env, A, B, cardA, cardB;

before(async () => {
  env = await startApp();
  A = await newShop(env.base, { name: 'Shop A' });
  B = await newShop(env.base, { name: 'Shop B' });
  cardA = makeCard({ customer: { phone: '9000000001', name: 'Asha of A' } });
  cardB = makeCard({ customer: { phone: '9000000002', name: 'Bina of B' } });
  assert.equal((await A.c.put(`/api/shop/cards/${cardA.id}`, cardA)).status, 200);
  assert.equal((await B.c.put(`/api/shop/cards/${cardB.id}`, cardB)).status, 200);
});
after(() => env.close());

test('shop A lists only its own cards', async () => {
  const a = (await A.c.get('/api/shop/cards')).body;
  assert.deepEqual(a.cards.map((x) => x.id), [cardA.id]);
  assert.ok(!JSON.stringify(a).includes('Bina'));
  const b = (await B.c.get('/api/shop/cards?since=0')).body;
  assert.deepEqual(b.cards.map((x) => x.id), [cardB.id]);
});

test("shop A cannot change B's card: the save lands in A's own space, B's card is untouched", async () => {
  const hijack = { ...cardB, rev: 99, customer: { phone: '9000000009', name: 'Changed by A' } };
  const res = await A.c.put(`/api/shop/cards/${cardB.id}`, hijack);
  // Card ids are scoped per shop: A only ever writes to (A, id).
  assert.equal(res.status, 200);
  const b = (await B.c.get('/api/shop/cards')).body.cards;
  assert.equal(b.length, 1);
  assert.equal(b[0].rev, 1);
  assert.equal(b[0].card.customer.name, 'Bina of B');
  // Clean up A's copy so the remaining tests start from one card each.
  assert.equal((await A.c.del(`/api/shop/cards/${cardB.id}`)).status, 200);
  assert.equal((await B.c.get('/api/shop/cards')).body.cards.length, 1, "deleting A's copy left B's alone");
});

test("shop A cannot delete B's card: 404", async () => {
  const res = await A.c.del(`/api/shop/cards/${cardB.id}`);
  assert.equal(res.status, 404);
  assert.equal(res.body.error, 'Card not found');
  const b = (await B.c.get('/api/shop/cards')).body.cards;
  assert.deepEqual(b.map((x) => x.id), [cardB.id]);
});

test('no shop id from the request is trusted', async () => {
  const withId = await A.c.get(`/api/shop/cards?since=0&shop=${B.shop.id}&shopId=${B.shop.id}`);
  assert.deepEqual(withId.body.cards.map((x) => x.id), [cardA.id]);
  const body = { ...makeCard(), shopId: B.shop.id, shop_id: B.shop.id };
  await A.c.put(`/api/shop/cards/${body.id}`, body);
  const b = (await B.c.get('/api/shop/cards')).body.cards.map((x) => x.id);
  assert.ok(!b.includes(body.id));
  const me = await A.c.put('/api/shop/me', { id: B.shop.id, name: 'Shop A renamed' });
  assert.equal(me.body.shop.id, A.shop.id);
  assert.equal((await B.c.get('/api/shop/me')).body.shop.name, 'Shop B');
});

test("B's session reads B's profile only", async () => {
  const a = (await A.c.get('/api/shop/me')).body.shop;
  const b = (await B.c.get('/api/shop/me')).body.shop;
  assert.notEqual(a.id, b.id);
  assert.equal(b.phone, B.phone);
});

test('bad card ids are 404, not errors', async () => {
  for (const id of ['1', 'abc', '..%2f..', `${cardA.id}x`]) {
    assert.equal((await A.c.del(`/api/shop/cards/${id}`)).status, 404, id);
    assert.equal((await A.c.put(`/api/shop/cards/${id}`, makeCard())).status, 404, id);
  }
});
