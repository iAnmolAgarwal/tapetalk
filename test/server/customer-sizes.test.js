// The customer's "My sizes": sets from every shop for one phone, ordering, Best fit,
// and the migration. Built straight on the card store (no HTTP), on a temp database.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { openDb } from '../../src/server/db.js';
import { createVault } from '../../src/server/vault.js';
import { createCards, parseCard } from '../../src/server/cards.js';
import { createShops } from '../../src/server/shops.js';
import { MIGRATION_SQL, createCustomerSizes, sizesForPhone, setBestFit } from '../../src/server/customer-sizes.js';

const ME = '9811122233';
const OTHER = '9700011122';
let dir;
let store;
let vault;
let cards;
let shops;
let sizes;
let agarwal;
let sharma;
const ids = {};

function addShop(name) {
  const id = randomUUID();
  store.db.prepare(
    `INSERT INTO shops (id, name, owner_phone_idx, owner_phone_enc, pin_salt, pin_hash, kind, created_at)
     VALUES (?, ?, ?, 'x', 's', 'h', 'live', ?)`).run(id, name, randomUUID(), new Date().toISOString());
  return id;
}

function putCard(shopId, { phone = ME, items, createdAt, sample = false, legacy = null }) {
  const id = randomUUID();
  const body = legacy
    ? { rev: 1, customer: { phone, name: 'Ravi' }, ...legacy, createdAt }
    : { rev: 1, customer: { phone, name: 'Ravi' }, items, createdAt, status: 'taken', ...(sample ? { sample: true } : {}) };
  cards.put(shopId, parseCard(id, body));
  return id;
}

const shirtA = { chest: 40, waist: 36, shoulder: 18, sleeve: 24.5, length: 29, neck: 15.5, cuff: 9 };
const shirtS = { cuff: 9, chest: 41, waist: 36, shoulder: 18.5, sleeve: 24.5, length: 29.5, neck: 15.5, bicep: 14 };

before(() => {
  dir = mkdtempSync(join(tmpdir(), 'tapetalk-sizes-'));
  store = openDb(dir);
  store.db.exec(MIGRATION_SQL);
  vault = createVault({ dataDir: dir });
  cards = createCards(store.db, vault);
  shops = createShops(store.db, vault, cards);
  sizes = createCustomerSizes(store.db, { vault, cards, shops });
  agarwal = addShop('Agarwal Tailors');
  sharma = addShop('Sharma Tailors');

  // Sharma, Dec last year: shirt + trousers + a kurta with no sizes yet.
  ids.sharma = putCard(sharma, {
    createdAt: '2025-12-14T06:00:00.000Z',
    items: [
      { garment: 'shirt', qty: 1, unit: 'in', measurements: shirtS },
      { garment: 'pant', qty: 1, unit: 'in', measurements: { waist: 34, rise: 11, hip: 40 } },
      { garment: 'kurta', qty: 1, unit: 'in', measurements: {} },
    ],
  });
  // Agarwal, 3 Nov this year: shirt and a kurta.
  ids.agarwal = putCard(agarwal, {
    createdAt: '2026-11-03T05:00:00.000Z',
    items: [
      { garment: 'kurta', qty: 1, unit: 'in', measurements: { chest: 42, length: 40 } },
      { garment: 'shirt', qty: 1, unit: 'in', measurements: shirtA },
    ],
  });
  // An older one-garment card in the top-level shape (no items list), in cm.
  ids.legacy = putCard(agarwal, {
    createdAt: '2024-05-01T05:00:00.000Z',
    legacy: { garment: 'shirt', unit: 'cm', measurements: { chest: 101.5 } },
  });
  // Not mine, a demo sample with my number, and one deleted later.
  putCard(agarwal, { phone: OTHER, createdAt: '2026-11-04T05:00:00.000Z', items: [{ garment: 'shirt', qty: 1, unit: 'in', measurements: { chest: 50 } }] });
  putCard(sharma, { sample: true, createdAt: '2026-11-05T05:00:00.000Z', items: [{ garment: 'blouse', qty: 1, unit: 'in', measurements: { bust: 34 } }] });
  ids.gone = putCard(sharma, { createdAt: '2026-11-06T05:00:00.000Z', items: [{ garment: 'salwar', qty: 1, unit: 'in', measurements: { waist: 30 } }] });
  cards.remove(sharma, ids.gone);
});

after(() => {
  store.close();
  rmSync(dir, { recursive: true, force: true });
});

test('a phone with nothing gets no garments', () => {
  assert.deepEqual(sizes.sizesForPhone('9000000001'), { garments: [] });
});

test('a bad phone is a 400', () => {
  assert.throws(() => sizes.sizesForPhone('123'), (e) => e.status === 400);
});

test('sets from two shops, grouped by garment in the app order; empty garments, samples, deleted and other phones left out', () => {
  const { garments } = sizes.sizesForPhone('+91 98111 22233');
  assert.deepEqual(garments.map((g) => g.garment), ['shirt', 'kurta', 'pant']);
  const shirt = garments[0];
  assert.equal(shirt.sets.length, 3);
  assert.deepEqual(new Set(shirt.sets.map((s) => s.shopName)), new Set(['Agarwal Tailors', 'Sharma Tailors']));
  // newest first
  assert.deepEqual(shirt.sets.map((s) => s.date), ['2026-11-03', '2025-12-14', '2024-05-01']);
  assert.ok(shirt.sets.every((s) => s.bestFit === false));
  const kurta = garments[1];
  assert.equal(kurta.sets.length, 1, 'the kurta with no sizes is skipped');
  assert.equal(kurta.sets[0].shopName, 'Agarwal Tailors');
  const flat = JSON.stringify(garments);
  assert.ok(!flat.includes('"bust"'), 'sample card left out');
  assert.ok(!flat.includes('salwar'), 'deleted card left out');
  assert.ok(!flat.includes(':50'), 'another phone left out');
});

test('set shape: stable id, shop id, unit, sizes in the standard order then extras', () => {
  const shirt = sizes.sizesForPhone(ME).garments[0];
  const a = shirt.sets[0];
  assert.equal(a.id, `${agarwal}:${ids.agarwal}:1`);
  assert.equal(a.shopId, agarwal);
  assert.equal(a.unit, 'in');
  assert.deepEqual(a.sizes.map((s) => s.field), ['chest', 'waist', 'shoulder', 'sleeve', 'length', 'neck', 'cuff']);
  assert.deepEqual(a.sizes[3], { field: 'sleeve', value: 24.5 });
  const s = shirt.sets[1];
  assert.deepEqual(s.sizes.map((x) => x.field), ['chest', 'waist', 'shoulder', 'sleeve', 'length', 'neck', 'cuff', 'bicep']);
  const old = shirt.sets[2];
  assert.equal(old.id, `${agarwal}:${ids.legacy}:0`);
  assert.equal(old.unit, 'cm');
  assert.deepEqual(old.sizes, [{ field: 'chest', value: 101.5 }]);
  // same ids on a second read
  assert.deepEqual(sizes.sizesForPhone(ME).garments[0].sets.map((x) => x.id), shirt.sets.map((x) => x.id));
});

test('best fit: set moves it first, replace keeps one per garment, clear restores newest first', () => {
  const sharmaShirt = `${sharma}:${ids.sharma}:0`;
  const agarwalShirt = `${agarwal}:${ids.agarwal}:1`;
  const legacyShirt = `${agarwal}:${ids.legacy}:0`;

  let r = sizes.setBestFit(ME, 'shirt', legacyShirt);
  let shirt = r.garments.find((g) => g.garment === 'shirt');
  assert.equal(shirt.sets[0].id, legacyShirt);
  assert.equal(shirt.sets[0].bestFit, true);
  assert.deepEqual(shirt.sets.slice(1).map((s) => s.id), [agarwalShirt, sharmaShirt], 'the rest stay newest first');

  r = sizes.setBestFit(ME, 'shirt', sharmaShirt);
  shirt = r.garments.find((g) => g.garment === 'shirt');
  assert.deepEqual(shirt.sets.map((s) => [s.id, s.bestFit]), [[sharmaShirt, true], [agarwalShirt, false], [legacyShirt, false]]);
  assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM customer_best_fit').get().n, 1);

  // another garment has its own pin
  const pantId = `${sharma}:${ids.sharma}:1`;
  r = sizes.setBestFit(ME, 'pant', pantId);
  assert.equal(r.garments.find((g) => g.garment === 'pant').sets[0].bestFit, true);
  assert.equal(r.garments.find((g) => g.garment === 'shirt').sets[0].id, sharmaShirt);

  // no phone number in the clear
  const rows = store.db.prepare('SELECT * FROM customer_best_fit').all();
  assert.ok(!JSON.stringify(rows).includes(ME));

  r = sizes.setBestFit(ME, 'shirt', null);
  shirt = r.garments.find((g) => g.garment === 'shirt');
  assert.deepEqual(shirt.sets.map((s) => s.id), [agarwalShirt, sharmaShirt, legacyShirt]);
  assert.ok(shirt.sets.every((s) => !s.bestFit));
  sizes.setBestFit(ME, 'pant', null);
});

test('best fit rejects a set of another phone, another garment, or made up; and an unknown garment', () => {
  const otherCard = store.db.prepare('SELECT shop_id, id FROM cards WHERE customer_idx = ?').get(vault.hmac(`phone:${OTHER}`));
  const foreign = `${otherCard.shop_id}:${otherCard.id}:0`;
  assert.throws(() => sizes.setBestFit(ME, 'shirt', foreign), (e) => e.status === 404);
  assert.throws(() => sizes.setBestFit(ME, 'kurta', `${sharma}:${ids.sharma}:0`), (e) => e.status === 404, 'a shirt set is not a kurta set');
  assert.throws(() => sizes.setBestFit(ME, 'shirt', `${sharma}:${ids.sharma}:2`), (e) => e.status === 404, 'the empty kurta item');
  assert.throws(() => sizes.setBestFit(ME, 'shirt', 'nope'), (e) => e.status === 404);
  assert.throws(() => sizes.setBestFit(ME, 'spacesuit', null), (e) => e.status === 400);
  assert.throws(() => sizes.setBestFit(ME, 'shirt', 42), (e) => e.status === 400);
  assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM customer_best_fit').get().n, 0);
});

test('a pin whose card is deleted is ignored', () => {
  const id = putCard(sharma, { createdAt: '2026-12-01T05:00:00.000Z', items: [{ garment: 'blouse', qty: 1, unit: 'in', measurements: { bust: 35 } }] });
  sizes.setBestFit(ME, 'blouse', `${sharma}:${id}:0`);
  cards.remove(sharma, id);
  assert.equal(sizes.sizesForPhone(ME).garments.find((g) => g.garment === 'blouse'), undefined);
  sizes.setBestFit(ME, 'blouse', null);
});

test('thin wrappers take app.db or a db argument', () => {
  const app = { db: store.db, vault, cards, shops };
  assert.deepEqual(sizesForPhone(app, ME), sizes.sizesForPhone(ME));
  const id = `${agarwal}:${ids.agarwal}:0`;
  const r = setBestFit({ vault, cards, shops }, ME, 'kurta', id, store.db);
  assert.equal(r.garments.find((g) => g.garment === 'kurta').sets[0].bestFit, true);
  setBestFit(app, ME, 'kurta', null);
  assert.throws(() => sizesForPhone({ vault, cards, shops }, ME), /app\.db/);
});

test('reading sizes writes nothing', () => {
  const before = store.db.prepare('SELECT COUNT(*) AS n, MAX(server_seq) AS s FROM cards').get();
  sizes.sizesForPhone(ME);
  assert.deepEqual(store.db.prepare('SELECT COUNT(*) AS n, MAX(server_seq) AS s FROM cards').get(), before);
});

test('MIGRATION_SQL applies twice safely, also on a fresh database', () => {
  store.db.exec(MIGRATION_SQL);
  store.db.exec(MIGRATION_SQL);
  const d2 = mkdtempSync(join(tmpdir(), 'tapetalk-sizes2-'));
  const s2 = openDb(d2);
  try {
    s2.db.exec(MIGRATION_SQL);
    s2.db.exec(MIGRATION_SQL);
    const cols = s2.db.prepare('PRAGMA table_info(customer_best_fit)').all().map((c) => c.name);
    // and before the migration, reading works (no pins) while pinning fails loudly
    const d3 = mkdtempSync(join(tmpdir(), 'tapetalk-sizes3-'));
    const s3 = openDb(d3);
    try {
      const v3 = createVault({ dataDir: d3 });
      const c3 = createCards(s3.db, v3);
      const early = createCustomerSizes(s3.db, { vault: v3, cards: c3, shops: createShops(s3.db, v3, c3) });
      assert.deepEqual(early.sizesForPhone(ME), { garments: [] });
    } finally {
      s3.close();
      rmSync(d3, { recursive: true, force: true });
    }
    assert.deepEqual(cols, ['phone_idx', 'garment', 'set_id', 'updated_at']);
  } finally {
    s2.close();
    rmSync(d2, { recursive: true, force: true });
  }
});
