// Customer links: the messages route, what each link may do, and that bot tokens never
// reach the shop's app.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { startApp, newShop, makeCard, requestMessage, client } from './helpers.js';
import { ROUTES } from '../../src/server/routes.js';
import { messageText } from '../../src/server/receipt.js';

const DAY = 24 * 60 * 60 * 1000;
let clock = Date.parse('2026-12-13T10:35:00Z'); // Sun 13 Dec 2026, 4:05 pm in India (the plan's sample says Sat; the 13th is a Sunday)
const now = () => clock;

const twoGarments = (extra = {}) => makeCard({
  serial: 12,
  customer: { phone: '9811122233', name: 'Ravi Kumar' },
  items: [
    { garment: 'shirt', qty: 1, unit: 'in', measurements: { chest: 40, length: 29.5 }, notes: [], price: 500 },
    { garment: 'pant', qty: 1, unit: 'in', measurements: { waist: 34 }, notes: ['double pleat'], price: 800 },
  ],
  garment: 'shirt',
  measurements: { chest: 40, length: 29.5 },
  advance: 500,
  promisedDate: '2026-12-18',
  ...extra,
});

async function setup(config = {}) {
  const env = await startApp({ now, ...config });
  const s = await newShop(env.base, { name: 'Sharma Tailors' });
  await s.c.put('/api/shop/me', { upiId: 'sharma@okaxis', area: 'jayanagar', areaName: 'Jayanagar' });
  return { env, ...s };
}

async function deliver(shop, card) {
  await shop.c.put(`/api/shop/cards/${card.id}`, { ...card, rev: 2, status: 'ready' });
  await shop.c.put(`/api/shop/cards/${card.id}`, { ...card, rev: 3, status: 'delivered' });
}

const goodRating = { fit: { shirt: 5, pant: 4 }, onTime: true, experience: 5 };

let A;
before(async () => { A = await setup(); });
after(() => A.env.close());

test('receipt message: manual state, exact text, wa.me link to the customer', async () => {
  const card = twoGarments();
  await A.c.put(`/api/shop/cards/${card.id}`, card);
  const { res, token } = await requestMessage(A.c, card.id);
  assert.equal(res.status, 200);
  assert.deepEqual(Object.keys(res.body).sort(), ['kind', 'link', 'state', 'text', 'waLink']);
  assert.equal(res.body.state, 'manual');
  assert.match(token, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(res.body.text, [
    'Hi Ravi,',
    'your order is booked at *Sharma Tailors*.',
    '',
    'Shirt, Trousers',
    'Ready by *Fri 18 Dec*',
    'Balance *₹800*',
    '',
    'Your sizes are saved, so next time is quicker.',
    res.body.link,
  ].join('\n'));
  assert.doesNotMatch(res.body.text, /Sent with|attached/i);
  assert.equal(res.body.waLink, `https://wa.me/919811122233?text=${encodeURIComponent(res.body.text)}`);
  assert.ok(res.body.link.startsWith(`${A.env.base}/r/`));
});

test('lines with no value are left out', () => {
  const text = messageText('receipt', {
    shop: { name: 'S', area: null },
    card: { customer: {}, items: [{ garment: 'blouse', qty: 2 }], promisedDate: null },
    link: 'L',
    at: clock,
  });
  assert.equal(text, 'Hi,\nyour order is booked at *S*.\n\nBlouse × 2\n\nYour sizes are saved, so next time is quicker.\nL');
});

test('receipt message in Hindi, and the wa.me link keeps the WhatsApp markers', async () => {
  const card = twoGarments({ advance: 1300 });
  await A.c.put(`/api/shop/cards/${card.id}`, card);
  const res = await A.c.post(`/api/shop/cards/${card.id}/messages`, { kind: 'receipt', lang: 'hi' });
  assert.equal(res.status, 200);
  assert.equal(res.body.text, [
    'नमस्ते Ravi,',
    '*Sharma Tailors* में आपका ऑर्डर बुक हो गया है।',
    '',
    'शर्ट, पैंट',
    '*शुक्र 18 दिसंबर* तक तैयार',
    '*पूरा भुगतान हो गया*',
    '',
    'आपके नाप सेव हैं, अगली बार और जल्दी होगा।',
    res.body.link,
  ].join('\n'));
  const sent = new URL(res.body.waLink).searchParams.get('text');
  assert.equal(sent, res.body.text, 'the text survives the link, * markers and line breaks included');
});

test('ready and collected texts', async () => {
  const card = twoGarments();
  await A.c.put(`/api/shop/cards/${card.id}`, card);
  const ready = (await A.c.post(`/api/shop/cards/${card.id}/messages`, { kind: 'ready' })).body;
  assert.equal(ready.text, [
    'Hi Ravi,',
    'your order is ready at *Sharma Tailors*.',
    '',
    'Shirt, Trousers',
    'Balance *₹800*',
    '',
    'Pay online here, or at the shop:',
    ready.link,
  ].join('\n'));
  const done = (await A.c.post(`/api/shop/cards/${card.id}/messages`, { kind: 'delivered' })).body;
  assert.equal(done.text, [
    'Hi Ravi,',
    'thank you for collecting your order from *Sharma Tailors*.',
    '',
    'Balance *₹800*',
    '',
    'How did it go? Tell us in three taps, and pay online here:',
    done.link,
  ].join('\n'));
  assert.equal(ready.link, done.link, 'one manual link per order');
  for (const m of [ready, done]) assert.doesNotMatch(m.text, /Sent with|attached/i);
});

test('ready and thank-you texts in Hindi; money collected at the counter counts as paid', async () => {
  const card = twoGarments({ collected: 800 });
  await A.c.put(`/api/shop/cards/${card.id}`, card);
  const ready = (await A.c.post(`/api/shop/cards/${card.id}/messages`, { kind: 'ready', lang: 'hi' })).body;
  assert.equal(ready.text, [
    'नमस्ते Ravi,',
    '*Sharma Tailors* में आपका ऑर्डर तैयार है।',
    '',
    'शर्ट, पैंट',
    '*पूरा भुगतान हो गया*',
    '',
    'आपका ऑर्डर:',
    ready.link,
  ].join('\n'));
  const done = (await A.c.post(`/api/shop/cards/${card.id}/messages`, { kind: 'delivered', lang: 'hi' })).body;
  assert.equal(done.text, [
    'नमस्ते Ravi,',
    '*Sharma Tailors* से ऑर्डर लेने के लिए धन्यवाद।',
    '',
    'कैसा लगा? तीन टैप में बताइए:',
    done.link,
  ].join('\n'));
  assert.equal(new URL(done.waLink).searchParams.get('text'), done.text);
});

test('asking again is safe: one messages row per card and kind, same link', async () => {
  const card = twoGarments();
  await A.c.put(`/api/shop/cards/${card.id}`, card);
  const one = await requestMessage(A.c, card.id);
  const two = await requestMessage(A.c, card.id);
  assert.equal(one.token, two.token);
  const db = A.env.app.store.db;
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM messages WHERE card_id = ?').get(card.id).n, 1);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM links WHERE card_id = ?').get(card.id).n, 1);
  const row = db.prepare('SELECT * FROM links WHERE card_id = ?').get(card.id);
  assert.equal(row.channel, 'manual');
  assert.notEqual(row.token_hash, one.token, 'only the hash is the key');
  assert.ok(!JSON.stringify(row).includes(one.token), 'the token is not stored in the clear');
  const exp = Date.parse(row.expires_at) - Date.parse(row.created_at);
  assert.equal(exp, 90 * DAY);
});

test('messages: bad kind 400, no phone 400, other shop 404', async () => {
  const card = twoGarments();
  await A.c.put(`/api/shop/cards/${card.id}`, card);
  assert.equal((await A.c.post(`/api/shop/cards/${card.id}/messages`, { kind: 'hello' })).status, 400);
  const nophone = makeCard({ customer: { name: 'No phone' } });
  await A.c.put(`/api/shop/cards/${nophone.id}`, nophone);
  assert.equal((await A.c.post(`/api/shop/cards/${nophone.id}/messages`, { kind: 'receipt' })).status, 400);
  const B = await newShop(A.env.base, { name: 'B' });
  assert.equal((await B.c.post(`/api/shop/cards/${card.id}/messages`, { kind: 'receipt' })).status, 404);
  assert.equal((await client(A.env.base).post(`/api/shop/cards/${card.id}/messages`, { kind: 'receipt' })).status, 401);
});

test('link JSON shows the order and what the link may do', async () => {
  const card = twoGarments();
  await A.c.put(`/api/shop/cards/${card.id}`, card);
  const { token } = await requestMessage(A.c, card.id);
  const c = client(A.env.base);
  const v = (await c.get(`/api/r/${token}`)).body;
  assert.deepEqual(v.shop, { id: A.shop.id, displayName: 'Sharma Tailors', area: 'Jayanagar', upiId: 'sharma@okaxis', phone: A.phone },
    "the shop's own phone is there for the Call button");
  assert.deepEqual(v.customer, { firstName: 'Ravi' }, 'the greeting uses the first name only');
  assert.equal(v.order.id, card.id);
  assert.equal(v.order.number, 12);
  assert.deepEqual(v.order.items.map((i) => [i.garment, i.price]), [['shirt', 500], ['pant', 800]]);
  assert.deepEqual(v.order.items[0].measurements, { chest: 40, length: 29.5 });
  assert.equal(v.order.total, 1300);
  assert.equal(v.order.paid, 500);
  assert.equal(v.order.balance, 800);
  assert.equal(v.order.status, 'taken');
  assert.equal(v.order.promisedDate, '2026-12-18');
  assert.deepEqual(v.can, { rate: true, pay: true, keepSizes: true });
  assert.equal(v.channel, 'manual');
  assert.equal(v.demoMode, true);
  assert.equal(v.rating, null);
  assert.ok(!JSON.stringify(v).includes('9811122233'), "never the customer's phone");

  assert.equal((await c.get('/api/r/not-a-token')).status, 404);
  assert.equal((await c.get(`/api/r/${'x'.repeat(43)}`)).status, 404);
});

test('state flips with Ready and Delivered; version moves', async () => {
  const card = twoGarments();
  await A.c.put(`/api/shop/cards/${card.id}`, card);
  const { token } = await requestMessage(A.c, card.id);
  const c = client(A.env.base);
  const s0 = (await c.get(`/api/r/${token}/state`)).body;
  assert.deepEqual(Object.keys(s0).sort(), ['status', 'version']);
  assert.equal(s0.status, 'taken');
  await A.c.put(`/api/shop/cards/${card.id}`, { ...card, rev: 2, status: 'ready' });
  const s1 = (await c.get(`/api/r/${token}/state`)).body;
  assert.equal(s1.status, 'ready');
  assert.ok(s1.version > s0.version);
  await A.c.put(`/api/shop/cards/${card.id}`, { ...card, rev: 3, status: 'delivered' });
  assert.equal((await c.get(`/api/r/${token}/state`)).body.status, 'delivered');
});

test('rating is refused before delivered, validated, then one per order, editable for 7 days', async () => {
  const card = twoGarments();
  await A.c.put(`/api/shop/cards/${card.id}`, card);
  const { token } = await requestMessage(A.c, card.id);
  const c = client(A.env.base);
  assert.equal((await c.post(`/api/r/${token}/rating`, goodRating)).status, 409, 'not delivered yet');
  await deliver(A, card);
  assert.equal((await c.post(`/api/r/${token}/rating`, { ...goodRating, fit: { shirt: 5 } })).status, 400, 'fit for every garment');
  assert.equal((await c.post(`/api/r/${token}/rating`, { ...goodRating, experience: 6 })).status, 400);
  assert.equal((await c.post(`/api/r/${token}/rating`, { ...goodRating, onTime: 'yes' })).status, 400);

  const first = await c.post(`/api/r/${token}/rating`, goodRating);
  assert.equal(first.status, 200);
  assert.equal(first.body.counted, true);
  assert.equal(first.body.edited, false);
  assert.equal(first.body.rating.fit, 5, 'the older per-garment shape still works: fit is the rounded mean');
  assert.equal(first.body.rating.service, 5);
  assert.equal(first.body.rating.onTime, true);

  clock += 2 * DAY;
  const edit = await c.post(`/api/r/${token}/rating`, { ...goodRating, experience: 3 });
  assert.equal(edit.status, 200);
  assert.equal(edit.body.edited, true);
  assert.equal(edit.body.rating.service, 3);
  assert.equal(edit.body.rating.ratedAt, first.body.rating.ratedAt, 'the edit window runs from the first rating');
  const db = A.env.app.store.db;
  const rows = db.prepare('SELECT * FROM public_orders WHERE shop_id = ? AND rated_at IS NOT NULL').all(A.shop.id);
  assert.equal(rows.length, 2, 'one row per garment, still one rating');

  assert.equal((await c.post(`/api/r/${token}/rating`, { fit: 4, onTime: false, service: 2 })).status, 200, 'the three-part shape');
  assert.equal((await c.post(`/api/r/${token}/rating`, { fit: 6, onTime: false, service: 2 })).status, 400);
  assert.equal((await c.post(`/api/r/${token}/rating`, { fit: 4, onTime: false })).status, 400, 'service is needed');
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM order_ratings WHERE card_id = ?').get(card.id).n, 1, 'one rating per order');
  clock += 6 * DAY;
  assert.equal((await c.post(`/api/r/${token}/rating`, goodRating)).status, 409, 'past 7 days: no more changes');
  clock -= 8 * DAY;
});

test('rating closes 14 days after delivery', async () => {
  const card = twoGarments();
  await A.c.put(`/api/shop/cards/${card.id}`, card);
  const { token } = await requestMessage(A.c, card.id);
  await deliver(A, card);
  clock += 15 * DAY;
  const c = client(A.env.base);
  assert.equal((await c.post(`/api/r/${token}/rating`, goodRating)).status, 409);
  assert.equal((await c.get(`/api/r/${token}`)).body.rateWindow.open, false);
  clock -= 15 * DAY;
});

test('paid mark: stored once, shows in the shop pull', async () => {
  const card = twoGarments();
  await A.c.put(`/api/shop/cards/${card.id}`, card);
  const { token } = await requestMessage(A.c, card.id);
  const { seq } = (await A.c.get('/api/shop/cards')).body;
  const c = client(A.env.base);
  const paid = await c.post(`/api/r/${token}/paid`);
  assert.equal(paid.status, 200);
  assert.equal(paid.body.paid.amount, 800);
  assert.equal((await c.post(`/api/r/${token}/paid`)).body.already, true);
  const delta = (await A.c.get(`/api/shop/cards?since=${seq}`)).body;
  const got = delta.cards.find((x) => x.id === card.id);
  assert.equal(got.paid.amount, 800);
  const v = (await c.get(`/api/r/${token}`)).body;
  assert.equal(v.order.balance, 0);
  assert.equal(v.order.paid, 1300);
});

test('money collected at the counter clears the balance on the customer page', async () => {
  const card = twoGarments();
  await A.c.put(`/api/shop/cards/${card.id}`, card);
  const { token } = await requestMessage(A.c, card.id);
  await A.c.put(`/api/shop/cards/${card.id}`, { ...card, rev: 2, status: 'ready' });
  await A.c.put(`/api/shop/cards/${card.id}`, { ...card, rev: 3, status: 'delivered', collected: 800 });
  const c = client(A.env.base);
  const v = (await c.get(`/api/r/${token}`)).body;
  assert.equal(v.order.balance, 0);
  assert.equal(v.order.paid, 1300);
  assert.equal((await c.post(`/api/r/${token}/paid`)).status, 409);
});

test('ready-by date: the customer page shows the current date; the first promised date freezes once sent', async () => {
  const card = twoGarments({ promisedDate: '2026-12-18' });
  await A.c.put(`/api/shop/cards/${card.id}`, card); // wrap-up draft: Friday
  await A.c.put(`/api/shop/cards/${card.id}`, { ...card, rev: 2, promisedDate: '2026-12-17' }); // changed to Thursday, then Send
  const { token } = await requestMessage(A.c, card.id);
  const c = client(A.env.base);
  assert.equal((await c.get(`/api/r/${token}`)).body.order.promisedDate, '2026-12-17');
  await A.c.put(`/api/shop/cards/${card.id}`, { ...card, rev: 3, promisedDate: '2026-12-20' }); // moved after sending
  assert.equal((await c.get(`/api/r/${token}`)).body.order.promisedDate, '2026-12-20', 'the customer sees the new date');
  const row = A.env.app.app.cards.forLink(A.shop.id, card.id).row;
  assert.equal(row.first_promised_date, '2026-12-17', 'the on-time figure still uses the date first sent');
  assert.equal(row.promised_date, '2026-12-20');
});

test('a deleted card takes its links with it', async () => {
  const card = twoGarments();
  await A.c.put(`/api/shop/cards/${card.id}`, card);
  const { token } = await requestMessage(A.c, card.id);
  await A.c.del(`/api/shop/cards/${card.id}`);
  assert.equal((await client(A.env.base).get(`/api/r/${token}`)).status, 404);
});

test('expired link: 410', async () => {
  const card = twoGarments();
  await A.c.put(`/api/shop/cards/${card.id}`, card);
  const { token } = await requestMessage(A.c, card.id);
  clock += 91 * DAY;
  assert.equal((await client(A.env.base).get(`/api/r/${token}`)).status, 410);
  clock -= 91 * DAY;
});

test('MANUAL_LINKS=view: the manual link shows and takes payment; its rating is stored, not counted', async () => {
  const V = await setup({ manualLinks: 'view' });
  try {
    const card = twoGarments();
    await V.c.put(`/api/shop/cards/${card.id}`, card);
    const { token } = await requestMessage(V.c, card.id);
    await deliver(V, card);
    const c = client(V.env.base);
    const v = (await c.get(`/api/r/${token}`)).body;
    assert.deepEqual(v.can, { rate: false, pay: true, keepSizes: false });
    assert.equal(v.demoMode, false);
    const db = V.env.app.store.db;
    const version = () => db.prepare("SELECT value FROM kv WHERE key = 'community_version'").get().value;
    const before = version();
    const r = await c.post(`/api/r/${token}/rating`, goodRating);
    assert.equal(r.status, 200);
    assert.equal(r.body.counted, false);
    assert.equal(version(), before, 'an uncounted rating does not touch the listing');
    const all = db.prepare("SELECT * FROM listing_stats WHERE shop_id = ? AND garment = ''").get(V.shop.id);
    assert.equal(all.rating_count, 0);
    assert.equal((await c.post(`/api/r/${token}/paid`)).status, 200);
  } finally {
    await V.env.close();
  }
});

test('with WhatsApp keys and no MANUAL_LINKS, manual links default to view', async () => {
  const W = await setup({ whatsappEnabled: true });
  try {
    assert.equal((await client(W.env.base).get('/api/config')).body.manualLinks, 'view');
  } finally {
    await W.env.close();
  }
});

// ---- No shop route ever returns a bot token ----

function fill(pattern, values) {
  return pattern.replace(/:(\w+)/g, (_, k) => values[k] ?? 'x');
}

test('no shop route ever returns a bot token', async () => {
  // A bot sender stand-in that (wrongly) hands back its link: shopReply must drop it.
  let botToken = null;
  const bot = {
    enabled: true,
    async send({ shop, cardId, kind }) {
      botToken = env.app.app.links.botToken(shop.id, cardId);
      return { state: kind === 'receipt' ? 'sent' : 'waiting_hi', link: `/r/${botToken}`, token: botToken, text: botToken };
    },
  };
  const env = await startApp({ now, bot, whatsappEnabled: true });
  try {
    const { c, shop } = await newShop(env.base, { name: 'Bot Shop' });
    const card = twoGarments();
    await c.put(`/api/shop/cards/${card.id}`, card);
    const seen = [];
    for (const kind of ['receipt', 'ready', 'delivered']) {
      const r = await c.post(`/api/shop/cards/${card.id}/messages`, { kind });
      assert.equal(r.status, 200);
      assert.deepEqual(Object.keys(r.body).sort(), ['kind', 'state']);
      seen.push(JSON.stringify(r.body));
    }
    assert.ok(botToken);
    // Also a bot link made directly, as the next slice's sender will.
    const direct = env.app.app.links.botToken(shop.id, card.id);
    assert.equal(direct, botToken, 'one bot link per order');

    // Every shop route, every method, with this shop's session.
    const values = { id: card.id, token: botToken };
    for (const r of ROUTES.filter((x) => x.access === 'shop')) {
      if (r.method === 'DELETE') continue; // would remove the card; checked last
      const body = r.method === 'GET' ? undefined : r.pattern.endsWith('/messages') ? { kind: 'ready' } : r.method === 'PUT' && r.pattern.includes('/cards/') ? { ...card, rev: 9 } : {};
      const res = await c.req(r.method, fill(r.pattern, values), body);
      seen.push(JSON.stringify(res.body ?? ''));
    }
    seen.push(JSON.stringify((await c.del(`/api/shop/cards/${card.id}`)).body));
    for (const s of seen) assert.ok(!s.includes(botToken), `bot token leaked: ${s.slice(0, 200)}`);
    // And the table never holds it in the clear.
    assert.ok(!JSON.stringify(env.app.store.db.prepare('SELECT * FROM links').all()).includes(botToken));
  } finally {
    await env.close();
  }
});

test('a bot link counts a rating even when MANUAL_LINKS=view', async () => {
  const env = await startApp({ now, manualLinks: 'view' });
  try {
    const { c, shop } = await newShop(env.base, { name: 'Bot Rated' });
    const card = twoGarments();
    await c.put(`/api/shop/cards/${card.id}`, card);
    const manual = (await requestMessage(c, card.id)).token;
    const bot = env.app.app.links.botToken(shop.id, card.id);
    await deliver({ c }, card);
    const pub = client(env.base);
    assert.equal((await pub.post(`/api/r/${manual}/rating`, goodRating)).body.counted, false);
    const r = await pub.post(`/api/r/${bot}/rating`, { ...goodRating, experience: 4 });
    assert.equal(r.body.counted, true, 'a counted rating replaces an uncounted one');
    assert.equal((await pub.post(`/api/r/${manual}/rating`, goodRating)).status, 403, 'the manual link cannot overwrite it');
  } finally {
    await env.close();
  }
});

test('the receipt page: generic title, no-referrer, noindex, own files only', async () => {
  const card = twoGarments({ id: randomUUID() });
  await A.c.put(`/api/shop/cards/${card.id}`, card);
  const { token } = await requestMessage(A.c, card.id);
  const res = await fetch(`${A.env.base}/r/${token}`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('referrer-policy'), 'no-referrer');
  assert.equal(res.headers.get('x-robots-tag'), 'noindex');
  assert.match(res.headers.get('content-security-policy'), /default-src 'self'/);
  assert.equal(res.headers.get('set-cookie'), null);
  const html = await res.text();
  assert.match(html, /<title>tapetalk<\/title>/, 'a generic title: no shop or customer name');
  assert.match(html, /\/customer\/app\.js/, 'the customer app draws the order page');
  assert.ok(!/https?:\/\//.test(html.replace(/http:\/\/www\.w3\.org[^"]*/g, '')), 'no outside address in the page');
  assert.equal((await fetch(`${A.env.base}/r/short`)).status, 404);
  for (const f of ['/customer/app.js', '/customer/order.js', '/customer/words.js', '/customer/customer.css', '/vendor/qr.js']) {
    const r = await fetch(A.env.base + f);
    assert.equal(r.status, 200, f);
    const text = await r.text();
    assert.ok(!/(src|href)=["']https?:/.test(text) && !/fetch\(['"`]https?:/.test(text), `${f} loads nothing from outside`);
  }
});

test('receipt message: the shop name only, no area line', async () => {
  const env = await startApp({ now });
  try {
    const s = await newShop(env.base, { name: 'Lakshmi Tailors' });
    await s.c.put('/api/shop/me', { area: 'indiranagar-bengaluru', areaName: 'Indiranagar, Bengaluru' });
    const card = twoGarments();
    await s.c.put(`/api/shop/cards/${card.id}`, card);
    const { res } = await requestMessage(s.c, card.id);
    assert.equal(res.body.text.split('\n')[1], 'your order is booked at *Lakshmi Tailors*.');
    assert.doesNotMatch(res.body.text, /Bengaluru/);
  } finally { await env.close(); }
});
