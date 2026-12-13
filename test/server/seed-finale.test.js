// tools/seed-finale.js: wipes a data folder and leaves the owner's shop and customer account
// with orders in every state, the sample shops for Find a tailor, and nothing else. Checked
// through the app's own routes, and new shops and customers still sign up afterwards.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { seedFinale, OWNER, SAMPLE_SHOPS } from '../../tools/seed-finale.js';
import { startApp, newShop, client } from './helpers.js';
import { dueOf } from '../../src/core/order.js';

const IST = 5.5 * 60 * 60 * 1000;
const ymd = (ms) => new Date(ms + IST).toISOString().slice(0, 10);

async function tailorSignIn(base, phone, pin) {
  const c = client(base);
  const code = (await c.post('/api/auth/code', { phone, purpose: 'signin' })).body.code;
  const { token } = (await c.post('/api/auth/verify', { phone, code })).body;
  const res = await c.post('/api/shops/login', { phone, pin, codeToken: token });
  return { c, res };
}

async function customerSignIn(base, phone) {
  const c = client(base);
  const code = (await c.post('/api/me/code', { phone })).body.code;
  const res = await c.post('/api/me/verify', { phone, code });
  return { c, res };
}

test('seeds the demo account and sample shops, refuses a used folder without --wipe, and is the same twice', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tapetalk-finale-'));
  try {
    // Something made before: an old shop on the owner's number and another shop.
    let env = await startApp({ dataDir: dir });
    await newShop(env.base, { name: 'Old Test Shop', phone: OWNER.phone, pin: '111111' });
    await newShop(env.base, { name: 'Someone Else', phone: '5550099900' });
    await env.close({ keep: true });

    await assert.rejects(seedFinale({ dataDir: dir }), /--wipe/);
    const first = await seedFinale({ dataDir: dir, wipe: true });
    assert.equal(first.wiped.shops, 2);
    const again = await seedFinale({ dataDir: dir, wipe: true });
    assert.deepEqual({ ...again, wiped: null }, { ...first, wiped: null }, 'same result twice');

    env = await startApp({ dataDir: dir });
    try {
      const db = env.app.store.db;
      assert.equal(db.prepare('SELECT COUNT(*) AS n FROM shops').get().n, 1 + SAMPLE_SHOPS.length, 'only the seeded shops');
      assert.equal(db.prepare("SELECT COUNT(*) AS n FROM shops WHERE kind = 'live'").get().n, 1);

      // The old PIN and the other shop are gone.
      assert.equal((await tailorSignIn(env.base, OWNER.phone, '111111')).res.status, 401);
      assert.equal((await client(env.base).post('/api/auth/code', { phone: '5550099900', purpose: 'signin' })).status, 404);

      // Tailor app: phone, code, PIN.
      const { c: t, res } = await tailorSignIn(env.base, OWNER.phone, OWNER.pin);
      assert.equal(res.status, 200);
      const shop = (await t.get('/api/shop/me')).body.shop;
      assert.equal(shop.name, OWNER.shop);
      assert.equal(shop.upiId, OWNER.upi);
      assert.equal(shop.listing.areaName, 'Koramangala');
      assert.equal(shop.stats.ratings, 5);
      assert.equal(shop.stats.rating, 4.6);
      assert.equal(shop.stats.onTimePct, 86);
      assert.equal(shop.stats.delivered, 7);

      const cards = (await t.get('/api/shop/cards?since=0')).body.cards;
      assert.equal(cards.length, 15);
      const recs = cards.map((x) => ({ ...x.card, status: x.status, paid: x.paid }));
      const today = ymd(Date.now());
      const making = recs.filter((r) => r.status === 'taken');
      assert.equal(making.filter((r) => r.promisedDate === today).length, 2, 'two due today');
      assert.equal(making.filter((r) => r.promisedDate < today).length, 1, 'one late');
      assert.ok(making.some((r) => r.promisedDate > today));
      const ready = recs.filter((r) => r.status === 'ready');
      assert.equal(ready.length, 2);
      assert.ok(ready.every((r) => dueOf(r) > 0), 'ready orders have a balance to collect');
      const delivered = recs.filter((r) => r.status === 'delivered');
      assert.equal(delivered.filter((r) => dueOf(r) > 0).length, 1, 'one delivered with a balance');
      assert.equal(delivered.filter((r) => dueOf(r) === 0).length, 6);
      assert.equal(new Set(recs.map((r) => r.customer.phone)).size, 8, 'eight customers');
      assert.ok(recs.some((r) => r.items.length > 1), 'multi-garment orders');
      for (const r of recs) {
        const total = r.items.reduce((a, i) => a + i.price * i.qty, 0);
        assert.ok(r.advance <= total, 'advance never above the total');
        for (const i of r.items) assert.ok(Object.keys(i.measurements).length >= 5, 'full sizes');
      }
      assert.ok(cards.every((x) => x.messages.some((m) => m.kind === 'receipt')), 'receipts sent');
      assert.equal(cards.filter((x) => x.rating).length, 5);
      for (const x of cards.filter((y) => y.status === 'delivered')) {
        assert.ok(x.readyAt && x.readyAt <= x.card.statusAt, 'ready before delivered');
      }

      // Customer app: the same phone, a code, no PIN.
      const { c: me, res: mr } = await customerSignIn(env.base, OWNER.phone);
      assert.equal(mr.status, 200);
      const { orders } = (await me.get('/api/me/orders')).body;
      assert.equal(orders.length, 4);
      assert.equal(new Set(orders.map((x) => x.shop.name)).size, 3);
      assert.ok(!orders.some((x) => x.shop.name === OWNER.shop));
      assert.ok(orders.some((x) => x.status === 'taken' && x.promisedDate > today));
      const readyOrder = orders.find((x) => x.status === 'ready');
      assert.ok(readyOrder.balance > 0);
      const page = (await me.get(`/api/me/orders/${readyOrder.id}`)).body;
      assert.equal(page.customer.firstName, OWNER.customerName);
      assert.ok(page.shop.upiId, 'a UPI ID to pay to');
      const unrated = orders.find((x) => x.status === 'delivered' && !x.rated);
      assert.ok(unrated);
      assert.equal((await me.get(`/api/me/orders/${unrated.id}`)).body.rateWindow.open, true);
      assert.ok(orders.some((x) => x.status === 'delivered' && x.rated));
      const sizes = (await me.get('/api/me/sizes')).body.garments;
      for (const g of ['shirt', 'pant', 'kurta']) assert.ok(sizes.some((x) => x.garment === g), `sizes for ${g}`);
      assert.ok(sizes.find((x) => x.garment === 'shirt').sets[0].bestFit);

      // Find a tailor: the sample shops and the owner's, with ratings and on-time figures.
      const list = (await me.get('/api/tailors?all=1')).body.shops;
      assert.equal(list.length, 6);
      assert.ok(list.every((s) => s.ratings > 0 && s.onTimePct !== null && s.area));
      const sharma = list.find((s) => s.name === OWNER.shop);
      const pub = (await client(env.base).get(`/api/tailors/${sharma.id}`)).body;
      assert.equal(pub.rating, 4.6);
      assert.ok(pub.garments.length >= 5);

      // Sign-up still works for anyone: a new shop and a new customer.
      const fresh = await newShop(env.base, { name: 'Brand New Tailors', phone: '5550099901' });
      assert.equal(fresh.shop.name, 'Brand New Tailors');
      assert.equal((await fresh.c.get('/api/shop/cards?since=0')).body.cards.length, 0);
      const { c: nc, res: nr } = await customerSignIn(env.base, '5550099902');
      assert.equal(nr.status, 200);
      assert.deepEqual((await nc.get('/api/me/orders')).body.orders, []);
    } finally {
      await env.close({ keep: true });
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('an empty data folder needs no --wipe', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tapetalk-finale-'));
  try {
    const r = await seedFinale({ dataDir: dir });
    assert.equal(r.totalShops, 6);
    assert.equal(r.customerOrders, 4);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
