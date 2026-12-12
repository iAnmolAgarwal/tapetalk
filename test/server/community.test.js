// Delivered and rating effects on public_orders, listing_stats and the community version.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, newShop, makeCard, requestMessage, client } from './helpers.js';
import { PUBLIC_ORDER_COLUMNS } from '../../src/server/community.js';

let clock = Date.parse('2026-12-14T06:00:00Z');
let env, S, db;
const version = () => Number(db.prepare("SELECT value FROM kv WHERE key = 'community_version'").get().value);
const stats = (garment = '') => db.prepare('SELECT * FROM listing_stats WHERE shop_id = ? AND garment = ?').get(S.shop.id, garment);
const rows = () => db.prepare('SELECT * FROM public_orders WHERE shop_id = ? ORDER BY garment').all(S.shop.id);

before(async () => {
  env = await startApp({ now: () => clock });
  db = env.app.store.db;
  S = await newShop(env.base, { name: 'Stats Shop' });
});
after(() => env.close());

const order = (extra = {}) => makeCard({
  customer: { phone: '9822233344', name: 'Meera Private' },
  items: [
    { garment: 'shirt', qty: 1, unit: 'in', measurements: { chest: 38 }, notes: ['secret note'], price: 600 },
    { garment: 'pant', qty: 1, unit: 'in', measurements: { waist: 30 }, notes: [], price: 900 },
  ],
  promisedDate: '2026-12-15',
  ...extra,
});

test('the public table has only the fixed columns: no name, phone or measurement', () => {
  const cols = db.prepare('PRAGMA table_info(public_orders)').all().map((c) => c.name);
  assert.deepEqual(cols, PUBLIC_ORDER_COLUMNS);
  for (const t of ['public_orders', 'listing_stats', 'listings']) {
    const names = db.prepare(`PRAGMA table_info(${t})`).all().map((c) => c.name);
    assert.ok(!names.some((n) => /phone|measure|note|customer_name|^name$/.test(n)), `${t}: ${names}`);
  }
});

test('first Delivered writes one row per garment, the stats, and bumps the version', async () => {
  const card = order();
  await S.c.put(`/api/shop/cards/${card.id}`, card);
  const v0 = version();
  await S.c.put(`/api/shop/cards/${card.id}`, { ...card, rev: 2, status: 'ready' });
  assert.equal(rows().length, 0, 'ready alone writes nothing public');
  assert.equal(version(), v0);
  clock += 24 * 60 * 60 * 1000;
  await S.c.put(`/api/shop/cards/${card.id}`, { ...card, rev: 3, status: 'delivered' });
  const r = rows();
  assert.deepEqual(r.map((x) => [x.garment, x.price, x.on_time, x.promised_date, x.ready_date, x.delivered_month, x.counted]), [
    ['pant', 900, 1, '2026-12-15', '2026-12-14', '2026-12', 0],
    ['shirt', 600, 1, '2026-12-15', '2026-12-14', '2026-12', 0],
  ]);
  assert.ok(!JSON.stringify(r).includes('Meera') && !JSON.stringify(r).includes('9822233344') && !JSON.stringify(r).includes('secret'));
  assert.equal(version(), v0 + 1);
  assert.equal(stats().delivered, 2);
  assert.equal(stats().on_time, 2);
  assert.equal(stats('shirt').delivered, 1);
  assert.equal(stats().rating_count, 0);

  // Undo delivered takes the public rows back out; delivering again writes them once more.
  await S.c.put(`/api/shop/cards/${card.id}`, { ...card, rev: 4, status: 'ready' });
  assert.equal(rows().length, 0, 'an undone Delivered is not counted');
  assert.equal(stats().delivered, 0);
  await S.c.put(`/api/shop/cards/${card.id}`, { ...card, rev: 5, status: 'delivered' });
  await S.c.put(`/api/shop/cards/${card.id}`, { ...card, rev: 6, status: 'delivered' });
  assert.equal(rows().length, 2, 'saving again does not add rows');
  assert.equal(version(), v0 + 3);
});

test('a counted rating updates the rows, the stats and the version', async () => {
  const card = order();
  await S.c.put(`/api/shop/cards/${card.id}`, card);
  const { token } = await requestMessage(S.c, card.id);
  await S.c.put(`/api/shop/cards/${card.id}`, { ...card, rev: 2, status: 'delivered' });
  const v0 = version();
  const before = stats();
  const res = await client(env.base).post(`/api/r/${token}/rating`, { fit: 5, onTime: false, service: 4 });
  assert.equal(res.status, 200);
  assert.equal(version(), v0 + 1);
  const after = stats();
  assert.equal(after.rating_count, before.rating_count + 2, 'one public row per garment');
  // Each garment row carries the order's score: the average of fit and service, (5 + 4) / 2.
  assert.equal(Math.round((after.stars_sum - before.stars_sum) * 1000) / 1000, 9);
  assert.equal(after.fit_sum - before.fit_sum, 10);
  assert.equal(after.late, before.late, "on time stays the figure from real dates, not the customer's No");
  assert.equal(stats('shirt').stars_sum, 4.5);
  const row = env.app.store.db.prepare('SELECT * FROM order_ratings WHERE shop_id = ? AND card_id = ?').get(S.shop.id, card.id);
  assert.deepEqual([row.fit, row.on_time, row.service, row.counted], [5, 0, 4, 1], "one order_ratings row keeps the customer's three answers");
});

test('GET /api/shop/me carries the shop\'s own rating, rating count and on-time share', async () => {
  const me = (await S.c.get('/api/shop/me')).body.shop;
  const st = stats();
  const r = env.app.store.db.prepare('SELECT COUNT(*) AS n, SUM(fit) AS f, SUM(service) AS s FROM order_ratings WHERE shop_id = ? AND counted = 1').get(S.shop.id);
  assert.ok(r.n > 0);
  assert.equal(me.stats.ratings, r.n, 'Ratings = rated orders, not garment rows');
  assert.equal(me.stats.rating, Math.round(((r.f + r.s) / (2 * r.n)) * 10) / 10, 'Rating = average of every fit and service value');
  assert.equal(me.stats.fit, Math.round((r.f / r.n) * 10) / 10);
  assert.equal(me.stats.service, Math.round((r.s / r.n) * 10) / 10);
  // Per order, not per garment: the first order was ready in time; the second too, but its
  // customer answered No to "On time", so it counts as late.
  assert.equal(st.on_time, 4, 'two garment rows each, all ready by the date');
  assert.equal(me.stats.onTimePct, 50);
  assert.equal(me.stats.delivered, 2, 'orders, not garments');
  const fresh = await newShop(env.base, { name: 'Quiet Shop' });
  assert.deepEqual((await fresh.c.get('/api/shop/me')).body.shop.stats,
    { rating: null, ratings: 0, onTimePct: null, delivered: 0, fit: null, service: null });
});

test('a date moved later after the first promise does not make a late order on time', async () => {
  const card = order({ promisedDate: '2026-12-10' });
  await S.c.put(`/api/shop/cards/${card.id}`, card);
  await S.c.put(`/api/shop/cards/${card.id}`, { ...card, rev: 2, promisedDate: '2026-12-30', status: 'delivered' });
  const late = db.prepare('SELECT on_time, promised_date FROM public_orders WHERE shop_id = ? AND promised_date = ?').all(S.shop.id, '2026-12-10');
  assert.equal(late.length, 2);
  assert.ok(late.every((x) => x.on_time === 0));
});

test('price line appears with 5 priced delivered orders for a garment', async () => {
  const fresh = await newShop(env.base, { name: 'Price Shop' });
  const priced = (p) => makeCard({ items: [{ garment: 'kurta', qty: 1, unit: 'in', measurements: { chest: 40 }, price: p }], status: 'delivered' });
  for (const p of [400, 500, 600, 700]) {
    const c = priced(p);
    await fresh.c.put(`/api/shop/cards/${c.id}`, c);
  }
  const get = () => db.prepare("SELECT * FROM listing_stats WHERE shop_id = ? AND garment = 'kurta'").get(fresh.shop.id);
  assert.equal(get().price_p25, null);
  assert.equal(get().priced_count, 4);
  const c = priced(800);
  await fresh.c.put(`/api/shop/cards/${c.id}`, c);
  assert.equal(get().price_p25, 500);
  assert.equal(get().price_p75, 700);
});

test('sample cards (every demo shop starts with one delivered) stay out of the public tables', async () => {
  const demo = client(env.base);
  const res = await demo.post('/api/demo/shop');
  assert.equal(res.status, 201);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM public_orders WHERE shop_id = ?').get(res.body.shop.id).n, 0);
});
