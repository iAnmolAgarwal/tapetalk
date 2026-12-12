// Every GET leaves the database unchanged (link previews and crawlers fetch with GET).
// Routes come from the router's own table, so a new GET route is tested without
// touching this file; a new :param only needs a value in VALUES.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, newShop, makeCard, requestMessage, snapshot, client } from './helpers.js';
import { ROUTES } from '../../src/server/routes.js';

let env, S, token, card;
const clock = Date.parse('2026-12-14T06:00:00Z'); // fixed: no time-based bookkeeping fires mid-test

before(async () => {
  env = await startApp({ now: () => clock });
  S = await newShop(env.base, { name: 'Get Safe' });
  card = makeCard({ customer: { phone: '9876543210', name: 'Ramesh' } });
  await S.c.put(`/api/shop/cards/${card.id}`, card);
  token = (await requestMessage(S.c, card.id)).token;
  await S.c.put(`/api/shop/cards/${card.id}`, { ...card, rev: 2, status: 'delivered' });
});
after(() => env.close());

function values() {
  return { id: card.id, token, phone: '9876543210', slug: 'get-safe', key: 'x'.repeat(43), photo: 'photo_1' };
}

function paths() {
  const v = values();
  const out = [];
  for (const r of ROUTES.filter((x) => x.method === 'GET')) {
    const missing = [...r.pattern.matchAll(/:(\w+)/g)].map((m) => m[1]).filter((k) => !(k in v));
    assert.deepEqual(missing, [], `add a value for ${missing} in get-safe.test.js`);
    let path = r.pattern.replace(/:(\w+)/g, (_, k) => v[k]);
    if (path.startsWith('/api/customers/') && path.endsWith('/last')) path += '?garment=shirt';
    if (path === '/api/orders') path += '?limit=5';
    out.push(path);
  }
  // Pages and files too.
  out.push('/', '/demo', `/r/${token}`, '/r/not-a-real-token-but-long-enough-000000000', '/customer/app.js', '/me', '/me/orders', '/vendor/qr.js', '/api/r/nope', '/nothing-here');
  return out;
}

test('every GET route is listed and found', () => {
  const gets = ROUTES.filter((r) => r.method === 'GET').map((r) => r.pattern);
  for (const p of ['/api/health', '/api/config', '/api/shop/me', '/api/shop/cards', '/api/r/:token', '/api/r/:token/state']) {
    assert.ok(gets.includes(p), p);
  }
});

for (const who of ['anonymous', 'signed-in shop']) {
  test(`every GET leaves the database unchanged (${who})`, async () => {
    const c = who === 'anonymous' ? client(env.base) : S.c;
    const db = env.app.store.db;
    for (const path of paths()) {
      const before = snapshot(db);
      const res = await c.req('GET', path);
      assert.ok(res.status < 500, `${path}: ${res.status}`);
      assert.equal(res.setCookie, null, `${path} set a cookie`);
      assert.equal(snapshot(db), before, `GET ${path} changed the database`);
      const head = await fetch(env.base + path, { method: 'HEAD', headers: c.cookie ? { Cookie: c.cookie } : {} });
      assert.ok(head.status < 500);
      assert.equal(snapshot(db), before, `HEAD ${path} changed the database`);
    }
  });
}
