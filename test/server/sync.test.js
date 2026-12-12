import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, newShop, makeCard, client } from './helpers.js';

let env, shop;
let clock = Date.parse('2026-12-13T09:00:00Z');

before(async () => {
  env = await startApp({ now: () => clock });
  shop = await newShop(env.base);
});
after(() => env.close());

const put = (card) => shop.c.put(`/api/shop/cards/${card.id}`, card);

test('a newer rev is applied; an older or equal rev is ignored', async () => {
  const card = makeCard({ rev: 2 });
  const first = await put(card);
  assert.equal(first.status, 200);
  assert.equal(first.body.applied, true);
  assert.equal(first.body.rev, 2);

  const older = await put({ ...card, rev: 1, measurements: { bust: 99 } });
  assert.equal(older.status, 200);
  assert.equal(older.body.applied, false);
  assert.equal(older.body.rev, 2, 'server tells the phone which rev it holds');

  const newer = await put({ ...card, rev: 3, advance: 500 });
  assert.equal(newer.body.applied, true);
  const got = (await shop.c.get('/api/shop/cards')).body.cards.find((x) => x.id === card.id);
  assert.equal(got.rev, 3);
  assert.equal(got.card.advance, 500);
  assert.equal(got.card.measurements.bust, 34.5, 'older copy never overwrote');
});

test('repeating the same save is harmless', async () => {
  const card = makeCard();
  const a = await put(card);
  const b = await put(card);
  const c = await put(card);
  assert.equal(a.body.applied, true);
  assert.equal(b.body.applied, false);
  assert.equal(c.body.applied, false);
  assert.equal(b.body.serverSeq, a.body.serverSeq, 'no new change recorded');
  const all = (await shop.c.get('/api/shop/cards')).body.cards.filter((x) => x.id === card.id);
  assert.equal(all.length, 1);
});

test('pull returns everything from 0, and only later changes after a seq', async () => {
  const fresh = await newShop(env.base);
  const cards = [makeCard(), makeCard(), makeCard()];
  for (const card of cards) await fresh.c.put(`/api/shop/cards/${card.id}`, card);
  const all = (await fresh.c.get('/api/shop/cards')).body;
  assert.deepEqual(all.cards.map((x) => x.id), cards.map((x) => x.id));
  assert.deepEqual(all.cards[0].card, { ...cards[0], customer: { ...cards[0].customer } });

  const after = (await fresh.c.get(`/api/shop/cards?since=${all.seq}`)).body;
  assert.deepEqual(after.cards, []);
  assert.equal(after.seq, all.seq);

  await fresh.c.put(`/api/shop/cards/${cards[1].id}`, { ...cards[1], rev: 2, notes: ['changed'] });
  const delta = (await fresh.c.get(`/api/shop/cards?since=${all.seq}`)).body;
  assert.deepEqual(delta.cards.map((x) => x.id), [cards[1].id]);
  assert.ok(delta.seq > all.seq);

  // A second phone signing in gets every card back.
  const second = client(env.base);
  await second.post('/api/shops/login', { phone: fresh.phone, pin: fresh.pin });
  assert.equal((await second.get('/api/shop/cards')).body.cards.length, 3);
});

test('delete leaves a tombstone so other phones learn of it', async () => {
  const card = makeCard();
  await put(card);
  const { seq } = (await shop.c.get('/api/shop/cards')).body;
  assert.equal((await shop.c.del(`/api/shop/cards/${card.id}`)).status, 200);
  assert.equal((await shop.c.del(`/api/shop/cards/${card.id}`)).status, 404, 'second delete: already gone');
  const delta = (await shop.c.get(`/api/shop/cards?since=${seq}`)).body;
  assert.deepEqual(delta.deleted, [card.id]);
  assert.ok(!delta.cards.some((x) => x.id === card.id));
  assert.equal((await put(card)).body.applied, false, 'a stale copy does not bring it back');
  const newer = (await put({ ...card, rev: 5 })).body;
  assert.equal(newer.applied, false, 'nor does a newer edit from a phone that missed the delete');
  assert.equal(newer.deleted, true);
});

test('ready_at comes from the server clock on the first ready, and stays', async () => {
  const card = makeCard();
  await put(card);
  clock = Date.parse('2026-12-14T10:30:00Z');
  const ready = await put({ ...card, rev: 2, status: 'ready', statusAt: '2020-01-01T00:00:00Z' });
  assert.equal(ready.body.readyAt, '2026-12-14T10:30:00.000Z');
  clock += 3 * 60 * 60 * 1000;
  const delivered = await put({ ...card, rev: 3, status: 'delivered' });
  assert.equal(delivered.body.readyAt, '2026-12-14T10:30:00.000Z');
  const got = (await shop.c.get('/api/shop/cards')).body.cards.find((x) => x.id === card.id);
  assert.equal(got.readyAt, '2026-12-14T10:30:00.000Z');
  assert.equal(got.status, 'delivered');
});

test('cards are validated', async () => {
  const cases = [
    (c) => { delete c.rev; },
    (c) => { c.rev = 0; },
    (c) => { c.rev = 1.5; },
    (c) => { c.status = 'lost'; },
    (c) => { c.customer.phone = '12345'; },
    (c) => { c.items[0].garment = 'cape'; },
    (c) => { c.items[0].measurements.bust = -1; },
    (c) => { c.items[0].unit = 'yards'; },
    (c) => { c.items = 'shirt'; },
    (c) => { c.promisedDate = 'tomorrow'; },
    (c) => { c.advance = -5; },
    (c) => { c.notes = 'nope'; },
    (c) => { c.id = '00000000-0000-4000-8000-000000000000'; },
  ];
  for (const mutate of cases) {
    const card = makeCard();
    const id = card.id;
    mutate(card);
    const res = await shop.c.put(`/api/shop/cards/${id}`, card);
    assert.equal(res.status, 400, mutate.toString());
    assert.equal(typeof res.body.error, 'string');
  }
  assert.equal((await shop.c.put(`/api/shop/cards/${makeCard().id}`, [1, 2])).status, 400);
  // A draft with no customer number yet is fine; the number is stored as 10 digits.
  const draft = makeCard({ customer: { phone: '', name: '' } });
  assert.equal((await put(draft)).status, 200);
  const spaced = makeCard({ customer: { phone: '+91 99887 66554', name: 'X' } });
  await put(spaced);
  const got = (await shop.c.get('/api/shop/cards')).body.cards.find((x) => x.id === spaced.id);
  assert.equal(got.card.customer.phone, '9988766554');
});
