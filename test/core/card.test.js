import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import {
  emptyCard, applyActions, warnings, missingFields, readBack, receiptText,
} from '../../src/core/card.js';
import { parseUtterance } from '../../src/core/parse.js';

const NOW = new Date(2026, 10, 27, 11, 0);

/** Speak sentences in order onto a card, the way the screen does. */
function speak(sentences, { card = emptyCard(), previous } = {}) {
  let c = card;
  for (const s of sentences) {
    const { actions } = parseUtterance(s, { now: NOW, garment: c.garment, filled: Object.keys(c.measurements) });
    c = applyActions(c, actions, { previous });
  }
  return c;
}

const DEMO = [
  'customer 98765 43210 Ramesh',
  'shirt',
  'chest 40 waist 34 shoulder 17 and a half sleeve 24 length 29 neck 15',
  'delivery Friday',
  'note double pocket',
];

describe('emptyCard', () => {
  test('matches the contract shape', () => {
    assert.deepEqual(emptyCard(), {
      customer: { phone: '', name: '' }, garment: null, unit: 'in', measurements: {},
      deliveryDate: null, notes: [], history: [],
    });
  });

  test('returns a fresh object each time', () => {
    const a = emptyCard();
    a.measurements.chest = 1;
    assert.deepEqual(emptyCard().measurements, {});
  });
});

describe('applyActions', () => {
  test('the demo flow fills the card', () => {
    const c = speak(DEMO);
    assert.deepEqual(c.customer, { phone: '9876543210', name: 'Ramesh' });
    assert.equal(c.garment, 'shirt');
    assert.deepEqual(c.measurements, { chest: 40, waist: 34, shoulder: 17.5, sleeve: 24, length: 29, neck: 15 });
    assert.equal(c.deliveryDate, '2026-12-04');
    assert.deepEqual(c.notes, ['double pocket']);
  });

  test('is pure: the input card is not changed', () => {
    const before = speak(DEMO.slice(0, 2));
    const frozen = JSON.stringify(before);
    applyActions(before, [{ type: 'set', field: 'chest', value: 44 }, { type: 'note', text: 'x' }]);
    assert.equal(JSON.stringify(before), frozen);
  });

  test('a later set corrects a field', () => {
    const c = speak(['shirt', 'chest 40', 'nahi chest 41']);
    assert.equal(c.measurements.chest, 41);
  });

  test('bare numbers continue the card across utterances', () => {
    const c = speak(['shirt', 'chest 40', '34', '17']);
    assert.deepEqual(c.measurements, { chest: 40, waist: 34, shoulder: 17 });
  });

  test('undo takes back the whole last utterance', () => {
    let c = speak(['shirt', 'chest 40 waist 34']);
    c = speak(['shoulder 17 sleeve 24'], { card: c });
    c = speak(['undo'], { card: c });
    assert.deepEqual(c.measurements, { chest: 40, waist: 34 });
    c = speak(['undo'], { card: c });
    assert.deepEqual(c.measurements, {});
    c = speak(['undo'], { card: c });
    assert.equal(c.garment, null);
    c = speak(['undo'], { card: c });
    assert.deepEqual(c, emptyCard());
  });

  test('undo inside the same batch takes back that batch first', () => {
    let c = speak(['shirt', 'chest 40']);
    c = applyActions(c, [{ type: 'set', field: 'waist', value: 34 }, { type: 'command', name: 'undo' }]);
    assert.deepEqual(c.measurements, { chest: 40 });
    c = applyActions(c, [{ type: 'command', name: 'undo' }]);
    assert.deepEqual(c.measurements, {});
  });

  test('commands that do not change the card add no history', () => {
    const c = speak(['shirt']);
    const after = applyActions(c, [{ type: 'command', name: 'save' }, { type: 'command', name: 'readback' }]);
    assert.equal(after.history.length, c.history.length);
  });

  test('new starts a blank card that undo can bring back', () => {
    let c = speak(DEMO);
    c = speak(['new customer'], { card: c });
    assert.deepEqual({ ...c, history: [] }, emptyCard());
    c = speak(['undo'], { card: c });
    assert.equal(c.customer.name, 'Ramesh');
  });

  test('clear empties the measurements only', () => {
    const c = speak([...DEMO, 'clear']);
    assert.deepEqual(c.measurements, {});
    assert.equal(c.customer.name, 'Ramesh');
    assert.equal(c.garment, 'shirt');
  });

  test('same as last time loads the previous order, then the change applies', () => {
    const previous = { garment: 'pant', unit: 'in', measurements: { waist: 32, hip: 40, length: 40, bottom: 16 } };
    const c = speak(['customer 98765 43210', 'pant', 'same as last time, waist one inch loose'], { previous });
    assert.deepEqual(c.measurements, { waist: 33, hip: 40, length: 40, bottom: 16 });
    const hi = speak(['customer 98765 43210', 'pant', 'pichhli baar jaisa, kamar ek inch dheela'], { previous });
    assert.deepEqual(hi.measurements, c.measurements);
  });

  test('repeat without a previous order changes nothing', () => {
    const c = speak(['pant', 'same as last time']);
    assert.deepEqual(c.measurements, {});
  });

  test('adjust on an empty field is ignored', () => {
    const c = speak(['pant', 'waist one inch loose']);
    assert.deepEqual(c.measurements, {});
  });

  test('tight takes away', () => {
    const c = speak(['pant', 'waist 34', 'kamar aadha inch tight']);
    assert.equal(c.measurements.waist, 33.5);
  });

  test('switching garment keeps the shared fields only', () => {
    const c = speak(['shirt', 'chest 40 waist 34 neck 15', 'kurta']);
    assert.deepEqual(c.measurements, { chest: 40, waist: 34, neck: 15 });
    const b = speak(['shirt', 'chest 36', 'blouse']);
    assert.deepEqual(b.measurements, { bust: 36 });
    // A blank card switches outright.
    const p = speak(['shirt', 'pant', 'waist 34']);
    assert.deepEqual(p.measurements, { waist: 34 });
    assert.equal(p.items, undefined);
  });

  test('a garment of the other family is a second item of the visit (shirt, then pant)', () => {
    const p = speak(['shirt', 'chest 40 waist 34 neck 15', 'pant']);
    assert.equal(p.garment, 'pant');
    assert.deepEqual(p.measurements, {});
    assert.deepEqual(p.items.map((i) => [i.garment, i.measurements]), [
      ['shirt', { chest: 40, waist: 34, neck: 15 }], ['pant', {}],
    ]);
  });

  test('cm: switching unit converts what is already on the card', () => {
    let c = speak(['shirt', 'chest 40']);
    c = speak(['waist 86 cm'], { card: c });
    assert.equal(c.unit, 'cm');
    assert.deepEqual(c.measurements, { chest: 101.5, waist: 86 });
    // Back to inches rounds to the nearest quarter: 86 cm is 33.86 in.
    c = applyActions(c, [{ type: 'unit', unit: 'in' }]);
    assert.deepEqual(c.measurements, { chest: 40, waist: 33.75 });
  });

  test('an inch change on a cm card is converted', () => {
    let c = speak(['pant', 'waist 86 cm']);
    c = speak(['waist one inch loose'], { card: c });
    assert.equal(c.measurements.waist, 88.5);
  });

  test('bad actions are ignored', () => {
    const c = applyActions(emptyCard(), [
      { type: 'set', field: 'elbow', value: 3 },
      { type: 'set', field: 'chest', value: Number.NaN },
      { type: 'garment', garment: 'saree' },
      { type: 'customer', phone: '123' },
      { type: 'delivery', date: 'Friday' },
      { type: 'note', text: '  ' },
      { type: 'mystery' },
      null,
    ]);
    assert.deepEqual(c, emptyCard());
  });

  test('duplicate notes are kept once', () => {
    const c = speak(['note double pocket', 'note double pocket']);
    assert.deepEqual(c.notes, ['double pocket']);
  });
});

describe('warnings and missingFields', () => {
  test('out-of-range values are flagged in plain words', () => {
    const c = speak(['shirt', 'chest 400 waist 34 neck 5']);
    assert.deepEqual(warnings(c).map((w) => w.field), ['chest', 'neck']);
    assert.equal(warnings(c)[0].message, 'Chest 400? Say it again.');
    assert.equal(warnings(c)[0].messageHi, 'छाती 400? फिर से बोलिए।');
  });

  test('ranges follow the card unit', () => {
    assert.deepEqual(warnings(speak(['shirt', 'chest 102 cm'])), []);
    assert.equal(warnings(speak(['shirt', 'chest 40 cm'])).length, 1);
  });

  test('missing fields in card order', () => {
    const c = speak(DEMO);
    assert.deepEqual(missingFields(c), ['cuff']);
    assert.deepEqual(missingFields(speak(['shirt', 'chest 40'])), ['waist', 'shoulder', 'sleeve', 'length', 'neck', 'cuff']);
    assert.deepEqual(missingFields(speak(['kurta'])), ['chest', 'waist', 'shoulder', 'sleeve', 'length', 'neck']);
    assert.deepEqual(missingFields(emptyCard()), []);
    assert.deepEqual(missingFields(speak(['pant'])), ['waist', 'hip', 'length', 'thigh', 'knee', 'bottom', 'inseam', 'rise']);
  });
});

describe('optional rows', () => {
  const card = () => speak(['shirt', 'cuff 10 chest 40 waist 34 hip 38 shoulder 17 and a half sleeve 24 length 29 neck 15']);

  test('are stored but never missing', () => {
    assert.deepEqual(card().measurements,
      { cuff: 10, chest: 40, waist: 34, hip: 38, shoulder: 17.5, sleeve: 24, length: 29, neck: 15 });
    assert.deepEqual(missingFields(card()), []);
  });

  test('are read and printed after the standard rows (the cuff is a standard shirt row)', () => {
    assert.match(readBack(card(), 'en'), /neck fifteen, cuff ten, hip thirty-eight, all in inches\.$/);
    assert.match(receiptText(card()), /Neck: 15\nCuff: 10\nHip: 38\n/);
  });

  test('survive a switch to a garment that lists them', () => {
    const c = speak(['shirt', 'chest 40 hip 38 cuff 10', 'kurta']);
    assert.deepEqual(c.measurements, { chest: 40, hip: 38, cuff: 10 });
  });
});

describe('readBack', () => {
  test('English sentence with halves spoken naturally', () => {
    assert.equal(readBack(speak(DEMO), 'en'),
      'Ramesh, phone 9 8 7 6 5, 4 3 2 1 0. Shirt. Chest forty, waist thirty-four, shoulder seventeen and a half, '
      + 'sleeve twenty-four, length twenty-nine, neck fifteen, all in inches. Delivery Friday, 4 December. '
      + 'Note: double pocket. Still empty: cuff.');
  });

  test('Hindi sentence in Devanagari', () => {
    assert.equal(readBack(speak(DEMO), 'hi'),
      'Ramesh, फ़ोन 9 8 7 6 5, 4 3 2 1 0। शर्ट। छाती चालीस, कमर चौंतीस, कंधा साढ़े सत्रह, बाजू चौबीस, '
      + 'लंबाई उनतीस, गला पंद्रह, सब इंच में। डिलीवरी शुक्रवार, 4 दिसंबर। नोट: double pocket। अभी बाकी: कफ़।');
  });

  test('sava and paune in Hindi, quarters in English', () => {
    const c = speak(['pant', 'kamar sava 32 lambai paune 40']);
    assert.match(readBack(c, 'hi'), /कमर सवा बत्तीस, लंबाई पौने चालीस/);
    assert.match(readBack(c, 'en'), /Waist thirty-two and a quarter, length thirty-nine and three quarters/);
  });

  test('accepts hi-IN and reads an empty card', () => {
    assert.equal(readBack(emptyCard(), 'en'), 'The card is empty.');
    assert.equal(readBack(emptyCard(), 'hi-IN'), 'कार्ड खाली है।');
  });

  test('centimetres are announced', () => {
    assert.equal(readBack(speak(['shirt', 'chest 102 cm']), 'en'),
      'Shirt. Chest 102, all in centimetres. Still empty: waist, shoulder, sleeve, length, neck, cuff.');
  });
});

describe('notes action', () => {
  test('replaces every note; the same list changes nothing', () => {
    const c = applyActions(emptyCard(), [{ type: 'note', text: 'one' }, { type: 'note', text: 'two' }]);
    assert.deepEqual(c.notes, ['one', 'two']);
    const d = applyActions(c, [{ type: 'notes', list: ['Slim fit', ' ', 'double cuff '] }]);
    assert.deepEqual(d.notes, ['Slim fit', 'double cuff']);
    assert.deepEqual(applyActions(d, [{ type: 'notes', list: [] }]).notes, []);
  });
});

describe('receiptText', () => {
  test('tidy WhatsApp text with every part on its own line', () => {
    const text = receiptText(speak(DEMO), { shopName: 'Sharma Tailors', cardUrl: 'https://example.test/card/7' });
    assert.equal(text, [
      '*Sharma Tailors*',
      'Measurement card',
      '',
      'Customer: Ramesh, 98765 43210',
      'Garment: Shirt',
      '',
      'Measurements (inches):',
      'Chest: 40',
      'Waist: 34',
      'Shoulder: 17½',
      'Sleeve: 24',
      'Length: 29',
      'Neck: 15',
      '',
      'Delivery: Friday, 4 December 2026',
      '',
      'Notes:',
      '- double pocket',
      '',
      'Your card: https://example.test/card/7',
      '',
      'Thank you!',
    ].join('\n'));
  });

  test('skips parts that are empty and uses a default shop name', () => {
    const text = receiptText(speak(['pant', 'waist 32']));
    assert.equal(text, '*tapetalk*\nMeasurement card\n\nGarment: Pant\n\nMeasurements (inches):\nWaist: 32\n\nThank you!');
  });
});

describe('garments with no template (churidar, petticoat, lehenga, coat)', () => {
  const items = [
    { garment: 'lehenga', unit: 'in', qty: 1, measurements: { waist: 30, length: 40 } },
    { garment: 'coat', unit: 'in', qty: 2, measurements: { chest: 40 }, price: 900 },
    { garment: 'petticoat', unit: 'in', qty: 1, measurements: {} },
    { garment: 'churidar', unit: 'in', qty: 1, measurements: {} },
  ];
  const card = { customer: { name: 'Asha', phone: '' }, garment: 'lehenga', unit: 'in', measurements: { waist: 30, length: 40 }, notes: [], items };
  test('read-back names them in English and Hindi and does not throw', () => {
    const en = readBack(card, 'en');
    for (const w of ['Lehenga', 'Coat x 2', 'Petticoat', 'Churidar']) assert.ok(en.includes(w), w);
    const hi = readBack(card, 'hi');
    for (const w of ['लहंगा', 'कोट', 'पेटीकोट', 'चूड़ीदार']) assert.ok(hi.includes(w), w);
  });
  test('the receipt text names them and does not throw', () => {
    const r = receiptText(card);
    for (const w of ['*Lehenga*', '*Coat x 2*', '*Petticoat*', '*Churidar*', 'Coat x 2: ₹1,800']) assert.ok(r.includes(w), w);
    assert.ok(!/lehenga|petticoat/.test(r));
    const one = receiptText({ customer: {}, garment: 'lehenga', unit: 'in', measurements: { waist: 30 }, notes: [] });
    assert.ok(one.includes('Garment: Lehenga'));
    assert.match(readBack({ customer: {}, garment: 'coat', unit: 'in', measurements: { chest: 40 }, notes: [] }, 'hi'), /^कोट।/);
  });
});
