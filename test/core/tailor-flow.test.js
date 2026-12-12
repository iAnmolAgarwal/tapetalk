// Rules behind the tailor app's screens (public/tailor/ui.js), checked without a browser:
// blank garments dropped on leaving Measure (B5), the Ready-by strip (M9), an advance over the
// total (M10), Orders search by phone (m2), Home's figures (m4), "Measure again" (M7), the
// counter payment after delivery (M4) and the screens a reload returns to (B4).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  blankItems, readyDays, pastDay, advanceTooBig, phoneMatches, homeWork, measuresInPlace, canCollect, restorable,
} from '../../public/tailor/ui.js';
import { applyActions, emptyCard } from '../../src/core/card.js';
import { itemsOf, dueOf } from '../../src/core/order.js';

test('a garment tab tapped but never measured is dropped; the measured one stays', () => {
  let card = applyActions(emptyCard(), [{ type: 'garment', garment: 'shirt' }, { type: 'set', field: 'chest', value: 40 }]);
  card = applyActions(card, [{ type: 'garment', garment: 'kurta', add: true }]);
  assert.equal(card.garment, 'kurta', 'the empty Kurta is the active tab');
  const drop = blankItems(itemsOf(card));
  assert.deepEqual(drop, [1]);
  const after = applyActions(card, drop.map((index) => ({ type: 'removeItem', index })));
  assert.deepEqual(itemsOf(after).map((it) => it.garment), ['shirt']);
  assert.equal(after.garment, 'shirt');
  assert.equal(after.measurements.chest, 40);
});

test('several blank garments go highest first; a priced or measured one stays; all blank keeps them', () => {
  const items = [
    { garment: 'pant', measurements: {}, price: null },
    { garment: 'shirt', measurements: { chest: 40 }, price: null },
    { garment: 'kurta', measurements: {}, price: null },
    { garment: 'blouse', measurements: {}, price: 500 },
  ];
  assert.deepEqual(blankItems(items), [2, 0]);
  assert.deepEqual(blankItems([{ garment: 'shirt', measurements: {} }, { garment: 'kurta', measurements: {} }]), []);
  assert.deepEqual(blankItems([{ garment: 'shirt', measurements: {} }]), []);
  assert.deepEqual(blankItems([]), []);
});

test('Ready-by strip: next ten days, sorted, each once', () => {
  const today = new Date(2026, 11, 12);
  const days = readyDays(today, null);
  assert.equal(days.length, 10);
  assert.equal(days[0], '2026-12-13');
  assert.equal(days.at(-1), '2026-12-22');
});

test('Ready-by strip with today chosen: today first, no repeats, five days after it', () => {
  const days = readyDays(new Date(2026, 11, 12), '2026-12-12');
  assert.equal(days[0], '2026-12-12');
  assert.equal(new Set(days).size, days.length, 'no repeated day');
  assert.deepEqual([...days].sort(), days, 'in order');
  assert.ok(days.length >= 6);
});

test('Ready-by strip with a past day chosen: no day before today is offered', () => {
  const days = readyDays(new Date(2026, 11, 12), '2026-12-01');
  assert.ok(days.every((d) => d > '2026-12-12'), days.join(','));
  assert.equal(new Set(days).size, days.length);
  assert.equal(pastDay('2026-12-01', new Date(2026, 11, 12)), true);
  assert.equal(pastDay('2026-12-12', new Date(2026, 11, 12, 18)), false);
});

test('Ready-by strip with a far day: it comes in order with days after it, across the year end', () => {
  const days = readyDays(new Date(2026, 11, 12), '2027-01-05');
  assert.deepEqual([...days].sort(), days);
  assert.equal(days.indexOf('2027-01-05'), 10);
  assert.equal(days.at(-1), '2027-01-10');
  assert.equal(new Set(days).size, days.length);
});

test('an advance larger than the total is refused; equal or unknown total is fine', () => {
  assert.equal(advanceTooBig(900, 500), true);
  assert.equal(advanceTooBig(500, 500), false);
  assert.equal(advanceTooBig(200, 500), false);
  assert.equal(advanceTooBig(900, null), false);
  assert.equal(advanceTooBig(null, 500), false);
});

test('Orders search finds a phone typed with +91, spaces or dashes', () => {
  for (const q of ['+91 55500 12345', '55500 12345', '5550012345', '91-55500-12345', '12345']) {
    assert.equal(phoneMatches('5550012345', q), true, q);
  }
  assert.equal(phoneMatches('5550012345', '+91 99999'), false);
  assert.equal(phoneMatches('5550012345', '12'), false, 'two digits are too few');
});

test('Home: a ready order is not work to finish; money owed on a delivered order is still to collect', () => {
  const cards = [
    { id: 'a', status: 'taken', items: [{ garment: 'shirt', qty: 1, price: 1000 }], advance: 200 },
    { id: 'b', status: 'ready', items: [{ garment: 'shirt', qty: 1, price: 500 }] },
    { id: 'c', status: 'delivered', items: [{ garment: 'pant', qty: 1, price: 700 }], advance: 100 },
    { id: 'd', status: 'delivered', items: [{ garment: 'pant', qty: 1, price: 700 }], collected: 700 },
  ];
  const h = homeWork(cards, dueOf);
  assert.deepEqual(h.making.map((r) => r.id), ['a']);
  assert.equal(h.collect, 800 + 500 + 600);
});

test('"Measure again" edits in place only while the order is being made', () => {
  assert.equal(measuresInPlace({ status: 'taken' }), true);
  assert.equal(measuresInPlace({ status: 'ready' }), false);
  assert.equal(measuresInPlace({ status: 'delivered' }), false);
});

test('a delivered order with a balance can still be marked paid', () => {
  assert.equal(canCollect({ status: 'delivered', items: [{ garment: 'shirt', qty: 1, price: 900 }] }, dueOf), true);
  assert.equal(canCollect({ status: 'delivered', items: [{ garment: 'shirt', qty: 1, price: 900 }], collected: 900 }, dueOf), false);
  assert.equal(canCollect({ status: 'ready', items: [{ garment: 'shirt', qty: 1, price: 900 }] }, dueOf), false);
});

test('a reload comes back only to the main tabs', () => {
  for (const s of ['home', 'orders', 'customers', 'shop']) assert.equal(restorable(s), s);
  for (const s of ['order', 'customer', 'measure', 'wrap', 'who', 's', 'c', 'p', 'w', null, 'x']) assert.equal(restorable(s), null);
});
