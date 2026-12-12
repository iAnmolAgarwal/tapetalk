// tools/seed-demo.js: five sample shops with orders, sizes and ratings, one sample customer
// with orders in two of them; safe to run twice; refuses a folder with other shops unless forced.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { seedDemo, SAMPLE_CUSTOMER, SAMPLE_SHOPS } from '../../tools/seed-demo.js';
import { startApp, newShop, client } from '../server/helpers.js';

test('seeds once, is safe to run twice, and fills Orders, My sizes and the directory', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tapetalk-seed-'));
  try {
    const first = await seedDemo({ dataDir: dir });
    assert.deepEqual(first.created, SAMPLE_SHOPS.map((s) => s.name));
    const again = await seedDemo({ dataDir: dir });
    assert.deepEqual(again.created, []);
    assert.equal(again.skipped.length, 5);
    const env = await startApp({ dataDir: dir });
    try {
      const db = env.app.store.db;
      assert.equal(db.prepare("SELECT COUNT(*) AS n FROM shops WHERE kind = 'sample'").get().n, 5);
      assert.equal(db.prepare('SELECT COUNT(*) AS n FROM cards').get().n, 20, 'no order written twice');
      const list = (await client(env.base).get('/api/tailors?all=1')).body.shops;
      assert.equal(list.length, 5);
      assert.ok(list.filter((s) => s.ratings > 0).length >= 4);
      assert.ok(list.some((s) => s.ratings === 0), 'one new shop with no ratings yet');
      // The sample customer signs in and sees orders from two shops, and sizes.
      const c = client(env.base);
      const code = (await c.post('/api/me/code', { phone: SAMPLE_CUSTOMER })).body.code;
      assert.equal((await c.post('/api/me/verify', { phone: SAMPLE_CUSTOMER, code })).status, 200);
      const { orders } = (await c.get('/api/me/orders')).body;
      assert.equal(new Set(orders.map((o) => o.shop.name)).size, 2);
      assert.ok(orders.some((o) => o.status === 'ready') && orders.some((o) => o.status === 'taken') && orders.some((o) => o.status === 'delivered'));
      const sizes = (await c.get('/api/me/sizes')).body.garments;
      assert.ok(sizes.length >= 3);
    } finally {
      await env.close({ keep: true });
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('refuses a data folder that has other shops, unless forced', async () => {
  const env = await startApp();
  try {
    await newShop(env.base, { name: 'A Real Shop' });
    await assert.rejects(seedDemo({ dataDir: env.dir }), /already has 1 other shop/);
    const forced = await seedDemo({ dataDir: env.dir, force: true });
    assert.equal(forced.created.length, 5);
  } finally {
    await env.close();
  }
});
