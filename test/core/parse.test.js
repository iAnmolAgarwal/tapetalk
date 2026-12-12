import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { parseUtterance } from '../../src/core/parse.js';

// Friday 27 November 2026.
const NOW = new Date(2026, 10, 27, 11, 0);
const parse = (text, opts = {}) => parseUtterance(text, { now: NOW, ...opts });
const actions = (text, opts) => parse(text, opts).actions;
const set = (field, value) => ({ type: 'set', field, value });
const cmd = (name) => ({ type: 'command', name });

const SHIRT_SIX = [
  set('chest', 40), set('waist', 34), set('shoulder', 17.5),
  set('sleeve', 24), set('length', 29), set('neck', 15),
];

describe('demo sentences from the brief', () => {
  test('1. customer 98765 43210 Ramesh, then shirt', () => {
    assert.deepEqual(parse('customer 98765 43210 Ramesh'), {
      actions: [{ type: 'customer', phone: '9876543210', name: 'Ramesh' }], leftover: [],
    });
    assert.deepEqual(parse('shirt'), { actions: [{ type: 'garment', garment: 'shirt' }], leftover: [] });
  });

  test('2. English measurements', () => {
    assert.deepEqual(parse('chest 40 waist 34 shoulder 17 and a half sleeve 24 length 29 neck 15', { garment: 'shirt' }),
      { actions: SHIRT_SIX, leftover: [] });
  });

  test('3. Devanagari field names with digits', () => {
    assert.deepEqual(parse('छाती 40 कमर 34 कंधा साढ़े 17 बाजू 24 लंबाई 29 गला 15', { garment: 'shirt' }),
      { actions: SHIRT_SIX, leftover: [] });
  });

  test('4. Hindi in Latin letters, numbers as words', () => {
    assert.deepEqual(
      parse('chhati chaalis kamar chauntis kandha saadhe satrah baju chaubis lambai untees gala pandrah', { garment: 'shirt' }),
      { actions: SHIRT_SIX, leftover: [] },
    );
  });

  test('5. corrections: "nahi chest 41" and "chest change 41"', () => {
    assert.deepEqual(actions('nahi chest 41'), [set('chest', 41)]);
    assert.deepEqual(actions('chest change 41'), [set('chest', 41)]);
  });

  test('6. delivery: Friday, paanch din baad, शुक्रवार', () => {
    assert.deepEqual(actions('delivery Friday'), [{ type: 'delivery', date: '2026-12-04' }]);
    assert.deepEqual(actions('delivery paanch din baad'), [{ type: 'delivery', date: '2026-12-02' }]);
    assert.deepEqual(actions('डिलीवरी शुक्रवार'), [{ type: 'delivery', date: '2026-12-04' }]);
  });

  test('7. note double pocket', () => {
    assert.deepEqual(parse('note double pocket'), { actions: [{ type: 'note', text: 'double pocket' }], leftover: [] });
  });

  test('8. save and send, English and Hindi', () => {
    for (const s of ['save', 'save karo', 'सेव करो', 'Save kar do.']) assert.deepEqual(parse(s), { actions: [cmd('save')], leftover: [] }, s);
    for (const s of ['send', 'whatsapp bhejo', 'WhatsApp pe bhejo', 'व्हाट्सएप भेजो', 'send on WhatsApp']) {
      assert.deepEqual(parse(s), { actions: [cmd('send')], leftover: [] }, s);
    }
  });

  test('9. returning customer: same as last time with a relative change', () => {
    assert.deepEqual(actions('customer 98765 43210'), [{ type: 'customer', phone: '9876543210' }]);
    assert.deepEqual(actions('pant'), [{ type: 'garment', garment: 'pant' }]);
    const expected = [cmd('repeat'), { type: 'adjust', field: 'waist', delta: 1, unit: 'in' }];
    assert.deepEqual(parse('same as last time, waist one inch loose', { garment: 'pant' }), { actions: expected, leftover: [] });
    assert.deepEqual(parse('pichhli baar jaisa, kamar ek inch dheela', { garment: 'pant' }), { actions: expected, leftover: [] });
    assert.deepEqual(parse('पिछली बार जैसा, कमर एक इंच ढीला', { garment: 'pant' }), { actions: expected, leftover: [] });
  });
});

describe('field words and spelling variants', () => {
  const cases = [
    ['chati 40', 'chest'], ['chaati 40', 'chest'], ['seena 40', 'chest'], ['सीना 40', 'chest'],
    ['kamer 34', 'waist'], ['waste 34', 'waist'], ['baaju 24', 'sleeve'], ['bazu 24', 'sleeve'],
    ['aasteen 24', 'sleeve'], ['sleeves 24', 'sleeve'], ['lambaai 29', 'length'], ['length 29', 'length'],
    ['kanda 17', 'shoulder'], ['shoulder 17', 'shoulder'], ['collar 15', 'neck'], ['neck 15', 'neck'],
    ['gala 15', 'neck'], ['mohri 16', 'bottom'], ['bottom 16', 'bottom'], ['jaangh 24', 'thigh'],
    ['thigh 24', 'thigh'], ['ghutna 18', 'knee'], ['knee 18', 'knee'], ['seat 40', 'hip'], ['hips 40', 'hip'],
    ['hip 40', 'hip'], ['aage ka gala 7', 'frontNeckDepth'], ['back neck 9', 'backNeckDepth'],
    ['armhole 18', 'armhole'], ['inseam 30', 'inseam'], ['बाज़ू 24', 'sleeve'], ['लम्बाई 29', 'length'],
  ];
  for (const [text, field] of cases) {
    test(text, () => assert.equal(actions(text)[0]?.field, field));
  }

  test('mixed case, punctuation and glued numbers', () => {
    assert.deepEqual(actions('CHEST: 40, Waist-34. Shoulder17½!'), [set('chest', 40), set('waist', 34), set('shoulder', 17.5)]);
  });

  test('Devanagari digits', () => {
    assert.deepEqual(actions('छाती ४० कमर ३४'), [set('chest', 40), set('waist', 34)]);
  });

  test('filler words are ignored', () => {
    assert.deepEqual(parse('ok chest is 40 and waist ka naap 34 hai, theek hai'), {
      actions: [set('chest', 40), set('waist', 34)], leftover: [],
    });
    assert.deepEqual(parse('कमर का नाप 34 है'), { actions: [set('waist', 34)], leftover: [] });
  });

  test('"chest" on a blouse card means bust, "bust" on a kameez means chest', () => {
    assert.deepEqual(actions('chest 36', { garment: 'blouse' }), [set('bust', 36)]);
    assert.deepEqual(actions('bust 36', { garment: 'kameez' }), [set('chest', 36)]);
  });
});

describe('numbers in context', () => {
  test('a decimal point with a space around it', () => {
    assert.deepEqual(actions('chest 40. 5'), [set('chest', 40.5)]);
    assert.deepEqual(actions('chest 40 .5'), [set('chest', 40.5)]);
    assert.deepEqual(actions('chest 40 . 5 waist 34'), [set('chest', 40.5), set('waist', 34)]);
    assert.deepEqual(actions('neck 15. Chest 40.', { garment: 'shirt' }), [set('neck', 15), set('chest', 40)]);
    assert.deepEqual(actions('chest 40. 34', { garment: 'shirt' }), [set('chest', 40), set('waist', 34)]);
  });

  test('fractions after a field', () => {
    assert.deepEqual(actions('shoulder 17 1/2 sleeve sava 24 neck paune 15'),
      [set('shoulder', 17.5), set('sleeve', 24.25), set('neck', 14.75)]);
    assert.deepEqual(actions('chest forty point five waist 36 aadha'), [set('chest', 40.5), set('waist', 36.5)]);
    assert.deepEqual(actions('chest 40 and a half and waist 34'), [set('chest', 40.5), set('waist', 34)]);
  });

  test('inch after a value emits the unit once', () => {
    assert.deepEqual(actions('chest 40 inch waist 34 inches'),
      [{ type: 'unit', unit: 'in' }, set('chest', 40), set('waist', 34)]);
    assert.deepEqual(actions('chest 40in'), [{ type: 'unit', unit: 'in' }, set('chest', 40)]);
  });

  test('cm unit', () => {
    assert.deepEqual(actions('chest 102 cm waist 86 cm'), [{ type: 'unit', unit: 'cm' }, set('chest', 102), set('waist', 86)]);
    assert.deepEqual(actions('chest 102 centimeter'), [{ type: 'unit', unit: 'cm' }, set('chest', 102)]);
    assert.deepEqual(actions('छाती 102 सेंटीमीटर'), [{ type: 'unit', unit: 'cm' }, set('chest', 102)]);
    assert.deepEqual(actions('sab cm mein'), [{ type: 'unit', unit: 'cm' }]);
  });

  test('several measurements in any order', () => {
    assert.deepEqual(actions('neck 15 chest 40 length 29'), [set('neck', 15), set('chest', 40), set('length', 29)]);
  });
});

describe('numbers without a field fill the next empty field in card order', () => {
  test('bare numbers on a shirt fill chest, waist, shoulder, sleeve, length, neck', () => {
    assert.deepEqual(actions('40 34 17.5 24 29 15', { garment: 'shirt' }), SHIRT_SIX);
  });

  test('optional rows are never filled by a bare number', () => {
    // The shirt's seventh standard row is the cuff; nothing after it takes a bare number.
    assert.deepEqual(parse('40 34 17.5 24 29 15 9 12', { garment: 'shirt' }), { actions: [...SHIRT_SIX, set('cuff', 9)], leftover: ['12'] });
    assert.deepEqual(actions('hip 38 41', { garment: 'shirt' }), [set('hip', 38), set('chest', 41)]);
  });

  test('optional and unrelated fields are accepted by name on any garment', () => {
    assert.deepEqual(actions('hip 38 cuff 10 armhole 18 bicep 13', { garment: 'shirt' }),
      [set('hip', 38), set('cuff', 10), set('armhole', 18), set('bicep', 13)]);
    assert.deepEqual(actions('knee 18', { garment: 'kurta' }), [set('knee', 18)]);
  });

  test('a bare number continues after the last field named', () => {
    assert.deepEqual(actions('shoulder 17 24 29', { garment: 'shirt' }),
      [set('shoulder', 17), set('sleeve', 24), set('length', 29)]);
  });

  test('fields already on the card are skipped', () => {
    assert.deepEqual(actions('34 17', { garment: 'shirt', filled: ['chest'] }), [set('waist', 34), set('shoulder', 17)]);
  });

  test('wraps around to an earlier empty field', () => {
    assert.deepEqual(actions('cuff 9 40 34', { garment: 'shirt' }),
      [set('cuff', 9), set('chest', 40), set('waist', 34)]);
  });

  test('garment named in the same sentence', () => {
    assert.deepEqual(actions('pant 32 40'), [{ type: 'garment', garment: 'pant' }, set('waist', 32), set('hip', 40)]);
  });

  test('with no garment selected the number is left over', () => {
    assert.deepEqual(parse('40 34'), { actions: [], leftover: ['40', '34'] });
  });

  test('when every field is filled the number is left over', () => {
    const all = ['waist', 'hip', 'length', 'thigh', 'knee', 'bottom'];
    assert.deepEqual(parse('30', { garment: 'salwar', filled: all }), { actions: [], leftover: ['30'] });
  });

  test('bare numbers never look like a phone number', () => {
    assert.deepEqual(actions('40 34 17 24 29', { garment: 'shirt' }).map((a) => a.type), ['set', 'set', 'set', 'set', 'set']);
  });
});

describe('ambiguity: "chest 40 40"', () => {
  test('an immediately repeated value is a confirmation, not the next field', () => {
    assert.deepEqual(parse('chest 40 40', { garment: 'shirt' }), { actions: [set('chest', 40)], leftover: [] });
    assert.deepEqual(actions('chest 40 40 waist 34', { garment: 'shirt' }), [set('chest', 40), set('waist', 34)]);
  });

  test('a different second value fills the next field', () => {
    assert.deepEqual(actions('chest 40 41', { garment: 'shirt' }), [set('chest', 40), set('waist', 41)]);
  });

  test('"nahi" before the second value corrects the same field', () => {
    assert.deepEqual(actions('chest 40 nahi 41', { garment: 'shirt' }), [set('chest', 40), set('chest', 41)]);
    assert.deepEqual(actions('chest 40 sorry 42'), [set('chest', 40), set('chest', 42)]);
  });
});

describe('relative changes', () => {
  const adj = (field, delta, unit) => (unit ? { type: 'adjust', field, delta, unit } : { type: 'adjust', field, delta });
  const cases = [
    ['waist one inch loose', adj('waist', 1, 'in')],
    ['waist one inch looser', adj('waist', 1, 'in')],
    ['waist 1 inch tight', adj('waist', -1, 'in')],
    ['waist half inch tighter', adj('waist', -0.5, 'in')],
    ['waist one inch more', adj('waist', 1, 'in')],
    ['length 2 inch less', adj('length', -2, 'in')],
    ['kamar ek inch dheela', adj('waist', 1, 'in')],
    ['kamar ek inch dhila', adj('waist', 1, 'in')],
    ['kamar do inch kam', adj('waist', -2, 'in')],
    ['kamar dedh inch zyada', adj('waist', 1.5, 'in')],
    ['kamar ek inch tight karo', adj('waist', -1, 'in')],
    ['कमर एक इंच ढीला', adj('waist', 1, 'in')],
    ['कमर आधा इंच कम', adj('waist', -0.5, 'in')],
    ['waist loose by one inch', adj('waist', 1, 'in')],
    ['waist plus 1', adj('waist', 1)],
    ['chest 2 cm loose', adj('chest', 2, 'cm')],
  ];
  for (const [text, expected] of cases) {
    test(text, () => assert.deepEqual(parse(text), { actions: [expected], leftover: [] }));
  }

  test('a large number before "more" is a value, not a change', () => {
    assert.deepEqual(parse('waist 34 more'), { actions: [set('waist', 34)], leftover: ['more'] });
  });
});

describe('customer and phone numbers', () => {
  const phone = (p, name) => (name ? { type: 'customer', phone: p, name } : { type: 'customer', phone: p });

  test('groupings and prefixes', () => {
    assert.deepEqual(actions('customer 9876543210'), [phone('9876543210')]);
    assert.deepEqual(actions('customer 98 76 54 32 10'), [phone('9876543210')]);
    assert.deepEqual(actions('phone +91 98765 43210'), [phone('9876543210')]);
    assert.deepEqual(actions('mobile 0 98765 43210'), [phone('9876543210')]);
    assert.deepEqual(actions('98765-43210'), [phone('9876543210')]);
  });

  test('spoken digits in English and Hindi, with double and triple', () => {
    assert.deepEqual(actions('nine eight seven six five four three two one zero'), [phone('9876543210')]);
    assert.deepEqual(actions('customer double nine eight seven six five four three two one'), [phone('9987654321')]);
    assert.deepEqual(actions('customer nau aath saat chhe paanch chaar teen do ek shunya'), [phone('9876543210')]);
    assert.deepEqual(actions('ग्राहक नौ आठ सात छह पांच चार तीन दो एक शून्य'), [phone('9876543210')]);
    assert.deepEqual(actions('customer nine eight triple seven six five four three two'), [phone('9877765432')]);
  });

  test('two-digit groups spoken as words after a customer keyword', () => {
    assert.deepEqual(actions('customer ninety eight seventy six fifty four thirty two ten'), [phone('9876543210')]);
  });

  test('name after the number, after "naam", or before the number', () => {
    assert.deepEqual(actions('customer 98765 43210 ramesh kumar'), [phone('9876543210', 'Ramesh Kumar')]);
    assert.deepEqual(actions('98765 43210 naam Suresh'), [phone('9876543210', 'Suresh')]);
    assert.deepEqual(actions('customer Ramesh 98765 43210'), [phone('9876543210', 'Ramesh')]);
    assert.deepEqual(actions('naam Mohan Lal'), [{ type: 'customer', name: 'Mohan Lal' }]);
    assert.deepEqual(actions('ग्राहक 98765 43210 रमेश'), [phone('9876543210', 'रमेश')]);
    assert.deepEqual(actions('customer ka naam Ramesh hai'), [{ type: 'customer', name: 'Ramesh' }]);
  });

  test('a bare name then ten digits, when that is the whole utterance', () => {
    assert.deepEqual(parse('Ramesh 98765 43210'), { actions: [phone('9876543210', 'Ramesh')], leftover: [] });
    assert.deepEqual(parse('ramesh kumar 98 76 54 32 10'), { actions: [phone('9876543210', 'Ramesh Kumar')], leftover: [] });
    assert.deepEqual(parse('रमेश नौ आठ सात छह पांच चार तीन दो एक शून्य'), { actions: [phone('9876543210', 'रमेश')], leftover: [] });
    assert.deepEqual(parse('Ramesh 98765 43210 chest 40'),
      { actions: [phone('9876543210'), set('chest', 40)], leftover: ['Ramesh'] });
    assert.deepEqual(parse('Ramesh 98765 4321'), { actions: [], leftover: ['Ramesh', '98765', '4321'] });
  });

  test('name stops at the next keyword', () => {
    assert.deepEqual(actions('customer 98765 43210 Ramesh shirt chest 40'),
      [phone('9876543210', 'Ramesh'), { type: 'garment', garment: 'shirt' }, set('chest', 40)]);
  });

  test('wrong length is not a phone', () => {
    const r = parse('customer 98765 4321');
    assert.ok(!r.actions.some((a) => a.type === 'customer' && a.phone));
  });
});

describe('dates inside sentences', () => {
  test('delivery keyword with weak and strong dates', () => {
    assert.deepEqual(actions('delivery kal'), [{ type: 'delivery', date: '2026-11-28' }]);
    assert.deepEqual(actions('delivery date is 12 December'), [{ type: 'delivery', date: '2026-12-12' }]);
    assert.deepEqual(actions('delivery 12 tareekh'), [{ type: 'delivery', date: '2026-12-12' }]);
    assert.deepEqual(actions('delivery 12'), [{ type: 'delivery', date: '2026-12-12' }]);
    assert.deepEqual(actions('delivery in 5 days'), [{ type: 'delivery', date: '2026-12-02' }]);
    assert.deepEqual(actions('delivery agle hafte'), [{ type: 'delivery', date: '2026-12-04' }]);
  });

  test('strong dates work without the keyword', () => {
    assert.deepEqual(actions('shukravar tak'), [{ type: 'delivery', date: '2026-12-04' }]);
    assert.deepEqual(actions('chest 40 Saturday ko'), [set('chest', 40), { type: 'delivery', date: '2026-11-28' }]);
    assert.deepEqual(parse('kal tak delivery'), { actions: [{ type: 'delivery', date: '2026-11-28' }], leftover: [] });
  });

  test('"kal" alone is not taken as a delivery date', () => {
    assert.deepEqual(parse('kal'), { actions: [], leftover: ['kal'] });
  });
});

describe('notes and commands', () => {
  test('note keeps the speaker\'s words and stops at the next instruction', () => {
    assert.deepEqual(actions('note collar button down delivery Friday'),
      [{ type: 'note', text: 'collar button down' }, { type: 'delivery', date: '2026-12-04' }]);
    assert.deepEqual(actions('note no pocket chest 40'), [{ type: 'note', text: 'no pocket' }, set('chest', 40)]);
    assert.deepEqual(actions('नोट डबल पॉकेट'), [{ type: 'note', text: 'डबल पॉकेट' }]);
  });

  test('empty note is left over', () => {
    assert.deepEqual(parse('note'), { actions: [], leftover: ['note'] });
  });

  test('commands', () => {
    assert.deepEqual(actions('undo'), [cmd('undo')]);
    assert.deepEqual(actions('read back'), [cmd('readback')]);
    assert.deepEqual(actions('padh ke sunao'), [cmd('readback')]);
    assert.deepEqual(actions('पढ़कर सुनाओ'), [cmd('readback')]);
    assert.deepEqual(actions('clear'), [cmd('clear')]);
    assert.deepEqual(actions('new customer'), [cmd('new')]);
    assert.deepEqual(actions('naya grahak 98765 43210'), [cmd('new'), { type: 'customer', phone: '9876543210' }]);
    assert.deepEqual(actions('same as before'), [cmd('repeat')]);
  });

  test('a new card forgets the garment for bare numbers', () => {
    assert.deepEqual(parse('new customer 40', { garment: 'shirt' }), { actions: [cmd('new')], leftover: ['40'] });
  });

  test('a whole order in one breath', () => {
    assert.deepEqual(actions('customer 98765 43210 Ramesh shirt chest 40 waist 34 delivery Friday note double pocket save'), [
      { type: 'customer', phone: '9876543210', name: 'Ramesh' },
      { type: 'garment', garment: 'shirt' },
      set('chest', 40), set('waist', 34),
      { type: 'delivery', date: '2026-12-04' },
      { type: 'note', text: 'double pocket' },
      cmd('save'),
    ]);
  });
});

describe('robustness', () => {
  test('unknown words land in leftover without breaking the rest', () => {
    assert.deepEqual(parse('chest 40 banana waist 34 xyz'), {
      actions: [set('chest', 40), set('waist', 34)], leftover: ['banana', 'xyz'],
    });
  });

  test('a field with no value is left over', () => {
    assert.deepEqual(parse('chest waist 34'), { actions: [set('waist', 34)], leftover: ['chest'] });
  });

  test('empty and odd input', () => {
    assert.deepEqual(parse(''), { actions: [], leftover: [] });
    assert.deepEqual(parse('   ,,, '), { actions: [], leftover: [] });
    assert.deepEqual(parse(undefined), { actions: [], leftover: [] });
  });

  test('out-of-range values are still set (warnings() flags them)', () => {
    assert.deepEqual(actions('chest 400'), [set('chest', 400)]);
  });

  test('defaults: now and garment are optional', () => {
    assert.deepEqual(parseUtterance('chest 40').actions, [set('chest', 40)]);
  });
});
