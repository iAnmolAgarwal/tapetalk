// Find a tailor: the public list and one tailor's page (src/server/directory.js).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { openDb } from '../../src/server/db.js';
import { createVault } from '../../src/server/vault.js';
import { createCards, parseCard } from '../../src/server/cards.js';
import { createDirectory, listRating, awningFor, AWNINGS, listShops, shopPage } from '../../src/server/directory.js';

let dir, store, db, vault, cards, D;
const NOW = Date.parse('2026-12-12T06:00:00Z');
const SCORES = new Map();
const shopScores = (id) => SCORES.get(id) ?? { fit: null, service: null, onTimePct: null, ratings: 0 };

// A plain stand-in for createShops (byId and view().phone are all the directory uses).
const shopsLike = () => ({
  byId: (id) => db.prepare('SELECT * FROM shops WHERE id = ?').get(id),
  view: (row) => ({ phone: vault.decrypt(row.owner_phone_enc, `shop-phone:${row.id}`) }),
});

function addShop({ name, area, phone = '9000000001', created = '2025-06-01T10:00:00.000Z', kind = 'live', expires = null }) {
  const id = randomUUID();
  db.prepare(`INSERT INTO shops (id, name, owner_phone_idx, owner_phone_enc, pin_salt, pin_hash, kind, expires_at, created_at)
    VALUES (?, ?, ?, ?, 's', 'h', ?, ?, ?)`).run(id, name, vault.hmac(`phone:${phone}`), vault.encrypt(phone, `shop-phone:${id}`), kind, expires, created);
  db.prepare('INSERT INTO listings (shop_id, slug, display_name, area_id, area_name, tag, listed) VALUES (?, ?, ?, NULL, ?, ?, 0)')
    .run(id, `${name.toLowerCase().replace(/\W+/g, '-')}-${id.slice(0, 6)}`, name, area, kind);
  return id;
}

function addCard(shopId, { phone, name, garments, sample = false, status = 'taken' }) {
  const id = randomUUID();
  const items = garments.map((g) => ({ garment: g, qty: 1, unit: 'in', measurements: { chest: 41.5, waist: 33.25 }, notes: ['SECRETNOTE'], price: 700 }));
  cards.put(shopId, parseCard(id, {
    id, rev: 1, serial: 1, sample, status, customer: { phone, name }, items, active: 0,
    garment: garments[0], unit: 'in', measurements: { chest: 41.5, waist: 33.25 }, notes: ['SECRETNOTE'], promisedDate: '2026-12-20',
  }));
  return id;
}

const S = {};
before(() => {
  dir = mkdtempSync(join(tmpdir(), 'tapetalk-dir-'));
  store = openDb(dir);
  db = store.db;
  vault = createVault({ dataDir: dir });
  cards = createCards(db, vault, () => NOW);

  S.sharma = addShop({ name: 'Sharma Tailors', area: 'Indiranagar, Bengaluru', phone: '9811111111', created: '2025-03-04T10:00:00.000Z' });
  S.agarwal = addShop({ name: 'Agarwal Tailors', area: 'domlur', phone: '9822222222', created: '2026-01-10T10:00:00.000Z' });
  S.royal = addShop({ name: 'Royal Tailors', area: 'Koramangala 5th Block', phone: '9833333333' });
  S.newf = addShop({ name: 'New Fashion Tailors', area: 'HSR Layout', phone: '9844444444', created: '2026-11-01T10:00:00.000Z' });
  S.white = addShop({ name: 'Whitefield Stitch', area: 'Whitefield', phone: '9855555555' });
  S.gandhi = addShop({ name: 'Gandhi Bazaar Darzi', area: 'Gandhi Bazaar', phone: '9866666666' });
  S.noArea = addShop({ name: 'No Area Shop', area: '   ', phone: '9877777777' });
  S.demoGone = addShop({ name: 'Demo shop 1234', area: 'Indiranagar', phone: '0012341234', kind: 'demo', expires: '2026-12-01T00:00:00.000Z' });
  db.prepare("INSERT INTO shops (id, name, owner_phone_idx, owner_phone_enc, pin_salt, pin_hash, kind, created_at) VALUES ('nolisting', 'Hidden', 'x', 'x', 's', 'h', 'live', '2025-01-01')").run();

  SCORES.set(S.sharma, { fit: 4.8, service: 4.7, onTimePct: 92, ratings: 36 });
  SCORES.set(S.agarwal, { fit: 4.6, service: 4.5, onTimePct: 88, ratings: 21 });
  SCORES.set(S.royal, { fit: 4.3, service: null, onTimePct: 81, ratings: 14 });
  SCORES.set(S.newf, { fit: null, service: null, onTimePct: 100, ratings: 0 });

  addCard(S.sharma, { phone: '9123412345', name: 'Priya Secretname', garments: ['kurta', 'shirt'] });
  addCard(S.sharma, { phone: '9123412345', name: 'Priya Secretname', garments: ['blouse'] });
  addCard(S.sharma, { phone: '9555500000', name: 'Ravi Hiddenname', garments: ['pant', 'shirt'] });
  const gone = addCard(S.sharma, { phone: '9123412345', name: 'Priya Secretname', garments: ['sherwani'] });
  cards.remove(S.sharma, gone);
  addCard(S.agarwal, { phone: '9123412345', name: 'Priya Secretname', garments: ['lehenga'], sample: true });

  D = createDirectory(db, { shopScores, cards, shops: shopsLike(), vault, now: () => NOW });
});
after(() => { store.close(); rmSync(dir, { recursive: true, force: true }); });

const ids = (r) => r.shops.map((s) => s.id);

test('nearest first from the chosen area; unknown-area shops last; no area or expired demo not listed', () => {
  const r = D.listShops({ area: 'indiranagar' });
  assert.deepEqual(r.area, { key: 'indiranagar', name: 'Indiranagar', hi: 'इंदिरानगर' });
  assert.equal(r.near, true);
  assert.deepEqual(ids(r), [S.sharma, S.agarwal, S.royal, S.newf, S.gandhi]);
  assert.equal(r.shops[0].distanceM, 0);
  assert.ok(r.shops[1].distanceM > 1000 && r.shops[1].distanceM < 1500);
  assert.equal(r.shops.at(-1).distanceM, null);
  assert.equal(r.shops.at(-1).area, 'Gandhi Bazaar');
  assert.equal(r.shops[0].area, 'Indiranagar, Bengaluru', 'the area text as the tailor typed it');
  for (const s of r.shops) assert.ok(s.distanceM === null || s.distanceM <= 10000);
});

test('an exact position inside Bengaluru beats the area and names the nearest area', () => {
  const r = D.listShops(new URLSearchParams({ lat: '12.9352', lng: '77.6245', area: 'indiranagar' }));
  assert.equal(r.area.key, 'koramangala');
  assert.equal(r.shops[0].id, S.royal);
  assert.equal(r.shops[0].distanceM, 0);
});

test('a position outside Bengaluru falls back to the area, then to Indiranagar', () => {
  assert.equal(D.listShops({ lat: 19.07, lng: 72.87, area: 'jayanagar' }).area.key, 'jayanagar');
  assert.equal(D.listShops({ lat: 19.07, lng: 72.87 }).area.key, 'indiranagar');
  assert.equal(D.listShops({ area: 'Nowhere' }).area.key, 'indiranagar');
  assert.equal(D.listShops({ area: 'HAL second stage' }).area.key, 'hal-2nd-stage');
});

test('the 10 km rule, and all=1 shows the whole city', () => {
  const near = D.listShops({ area: 'indiranagar' });
  assert.ok(!ids(near).includes(S.white), 'Whitefield is more than 10 km from Indiranagar');
  const all = D.listShops(new URLSearchParams({ area: 'indiranagar', all: '1' }));
  assert.equal(all.near, false);
  assert.deepEqual(ids(all), [S.sharma, S.agarwal, S.royal, S.newf, S.white, S.gandhi]);
  // Kengeri: nothing measured is within 10 km, so the list is empty (the unmeasured shop
  // alone does not count as near); all=1 still shows it last.
  const far = D.listShops({ area: 'kengeri' });
  assert.deepEqual(ids(far), []);
  assert.equal(far.near, true);
  assert.equal(ids(D.listShops({ area: 'kengeri', all: '1' })).at(-1), S.gandhi);
});

test('list rating is the average of fit and service, one decimal; null with no ratings', () => {
  const r = D.listShops({ area: 'indiranagar' });
  const by = Object.fromEntries(r.shops.map((s) => [s.id, s]));
  assert.equal(by[S.sharma].rating, 4.8); // (4.8 + 4.7) / 2 = 4.75, in tenths 47.5 -> 48
  assert.equal(by[S.agarwal].rating, 4.6);
  assert.equal(by[S.royal].rating, 4.3, 'only fit known');
  assert.equal(by[S.sharma].onTimePct, 92);
  assert.equal(by[S.sharma].ratings, 36);
  assert.equal(by[S.newf].rating, null);
  assert.equal(by[S.newf].ratings, 0);
  assert.equal(by[S.newf].onTimePct, null, 'no figures for a shop with no ratings');
  assert.equal(by[S.gandhi].rating, null);
  assert.equal(listRating({ fit: 4.55, service: 4.55, ratings: 2 }), 4.6);
  assert.equal(listRating({ fit: 4, service: 5, ratings: 0 }), null);
  assert.equal(listRating({ fit: null, service: null, ratings: 3 }), null);
});

test('since is the year the shop was made; awning is one of four, steady per id', () => {
  const r = D.listShops({ area: 'indiranagar', all: '1' });
  const by = Object.fromEntries(r.shops.map((s) => [s.id, s]));
  assert.equal(by[S.sharma].since, 2025);
  assert.equal(by[S.agarwal].since, 2026);
  for (const s of r.shops) assert.ok(AWNINGS.includes(s.awning));
  assert.equal(awningFor(S.sharma), by[S.sharma].awning);
  assert.equal(awningFor('abc'), awningFor('abc'));
  assert.ok(new Set(Array.from({ length: 40 }, (_, i) => awningFor(`shop-${i}`))).size === 4);
  assert.deepEqual(Object.keys(r.shops[0]).sort(),
    ['area', 'areaKey', 'awning', 'distanceM', 'id', 'name', 'onTimePct', 'rating', 'ratings', 'sameArea', 'since'].sort());
});

test('"In your area": a shop in the chosen area is marked, but not when the exact position is known', () => {
  const byArea = D.listShops({ area: 'indiranagar', all: '1' }).shops.find((s) => s.id === S.sharma);
  assert.equal(byArea.sameArea, true, 'area centre to the same area centre');
  const other = D.listShops({ area: 'domlur', all: '1' }).shops.find((s) => s.id === S.sharma);
  assert.equal(other.sameArea, false);
  const gps = D.listShops({ lat: 12.975, lng: 77.643, all: '1' }).shops.find((s) => s.id === S.sharma);
  assert.equal(gps.sameArea, false, 'a real position keeps the real distance');
});

test('a tailor page: scores, garments from live cards (in garment order), the shop phone, since', () => {
  const p = D.shopPage(S.sharma, { area: 'domlur' });
  assert.equal(p.name, 'Sharma Tailors');
  assert.equal(p.area, 'Indiranagar, Bengaluru');
  assert.ok(p.distanceM > 1000 && p.distanceM < 1500);
  assert.equal(p.since, 2025);
  assert.equal(p.fit, 4.8);
  assert.equal(p.service, 4.7);
  assert.equal(p.onTimePct, 92);
  assert.equal(p.ratings, 36);
  assert.deepEqual(p.garments, ['shirt', 'pant', 'kurta', 'blouse'], 'deleted sherwani card left out');
  assert.equal(p.phone, '9811111111');
  assert.equal(p.ordersWithYou, 0, 'not signed in');
  assert.ok(AWNINGS.includes(p.awning));
});

test('garments: none for a shop with no cards; sample cards do not count', () => {
  assert.deepEqual(D.shopPage(S.newf, {}).garments, []);
  assert.deepEqual(D.shopPage(S.agarwal, {}).garments, []);
  const n = D.shopPage(S.newf, {});
  assert.equal(n.fit, null);
  assert.equal(n.service, null);
  assert.equal(n.onTimePct, null);
  assert.equal(n.ratings, 0);
});

test('ordersWithYou counts this shop\'s live cards with the signed-in phone', () => {
  assert.equal(D.shopPage(S.sharma, { phone: '9123412345' }).ordersWithYou, 2);
  assert.equal(D.shopPage(S.sharma, { phone: '+91 91234 12345' }).ordersWithYou, 2);
  assert.equal(D.shopPage(S.sharma, { phone: '9555500000' }).ordersWithYou, 1);
  assert.equal(D.shopPage(S.agarwal, { phone: '9123412345' }).ordersWithYou, 1);
  assert.equal(D.shopPage(S.royal, { phone: '9123412345' }).ordersWithYou, 0);
  assert.equal(D.shopPage(S.sharma, { phone: 'nonsense' }).ordersWithYou, 0);
  // The address cannot ask for someone else's count.
  assert.equal(D.shopPage(S.sharma, new URLSearchParams({ phone: '9123412345' })).ordersWithYou, 0);
});

test('unknown or expired ids give null; a shop with no area yet still has a page', () => {
  assert.equal(D.shopPage(randomUUID(), {}), null);
  const bare = D.shopPage(S.noArea, { area: 'indiranagar' });
  assert.equal(bare.name, 'No Area Shop');
  assert.equal(bare.area, '');
  assert.equal(bare.distanceM, null);
  assert.equal(D.shopPage('nolisting', {}).area, '');
  assert.equal(D.shopPage(S.demoGone, {}), null);
  assert.equal(D.shopPage('', {}), null);
  assert.equal(D.shopPage(undefined, {}), null);
  assert.equal(D.shopPage('x'.repeat(500), {}), null);
});

test('no customer name, phone, size or note in either payload', () => {
  const list = JSON.stringify(D.listShops({ area: 'indiranagar', all: '1' }));
  const page = JSON.stringify(D.shopPage(S.sharma, { phone: '9123412345' }));
  const page2 = JSON.stringify(D.shopPage(S.agarwal, { phone: '9123412345' }));
  for (const json of [list, page, page2]) {
    for (const bad of ['Priya', 'Secretname', 'Ravi', 'Hiddenname', '9123412345', '9555500000', '41.5', '33.25', 'SECRETNOTE', 'measure', 'customer']) {
      assert.ok(!json.includes(bad), `${bad} in ${json.slice(0, 200)}`);
    }
  }
  assert.ok(!list.includes('98111'), 'the list has no phone at all');
  assert.ok(page.includes('9811111111'), 'the page has the shop\'s own phone');
});

test('wrappers for the routes: listShops(app, q) and shopPage(app, id, q), shopScores(app, id) gets app.db', () => {
  const calls = [];
  const scores = (app, id) => { calls.push(app); return shopScores(id); };
  const app = { db, cards, shops: shopsLike(), vault };
  const r = listShops(app, { area: 'koramangala', lat: null, lng: null }, scores);
  assert.equal(r.shops[0].id, S.royal);
  assert.ok(calls[0].db === db, 'shopScores gets the app with db');
  assert.equal(listShops(app, { area: 'kengeri', all: '1' }, scores).near, false);
  assert.equal(shopPage(app, S.sharma, { area: 'indiranagar', phone: '9123412345' }, scores).ordersWithYou, 2);
  assert.equal(shopPage(app, S.sharma, new URLSearchParams({ phone: '9123412345' }), scores).ordersWithYou, 0, 'never from the address');
  assert.equal(shopPage(app, randomUUID(), {}, scores), null);
  // { store } instead of db also works.
  assert.equal(listShops({ store, cards, shops: shopsLike(), vault }, { area: 'domlur' }, scores).shops[0].id, S.agarwal);
});
