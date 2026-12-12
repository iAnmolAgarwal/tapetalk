// Customer-facing pages and small shop settings: the friendly invalid-link page,
// the receipt page's own problem screen, the receipt text, UPI and the waistcoat.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { startApp, newShop, makeCard, requestMessage, client } from './helpers.js';

let env, S;
before(async () => {
  env = await startApp({ now: () => Date.parse('2026-12-13T10:35:00Z') });
  S = await newShop(env.base, { name: 'Pages Tailors' });
});
after(() => env.close());

test('a badly shaped /r/ link is a friendly 404 page, not JSON', async () => {
  for (const path of ['/r/abc', '/r/', '/r', '/r/short!token', '/r/a/b', `/r/${'x'.repeat(80)}`]) {
    const res = await fetch(env.base + path);
    assert.equal(res.status, 404, path);
    assert.match(res.headers.get('content-type'), /^text\/html/, path);
    const html = await res.text();
    assert.match(html, /This link is not valid/);
    assert.match(html, /यह लिंक सही नहीं है/);
    assert.match(html, /ask the shop/i);
    assert.doesNotMatch(html, /"error"/);
    assert.doesNotMatch(html, /<script|https?:\/\//, 'no scripts and nothing from elsewhere');
    assert.match(res.headers.get('content-security-policy'), /default-src 'none'/);
    assert.equal(res.headers.get('x-robots-tag'), 'noindex');
  }
  assert.equal((await fetch(env.base + '/r/abc', { method: 'HEAD' })).status, 404);
  // Other unknown paths keep the JSON 404.
  assert.ok((await (await fetch(env.base + '/nothing-here')).json()).error);
});

test('a well-shaped but unknown token still gets the receipt page, whose problem screen is friendly', async () => {
  const res = await fetch(`${env.base}/r/${'x'.repeat(43)}`);
  assert.equal(res.status, 200);
  const html = await res.text();
  assert.match(html, /\/customer\/app\.js/);
  assert.equal((await client(env.base).get(`/api/r/${'x'.repeat(43)}`)).status, 404);
  // The order page maps 404 / 410 / no connection to its own words, in both languages.
  const words = readFileSync(new URL('../../public/customer/words.js', import.meta.url), 'utf8');
  for (const w of ['This link is not valid', 'यह लिंक सही नहीं है', 'This link has expired', 'Could not open your order', 'ask the shop']) {
    assert.ok(words.includes(w), w);
  }
  const js = readFileSync(new URL('../../public/customer/order.js', import.meta.url), 'utf8');
  assert.match(js, /renderProblem\(err\.status === 410 \? 'expired'/);
  assert.doesNotMatch(js, /textContent = (body|await res\.text|err\.message)/, 'never prints the raw answer on the problem screen');
});

test('the receipt text does not claim an image is attached', async () => {
  const card = makeCard({ customer: { phone: '9811122233', name: 'Ravi' } });
  await S.c.put(`/api/shop/cards/${card.id}`, card);
  const { res } = await requestMessage(S.c, card.id);
  assert.equal(res.status, 200);
  assert.doesNotMatch(res.body.text, /attached/i);
  assert.match(res.body.text, /^Hi Ravi,\nyour order is booked at \*/);
});

test('shop settings keep a UPI id (PUT /api/shop/me)', async () => {
  const res = await S.c.put('/api/shop/me', { upiId: 'pages@okhdfc' });
  assert.equal(res.status, 200);
  assert.equal(res.body.shop.upiId, 'pages@okhdfc');
  assert.equal((await S.c.get('/api/shop/me')).body.shop.upiId, 'pages@okhdfc');
  assert.equal((await S.c.put('/api/shop/me', { upiId: null })).body.shop.upiId, null);
});

test('a card with a waistcoat item is accepted, and a shop may list waistcoats', async () => {
  const card = makeCard({
    garment: 'waistcoat', measurements: { chest: 40, length: 26 }, notes: [],
    items: [{ garment: 'waistcoat', qty: 1, unit: 'in', measurements: { chest: 40, length: 26 }, notes: [], price: 1200 }],
  });
  const put = await S.c.put(`/api/shop/cards/${card.id}`, card);
  assert.equal(put.status, 200, JSON.stringify(put.body));
  const got = (await S.c.get('/api/shop/cards')).body.cards.find((x) => x.id === card.id);
  assert.equal(got.card.items[0].garment, 'waistcoat');
  assert.equal((await S.c.put('/api/shop/me', { garments: ['waistcoat', 'sherwani'] })).status, 200);
});
