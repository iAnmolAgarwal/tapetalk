import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../../src/server/index.js';

let app, base, dir;

before(async () => {
  dir = mkdtempSync(join(tmpdir(), 'tapetalk-'));
  // The Round 2 open routes answer only with the legacy switch on.
  app = createApp({ port: 0, dataDir: dir, shopName: 'Test Shop', elevenLabsKey: '', legacyOpenRoutes: true });
  await new Promise((r) => app.server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${app.server.address().port}`;
});

after(async () => {
  await new Promise((r) => app.server.close(r));
  rmSync(dir, { recursive: true, force: true });
});

const post = (path, body, raw) =>
  fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: raw ?? JSON.stringify(body) });

const validOrder = () => ({
  customer: { phone: '98765 11111', name: 'Test Person' },
  garment: 'shirt', unit: 'in',
  measurements: { chest: 40, waist: 34 },
  deliveryDate: '2026-12-01', notes: ['x'],
});

test('health and config', async () => {
  assert.deepEqual(await (await fetch(base + '/api/health')).json(), { ok: true });
  assert.deepEqual(await (await fetch(base + '/api/config')).json(),
    { shopName: 'Test Shop', speech: 'browser', bot: false, manualLinks: 'full', optionalKeys: { ELEVENLABS_API_KEY: false }, codeProvider: 'none', clientLog: false });
});

test('seeded sample customer has a shirt and a pant', async () => {
  const res = await fetch(base + '/api/customers/9876543210');
  assert.equal(res.status, 200);
  const c = await res.json();
  assert.equal(c.name, 'Ramesh (sample)');
  assert.deepEqual(c.orders.map((o) => o.garment).sort(), ['pant', 'shirt']);
  assert.ok(c.orders[0].id > c.orders[1].id, 'newest first');
  for (const f of ['chest', 'waist', 'shoulder', 'sleeve', 'length', 'neck']) {
    assert.equal(typeof c.orders.find((o) => o.garment === 'shirt').measurements[f], 'number');
  }
});

test('last order per garment', async () => {
  const res = await fetch(base + '/api/customers/9876543210/last?garment=pant');
  assert.equal(res.status, 200);
  assert.equal((await res.json()).garment, 'pant');
  assert.equal((await fetch(base + '/api/customers/9876543210/last?garment=kurta')).status, 404);
  assert.equal((await fetch(base + '/api/customers/9876543210/last?garment=cape')).status, 400);
});

test('create, fetch and list orders', async () => {
  const res = await post('/api/orders', validOrder());
  assert.equal(res.status, 201);
  const order = await res.json();
  assert.equal(order.customer.phone, '9876511111');
  assert.equal(order.measurements.chest, 40);
  assert.ok(order.createdAt);

  const got = await (await fetch(`${base}/api/orders/${order.id}`)).json();
  assert.deepEqual(got, order);

  const list = await (await fetch(base + '/api/orders?limit=2')).json();
  assert.equal(list.length, 2);
  assert.equal(list[0].id, order.id);

  const cust = await (await fetch(base + '/api/customers/9876511111')).json();
  assert.equal(cust.orders.length, 1);
});

test('a later order without a name keeps the stored name', async () => {
  const o = validOrder();
  o.customer.name = '';
  await post('/api/orders', o);
  const cust = await (await fetch(base + '/api/customers/9876511111')).json();
  assert.equal(cust.name, 'Test Person');
  assert.equal(cust.orders.length, 2);
});

test('validation errors are JSON 400s', async () => {
  const cases = [
    (o) => { o.customer.phone = '12345'; },
    (o) => { o.garment = 'cape'; },
    (o) => { o.unit = 'yards'; },
    (o) => { o.measurements.chest = 'forty'; },
    (o) => { o.measurements.chest = -3; },
    (o) => { o.deliveryDate = 'tomorrow'; },
    (o) => { o.notes = 'nope'; },
  ];
  for (const mutate of cases) {
    const o = validOrder();
    mutate(o);
    const res = await post('/api/orders', o);
    assert.equal(res.status, 400);
    assert.equal(typeof (await res.json()).error, 'string');
  }
  assert.equal((await post('/api/orders', null, '{not json')).status, 400);
});

test('oversized body is rejected', async () => {
  const o = validOrder();
  o.notes = ['y'.repeat(120 * 1024)];
  const res = await post('/api/orders', o).catch(() => null);
  if (res) assert.equal(res.status, 413);
});

const put = (path, body, raw) =>
  fetch(base + path, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: raw ?? JSON.stringify(body) });

test('saving a saved card again updates it and keeps its number', async () => {
  const first = await (await post('/api/orders', validOrder())).json();
  const before = (await (await fetch(base + '/api/orders?limit=200')).json()).length;

  const changed = validOrder();
  changed.measurements.chest = 41;
  changed.notes = ['x', 'double pocket'];
  const res = await put(`/api/orders/${first.id}`, changed);
  assert.equal(res.status, 200);
  const updated = await res.json();
  assert.equal(updated.id, first.id);
  assert.equal(updated.measurements.chest, 41);
  assert.deepEqual(updated.notes, ['x', 'double pocket']);
  assert.equal(updated.createdAt, first.createdAt);

  assert.deepEqual(await (await fetch(`${base}/api/orders/${first.id}`)).json(), updated);
  const after = (await (await fetch(base + '/api/orders?limit=200')).json()).length;
  assert.equal(after, before, 'no new card number');
});

test('updating validates like creating and 404s when missing', async () => {
  const { id } = await (await post('/api/orders', validOrder())).json();
  const bad = validOrder();
  bad.garment = 'cape';
  const res = await put(`/api/orders/${id}`, bad);
  assert.equal(res.status, 400);
  assert.equal(typeof (await res.json()).error, 'string');
  assert.equal((await put(`/api/orders/${id}`, null, '{not json')).status, 400);
  assert.equal((await put('/api/orders/99999', validOrder())).status, 404);
  assert.equal((await put('/api/orders/abc', validOrder())).status, 404);
});

test('unknown routes and ids', async () => {
  assert.equal((await fetch(base + '/api/orders/99999')).status, 404);
  assert.equal((await fetch(base + '/api/orders/abc')).status, 404);
  assert.equal((await fetch(base + '/api/customers/9000000000')).status, 404);
  assert.equal((await fetch(base + '/api/customers/12')).status, 400);
  assert.equal((await fetch(base + '/api/nothing')).status, 404);
  assert.equal((await fetch(base + '/api/health', { method: 'POST' })).status, 405);
  const err = await (await fetch(base + '/api/nothing')).json();
  assert.ok(err.error);
});
