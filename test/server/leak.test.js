// No public route returns a seeded phone number or the keys phone, name, measurements,
// notes (plan 9.1). Public = routes anyone may call with no session and no token.
//
// Customer-link routes (/api/r/:token) are checked separately: they must show the order's
// sizes to the customer who holds the link, so `measurements` and `notes` are allowed
// there, but never a phone number or the customer's name.
// The Round 2 legacy routes are left out: they are open by design until
// LEGACY_OPEN_ROUTES is turned off (legacy.test.js covers that switch).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, newShop, makeCard, requestMessage, client, keysOf } from './helpers.js';
import { ROUTES } from '../../src/server/routes.js';

const PHONE = '9744455566';
const NAME = 'Zarina Leaktest';
let env, S, token, card;

before(async () => {
  env = await startApp({ now: () => Date.parse('2026-12-14T06:00:00Z') });
  S = await newShop(env.base, { name: 'Leak Shop', phone: '9733344455' });
  card = makeCard({ customer: { phone: PHONE, name: NAME } });
  await S.c.put(`/api/shop/cards/${card.id}`, card);
  token = (await requestMessage(S.c, card.id)).token;
  await S.c.put(`/api/shop/cards/${card.id}`, { ...card, rev: 2, status: 'delivered' });
  await client(env.base).post(`/api/r/${token}/rating`, { fit: 5, onTime: true, service: 5 });
  await client(env.base).post(`/api/r/${token}/paid`);
});
after(() => env.close());

const fill = (pattern) => pattern.replace(/:(\w+)/g, (_, k) => (k === 'token' ? token : k === 'id' ? card.id : 'x'));

function assertClean(path, body, forbiddenKeys) {
  const text = JSON.stringify(body);
  for (const secret of [PHONE, NAME, NAME.split(' ')[0], S.phone, '9733344455']) {
    assert.ok(!text.includes(secret), `${path} returned "${secret}"`);
  }
  const keys = keysOf(body);
  for (const k of forbiddenKeys) assert.ok(!keys.has(k), `${path} returned the key "${k}"`);
}

test('public GET routes: no phone number, no phone/name/measurements/notes keys', async () => {
  // The tailor directory shows each shop's own phone (its call button), so only the customer's
  // number and name are checked there.
  const pub = ROUTES.filter((r) => r.access === 'none' && r.method === 'GET' && !r.pattern.startsWith('/api/tailors'));
  assert.ok(pub.length >= 2);
  const c = client(env.base);
  for (const r of pub) {
    const res = await c.get(fill(r.pattern));
    assertClean(r.pattern, res.body, ['phone', 'name', 'measurements', 'notes']);
  }
});

test("customer-link GET routes: never the customer's phone or full name; the shop's phone and the first name only", async () => {
  const linkRoutes = ROUTES.filter((r) => r.access === 'link' && r.method === 'GET');
  assert.ok(linkRoutes.length >= 2);
  const c = client(env.base);
  for (const r of linkRoutes) {
    const res = await c.get(fill(r.pattern));
    assert.equal(res.status, 200, r.pattern);
    const text = JSON.stringify(res.body);
    // The order page greets the link holder by first name and has a Call button for the shop.
    for (const secret of [PHONE, NAME, NAME.split(' ')[1]]) assert.ok(!text.includes(secret), `${r.pattern} returned "${secret}"`);
    assert.ok(!keysOf(res.body).has('name'), `${r.pattern} returned the key "name"`);
  }
});

test('customer-link POST answers carry no phone number or name either', async () => {
  const c = client(env.base);
  const rating = await c.post(`/api/r/${token}/rating`, { fit: 4, onTime: true, service: 5 });
  assertClean('rating', rating.body, ['phone', 'name']);
  assertClean('paid', (await c.post(`/api/r/${token}/paid`)).body, ['phone', 'name']);
});

test('the receipt page and the public tables hold no phone number or name', async () => {
  const html = await (await fetch(`${env.base}/r/${token}`)).text();
  assert.ok(!html.includes(PHONE) && !html.includes(NAME));
  const db = env.app.store.db;
  for (const t of ['public_orders', 'listing_stats', 'listings', 'kv', 'order_ratings']) {
    const dump = JSON.stringify(db.prepare(`SELECT * FROM ${t}`).all());
    assert.ok(!dump.includes(PHONE) && !dump.includes(NAME.split(' ')[0]), t);
  }
});

test('the tailor directory: no customer phone or name anywhere, list and page', async () => {
  const c = client(env.base);
  const list = await c.get('/api/tailors');
  assert.equal(list.status, 200);
  const text = JSON.stringify(list.body);
  for (const secret of [PHONE, NAME, NAME.split(' ')[0]]) assert.ok(!text.includes(secret), `list returned "${secret}"`);
  for (const k of ['measurements', 'notes', 'customer']) assert.ok(!keysOf(list.body).has(k), k);
  const page = await c.get(`/api/tailors/${S.shop.id}`);
  assert.equal(page.status, 200);
  const ptext = JSON.stringify(page.body);
  for (const secret of [PHONE, NAME, NAME.split(' ')[0]]) assert.ok(!ptext.includes(secret), `page returned "${secret}"`);
  for (const k of ['measurements', 'notes', 'customer']) assert.ok(!keysOf(page.body).has(k), k);
});
