import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseNumber, parseAmount, tokenize, digitValue, numberToWords, formatValue, normalizeScript, phoneticKey,
} from '../../src/core/numbers.js';

const num = (s) => parseNumber(tokenize(s), 0)?.value ?? null;

test('digits, decimals, Devanagari digits and glued fractions', () => {
  assert.equal(num('40'), 40);
  assert.equal(num('40.5'), 40.5);
  assert.equal(num('३६'), 36);
  assert.equal(num('३६.५'), 36.5);
  assert.equal(num('17½'), 17.5);
  assert.equal(num('14¾'), 14.75);
  assert.equal(num('17 1/2'), 17.5);
  assert.equal(num('1/2'), 0.5);
});

test('English words, compounds and fractions', () => {
  assert.equal(num('forty'), 40);
  assert.equal(num('forty five'), 45);
  assert.equal(num('forty-five'), 45);
  assert.equal(num('fourty'), 40);
  assert.equal(num('nineteen'), 19);
  assert.equal(num('forty and a half'), 40.5);
  assert.equal(num('seventeen and half'), 17.5);
  assert.equal(num('thirty two and a quarter'), 32.25);
  assert.equal(num('fifteen and three quarters'), 15.75);
  assert.equal(num('15 three quarters'), 15.75);
  assert.equal(num('three quarters'), 0.75);
  assert.equal(num('a half'), 0.5);
  assert.equal(num('half'), 0.5);
  assert.equal(num('one hundred and two'), 102);
});

test('"point" decimals in words and digits', () => {
  assert.equal(num('36 point 5'), 36.5);
  assert.equal(num('forty point five'), 40.5);
  assert.equal(num('thirty point two five'), 30.25);
  assert.equal(num('36 दशमलव 5'), 36.5);
});

test('Hindi in Latin letters with spelling variants', () => {
  const cases = {
    ek: 1, do: 2, teen: 3, chaar: 4, paanch: 5, chhe: 6, saat: 7, aath: 8, nau: 9, das: 10,
    pandrah: 15, pandra: 15, satrah: 17, untees: 29, unatis: 29, untis: 29, tees: 30,
    chauntis: 34, chautis: 34, chhattis: 36, chattis: 36, chaalis: 40, chalis: 40, chalees: 40,
    chaubis: 24, chaubees: 24, ikkis: 21, bayalis: 42, pachas: 50, saath: 60, assi: 80,
    nabbe: 90, ninyanve: 99, unnis: 19, unees: 19, solah: 16, chaudah: 14, bees: 20,
  };
  for (const [word, value] of Object.entries(cases)) assert.equal(num(word), value, word);
});

test('every Hindi word 0-99 in Devanagari reads back to its value', async () => {
  const { HINDI_WORDS } = await import('../../src/core/numbers.js');
  HINDI_WORDS.forEach((word, value) => assert.equal(num(word), value, word));
});

test('Devanagari spelling variants', () => {
  assert.equal(num('पांच'), 5);
  assert.equal(num('पाँच'), 5);
  assert.equal(num('पन्द्रह'), 15);
  assert.equal(num('छः'), 6);
  assert.equal(num('अड़तीस'), 38);
  assert.equal(num('चवालीस'), 44);
});

test('saadhe, sava, paune, dedh, dhai, aadha', () => {
  assert.equal(num('saadhe chaalis'), 40.5);
  assert.equal(num('sadhe 17'), 17.5);
  assert.equal(num('साढ़े चालीस'), 40.5);
  assert.equal(num('साढ़े 17'), 17.5);
  assert.equal(num('sava ikkis'), 21.25);
  assert.equal(num('sawa 21'), 21.25);
  assert.equal(num('सवा इक्कीस'), 21.25);
  assert.equal(num('paune pandrah'), 14.75);
  assert.equal(num('pone 15'), 14.75);
  assert.equal(num('पौने पंद्रह'), 14.75);
  assert.equal(num('dedh'), 1.5);
  assert.equal(num('derh'), 1.5);
  assert.equal(num('डेढ़'), 1.5);
  assert.equal(num('dhai'), 2.5);
  assert.equal(num('adhai'), 2.5);
  assert.equal(num('ढाई'), 2.5);
  assert.equal(num('36 aadha'), 36.5);
  assert.equal(num('36 aur aadha'), 36.5);
  assert.equal(num('छत्तीस और आधा'), 36.5);
  assert.equal(num('aadha'), 0.5);
});

test('reports where the number ended', () => {
  assert.deepEqual(parseNumber(tokenize('forty and a half waist'), 0), { value: 40.5, next: 4 });
  assert.deepEqual(parseNumber(tokenize('chest 40 and waist 34'), 1), { value: 40, next: 2 });
  assert.deepEqual(parseNumber(['saadhe', 'satrah', 'inch'], 0), { value: 17.5, next: 2 });
});

test('returns null for non-numbers', () => {
  assert.equal(parseNumber(tokenize('chest'), 0), null);
  assert.equal(parseNumber(tokenize('saadhe'), 0), null);
  assert.equal(parseNumber([], 0), null);
  assert.equal(parseNumber(tokenize('40'), 5), null);
});

test('tokenize splits glued numbers and drops punctuation', () => {
  assert.deepEqual(tokenize('Chest40, waist-34!').map((t) => t.norm), ['chest', '40', 'waist', '34']);
  assert.deepEqual(tokenize('40inch').map((t) => t.norm), ['40', 'inch']);
  assert.deepEqual(tokenize('कमर३४।').map((t) => t.norm), ['कमर', '34']);
  assert.equal(tokenize('Ramesh')[0].raw, 'Ramesh');
});

test('normalisation folds nukta, chandrabindu and half nasals', () => {
  assert.equal(normalizeScript('साढ़े'), normalizeScript('साढे'));
  assert.equal(normalizeScript('पाँच'), 'पांच');
  assert.equal(normalizeScript('लम्बाई'), 'लंबाई');
  assert.equal(phoneticKey('chhati'), phoneticKey('chaati'));
  assert.equal(phoneticKey('untees'), phoneticKey('untis'));
  assert.equal(phoneticKey('sawa'), phoneticKey('sava'));
});

test('digitValue reads single spoken digits', () => {
  assert.equal(digitValue('7'), 7);
  assert.equal(digitValue('seven'), 7);
  assert.equal(digitValue('saat'), 7);
  assert.equal(digitValue('सात'), 7);
  assert.equal(digitValue('oh'), 0);
  assert.equal(digitValue('40'), null);
  assert.equal(digitValue('chalis'), null);
});

test('numberToWords speaks halves naturally', () => {
  assert.equal(numberToWords(17.5, 'en'), 'seventeen and a half');
  assert.equal(numberToWords(40, 'en'), 'forty');
  assert.equal(numberToWords(34, 'en'), 'thirty-four');
  assert.equal(numberToWords(21.25, 'en'), 'twenty-one and a quarter');
  assert.equal(numberToWords(14.75, 'en'), 'fourteen and three quarters');
  assert.equal(numberToWords(0.5, 'en'), 'half');
  assert.equal(numberToWords(36.2, 'en'), 'thirty-six point two');
  assert.equal(numberToWords(17.5, 'hi'), 'साढ़े सत्रह');
  assert.equal(numberToWords(1.5, 'hi'), 'डेढ़');
  assert.equal(numberToWords(2.5, 'hi'), 'ढाई');
  assert.equal(numberToWords(21.25, 'hi'), 'सवा इक्कीस');
  assert.equal(numberToWords(14.75, 'hi'), 'पौने पंद्रह');
  assert.equal(numberToWords(40, 'hi'), 'चालीस');
  assert.equal(numberToWords(102, 'hi'), '102');
});

test('formatValue writes fraction glyphs', () => {
  assert.equal(formatValue(17.5), '17½');
  assert.equal(formatValue(14.75), '14¾');
  assert.equal(formatValue(21.25), '21¼');
  assert.equal(formatValue(40), '40');
  assert.equal(formatValue(0.5), '½');
  assert.equal(formatValue(101.6), '101.6');
});

test('a fraction word before "N sau" is that many hundreds: saadhe teen sau = 350', () => {
  const amt = (s) => parseAmount(tokenize(s), 0)?.value;
  assert.equal(amt('saadhe teen sau'), 350);
  assert.equal(amt('साढ़े तीन सौ'), 350);
  assert.equal(amt('sava do sau'), 225);
  assert.equal(amt('paune do sau'), 175);
  assert.equal(amt('saadhe teen hazaar'), 3500);
  assert.equal(amt('teen sau'), 300);
  // Sizes keep their meaning.
  assert.equal(parseNumber(tokenize('saadhe satrah'), 0).value, 17.5);
  assert.equal(parseNumber(tokenize('साढ़े सत्रह'), 0).value, 17.5);
});
