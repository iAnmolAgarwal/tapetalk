// The customer app's server side: sign in with a phone number and a one-time code (its own
// tt_me cookie), the orders of that phone in every shop, one order by id, rating and paid
// through the signed-in route, and the three-part rating's storage and averages.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, newShop, makeCard, client, requestMessage } from './helpers.js';
import { ME_ROUTES } from '../../src/server/routes.js';
import { shopScores } from '../../src/server/community.js';

const ME = '9877700011';
let clock = Date.parse('2026-12-10T06:00:00Z');
let env, A, B;

before(async () => {
  env = await startApp({ now: () => clock });
  A = await newShop(env.base, { name: 'Asha Tailors' });
  B = await newShop(env.base, { name: 'Bharat Tailors' });
  await A.c.put('/api/shop/me', { areaName: 'Indiranagar', upiId: 'asha@okaxis' });
  await B.c.put('/api/shop/me', { areaName: 'Koramangala' });
});
after(() => env.close());

async function signIn(phone = ME) {
  const c = client(env.base);
  const asked = await c.post('/api/me/code', { phone });
  assert.equal(asked.status, 200);
  assert.match(asked.body.code, /^\d{6}$/, 'provider none: the code comes back for the screen');
  const v = await c.post('/api/me/verify', { phone, code: asked.body.code });
  assert.equal(v.status, 200, JSON.stringify(v.body));
  assert.deepEqual(v.body.me, { phone });
  assert.match(v.setCookie, /^tt_me=[^;]+; Path=\/; Max-Age=\d+; HttpOnly; SameSite=Lax/);
  return c;
}

test('sign in with phone + code: a tt_me session, separate from the shop session', async () => {
  const anon = client(env.base);
  assert.deepEqual((await anon.get('/api/me')).body, { me: null });
  for (const [method, pattern] of ME_ROUTES) {
    const path = pattern.replace(':id', '00000000-0000-4000-8000-000000000000');
    const res = await anon.req(method, path, method === 'GET' ? undefined : {});
    assert.equal(res.status, 401, `${method} ${path}`);
  }
  // A shop's own cookie is not a customer session.
  assert.equal((await A.c.get('/api/me/orders')).status, 401);
  // Wrong code: 401 with tries left; no cookie.
  const asked = await anon.post('/api/me/code', { phone: ME });
  const bad = asked.body.code === '000000' ? '111111' : '000000';
  const wrong = await anon.post('/api/me/verify', { phone: ME, code: bad });
  assert.equal(wrong.status, 401);
  assert.equal(wrong.body.attemptsLeft, 4);
  assert.equal(wrong.setCookie, null);
  assert.equal((await anon.post('/api/me/code', { phone: '12' })).status, 400);

  const c = await signIn();
  assert.deepEqual((await c.get('/api/me')).body, { me: { phone: ME } });
  // The phone is kept encrypted, never in the clear.
  const row = env.app.store.db.prepare('SELECT * FROM customers').all();
  assert.ok(row.length >= 1 && !JSON.stringify(row).includes(ME));
  const out = await c.post('/api/me/logout');
  assert.match(out.setCookie, /tt_me=; Path=\/; Max-Age=0/);
  assert.deepEqual((await c.get('/api/me')).body, { me: null });
});

test("orders of this phone across two shops, newest data, due as the tailor's screen", async () => {
  const a1 = makeCard({ customer: { phone: ME, name: 'Meera Shah' }, serial: 4, advance: 300,
    items: [{ garment: 'shirt', qty: 1, unit: 'in', measurements: { chest: 40 }, notes: [], price: 600 }, { garment: 'pant', qty: 1, unit: 'in', measurements: { waist: 32 }, notes: [], price: 700 }] });
  const b1 = makeCard({ customer: { phone: ME, name: 'Meera Shah' }, serial: 9, advance: null, collected: 200,
    items: [{ garment: 'kurta', qty: 1, unit: 'in', measurements: { chest: 38 }, notes: [], price: 900 }] });
  const other = makeCard({ customer: { phone: '9811100022', name: 'Someone Else' } });
  const sample = makeCard({ customer: { phone: ME, name: 'Meera' }, sample: true });
  for (const [S, card] of [[A, a1], [B, b1], [A, other], [B, sample]]) assert.equal((await S.c.put(`/api/shop/cards/${card.id}`, card)).status, 200);
  await A.c.put(`/api/shop/cards/${a1.id}`, { ...a1, rev: 2, status: 'ready' });

  const c = await signIn();
  const { orders } = (await c.get('/api/me/orders')).body;
  assert.equal(orders.length, 2, 'only this phone, no sample cards');
  const byShop = Object.fromEntries(orders.map((o) => [o.shop.name, o]));
  assert.deepEqual(byShop['Asha Tailors'].garments, ['shirt', 'pant']);
  assert.equal(byShop['Asha Tailors'].status, 'ready');
  assert.equal(byShop['Asha Tailors'].balance, 1000, '1300 - 300 advance');
  assert.equal(byShop['Asha Tailors'].shop.area, 'Indiranagar');
  assert.equal(byShop['Bharat Tailors'].balance, 700, '900 - 200 collected at the counter');
  assert.equal(byShop['Bharat Tailors'].shop.id, B.shop.id);
  assert.ok(!JSON.stringify(orders).includes('9811100022'));

  // One order by id: the same answer as the receipt link.
  const v = (await c.get(`/api/me/orders/${a1.id}`)).body;
  assert.equal(v.order.id, a1.id);
  assert.equal(v.customer.firstName, 'Meera');
  assert.equal(v.channel, 'me');
  const { token } = await requestMessage(A.c, a1.id);
  const viaLink = (await client(env.base).get(`/api/r/${token}`)).body;
  const v2 = (await c.get(`/api/me/orders/${a1.id}`)).body; // the receipt request moved the version
  assert.deepEqual({ ...viaLink, channel: 'me' }, v2);
  // Somebody else's order is not found, even signed in.
  assert.equal((await c.get(`/api/me/orders/${other.id}`)).status, 404);
  assert.equal((await c.get(`/api/me/orders/${sample.id}`)).status, 404);
  assert.equal((await c.get('/api/me/orders/not-an-id')).status, 404);
  assert.equal((await c.get(`/api/me/orders/${a1.id}/state`)).body.status, 'ready');

  // "I've paid" through the signed-in route.
  const paid = await c.post(`/api/me/orders/${a1.id}/paid`);
  assert.equal(paid.body.paid.amount, 1000);
  assert.equal((await c.get('/api/me/orders')).body.orders.find((o) => o.id === a1.id).balance, 0);
});

test('three-part rating: stored once per order, averages on My shop, on time from real dates', async () => {
  const card = makeCard({ customer: { phone: ME, name: 'Meera' }, promisedDate: '2026-12-12',
    items: [{ garment: 'blouse', qty: 1, unit: 'in', measurements: { bust: 34 }, notes: [], price: 500 }] });
  await B.c.put(`/api/shop/cards/${card.id}`, card);
  await B.c.put(`/api/shop/cards/${card.id}`, { ...card, rev: 2, status: 'delivered' }); // ready 10 Dec, promised 12 Dec
  const c = await signIn();
  const r = await c.post(`/api/me/orders/${card.id}/rating`, { fit: 5, onTime: false, service: 3 });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual([r.body.rating.fit, r.body.rating.onTime, r.body.rating.service], [5, false, 3]);
  assert.equal(r.body.counted, true, 'MANUAL_LINKS full (no WhatsApp keys): counted');
  const second = makeCard({ customer: { phone: '9811100033', name: 'Ravi' }, promisedDate: '2026-12-11' });
  await B.c.put(`/api/shop/cards/${second.id}`, second);
  await B.c.put(`/api/shop/cards/${second.id}`, { ...second, rev: 2, status: 'delivered' });
  const { token } = await requestMessage(B.c, second.id);
  assert.equal((await client(env.base).post(`/api/r/${token}/rating`, { fit: 4, onTime: true, service: 4 })).status, 200);

  const s = shopScores(env.app.app, B.shop.id);
  assert.equal(s.ratings, 2, 'rated orders');
  assert.equal(s.fit, 4.5);
  assert.equal(s.service, 3.5);
  assert.equal(s.rating, 4, '(5 + 3 + 4 + 4) / 4');
  assert.equal(s.onTimePct, 50, "both were ready by the promised date, but the first customer answered No: that order is late");
  const me = (await B.c.get('/api/shop/me')).body.shop.stats;
  assert.deepEqual([me.rating, me.ratings, me.onTimePct], [4, 2, 50]);
  // The tailor's pull carries the three parts for the Order screen.
  const pulled = (await B.c.get('/api/shop/cards?since=0')).body.cards.find((x) => x.id === card.id).rating;
  assert.deepEqual([pulled.fit, pulled.onTime, pulled.service, pulled.stars], [5, false, 3, 4]);
});

test('demo shops stay out of the tailor directory', async () => {
  const d = client(env.base);
  const made = await d.post('/api/demo/shop');
  assert.equal(made.status, 201);
  await d.put('/api/shop/me', { areaName: 'Indiranagar' });
  const list = (await client(env.base).get('/api/tailors?all=1')).body.shops;
  assert.ok(list.some((s) => s.id === A.shop.id));
  assert.ok(!list.some((s) => s.id === made.body.shop.id));
});
