// Ratings from before the three-part rating are copied into order_ratings once, at start:
// fit and service from the old garment rows, on time from the customer's old answer; a row
// with only an overall score gets fit = service = that score and on_time = NULL.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startApp, newShop, makeCard, client, requestMessage } from './helpers.js';
import { SCHEMA_VERSION } from '../../src/server/db.js';

test('old ratings migrate into order_ratings once, and the shop figures follow', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tapetalk-mig-'));
  const now = () => Date.parse('2026-12-10T06:00:00Z');
  try {
    let env = await startApp({ dataDir: dir, now });
    const S = await newShop(env.base, { name: 'Old Ratings Tailors' });
    const ids = [];
    for (const garments of [['shirt', 'pant'], ['blouse']]) {
      const card = makeCard({ items: garments.map((g) => ({ garment: g, qty: 1, unit: 'in', measurements: {}, notes: [], price: 500 })) });
      await S.c.put(`/api/shop/cards/${card.id}`, card);
      const { token } = await requestMessage(S.c, card.id);
      await S.c.put(`/api/shop/cards/${card.id}`, { ...card, rev: 2, status: 'delivered' });
      assert.equal((await client(env.base).post(`/api/r/${token}/rating`, { fit: 3, onTime: true, service: 3 })).status, 200);
      ids.push(card.id);
    }
    const db = env.app.store.db;
    // Make it look like the older data: per-garment fits, an experience, no order_ratings rows;
    // the second order only kept an overall score.
    const rows = db.prepare('SELECT order_key, garment FROM public_orders WHERE shop_id = ? ORDER BY garment').all(S.shop.id);
    for (const r of rows) {
      if (r.garment === 'shirt') db.prepare('UPDATE public_orders SET fit = 5, experience = 4, customer_on_time = 0 WHERE order_key = ?').run(r.order_key);
      if (r.garment === 'pant') db.prepare('UPDATE public_orders SET fit = 4, experience = 4, customer_on_time = 0 WHERE order_key = ?').run(r.order_key);
      if (r.garment === 'blouse') db.prepare('UPDATE public_orders SET fit = NULL, experience = NULL, customer_on_time = NULL, stars = 4.4 WHERE order_key = ?').run(r.order_key);
    }
    db.exec("DELETE FROM order_ratings; DELETE FROM kv WHERE key = 'ratings_backfilled'");
    await env.close({ keep: true });

    env = await startApp({ dataDir: dir, now });
    const got = Object.fromEntries(env.app.store.db.prepare('SELECT * FROM order_ratings').all().map((r) => [r.card_id, r]));
    assert.deepEqual([got[ids[0]].fit, got[ids[0]].service, got[ids[0]].on_time, got[ids[0]].counted], [5, 4, 0, 1], 'fit: mean of 5 and 4, rounded');
    assert.deepEqual([got[ids[1]].fit, got[ids[1]].service, got[ids[1]].on_time], [4, 4, null], 'only an overall score: fit = service = it, on time unknown');
    const shopC = client(env.base);
    shopC.cookie = S.c.cookie; // the same shop session, on the restarted server
    const stats = (await shopC.get('/api/shop/me')).body.shop.stats;
    assert.equal(stats.ratings, 2);
    assert.equal(stats.rating, 4.3, '(5 + 4 + 4 + 4) / 4 = 4.25');
    // Runs once: a later change is not overwritten on the next start.
    env.app.store.db.prepare('UPDATE order_ratings SET fit = 1 WHERE card_id = ?').run(ids[0]);
    await env.close({ keep: true });
    env = await startApp({ dataDir: dir, now });
    assert.equal(env.app.store.db.prepare('SELECT fit FROM order_ratings WHERE card_id = ?').get(ids[0]).fit, 1);
    assert.equal(Number(env.app.store.db.prepare("SELECT value FROM kv WHERE key = 'schema_version'").get().value), SCHEMA_VERSION);
    await env.close({ keep: true });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
