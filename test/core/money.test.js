import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { parseUtterance } from '../../src/core/parse.js';
import { replay } from '../../src/core/session.js';
import { tokenize, parseAmount } from '../../src/core/numbers.js';
import { moneyOf, moneyWarnings, formatMoney, MONEY_MIN, MONEY_MAX } from '../../src/core/order.js';
import { speakValue } from '../../src/core/speakplan.js';

const NOW = new Date(2026, 11, 11, 11, 0);
const run = (text, opts = {}) => replay(text, { now: NOW, ...opts });
const money = (text) => parseUtterance(text, { now: NOW, garment: 'shirt' }).actions.filter((a) => a.type === 'price' || a.type === 'advance');

describe('amounts', () => {
  test('digits, grouping commas, and number words in English and Hindi, both scripts', () => {
    const cases = {
      700: 700, '1300': 1300, '1,300': 1300, '1,00,000': 100000, '12,500': 12500, 'saat sau': 700, 'सात सौ': 700,
      'ek hazaar teen sau': 1300, 'एक हज़ार तीन सौ': 1300, 'one thousand three hundred': 1300, 'dedh hazaar': 1500,
      'do hazaar paanch sau': 2500, 'barah sau': 1200, 'five hundred': 500, '1 lakh': 100000,
    };
    for (const [text, value] of Object.entries(cases)) {
      assert.equal(parseAmount(tokenize(String(text)), 0)?.value, value, text);
    }
  });

  test('an amount stops before a smaller plain number', () => {
    assert.deepEqual(parseAmount(tokenize('700 40'), 0), { value: 700, next: 1 });
  });

  test('a comma between measurements is not a grouping comma', () => {
    assert.deepEqual(tokenize('40,34').map((t) => t.norm), ['40', '34']);
  });
});

describe('price and advance in speech', () => {
  test('price in English and Hindi, both scripts', () => {
    for (const text of ['price 700', 'daam saat sau', 'दाम सात सौ', 'silai 700', 'सिलाई 700', 'rate 700 rupees', 'price ₹700', 'stitching charge 700']) {
      assert.deepEqual(money(text), [{ type: 'price', amount: 700 }], text);
    }
  });

  test('advance before or after the amount', () => {
    for (const text of ['advance 500', 'jama 500', 'जमा 500', '500 advance', 'paanch sau jama', '500 rupees advance', 'एडवांस पांच सौ']) {
      assert.deepEqual(money(text), [{ type: 'advance', amount: 500 }], text);
    }
  });

  test('a bare number is never money', () => {
    const r = run('shirt chest 40 700');
    assert.equal(moneyOf(r.card).total, null);
    assert.equal(r.card.advance, undefined);
    assert.equal(r.card.measurements.waist, 700);
  });

  test('"price 700" is never a measurement', () => {
    const r = run('shirt chest 40 price 700 34');
    assert.deepEqual(r.card.measurements, { chest: 40, waist: 34 });
    assert.equal(r.card.items[0].price, 700);
  });

  test('"balance 800" sets nothing: the balance is worked out', () => {
    const r = run('shirt price 1000 advance 200 balance 800');
    assert.equal(moneyOf(r.card).balance, 800);
    assert.deepEqual(r.leftover.map((l) => l.text), ['800']);
    assert.deepEqual(r.commands.map((c) => c.name), ['balance']);
  });

  test('"kitna baaki" asks for the balance in both scripts', () => {
    for (const text of ['kitna baaki', 'बाकी कितना', 'कितना बाकी', 'balance']) {
      assert.deepEqual(run(`shirt price 700 ${text}`).commands.map((c) => c.name), ['balance'], text);
    }
  });

  test('money without a garment changes nothing', () => {
    assert.equal(moneyOf(run('price 700').card).total, null);
  });
});

describe('total, advance, balance', () => {
  test('shirt and pant in one visit: 1,300 total, 500 paid, 800 balance', () => {
    const r = run('customer Ramesh\nshirt chest 41\npant waist 34 length 40, shirt price 700, pant price 600, advance 500, send');
    assert.deepEqual(moneyOf(r.card), {
      lines: [
        { index: 0, garment: 'shirt', qty: 1, price: 700, amount: 700 },
        { index: 1, garment: 'pant', qty: 1, price: 600, amount: 600 },
      ],
      total: 1300, advance: 500, balance: 800,
    });
    assert.deepEqual(r.commands.map((c) => c.name), ['send']);
    assert.deepEqual(r.leftover, []);
  });

  test('price is per piece', () => {
    const r = run('do shirt chest 40 price 700');
    assert.equal(moneyOf(r.card).total, 1400);
  });

  test('a later price wins and undo takes it back', () => {
    let r = run('shirt price 700\nprice 750');
    assert.equal(moneyOf(r.card).total, 750);
    r = run('shirt price 700\nprice 750\nundo');
    assert.equal(moneyOf(r.card).total, 700);
  });

  test('formatMoney uses Indian grouping', () => {
    assert.equal(formatMoney(1300), '₹1,300');
    assert.equal(formatMoney(100000), '₹1,00,000');
    assert.equal(formatMoney(12500.5), '₹12,500.50');
    assert.equal(formatMoney(-200), '-₹200');
  });
});

describe('money warnings: own range 10 to 1,00,000', () => {
  test('in range is quiet', () => {
    assert.deepEqual(moneyWarnings(run('shirt price 700 advance 500').card), []);
    assert.equal(MONEY_MIN, 10);
    assert.equal(MONEY_MAX, 100000);
  });

  test('too small, too big, and an advance above the total', () => {
    assert.deepEqual(moneyWarnings(run('shirt price 5').card).map((w) => [w.kind, w.value]), [['price', 5]]);
    assert.deepEqual(moneyWarnings(run('shirt price 2 lakh').card).map((w) => [w.kind, w.value]), [['price', 200000]]);
    const over = moneyWarnings(run('shirt price 700 advance 900').card);
    assert.deepEqual(over.map((w) => w.kind), ['advance']);
    assert.match(over[0].message, /more than the total/);
    assert.match(moneyWarnings(run('shirt price 5').card)[0].messageHi, /दाम/);
  });
});

describe('money read back from clips that exist', () => {
  test('amounts up to a lakh are made of number, hundred, thousand and lakh clips', () => {
    for (const v of [10, 450, 700, 1300, 12500, 99999, 100000]) {
      for (const lang of ['en', 'hi']) {
        for (const c of speakValue(v, { lang })) assert.match(c, /^(n\.\d+|w\.(hundred|thousand|lakh))$/, `${v} ${lang}: ${c}`);
      }
    }
  });
});
