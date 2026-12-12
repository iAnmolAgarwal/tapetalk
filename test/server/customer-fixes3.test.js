// Fix round 3 (customer side and shared server data): the UPI QR for a long Hindi shop name,
// a Hindi area kept and listed, one rating and on-time figure on every screen, Undo rolling
// the public numbers back, a receipt link with a trailing slash, and server validation.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startApp, newShop, makeCard, client, requestMessage, freshPhone } from './helpers.js';
import { seedDemo, SAMPLE_SHOPS } from '../../tools/seed-demo.js';
import { qrSvg, qrSvgFirst } from '../../public/vendor/qr.js';
import { normalizePhone, isCalendarDate } from '../../src/server/validate.js';

let env;
before(async () => {
  const dataDir = mkdtempSync(join(tmpdir(), 'tapetalk-fix3-'));
  await seedDemo({ dataDir });
  env = await startApp({ dataDir });
});
after(() => env.close());

/* ---------- B1: the UPI QR never takes the order page down ---------- */

test('B1: a long Hindi shop name does not break the QR; the name is shortened, UPI ID, amount and note kept', () => {
  const name = 'शर्मा लेडीज़ टेलर्स';
  const href = (pn) => {
    const p = new URLSearchParams({ pa: 'sharmatailors@okaxis', ...(pn ? { pn } : {}), am: '800.00', cu: 'INR', tn: 'Card 12' });
    return `upi://pay?${p.toString().replace(/\+/g, '%20')}`;
  };
  assert.throws(() => qrSvg(href(name)), /Text too long/, 'the full link is too long for the QR (the reported crash)');
  const words = name.split(/\s+/);
  const tries = [...words.map((_, i) => words.slice(0, words.length - i).join(' ')), ''].map(href);
  const svg = qrSvgFirst(tries, { label: 'Scan' });
  assert.match(svg, /^<svg /);
  const fitted = tries.find((t) => { try { qrSvg(t); return true; } catch { return false; } });
  assert.ok(fitted.includes('pa=sharmatailors%40okaxis') && fitted.includes('am=800.00') && fitted.includes('tn=Card%2012'));
  assert.equal(qrSvgFirst(['x'.repeat(400)]), '', 'nothing fits: no QR, and no error');
  // The order page uses it, and a drawing error is never reported as "offline".
  const js = readFileSync(new URL('../../public/customer/order.js', import.meta.url), 'utf8');
  assert.match(js, /qrSvgFirst\(names\.map\(\(pn\) => upiHref\(pn\)\)/);
  assert.match(js, /try \{ render\(\); \} catch \(err\) \{ console\.error\(err\); \}/);
});

/* ---------- B6: a Hindi area is kept and listed ---------- */

test('B6: a shop made in Hindi with area इंदिरानगर keeps the area, maps it to Indiranagar, and is listed', async () => {
  const c = client(env.base);
  const res = await c.post('/api/shops', { name: 'शर्मा टेलर्स', phone: freshPhone(), pin: '246810', area: null, areaName: 'इंदिरानगर' });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  const me = (await c.get('/api/shop/me')).body.shop;
  assert.deepEqual([me.listing.areaId, me.listing.areaName], ['indiranagar', 'इंदिरानगर']);
  const near = (await client(env.base).get('/api/tailors?area=indiranagar')).body.shops;
  const found = near.find((s) => s.id === me.id);
  assert.ok(found, 'listed near Indiranagar');
  assert.equal(found.areaKey, 'indiranagar');
  // An area that is not a known one is kept as typed (and the shop is still listed, last).
  const d = await newShop(env.base, { name: 'दूसरी दुकान' });
  await d.c.put('/api/shop/me', { area: null, areaName: 'नया बाज़ार, बेंगलुरु' });
  const dl = (await d.c.get('/api/shop/me')).body.shop.listing;
  assert.deepEqual([dl.areaId, dl.areaName], [null, 'नया बाज़ार, बेंगलुरु']);
  assert.ok((await client(env.base).get('/api/tailors?area=indiranagar&all=1')).body.shops.some((s) => s.id === d.shop.id));
  // Clearing the area still clears it.
  await d.c.put('/api/shop/me', { area: null });
  assert.equal((await d.c.get('/api/shop/me')).body.shop.listing.areaName, null);
});

/* ---------- M6: one rating and on-time figure everywhere ---------- */

async function figures(phone) {
  const c = client(env.base);
  const login = await c.post('/api/shops/login', { phone, pin: '246810' });
  assert.equal(login.status, 200, JSON.stringify(login.body));
  const mine = (await c.get('/api/shop/me')).body.shop;
  const listed = (await client(env.base).get('/api/tailors?all=1')).body.shops.find((s) => s.id === mine.id);
  const page = (await client(env.base).get(`/api/tailors/${mine.id}`)).body;
  return { c, mine, listed, page: page.shop ?? page };
}

test('M6: My shop, Find a tailor and the tailor page show the same rating, ratings and on time for every sample shop', async () => {
  for (const s of SAMPLE_SHOPS) {
    const { mine, listed, page } = await figures(s.phone);
    const st = mine.stats;
    assert.equal(listed.rating, st.rating, `${s.name}: list rating`);
    assert.equal(listed.ratings, st.ratings, `${s.name}: list ratings`);
    assert.equal(page.rating, st.rating, `${s.name}: page rating`);
    assert.equal(page.ratings, st.ratings, `${s.name}: page ratings`);
    if (st.ratings) {
      assert.equal(listed.onTimePct, st.onTimePct, `${s.name}: list on time`);
      assert.equal(page.onTimePct, st.onTimePct, `${s.name}: page on time`);
    }
  }
  // The judge's two shops, by hand: rating = every fit and service value averaged, rounded once;
  // on time per order (not per garment), a customer's No counting as late.
  const royal = (await figures('5550000104')).mine.stats;
  assert.deepEqual([royal.rating, royal.ratings, royal.onTimePct], [3.8, 3, 33], '(12 + 11) / 6 = 3.83; 1 of 3 orders on time');
  const meher = (await figures('5550000101')).mine.stats;
  assert.deepEqual([meher.ratings, meher.onTimePct, meher.delivered], [5, 80, 5], '4 of 5 orders on time');
});

test('M6: a customer\'s "not on time" makes an order that was ready in time count as late', async () => {
  const S = await newShop(env.base, { name: 'On Time Shop' });
  const card = makeCard({ customer: { phone: '9811100071', name: 'Asha' }, promisedDate: '2099-12-31' });
  await S.c.put(`/api/shop/cards/${card.id}`, card);
  const { token } = await requestMessage(S.c, card.id);
  await S.c.put(`/api/shop/cards/${card.id}`, { ...card, rev: 2, status: 'delivered' });
  assert.equal((await S.c.get('/api/shop/me')).body.shop.stats.onTimePct, 100);
  assert.equal((await client(env.base).post(`/api/r/${token}/rating`, { fit: 5, onTime: false, service: 5 })).status, 200);
  const st = (await S.c.get('/api/shop/me')).body.shop.stats;
  assert.deepEqual([st.rating, st.ratings, st.onTimePct], [5, 1, 0]);
});

/* ---------- M16: Undo rolls the times and the public numbers back ---------- */

test('M16: Undo delivered, Undo ready and deleting a delivered order leave no stale time or count', async () => {
  const S = await newShop(env.base, { name: 'Undo Shop' });
  await S.c.put('/api/shop/me', { area: 'indiranagar', areaName: 'Indiranagar' });
  const card = makeCard({ customer: { phone: '9811100072', name: 'Ravi' }, promisedDate: '2099-12-31' });
  await S.c.put(`/api/shop/cards/${card.id}`, card);
  const { token } = await requestMessage(S.c, card.id);
  const order = async () => (await client(env.base).get(`/api/r/${token}`)).body.order;
  const stats = async () => (await S.c.get('/api/shop/me')).body.shop.stats;

  await S.c.put(`/api/shop/cards/${card.id}`, { ...card, rev: 2, status: 'delivered' });
  assert.equal((await client(env.base).post(`/api/r/${token}/rating`, { fit: 4, onTime: true, service: 4 })).status, 200);
  assert.deepEqual([(await stats()).delivered, (await stats()).ratings], [1, 1]);
  const listed = async () => (await client(env.base).get('/api/tailors?area=indiranagar')).body.shops.find((s) => s.id === S.shop.id);
  assert.equal((await listed()).ratings, 1);

  // Undo delivered: ready, no delivered time, not counted anywhere.
  await S.c.put(`/api/shop/cards/${card.id}`, { ...card, rev: 3, status: 'ready' });
  let o = await order();
  assert.equal(o.status, 'ready');
  assert.equal(o.deliveredAt, null);
  assert.ok(o.readyAt);
  const st = await stats();
  assert.deepEqual([st.delivered, st.ratings, st.rating, st.onTimePct], [0, 0, null, null]);
  assert.equal((await listed()).ratings, 0);
  const pub = env.app.app.db.prepare('SELECT COUNT(*) AS n FROM public_orders WHERE shop_id = ?').get(S.shop.id).n;
  assert.equal(pub, 0, 'the public rows are gone');

  // Undo ready: taken, no ready time.
  await S.c.put(`/api/shop/cards/${card.id}`, { ...card, rev: 4, status: 'taken' });
  o = await order();
  assert.deepEqual([o.status, o.readyAt, o.deliveredAt], ['taken', null, null]);

  // Delivered again: counted again, with the customer's rating; then deleted: gone again.
  await S.c.put(`/api/shop/cards/${card.id}`, { ...card, rev: 5, status: 'delivered' });
  assert.deepEqual([(await stats()).delivered, (await stats()).ratings], [1, 1]);
  assert.equal((await S.c.del(`/api/shop/cards/${card.id}`)).status, 200);
  const after = await stats();
  assert.deepEqual([after.delivered, after.ratings, after.onTimePct], [0, 0, null]);
  assert.equal(env.app.app.db.prepare('SELECT COUNT(*) AS n FROM public_orders WHERE shop_id = ?').get(S.shop.id).n, 0);
});

/* ---------- m3: a receipt link with a trailing slash ---------- */

test('m3: /r/<token>/ opens the order page like /r/<token>', async () => {
  const S = await newShop(env.base, { name: 'Slash Shop' });
  const card = makeCard();
  await S.c.put(`/api/shop/cards/${card.id}`, card);
  const { token } = await requestMessage(S.c, card.id);
  for (const path of [`/r/${token}`, `/r/${token}/`]) {
    const res = await fetch(env.base + path);
    assert.equal(res.status, 200, path);
    assert.equal(res.headers.get('x-tapetalk-door'), 'customer');
  }
  const app = readFileSync(new URL('../../public/customer/app.js', import.meta.url), 'utf8');
  assert.match(app, /re: \/\^\\\/r\\\/\(\[A-Za-z0-9_-\]\{32,64\}\)\\\/\?\$\/, name: 'receipt'/);
});

/* ---------- m9: server validation and money ---------- */

test('m9: impossible dates are refused, a leading 0 on a phone is read like the apps do', async () => {
  assert.equal(isCalendarDate('2026-02-31'), false);
  assert.equal(isCalendarDate('2026-13-01'), false);
  assert.equal(isCalendarDate('2028-02-29'), true);
  assert.equal(isCalendarDate('2026-12-13'), true);
  assert.equal(normalizePhone('09876543210'), '9876543210');
  assert.equal(normalizePhone('0 98765 43210'), '9876543210');
  assert.equal(normalizePhone('+91 98765 43210'), '9876543210');
  assert.equal(normalizePhone('19876543210'), null, 'eleven digits not starting with 0 stay wrong');
  const S = await newShop(env.base, { name: 'Dates Shop' });
  const card = makeCard({ promisedDate: '2026-02-31' });
  assert.equal((await S.c.put(`/api/shop/cards/${card.id}`, card)).status, 400);
  const ok = makeCard({ customer: { phone: '09876543210', name: 'Zero' } });
  assert.equal((await S.c.put(`/api/shop/cards/${ok.id}`, ok)).status, 200);
  const me = client(env.base);
  const asked = await me.post('/api/me/code', { phone: '09876543210' });
  assert.equal(asked.status, 200, JSON.stringify(asked.body));
});

test('m9: "I\'ve paid" and money collected at the counter never add up to more than the bill', async () => {
  const S = await newShop(env.base, { name: 'Money Shop' });
  const card = makeCard({ advance: 200, items: [{ garment: 'kurta', qty: 1, unit: 'in', measurements: { chest: 38 }, notes: [], price: 1000 }] });
  await S.c.put(`/api/shop/cards/${card.id}`, card);
  const { token } = await requestMessage(S.c, card.id);
  assert.equal((await client(env.base).post(`/api/r/${token}/paid`)).body.paid.amount, 800);
  // A phone that has not pulled the report yet collects the full balance at the counter.
  const put = await S.c.put(`/api/shop/cards/${card.id}`, { ...card, rev: 2, status: 'delivered', collected: 800 });
  assert.equal(put.status, 200);
  const o = (await client(env.base).get(`/api/r/${token}`)).body.order;
  assert.equal(o.paid, 1000, 'paid is the bill, not 1800');
  assert.equal(o.balance, 0);
  // The other order: counter first, then the customer taps "I've paid": nothing more is added.
  const c2 = makeCard({ advance: 200, items: [{ garment: 'kurta', qty: 1, unit: 'in', measurements: { chest: 38 }, notes: [], price: 1000 }] });
  await S.c.put(`/api/shop/cards/${c2.id}`, c2);
  const t2 = (await requestMessage(S.c, c2.id)).token;
  await S.c.put(`/api/shop/cards/${c2.id}`, { ...c2, rev: 2, status: 'delivered', collected: 800 });
  assert.equal((await client(env.base).post(`/api/r/${t2}/paid`)).status, 409);
  assert.equal((await client(env.base).get(`/api/r/${t2}`)).body.order.paid, 1000);
  // A receipt sent again after counter collection says nothing is left.
  const again = await S.c.post(`/api/shop/cards/${c2.id}/messages`, { kind: 'receipt' });
  assert.ok(!/₹800/.test(JSON.stringify(again.body)), 'no stale ₹800 balance in the receipt text');
});
