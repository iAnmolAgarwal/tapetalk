import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { replay, dueCommands, SCREEN_COMMANDS } from '../../src/core/session.js';
import { tokenize, tokenizeWithOffsets } from '../../src/core/numbers.js';
import { emptyCard, applyActions } from '../../src/core/card.js';

// Friday 27 November 2026.
const NOW = new Date(2026, 10, 27, 11, 0);
const run = (text, opts = {}) => replay(text, { now: NOW, ...opts });
const values = (text, opts) => run(text, opts).card.measurements;
/** The words behind each value, as text, for readable assertions. */
const words = (r) => Object.fromEntries(Object.entries(r.spans).map(([k, list]) => [k, list.map((s) => r.text.slice(s.start, s.end))]));
const strip = ({ history, ...rest }) => rest;

const PANT_LAST = { garment: 'pant', unit: 'in', measurements: { waist: 32, hip: 40, length: 40, thigh: 24, knee: 18, bottom: 15, inseam: 30, rise: 11 } };

describe('tokenizeWithOffsets', () => {
  const samples = [
    'chest 40 waist 34 shoulder 17 and a half', 'Chest40. Waist 34, save!', 'छाती 40 कमर ३४ कंधा साढ़े 17',
    'chest 40. 5 and 40 .5', 'sleeve 17½ pichhli-baar jaisa', 'customer 98765\n43210 Ramesh', '  ', '',
  ];
  test('gives the same tokens as tokenize, for the whole text', () => {
    for (const s of samples) {
      assert.deepEqual(tokenizeWithOffsets(s).map((t) => t.raw), tokenize(s).map((t) => t.raw), s);
    }
  });
  test('each token points at its own characters', () => {
    const text = 'Chest40. Waist 34, save!';
    assert.deepEqual(tokenizeWithOffsets(text).map((t) => text.slice(t.start, t.end)), ['Chest', '40', 'Waist', '34', 'save']);
  });
  test('a line break starts a new stretch of speech', () => {
    assert.deepEqual(tokenizeWithOffsets('inseam\n16 hip\n\n 18').map((t) => t.seg), [0, 1, 1, 2]);
  });
});

describe('pauses never break a measurement', () => {
  test('"inseam" ... "16"', () => {
    assert.deepEqual(values('inseam\n16'), { inseam: 16 });
    assert.deepEqual(values(['inseam', '16']), { inseam: 16 });
  });

  test('"chest 40" ... "and a half" joins when nothing came between', () => {
    assert.deepEqual(values('chest 40\nand a half'), { chest: 40.5 });
    assert.deepEqual(values('chest 40.\nAnd a half.'), { chest: 40.5 });
  });

  test('"and a half" after something else is not guessed: 40 stays, the half is left over', () => {
    const r = run('shirt chest 40\nokay\nand a half');
    assert.deepEqual(r.card.measurements, { chest: 40 });
    assert.deepEqual(r.leftover.map((l) => l.text), ['half']);
    assert.equal(r.text.slice(r.leftover[0].start, r.leftover[0].end), 'half');
  });

  test('a phone number spoken in two breaths is one number', () => {
    const r = run('customer 98765\n43210 Ramesh');
    assert.deepEqual(r.card.customer, { phone: '9876543210', name: 'Ramesh' });
  });

  test('name then number with no keyword: taken when it is one whole stretch of speech', () => {
    assert.deepEqual(run('Ramesh 98765 43210\nshirt').card.customer, { phone: '9876543210', name: 'Ramesh' });
    // Inside a longer stretch the name is not guessed, the number still is.
    const r = run('shirt Ramesh 98765 43210');
    assert.deepEqual(r.card.customer, { phone: '9876543210', name: '' });
    assert.deepEqual(r.leftover.map((l) => l.text), ['Ramesh']);
  });
});

describe('natural filler between a field and its value', () => {
  const cases = [
    ['inseam is 16', { inseam: 16 }],
    ['the length is 16 and inseam is 8', { length: 16, inseam: 8 }],
    ['hip will be 18', { hip: 18 }],
    ['kamar hai 34', { waist: 34 }],
    ['length comes to 29', { length: 29 }],
    ['kamar rahega 34', { waist: 34 }],
  ];
  for (const [text, expected] of cases) {
    test(text, () => {
      const r = run(text);
      assert.deepEqual(r.card.measurements, expected);
      assert.deepEqual(r.leftover, []);
    });
  }
});

describe('later statements win', () => {
  test('inseam 16, then hip 18, then length 16 and inseam 8', () => {
    const r = run('inseam is 16\nhip is 18\nand the length is 16 and inseam is 8');
    assert.deepEqual(r.card.measurements, { inseam: 8, hip: 18, length: 16 });
    assert.deepEqual(words(r), {
      'measurements.inseam': ['inseam is 8'], 'measurements.hip': ['hip is 18'], 'measurements.length': ['length is 16'],
    });
  });

  test('corrections across pauses', () => {
    assert.deepEqual(values('chest 40\nnahi chest 41'), { chest: 41 });
    assert.deepEqual(values('chest 40\nnahi\n41'), { chest: 41 });
    assert.deepEqual(values('chest 40 chest change 42'), { chest: 42 });
  });
});

describe('the recogniser revising earlier words', () => {
  test('the card follows the newest version of the text', () => {
    assert.deepEqual(values('chest forty waist 34'), { chest: 40, waist: 34 });
    assert.deepEqual(values('chest forty four waist 34'), { chest: 44, waist: 34 });
  });

  test('a tentative tail counts while shown and disappears when revised', () => {
    const committed = 'shirt chest 40';
    assert.deepEqual(values(`${committed}\nwaist 3`), { chest: 40, waist: 3 });
    assert.deepEqual(values(`${committed}\nwaist 34`), { chest: 40, waist: 34 });
    assert.deepEqual(values(`${committed}\nwas`), { chest: 40 });
  });

  test('a misheard word is repaired in place and its span covers what was heard', () => {
    const r = run('in seam 30 waste 34');
    assert.deepEqual(r.card.measurements, { inseam: 30, waist: 34 });
    assert.deepEqual(words(r)['measurements.inseam'], ['in seam 30']);
  });
});

describe('spans: which words set which value', () => {
  test('every value of the card points at its words', () => {
    const r = run('customer 98765 43210 Ramesh\nshirt chest 40 delivery Friday note double pocket');
    assert.deepEqual(words(r), {
      'customer.phone': ['customer 98765 43210 Ramesh'],
      'customer.name': ['customer 98765 43210 Ramesh'],
      garment: ['shirt'],
      'measurements.chest': ['chest 40'],
      deliveryDate: ['delivery Friday'],
      'notes.0': ['note double pocket'],
    });
  });

  test('a relative change keeps the words of the value it changed', () => {
    const r = run('same as last time, waist one inch loose', { previous: PANT_LAST });
    assert.equal(r.card.measurements.waist, 33);
    assert.deepEqual(words(r)['measurements.waist'], ['same as last time', 'waist one inch loose']);
    assert.deepEqual(words(r)['measurements.hip'], ['same as last time']);
  });

  test('values that are gone have no span; statements list everything understood', () => {
    const r = run('shirt chest 40 waist 34 clear neck 15');
    assert.deepEqual(r.card.measurements, { neck: 15 });
    assert.deepEqual(Object.keys(r.spans).sort(), ['garment', 'measurements.neck']);
    assert.deepEqual(r.statements.map((s) => r.text.slice(s.start, s.end)), ['shirt', 'chest 40', 'waist 34', 'clear', 'neck 15']);
  });
});

describe('commands in a replayed transcript', () => {
  test('each command has its place in the text', () => {
    const r = run('chest 40 save karo\nread back');
    assert.deepEqual(r.commands.map(({ name, start, end }) => ({ name, text: r.text.slice(start, end) })), [
      { name: 'save', text: 'save' }, { name: 'readback', text: 'read back' },
    ]);
    assert.ok(r.commands.every((c) => c.screen));
    assert.deepEqual(r.commands[0].card.measurements, { chest: 40 });
  });

  test('SCREEN_COMMANDS are the ones the screen acts on', () => {
    assert.deepEqual([...SCREEN_COMMANDS], ['save', 'send', 'readback', 'new', 'balance', 'done']);
    const r = run('same as last time undo clear', { previous: PANT_LAST });
    assert.deepEqual(r.commands.map((c) => [c.name, c.screen]), [['repeat', false], ['undo', false], ['clear', false]]);
  });

  test('dueCommands fires each command once, only when its words are committed', () => {
    let firedUpTo = 0;
    const fired = [];
    // Each step: [whole text including the tentative tail, committed length].
    const steps = [
      ['chest 40 sa', 8], ['chest 40 save', 8], ['chest 40 save', 13], ['chest 40 save\nwaist 34', 13],
      ['chest 40 save\nwaist 34', 22], ['chest 40 save\nwaist 34 read', 27], ['chest 40 save\nwaist 34 read back', 32],
      ['chest 40 save\nwaist 34 read back\nsave', 37],
    ];
    for (const [text, committed] of steps) {
      const r = run(text);
      const due = dueCommands(r.commands, { committed, firedUpTo });
      firedUpTo = due.firedUpTo;
      fired.push(...due.fire.map((c) => c.name));
    }
    // "read" fired, "read back" is the same command and is not fired again;
    // the second "save" came after other speech and is fired.
    assert.deepEqual(fired, ['save', 'readback', 'save']);
  });

  test('saying a command twice in a row is one command', () => {
    assert.deepEqual(run('save\nsave').commands.map((c) => c.name), ['save']);
  });
});

describe('undo and clear inside a transcript', () => {
  test('undo takes back the last statement that changed the card', () => {
    const r = run('shirt chest 40 waist 34 undo shoulder 17');
    assert.deepEqual(r.card.measurements, { chest: 40, shoulder: 17 });
    assert.ok(!('measurements.waist' in r.spans));
  });

  test('undo after a correction brings the earlier value back, with its words', () => {
    const r = run('chest 40 nahi chest 41 undo');
    assert.equal(r.card.measurements.chest, 40);
    assert.deepEqual(words(r)['measurements.chest'], ['chest 40']);
  });

  test('two undos with speech between take back two statements', () => {
    assert.deepEqual(values('chest 40 waist 34 undo neck 15 undo'), { chest: 40 });
  });

  test('undo skips statements that changed nothing and can take back a whole customer line', () => {
    assert.deepEqual(run('customer 98765 43210 Ramesh save undo').card.customer, { phone: '', name: '' });
  });

  test('clear empties the measurements, keeps the customer, and undo brings them back', () => {
    const cleared = run('customer 98765 43210 shirt chest 40 waist 34 clear');
    assert.deepEqual(cleared.card.measurements, {});
    assert.equal(cleared.card.customer.phone, '9876543210');
    assert.deepEqual(values('customer 98765 43210 shirt chest 40 waist 34 clear undo'), { chest: 40, waist: 34 });
  });

  test('after clear a bare number starts the card again from its first row', () => {
    assert.deepEqual(values('shirt chest 40 waist 34 clear 41'), { chest: 41 });
  });
});

describe('"new customer" ends one card and starts the next', () => {
  const text = 'customer 98765 43210 Ramesh shirt chest 40 save\nnew customer\ncustomer 91234 56789 pant waist 32';

  test('the card is the new one; the old one travels with the command', () => {
    const r = run(text);
    assert.deepEqual(r.card.customer, { phone: '9123456789', name: '' });
    assert.equal(r.card.garment, 'pant');
    assert.deepEqual(r.card.measurements, { waist: 32 });
    const [save, next] = r.commands;
    assert.equal(save.name, 'save');
    assert.equal(next.name, 'new');
    assert.deepEqual(next.card.measurements, { chest: 40 });
    assert.equal(next.card.customer.name, 'Ramesh');
    assert.equal(r.text.slice(next.start, next.end), 'new customer');
    assert.equal(r.cardStart, next.end);
  });

  test('spans after "new" cover only the new card', () => {
    assert.deepEqual(Object.keys(run(text).spans).sort(), ['customer.phone', 'garment', 'measurements.waist']);
  });

  test('replaying only the text after cardStart gives the same card', () => {
    const r = run(text);
    assert.deepEqual(strip(run(r.text.slice(r.cardStart)).card), strip(r.card));
  });
});

describe('same as last time', () => {
  test('loads the last order, then the change applies', () => {
    const r = run('customer 98765 43210\npant\nsame as last time, waist one inch loose', { previous: PANT_LAST });
    assert.deepEqual(r.card.measurements, { ...PANT_LAST.measurements, waist: 33 });
  });

  test('a bare number after it fills a row the last order did not have', () => {
    const previous = { garment: 'shirt', unit: 'in', measurements: { chest: 40, waist: 34 } };
    assert.deepEqual(values('same as last time 17', { previous }), { chest: 40, waist: 34, shoulder: 17 });
  });

  test('without a last order it changes nothing', () => {
    assert.deepEqual(values('same as last time'), {});
  });
});

describe('a base card and tap edits', () => {
  test('speech continues a base card; its fields count as filled for bare numbers', () => {
    const base = applyActions(emptyCard(), [{ type: 'garment', garment: 'shirt' }, { type: 'set', field: 'chest', value: 40 }]);
    const r = run('waist 34 17', { base });
    assert.deepEqual(r.card.measurements, { chest: 40, waist: 34, shoulder: 17 });
    assert.ok(!('measurements.chest' in r.spans), 'the base value did not come from these words');
  });

  test('a tap is applied at the point it happened, so older speech never overwrites it', () => {
    const spoken = 'shirt chest 40';
    const edits = [{ at: spoken.length, actions: [{ type: 'set', field: 'chest', value: 42 }] }];
    assert.equal(values(spoken, { edits }).chest, 42);
    // The recogniser later revises the older words: the tap still stands.
    assert.equal(values('shirt chest 41', { edits }).chest, 42);
    const r = run(`${spoken}\nwaist 34`, { edits });
    assert.deepEqual(r.card.measurements, { chest: 42, waist: 34 });
    assert.deepEqual(r.spans['measurements.chest'], [{ start: spoken.length, end: spoken.length, tap: true }]);
  });

  test('newer speech about the same field wins over the tap', () => {
    const edits = [{ at: 14, actions: [{ type: 'set', field: 'chest', value: 42 }] }];
    assert.equal(values('shirt chest 40\nnahi chest 43', { edits }).chest, 43);
  });

  test('a tapped field is skipped by bare numbers, and "undo" takes back a tap', () => {
    const edits = [{ at: 0, actions: [{ type: 'garment', garment: 'shirt' }, { type: 'set', field: 'chest', value: 40 }] }];
    assert.deepEqual(values('34', { edits }), { chest: 40, waist: 34 });
    assert.deepEqual(values('undo', { edits }), {});
  });

  test('bad edits are ignored', () => {
    assert.deepEqual(values('chest 40', { edits: [null, { at: 'x', actions: [] }, { at: 3 }] }), { chest: 40 });
  });
});

describe('the nine demo flows as one continuous transcript, with pauses anywhere', () => {
  // A small seeded generator so a failure can be reproduced.
  function rng(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 2 ** 32;
    };
  }

  /** The same words with a pause (line break) at each chosen word boundary. */
  function withPauses(text, breaks) {
    return text.split(' ').map((w, i) => (i && breaks.has(i) ? `\n${w}` : (i ? ` ${w}` : w))).join('');
  }

  const SESSIONS = [
    {
      name: 'English: flows 1, 2, 5, 6, 7, 8',
      text: 'customer 98765 43210 Ramesh shirt chest 40 waist 34 shoulder 17 and a half sleeve 24 length 29 neck 15 '
        + 'nahi chest 41 delivery Friday note double pocket save send',
      card: {
        customer: { phone: '9876543210', name: 'Ramesh' }, garment: 'shirt', unit: 'in',
        measurements: { chest: 41, waist: 34, shoulder: 17.5, sleeve: 24, length: 29, neck: 15 },
        deliveryDate: '2026-12-04', notes: ['double pocket'],
      },
      commands: ['save', 'send'],
    },
    {
      name: 'Devanagari: flows 1, 3, 5, 6, 8',
      text: 'customer 98765 43210 Ramesh shirt छाती 40 कमर 34 कंधा साढ़े 17 बाजू 24 लंबाई 29 गला 15 '
        + 'chest change 41 डिलीवरी शुक्रवार सेव करो व्हाट्सएप भेजो',
      card: {
        customer: { phone: '9876543210', name: 'Ramesh' }, garment: 'shirt', unit: 'in',
        measurements: { chest: 41, waist: 34, shoulder: 17.5, sleeve: 24, length: 29, neck: 15 },
        deliveryDate: '2026-12-04', notes: [],
      },
      commands: ['save', 'send'],
    },
    {
      name: 'Hindi in Latin letters: flows 1, 4, 6, 8',
      text: 'customer 98765 43210 Ramesh shirt chhati chaalis kamar chauntis kandha saadhe satrah baju chaubis '
        + 'lambai untees gala pandrah delivery paanch din baad save karo whatsapp bhejo',
      card: {
        customer: { phone: '9876543210', name: 'Ramesh' }, garment: 'shirt', unit: 'in',
        measurements: { chest: 40, waist: 34, shoulder: 17.5, sleeve: 24, length: 29, neck: 15 },
        deliveryDate: '2026-12-02', notes: [],
      },
      commands: ['save', 'send'],
    },
    {
      name: 'Returning customer: flow 9, then a second card after "new customer"',
      text: 'customer 98765 43210 Ramesh shirt chest 40 save new customer customer 98765 43210 pant '
        + 'pichhli baar jaisa, kamar ek inch dheela save',
      previous: PANT_LAST,
      card: {
        customer: { phone: '9876543210', name: '' }, garment: 'pant', unit: 'in',
        measurements: { ...PANT_LAST.measurements, waist: 33 },
        deliveryDate: null, notes: [],
      },
      commands: ['save', 'new', 'repeat', 'save'],
    },
    {
      name: 'Returning customer in Devanagari',
      text: 'customer 98765 43210 pant पिछली बार जैसा, कमर एक इंच ढीला',
      previous: PANT_LAST,
      card: {
        customer: { phone: '9876543210', name: '' }, garment: 'pant', unit: 'in',
        measurements: { ...PANT_LAST.measurements, waist: 33 },
        deliveryDate: null, notes: [],
      },
      commands: ['repeat'],
    },
  ];

  for (const s of SESSIONS) {
    const check = (text) => {
      const r = run(text, { previous: s.previous });
      assert.deepEqual(strip(r.card), s.card, JSON.stringify(text));
      assert.deepEqual(r.commands.map((c) => c.name), s.commands, JSON.stringify(text));
      assert.deepEqual(r.leftover, [], JSON.stringify(text));
    };

    test(`${s.name}: no pause, a pause at every single word boundary, and 60 random sets of pauses`, () => {
      const n = s.text.split(' ').length;
      check(s.text);
      for (let i = 1; i < n; i += 1) check(withPauses(s.text, new Set([i])));
      const rand = rng(n * 7919);
      for (let round = 0; round < 60; round += 1) {
        const breaks = new Set();
        for (let i = 1; i < n; i += 1) if (rand() < 0.3) breaks.add(i);
        check(withPauses(s.text, breaks));
      }
      // A pause after every word.
      check(s.text.split(' ').join('\n'));
    });
  }
});

describe('speed', () => {
  test('a 400-word transcript replays 200 times well under a second', () => {
    const chunk = 'customer 98765 43210 Ramesh shirt chest 40 waist 34 shoulder 17 and a half sleeve 24 length 29 '
      + 'neck 15 nahi chest 41 delivery Friday note double pocket inseam is 16 hip will be 18 save';
    const all = [];
    while (all.length < 400) all.push(...chunk.split(' '));
    const text = all.slice(0, 400).join(' ');
    assert.equal(text.split(' ').length, 400);
    run(text);
    const t0 = performance.now();
    for (let n = 0; n < 200; n += 1) run(text);
    const ms = performance.now() - t0;
    assert.ok(ms < 1000, `200 replays took ${ms.toFixed(0)} ms`);
  });
});

test('"done" and "ho gaya" are a screen command that leaves the card as it was', () => {
  for (const said of ['chest 40 done', 'chest 40 ho gaya', 'छाती 40 हो गया']) {
    const r = replay(said, { base: applyActions(emptyCard(), [{ type: 'garment', garment: 'shirt' }]) });
    assert.equal(r.card.measurements.chest, 40, said);
    assert.deepEqual(r.commands.map((c) => [c.name, c.screen]), [['done', true]], said);
    assert.deepEqual(r.leftover, [], said);
  }
});

test('a command said again after a pause acts again; said twice in one breath it acts once', () => {
  const twice = replay('chest 40\ndone\ndone');
  assert.deepEqual(twice.commands.map((c) => c.name), ['done', 'done']);
  const due = dueCommands(twice.commands, { committed: twice.text.length });
  assert.equal(due.fire.length, 2);
  assert.deepEqual(replay('chest 40 done done').commands.map((c) => c.name), ['done']);
  const undone = replay('chest 40\nwaist 32\nundo\nundo');
  assert.deepEqual(undone.card.measurements, {});
  assert.deepEqual(replay('chest 40 waist 32 undo undo').card.measurements, { chest: 40 });
});

test('a lone word "one" in talk is not a size; one after a field word or in a run of numbers is', () => {
  const shirt = { base: applyActions(emptyCard(), [{ type: 'garment', garment: 'shirt' }]) };
  assert.deepEqual(replay('chest 40 the blue one', shirt).card.measurements, { chest: 40 });
  assert.deepEqual(replay('chest 40\nthis one is fine', shirt).card.measurements, { chest: 40 });
  assert.deepEqual(replay('chest forty one', shirt).card.measurements, { chest: 41 });
  assert.deepEqual(replay('cuff nine and one half', shirt).card.measurements, { cuff: 9.5 });
  assert.equal(replay('chest 40 waist one', shirt).card.measurements.waist, 1);
  assert.deepEqual(Object.values(replay('chest 40 32 one', shirt).card.measurements), [40, 32, 1]);
});

describe('replay: a garment tab tapped mid-speech', () => {
  const base = applyActions(emptyCard(), [{ type: 'garment', garment: 'shirt' }]);
  const first = 'chest 40 waist 34';
  const tab = (garment) => [{ at: first.length, actions: [{ type: 'garment', garment, add: true }] }];

  test('speech after tapping Blouse fills the blouse ("chest" is its bust)', () => {
    const r = replay([first, 'chest 36'], { base, edits: tab('blouse') });
    assert.equal(r.card.garment, 'blouse');
    assert.deepEqual(r.card.measurements, { bust: 36 });
    const shirt = r.card.items.find((it) => it.garment === 'shirt');
    assert.deepEqual(shirt.measurements, { chest: 40, waist: 34 });
  });

  test('a bare number after tapping Pant fills the pant, not the shirt\'s next row', () => {
    const r = replay([first, '38'], { base, edits: tab('pant') });
    assert.equal(r.card.garment, 'pant');
    assert.deepEqual(r.card.measurements, { waist: 38 });
    assert.equal(r.card.items.find((it) => it.garment === 'shirt').measurements.shoulder, undefined);
  });

  test('a tab tapped before any speech: the words are for that garment', () => {
    const r = replay('chest 36 waist 30', { base, edits: [{ at: 0, actions: [{ type: 'garment', garment: 'blouse', add: true }] }] });
    assert.equal(r.card.garment, 'blouse');
    assert.equal(r.card.measurements.bust, 36);
  });

  test('without a garment tap, reading is unchanged', () => {
    const r = replay([first, '17'], { base, edits: [{ at: first.length, actions: [{ type: 'set', field: 'neck', value: 15 }] }] });
    assert.deepEqual(r.card.measurements, { chest: 40, waist: 34, neck: 15, shoulder: 17 });
  });
});
