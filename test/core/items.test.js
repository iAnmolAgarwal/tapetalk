import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { replay } from '../../src/core/session.js';
import { parseUtterance } from '../../src/core/parse.js';
import { applyActions, emptyCard, warnings, readBack, receiptText } from '../../src/core/card.js';
import { itemsOf, toCardModel, toRecord, lastTimeNotes } from '../../src/core/order.js';

const NOW = new Date(2026, 11, 11, 11, 0);
const run = (text, opts = {}) => replay(text, { now: NOW, ...opts });
const summary = (card) => itemsOf(card).map((it) => [it.garment, it.qty, it.measurements, it.price]);

describe('several garments in one visit', () => {
  test('a garment word adds an item, and the top level mirrors the active one', () => {
    const r = run('shirt chest 40 waist 34 ... pant waist 32 length 40');
    assert.deepEqual(summary(r.card), [
      ['shirt', 1, { chest: 40, waist: 34 }, null],
      ['pant', 1, { waist: 32, length: 40 }, null],
    ]);
    assert.equal(r.card.active, 1);
    assert.equal(r.card.garment, 'pant');
    assert.deepEqual(r.card.measurements, { waist: 32, length: 40 });
  });

  test('saying a garment again selects its item; values said then go to it', () => {
    const r = run('shirt chest 40\npant waist 32\nshirt neck 15');
    assert.equal(r.card.garment, 'shirt');
    assert.deepEqual(r.card.measurements, { chest: 40, neck: 15 });
    assert.deepEqual(r.card.items[1].measurements, { waist: 32 });
  });

  test('a bare number fills the next empty row of the garment being measured', () => {
    const r = run('shirt chest 40 waist 34\npant 32 42');
    assert.deepEqual(r.card.measurements, { waist: 32, hip: 42 });
  });

  test('the same in Hindi, both scripts', () => {
    for (const text of ['shirt chhati 40 pant kamar 32', 'शर्ट छाती 40 पैंट कमर 32']) {
      assert.deepEqual(summary(run(text).card), [['shirt', 1, { chest: 40 }, null], ['pant', 1, { waist: 32 }, null]], text);
    }
  });

  test('"do shirt", "two pants", "teen kurta" set quantities', () => {
    assert.deepEqual(summary(run('do shirt chest 40').card), [['shirt', 2, { chest: 40 }, null]]);
    assert.deepEqual(summary(run('shirt chest 40 two pants waist 32').card)[1], ['pant', 2, { waist: 32 }, null]);
    assert.deepEqual(parseUtterance('teen kurta').actions, [{ type: 'garment', garment: 'kurta', qty: 3 }]);
  });

  test('a same-family garment still corrects a mistaken one, keeping what fits', () => {
    const r = run('shirt chest 40 waist 34 kurta');
    assert.deepEqual(summary(r.card), [['kurta', 1, { chest: 40, waist: 34 }, null]]);
  });

  test('a tap can add a same-family garment, select an item and remove one', () => {
    let c = applyActions(emptyCard(), [{ type: 'garment', garment: 'shirt' }, { type: 'set', field: 'chest', value: 40 }]);
    c = applyActions(c, [{ type: 'garment', garment: 'kurta', add: true }]);
    assert.deepEqual(c.items.map((i) => i.garment), ['shirt', 'kurta']);
    c = applyActions(c, [{ type: 'item', index: 0 }]);
    assert.equal(c.garment, 'shirt');
    assert.deepEqual(c.measurements, { chest: 40 });
    c = applyActions(c, [{ type: 'removeItem', index: 1 }]);
    assert.equal(c.items, undefined);
    assert.equal(c.garment, 'shirt');
  });

  test('undo across garments takes back one step at a time', () => {
    let r = run('shirt chest 40\npant\nwaist 32\nundo');
    assert.deepEqual(summary(r.card), [['shirt', 1, { chest: 40 }, null], ['pant', 1, {}, null]]);
    const twice = applyActions(r.card, [{ type: 'command', name: 'undo' }]);
    assert.deepEqual(summary(twice), [['shirt', 1, { chest: 40 }, null]]);
    assert.equal(twice.garment, 'shirt');
    // "shirt price 700" is two things said: undo takes back the price, the shirt stays selected.
    r = run('shirt chest 40\npant waist 32\nshirt price 700\nundo');
    assert.equal(r.card.garment, 'shirt');
    assert.equal(r.card.items[0].price, null);
    assert.deepEqual(r.card.items[1].measurements, { waist: 32 });
  });

  test('a unit change converts only the garment being measured', () => {
    const r = run('shirt chest 40\npant waist 86 cm');
    assert.equal(r.card.items[0].unit, 'in');
    assert.deepEqual(r.card.items[0].measurements, { chest: 40 });
    assert.equal(r.card.unit, 'cm');
  });

  test('"new customer" clears every garment', () => {
    const r = run('shirt chest 40 pant waist 32 new customer');
    assert.equal(r.card.items, undefined);
    assert.equal(r.card.garment, null);
  });

  test('a plain one-garment card carries no items, so it reads as before', () => {
    const r = run('shirt chest 40');
    assert.equal(r.card.items, undefined);
    assert.deepEqual(itemsOf(r.card), [{ garment: 'shirt', qty: 1, unit: 'in', measurements: { chest: 40 }, price: null, notes: [] }]);
  });

  test('a value on another garment is warned with its garment name', () => {
    const r = run('shirt chest 400\npant waist 32');
    assert.deepEqual(warnings(r.card).map((w) => [w.field, w.index, w.message]), [['chest', 0, 'Shirt: Chest 400? Say it again.']]);
  });

  test('read back and receipt list every garment, then the money', () => {
    const r = run('customer 98765 43210 Ramesh shirt chest 41 pant waist 34 shirt price 700 pant price 600 advance 500');
    assert.match(readBack(r.card, 'en'), /Shirt: Chest forty-one, all in inches\. Pant: Waist thirty-four, all in inches\. .*Total 1300 rupees\. Advance 500 rupees\. Balance 800 rupees\./);
    const text = receiptText(r.card, { shopName: 'Sharma Tailors' });
    assert.match(text, /\*Shirt\*\nMeasurements \(inches\):\nChest: 41\n\n\*Pant\*\nMeasurements \(inches\):\nWaist: 34\n/);
    assert.match(text, /Shirt: ₹700\nPant: ₹600\nTotal: ₹1,300\nAdvance paid: ₹500\nBalance: ₹800/);
  });

  test('a stored record and back gives the same card to replay from', () => {
    const r = run('shirt chest 41 pant waist 34 shirt price 700 advance 500');
    const rec = toRecord(r.card, { id: 'a', now: '2026-12-11T10:00:00.000Z' });
    assert.deepEqual(rec.items.map((i) => i.garment), ['shirt', 'pant']);
    assert.equal(rec.garment, 'shirt');
    const again = run('pant length 40', { base: toCardModel(rec) });
    assert.deepEqual(summary(again.card), [['shirt', 1, { chest: 41 }, 700], ['pant', 1, { waist: 34, length: 40 }, null]]);
    assert.equal(again.card.advance, 500);
  });
});

describe('trade words', () => {
  test('sourced synonyms reach their fields', () => {
    const r = run('kurta teera 17 baanh 24 baghal 18 sleeve mohri 10');
    assert.deepEqual(r.card.measurements, { shoulder: 17, sleeve: 24, armhole: 18, cuff: 10 });
  });

  test('words with no row on the card are kept as notes', () => {
    const r = run('salwar ghera 60 chaak 8');
    assert.deepEqual(r.card.notes, ['ghera 60', 'chaak 8']);
    assert.deepEqual(r.card.measurements, {});
  });
});

describe('"last time 40" notes', () => {
  const previous = { garment: 'shirt', unit: 'in', measurements: { chest: 40, waist: 34, neck: 15 } };

  test('only fields whose value differs', () => {
    const item = itemsOf(run('shirt chest 41 waist 34 sleeve 24').card)[0];
    assert.deepEqual(lastTimeNotes(item, previous), [{ field: 'chest', was: 40, now: 41 }]);
  });

  test('in the item\'s unit, and nothing for another garment', () => {
    const item = itemsOf(run('shirt chest 104 cm').card)[0];
    assert.deepEqual(lastTimeNotes(item, previous), [{ field: 'chest', was: 101.5, now: 104 }]);
    assert.deepEqual(lastTimeNotes({ ...item, garment: 'kurta' }, previous), []);
    assert.deepEqual(lastTimeNotes(item, null), []);
  });
});
