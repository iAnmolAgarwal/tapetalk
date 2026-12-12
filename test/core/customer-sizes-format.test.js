import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inchText, toCm, toIn, showValue, dateText, copyText } from '../../src/core/sizefmt.js';

test('inches as the tailor writes them', () => {
  assert.equal(inchText(40), '40');
  assert.equal(inchText(24.5), '24½');
  assert.equal(inchText(15.25), '15¼');
  assert.equal(inchText(9.75), '9¾');
  assert.equal(inchText(0.5), '½');
  assert.equal(inchText(10.3), '10.3');
  assert.equal(inchText(undefined), '');
});

test('centimetres: x 2.54, nearest half', () => {
  assert.equal(toCm(40), 101.5);
  assert.equal(toCm(24.5), 62);
  assert.equal(toCm(15.5), 39.5);
  assert.equal(toIn(101.6), 40);
  assert.equal(showValue(40, 'in', 'cm'), '101.5');
  assert.equal(showValue(36, 'in', 'cm'), '91.5');
  assert.equal(showValue(18, 'in', 'cm'), '45.5');
  assert.equal(showValue(29, 'in', 'cm'), '73.5');
  assert.equal(showValue(9, 'in', 'cm'), '23');
  assert.equal(showValue(24.5, 'in', 'in'), '24½');
  assert.equal(showValue(62.2, 'cm', 'cm'), '62');
  assert.equal(showValue(62.3, 'cm', 'in'), '24½');
});

test('dates: day and month, year only when not this year', () => {
  const today = new Date(2026, 11, 12);
  assert.equal(dateText('2026-11-03', 'en', today), '3 Nov');
  assert.equal(dateText('2026-11-03', 'hi', today), '3 नवंबर');
  assert.equal(dateText('2025-12-14', 'en', today), '14 Dec 2025');
  assert.equal(dateText('2025-12-14', 'hi', today), '14 दिसंबर 2025');
  assert.equal(dateText(null, 'en', today), '');
  assert.equal(dateText('2026-13-01', 'en', today), '');
});

test('copy text', () => {
  assert.equal(copyText({ garment: 'Shirt', shop: 'Agarwal Tailors', date: '3 Nov', rows: [{ label: 'Chest', value: '40' }, { label: 'Sleeve', value: '24½' }] }),
    'Shirt (Agarwal Tailors, 3 Nov): Chest 40, Sleeve 24½ in inches');
  assert.equal(copyText({ garment: 'शर्ट', shop: 'Agarwal Tailors', date: '3 नवंबर', rows: [{ label: 'छाती', value: '101.5' }], unit: 'cm', unitWords: { in: 'इंच में', cm: 'सेमी में' } }),
    'शर्ट (Agarwal Tailors, 3 नवंबर): छाती 101.5 सेमी में');
});
