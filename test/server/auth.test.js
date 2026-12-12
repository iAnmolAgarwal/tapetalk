import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startApp, client, newShop, freshPhone, makeCard } from './helpers.js';
import { SHOP_ROUTES } from '../../src/server/routes.js';
import { tokenHash, isHttps } from '../../src/server/auth.js';

let t0 = Date.parse('2026-12-13T08:00:00Z');
let clock = t0;
let env;

before(async () => {
  env = await startApp({ now: () => clock });
});
after(() => env.close());

test('create a shop: 201, cookie set, PIN never echoed', async () => {
  const c = client(env.base);
  const phone = freshPhone();
  const res = await c.post('/api/shops', { name: '  Lakshmi   Tailors ', phone: `+91 ${phone}`, pin: '402913', area: 'jayanagar' });
  assert.equal(res.status, 201);
  assert.equal(res.body.shop.name, 'Lakshmi Tailors');
  assert.equal(res.body.shop.kind, 'live');
  assert.equal(res.body.shop.phone, phone);
  assert.equal(res.body.shop.listing.areaId, 'jayanagar');
  assert.equal(res.body.shop.listing.listed, false);
  assert.ok(!JSON.stringify(res.body).includes('402913'));
  assert.match(res.setCookie, /^tt_shop=[A-Za-z0-9_-]{40,}; Path=\/; Max-Age=7776000; HttpOnly; SameSite=Lax$/);
  const me = await c.get('/api/shop/me');
  assert.equal(me.status, 200);
  assert.equal(me.body.shop.id, res.body.shop.id);
});

test('only the SHA-256 of the session token is stored', async () => {
  const { c } = await newShop(env.base);
  const token = c.cookie.split('=')[1];
  const rows = env.app.store.db.prepare('SELECT token_hash FROM sessions').all().map((r) => r.token_hash);
  assert.ok(rows.includes(tokenHash(token)));
  assert.ok(!rows.includes(token));
});

test('create validates input and refuses a taken number', async () => {
  const c = client(env.base);
  const phone = freshPhone();
  for (const body of [
    { name: 'A', phone, pin: '12345' },
    { name: 'A', phone, pin: 123456 },
    { name: 'A', phone, pin: '12345a' },
    { name: 'A', phone: '123', pin: '123456' },
    { name: '', phone, pin: '123456' },
    { name: 'A', phone, pin: '123456', area: 'Not An Id!' },
  ]) {
    const res = await c.post('/api/shops', body);
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.equal(typeof res.body.error, 'string');
  }
  assert.equal((await c.post('/api/shops', { name: 'A', phone, pin: '123456' })).status, 201);
  const again = await client(env.base).post('/api/shops', { name: 'B', phone, pin: '654321' });
  assert.equal(again.status, 409);
});

test('sign in with the right PIN; wrong PIN is 401 with one message', async () => {
  const { phone, pin, shop } = await newShop(env.base);
  const c = client(env.base);
  const wrong = await c.post('/api/shops/login', { phone, pin: '000000' });
  assert.equal(wrong.status, 401);
  assert.equal(wrong.body.error, 'Phone number or PIN is wrong');
  assert.equal(c.cookie, '');
  const unknown = await c.post('/api/shops/login', { phone: freshPhone(), pin: '000000' });
  assert.equal(unknown.status, 401);
  assert.equal(unknown.body.error, wrong.body.error, 'unknown number looks the same as a wrong PIN');

  const ok = await c.post('/api/shops/login', { phone, pin });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.shop.id, shop.id);
  assert.equal((await c.get('/api/shop/me')).body.shop.id, shop.id);
});

test('5 wrong PINs lock that number for 15 minutes, even with the right PIN', async () => {
  const { phone, pin } = await newShop(env.base);
  const other = await newShop(env.base);
  const c = client(env.base);
  for (let i = 1; i <= 4; i++) assert.equal((await c.post('/api/shops/login', { phone, pin: '999999' })).status, 401, `try ${i}`);
  const fifth = await c.post('/api/shops/login', { phone, pin: '999999' });
  assert.equal(fifth.status, 429);
  assert.match(fifth.body.error, /15 minutes/);
  assert.equal(fifth.headers.get('retry-after'), '900');

  const right = await c.post('/api/shops/login', { phone, pin });
  assert.equal(right.status, 429, 'right PIN still locked');
  assert.equal((await c.post('/api/shops/login', { phone: other.phone, pin: other.pin })).status, 200, 'other numbers unaffected');

  clock += 14 * 60 * 1000;
  assert.equal((await c.post('/api/shops/login', { phone, pin })).status, 429);
  clock += 61 * 1000;
  assert.equal((await c.post('/api/shops/login', { phone, pin })).status, 200, 'unlocked after 15 minutes');

  // A success resets the count: four more wrong tries do not lock.
  for (let i = 0; i < 4; i++) await c.post('/api/shops/login', { phone, pin: '999999' });
  assert.equal((await c.post('/api/shops/login', { phone, pin })).status, 200);
});

test('a number with no shop locks the same way (no hint that it exists)', async () => {
  const phone = freshPhone();
  const c = client(env.base);
  for (let i = 0; i < 4; i++) assert.equal((await c.post('/api/shops/login', { phone, pin: '111111' })).status, 401);
  assert.equal((await c.post('/api/shops/login', { phone, pin: '111111' })).status, 429);
});

test('the per-address limit stops PIN guessing across many numbers', async () => {
  const small = await startApp({ limits: { loginFail: [3, 60 * 60 * 1000] } });
  try {
    const { phone, pin } = await newShop(small.base);
    const c = client(small.base);
    for (let i = 0; i < 3; i++) assert.equal((await c.post('/api/shops/login', { phone: freshPhone(), pin: '111111' })).status, 401);
    const blocked = await c.post('/api/shops/login', { phone, pin });
    assert.equal(blocked.status, 429);
    assert.ok(Number(blocked.headers.get('retry-after')) > 0);
    // A different address (as reported by a local tunnel) is not blocked.
    const other = client(small.base, { 'X-Forwarded-For': '203.0.113.9' });
    assert.equal((await other.post('/api/shops/login', { phone, pin })).status, 200);
  } finally {
    await small.close();
  }
});

test('logout ends the session on the server', async () => {
  const { c } = await newShop(env.base);
  const saved = c.cookie;
  const out = await c.post('/api/shops/logout');
  assert.equal(out.status, 200);
  assert.match(out.setCookie, /tt_shop=; Path=\/; Max-Age=0/);
  const replay = client(env.base);
  replay.cookie = saved;
  assert.equal((await replay.get('/api/shop/me')).status, 401, 'old token no longer works');
});

test('every shop route needs the cookie; a made-up cookie is refused', async () => {
  assert.ok(SHOP_ROUTES.length >= 6);
  const id = makeCard().id;
  const forged = client(env.base);
  forged.cookie = 'tt_shop=' + 'A'.repeat(43);
  for (const c of [client(env.base), forged]) {
    for (const [method, pattern] of SHOP_ROUTES) {
      const path = pattern.replace(':id', id);
      const res = await c.req(method, path, method === 'PUT' ? makeCard({ id }) : undefined);
      assert.equal(res.status, 401, `${method} ${path}`);
      assert.equal(res.body.error, 'Sign in first');
    }
  }
});

test('PUT /api/shop/me changes name and listing; demo shops cannot be listed', async () => {
  const { c } = await newShop(env.base);
  const res = await c.put('/api/shop/me', {
    name: 'Lakshmi Ladies Tailor', upiId: 'lakshmi@okaxis', area: 'basavanagudi', areaName: 'Basavanagudi',
    isHome: true, garments: ['blouse', 'salwar'], startsAt: { blouse: 450 }, listed: true,
  });
  assert.equal(res.status, 200);
  assert.equal(res.body.shop.name, 'Lakshmi Ladies Tailor');
  assert.equal(res.body.shop.upiId, 'lakshmi@okaxis');
  assert.deepEqual(res.body.shop.listing.garments, ['blouse', 'salwar']);
  assert.equal(res.body.shop.listing.listed, true);
  assert.equal((await c.put('/api/shop/me', { upiId: 'not a upi' })).status, 400);
  assert.equal((await c.put('/api/shop/me', { garments: ['cape'] })).status, 400);

  const demo = client(env.base);
  assert.equal((await demo.post('/api/demo/shop')).status, 201);
  const d = await demo.put('/api/shop/me', { listed: true });
  assert.equal(d.body.shop.listing.listed, false);
});

test('Secure cookie only over https (forwarded proto or the public address)', async () => {
  const viaProxy = await client(env.base, { 'X-Forwarded-Proto': 'https' }).post('/api/demo/shop');
  assert.match(viaProxy.setCookie, /; Secure$/);
  const local = await client(env.base).post('/api/demo/shop');
  assert.doesNotMatch(local.setCookie, /Secure/);

  // fetch cannot fake the Host header, so check the rule directly.
  const req = (host, extra = {}) => ({ socket: {}, headers: { host, ...extra } });
  assert.equal(isHttps(req('tapetalk.example.ts.net'), 'https://tapetalk.example.ts.net'), true);
  assert.equal(isHttps(req('localhost:3000'), 'https://tapetalk.example.ts.net'), false);
  assert.equal(isHttps(req('tapetalk.example.ts.net'), 'http://tapetalk.example.ts.net'), false);
  assert.equal(isHttps(req('localhost:3000', { 'x-forwarded-proto': 'https' })), true);
  assert.equal(isHttps({ socket: { encrypted: true }, headers: {} }), true);
});

test('demo shop: own cookie, PIN once, two sample cards, never listed, gone after 48 hours', async () => {
  const c = client(env.base);
  const res = await c.post('/api/demo/shop');
  assert.equal(res.status, 201);
  const { shop, phone, pin } = res.body;
  assert.equal(shop.kind, 'demo');
  assert.match(pin, /^\d{6}$/);
  assert.match(phone, /^00\d{8}$/);
  assert.equal(Date.parse(shop.expiresAt) - clock, 48 * 60 * 60 * 1000);
  assert.equal(shop.listing.listed, false);

  const me = await c.get('/api/shop/me');
  assert.ok(!JSON.stringify(me.body).includes(`"pin"`), 'PIN not shown again');

  const pulled = await c.get('/api/shop/cards');
  const names = pulled.body.cards.map((x) => x.card.customer.name).sort();
  assert.deepEqual(names, ['Ramesh Kumar', 'Sunita Rao']);
  const ramesh = pulled.body.cards.find((x) => x.card.customer.name.startsWith('Ramesh')).card;
  assert.deepEqual(ramesh.items.map((i) => i.garment), ['shirt', 'pant']);
  assert.equal(ramesh.items[0].measurements.chest, 40);

  // The PIN signs in on a second phone.
  const second = client(env.base);
  assert.equal((await second.post('/api/shops/login', { phone, pin })).status, 200);

  // Two demo shops never share cards.
  const other = client(env.base);
  await other.post('/api/demo/shop');
  const otherIds = (await other.get('/api/shop/cards')).body.cards.map((x) => x.id);
  for (const x of pulled.body.cards) assert.ok(!otherIds.includes(x.id));

  clock += 48 * 60 * 60 * 1000 + 1000;
  assert.equal((await c.get('/api/shop/me')).status, 401, 'session ends with the shop');
  await client(env.base).post('/api/demo/shop'); // creating a demo shop sweeps expired ones
  const left = env.app.store.db.prepare('SELECT COUNT(*) AS n FROM shops WHERE id = ?').get(shop.id).n;
  assert.equal(left, 0);
  const cardsLeft = env.app.store.db.prepare('SELECT COUNT(*) AS n FROM cards WHERE shop_id = ?').get(shop.id).n;
  assert.equal(cardsLeft, 0);
  assert.equal((await second.post('/api/shops/login', { phone, pin })).status, 401);
});
