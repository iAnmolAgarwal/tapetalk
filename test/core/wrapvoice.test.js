import { describe, it, test } from 'node:test';
import assert from 'node:assert/strict';
import { parseWrap, shareTotal } from '../../src/core/wrapvoice.js';
import { applyActions, emptyCard } from '../../src/core/card.js';

const now = new Date(2026, 11, 11); // Friday 11 December 2026
const garments = ['shirt', 'pant'];
const p = (text, g = garments) => parseWrap(text, { garments: g, now });

describe('parseWrap: what the tailor says after measuring', () => {
  it('prices by garment, in words or digits, per piece', () => {
    assert.deepEqual(p('shirt six hundred'), [{ type: 'price', index: 0, amount: 600 }]);
    assert.deepEqual(p('trousers 700'), [{ type: 'price', index: 1, amount: 700 }]);
    assert.deepEqual(p('pant ka daam saat sau'), [{ type: 'price', index: 1, amount: 700 }]);
    assert.deepEqual(p('shirt one thousand two hundred'), [{ type: 'price', index: 0, amount: 1200 }]);
  });
  it('a garment that is not on the card is ignored', () => {
    assert.deepEqual(p('kurta 900'), []);
  });
  it('"price 600" fits the only garment', () => {
    assert.deepEqual(p('price 600', ['blouse']), [{ type: 'price', index: 0, amount: 600 }]);
  });
  it('advance, before or after the amount', () => {
    assert.deepEqual(p('advance five hundred'), [{ type: 'advance', amount: 500 }]);
    assert.deepEqual(p('500 advance'), [{ type: 'advance', amount: 500 }]);
  });
  it('ready-by dates', () => {
    assert.deepEqual(p('ready by next Friday'), [{ type: 'delivery', date: '2026-12-18' }]);
    assert.deepEqual(p('ready by Tuesday'), [{ type: 'delivery', date: '2026-12-15' }]);
    assert.deepEqual(p('ready by the 20th'), [{ type: 'delivery', date: '2026-12-20' }]);
    assert.deepEqual(p('ready tomorrow'), [{ type: 'delivery', date: '2026-12-12' }]);
    assert.deepEqual(p('24 December'), [{ type: 'delivery', date: '2026-12-24' }]);
  });
  it('several things in one breath', () => {
    assert.deepEqual(p('shirt 600, trousers 700, advance 500, ready by Friday'), [
      { type: 'price', index: 0, amount: 600 },
      { type: 'price', index: 1, amount: 700 },
      { type: 'advance', amount: 500 },
      { type: 'delivery', date: '2026-12-18' },
    ]);
  });
  it('a note takes everything after the word', () => {
    assert.deepEqual(p('note slim fit double cuff'), [{ type: 'note', text: 'Slim fit, double cuff' }]);
    assert.deepEqual(p('note double pocket on the left'), [{ type: 'note', text: 'Double pocket, on the left' }]);
    assert.deepEqual(p('Note: no pocket.'), [{ type: 'note', text: 'No pocket' }]);
    assert.deepEqual(p('note'), []);
  });
  it('Hindi', () => {
    assert.deepEqual(p('शर्ट छह सौ'), [{ type: 'price', index: 0, amount: 600 }]);
    assert.deepEqual(p('पैंट का दाम सात सौ'), [{ type: 'price', index: 1, amount: 700 }]);
    assert.deepEqual(p('एडवांस पाँच सौ'), [{ type: 'advance', amount: 500 }]);
    assert.deepEqual(p('अगले शुक्रवार तक'), [{ type: 'delivery', date: '2026-12-18' }]);
    assert.deepEqual(p('कल तक'), [{ type: 'delivery', date: '2026-12-12' }]);
    assert.deepEqual(p('नोट स्लिम फ़िट'), [{ type: 'note', text: 'स्लिम फ़िट' }]);
  });
  it('nothing understood', () => {
    assert.deepEqual(p('hello how are you'), []);
    assert.deepEqual(p(''), []);
  });
});

it('a spoken total is shared over the lines', () => {
  const one = parseWrap('Uh, total would be 2,000. Advance is 500.', { garments: ['shirt'] });
  assert.deepEqual(one, [{ type: 'price', index: 0, amount: 2000 }, { type: 'advance', amount: 500 }]);
  assert.deepEqual(parseWrap('Total, 2,000.', { garments: ['shirt'], qty: [2] }), [{ type: 'price', index: 0, amount: 1000 }]);
  const two = parseWrap('total 1900', { garments: ['shirt', 'pant'], qty: [1, 1] });
  assert.equal(two.reduce((s, a) => s + a.amount, 0), 1900);
  assert.deepEqual(parseWrap('total advance 500', { garments: ['shirt'] }), [{ type: 'advance', amount: 500 }]);
});

describe('"one" in talk is not a price', () => {
  const g = { garments: ['shirt', 'pant'], qty: [1, 1], now: new Date(2026, 11, 12) };
  test('chatter with "one" gives nothing', () => {
    for (const s of ['the blue one', 'this one is fine', 'shirt, the one with blue', 'advance is one', 'shirt ek']) {
      assert.deepEqual(parseWrap(s, g), [], s);
    }
  });
  test('real amounts with one still count', () => {
    assert.deepEqual(parseWrap('shirt one thousand', g), [{ type: 'price', index: 0, amount: 1000 }]);
    assert.deepEqual(parseWrap('trousers 700 the blue one', g), [{ type: 'price', index: 1, amount: 700 }]);
    assert.deepEqual(parseWrap('shirt ek hazaar', g), [{ type: 'price', index: 0, amount: 1000 }]);
  });
});

describe('a spoken total comes out exact', () => {
  const sum = (acts, qty) => acts.filter((a) => a.type === 'price').reduce((s, a) => s + a.amount * qty[a.index], 0);
  test('prices that add up exactly, the odd rupees on one line', () => {
    for (const [qty, total] of [[[1, 1], 2001], [[2, 3], 2001], [[1, 3], 2000], [[2, 1], 1999], [[1, 2, 2], 3001], [[4], 2000]]) {
      const acts = parseWrap(`total ${total}`, { garments: qty.map((_, k) => ['shirt', 'pant', 'kurta'][k]), qty });
      assert.equal(acts.filter((a) => a.type === 'price').length, qty.length, `${qty} ${total}`);
      assert.equal(sum(acts, qty), total, `${qty} ${total}`);
      assert.ok(acts.every((a) => Number.isInteger(a.amount) && a.amount > 0));
    }
  });
  test('3 shirts and "total two thousand": not applied, said instead (no ₹1,998)', () => {
    const acts = parseWrap('total two thousand, advance five hundred, delivery Friday', { garments: ['shirt'], qty: [3], now: new Date(2026, 11, 12) });
    assert.deepEqual(acts[0], { type: 'uneven', amount: 2000, pieces: 3 });
    assert.equal(acts.some((a) => a.type === 'price'), false);
    assert.deepEqual(acts[1], { type: 'advance', amount: 500 });
    assert.equal(acts[2].type, 'delivery');
  });
  test('2 shirts and 2 trousers, total 2001: not applied either', () => {
    assert.deepEqual(parseWrap('total 2001', { garments: ['shirt', 'pant'], qty: [2, 2] }), [{ type: 'uneven', amount: 2001, pieces: 4 }]);
    assert.equal(sum(parseWrap('total 2002', { garments: ['shirt', 'pant'], qty: [2, 2] }), [2, 2]), 2002);
  });
  test('the uneven marker changes nothing on the card', () => {
    let c = applyActions(emptyCard(), [{ type: 'garment', garment: 'shirt', qty: 3 }]);
    c = applyActions(c, [{ type: 'price', amount: 600 }]);
    const after = applyActions(c, parseWrap('total 2000', { garments: ['shirt'], qty: [3] }));
    assert.equal(after.items[0].price, 600);
    assert.equal(after.history.length, c.history.length);
  });
  test('shareTotal', () => {
    assert.deepEqual(shareTotal(2000, [1, 1]), [1000, 1000]);
    assert.equal(shareTotal(2000, [3]), null);
    assert.equal(shareTotal(2, [3]), null);
    assert.deepEqual(shareTotal(5, [2, 3]), [1, 1]);
  });
});

describe('wrap-up corrections and undo, as on the Measure screen', () => {
  const g = { garments: ['shirt'], qty: [1] };
  const two = { garments: ['shirt', 'pant'], qty: [1, 1] };
  test('"no" corrects the last amount', () => {
    assert.deepEqual(parseWrap('advance 500 no advance zero', g), [{ type: 'advance', amount: 0 }]);
    assert.deepEqual(parseWrap('advance 500 no 0', g), [{ type: 'advance', amount: 0 }]);
    assert.deepEqual(parseWrap('shirt 600 no 700 advance 200', g), [{ type: 'price', index: 0, amount: 700 }, { type: 'advance', amount: 200 }]);
    assert.deepEqual(parseWrap('shirt 600 trousers 800 sorry 900', two), [{ type: 'price', index: 0, amount: 600 }, { type: 'price', index: 1, amount: 900 }]);
    assert.deepEqual(parseWrap('total 2000 no 2100', { garments: ['shirt'], qty: [3] }), [{ type: 'price', index: 0, amount: 700 }]);
  });
  test('Hindi correction words', () => {
    assert.deepEqual(parseWrap('शर्ट छह सौ नहीं सात सौ', g), [{ type: 'price', index: 0, amount: 700 }]);
    assert.deepEqual(parseWrap('advance paanch sau nahi chaar sau', g), [{ type: 'advance', amount: 400 }]);
    assert.deepEqual(parseWrap('एडवांस पाँच सौ गलत चार सौ', g), [{ type: 'advance', amount: 400 }]);
  });
  test('a price is never corrected to zero, and "no" alone changes nothing', () => {
    assert.deepEqual(parseWrap('shirt 600 no 0', g), [{ type: 'price', index: 0, amount: 600 }]);
    assert.deepEqual(parseWrap('no pocket', g), []);
  });
  test('undo takes back what this breath set, or else the last change', () => {
    assert.deepEqual(parseWrap('shirt 600 undo', g), [{ type: 'price', index: 0, amount: 600 }, { type: 'command', name: 'undo' }]);
    assert.deepEqual(parseWrap('undo', g), [{ type: 'command', name: 'undo' }]);
    assert.deepEqual(parseWrap('shirt 600 wapas lo', g).at(-1), { type: 'command', name: 'undo' });
    assert.deepEqual(parseWrap('पिछला हटाओ', g), [{ type: 'command', name: 'undo' }]);
    let c = applyActions(emptyCard(), [{ type: 'garment', garment: 'shirt' }]);
    c = applyActions(c, [{ type: 'price', amount: 500 }]);
    const same = applyActions(c, parseWrap('shirt 600 undo advance 200', g));
    assert.equal(same.items[0].price, 500, 'the 600 said then undone never lands');
    assert.equal(same.advance, 200);
    const back = applyActions(c, parseWrap('undo', g));
    assert.equal(back.items?.[0]?.price ?? back.price ?? null, null, 'the earlier price is taken back');
  });
});

describe('parseWrap: more ways a tailor says it', () => {
  const NOW = new Date(2026, 11, 12, 11, 0); // Saturday 12 December 2026
  const W = (t, garments = ['shirt']) => parseWrap(t, { garments, qty: garments.map(() => 1), now: NOW });
  test('"1500 total 500 advance Friday": the number before its word', () => {
    assert.deepEqual(W('1500 total 500 advance Friday'), [
      { type: 'price', index: 0, amount: 1500 }, { type: 'advance', amount: 500 }, { type: 'delivery', date: '2026-12-18' },
    ]);
  });
  test('a lone "tomorrow" / "kal" at the end is the ready-by date', () => {
    assert.deepEqual(W('price 1200 advance 400 tomorrow'), [
      { type: 'price', index: 0, amount: 1200 }, { type: 'advance', amount: 400 }, { type: 'delivery', date: '2026-12-13' },
    ]);
    assert.deepEqual(W('kal'), [{ type: 'delivery', date: '2026-12-13' }]);
    assert.deepEqual(W('tomorrow'), [{ type: 'delivery', date: '2026-12-13' }]);
  });
  test('"jama" / "जमा" is the advance', () => {
    assert.deepEqual(W('कुर्ता बारह सौ जमा पाँच सौ परसों तक', ['kurta']), [
      { type: 'price', index: 0, amount: 1200 }, { type: 'advance', amount: 500 }, { type: 'delivery', date: '2026-12-14' },
    ]);
    assert.deepEqual(W('jama 500'), [{ type: 'advance', amount: 500 }]);
    assert.deepEqual(W('500 jama'), [{ type: 'advance', amount: 500 }]);
  });
  test('"शर्ट साढ़े तीन सौ" is 350', () => {
    assert.deepEqual(W('शर्ट साढ़े तीन सौ'), [{ type: 'price', index: 0, amount: 350 }]);
  });
});
