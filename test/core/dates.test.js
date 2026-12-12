import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseDate, parseDateText, toISODate, fromISODate, dayOfMonth, formatDateWords,
} from '../../src/core/dates.js';
import { tokenize } from '../../src/core/numbers.js';
import { parseWrap } from '../../src/core/wrapvoice.js';
import { replay } from '../../src/core/session.js';

// Friday 27 November 2026, mid-afternoon local time.
const NOW = new Date(2026, 10, 27, 15, 30);
const d = (text, now = NOW) => parseDateText(text, now);

test('weekday means the next such day strictly after today', () => {
  assert.equal(d('Friday'), '2026-12-04');
  assert.equal(d('Saturday'), '2026-11-28');
  assert.equal(d('Thursday'), '2026-12-03');
  assert.equal(d('next Monday'), '2026-11-30');
});

test('weekday names in Hindi, both scripts', () => {
  const cases = {
    somvar: '2026-11-30', mangalvar: '2026-12-01', budhvar: '2026-12-02', budhwar: '2026-12-02',
    guruvar: '2026-12-03', brihaspativar: '2026-12-03', shukravar: '2026-12-04', shukrawar: '2026-12-04',
    shanivar: '2026-11-28', ravivar: '2026-11-29', itvar: '2026-11-29',
    'सोमवार': '2026-11-30', 'मंगलवार': '2026-12-01', 'बुधवार': '2026-12-02', 'गुरुवार': '2026-12-03',
    'बृहस्पतिवार': '2026-12-03', 'शुक्रवार': '2026-12-04', 'शनिवार': '2026-11-28', 'रविवार': '2026-11-29',
    'इतवार': '2026-11-29',
  };
  for (const [word, iso] of Object.entries(cases)) assert.equal(d(word), iso, word);
});

test('today, tomorrow, parson are relative to today', () => {
  assert.equal(d('today'), '2026-11-27');
  assert.equal(d('aaj'), '2026-11-27');
  assert.equal(d('tomorrow'), '2026-11-28');
  assert.equal(d('kal'), '2026-11-28');
  assert.equal(d('parson'), '2026-11-29');
  assert.equal(d('परसों'), '2026-11-29');
  assert.equal(d('day after tomorrow'), '2026-11-29');
});

test('N days later in English and Hindi', () => {
  assert.equal(d('paanch din baad'), '2026-12-02');
  assert.equal(d('5 din baad'), '2026-12-02');
  assert.equal(d('पांच दिन बाद'), '2026-12-02');
  assert.equal(d('in 5 days'), '2026-12-02');
  assert.equal(d('10 days later'), '2026-12-07');
  assert.equal(d('do hafte baad'), '2026-12-11');
});

test('next week / agle hafte', () => {
  assert.equal(d('next week'), '2026-12-04');
  assert.equal(d('agle hafte'), '2026-12-04');
  assert.equal(d('अगले हफ्ते'), '2026-12-04');
});

test('day of month: "12 tareekh" rolls to next month once passed', () => {
  assert.equal(d('12 tareekh'), '2026-12-12');
  assert.equal(d('30 tareekh'), '2026-11-30');
  assert.equal(d('27 tarikh'), '2026-11-27');
  assert.equal(d('12 तारीख'), '2026-12-12');
  assert.equal(dayOfMonth(31, NOW), '2026-12-31');
  assert.equal(dayOfMonth(31, new Date(2027, 0, 31, 12)), '2027-01-31');
  assert.equal(dayOfMonth(30, new Date(2027, 1, 1)), '2027-03-30');
  assert.equal(dayOfMonth(0, NOW), null);
});

test('day and month in either order, rolling to next year once passed', () => {
  assert.equal(d('12 December'), '2026-12-12');
  assert.equal(d('December 12'), '2026-12-12');
  assert.equal(d('12th of Dec'), '2026-12-12');
  assert.equal(d('12 दिसंबर'), '2026-12-12');
  assert.equal(d('5 January'), '2027-01-05');
  assert.equal(d('10 November'), '2027-11-10');
  assert.equal(d('31 November'), null);
});

test('weak dates are flagged', () => {
  assert.equal(parseDate(tokenize('kal'), 0, NOW).weak, true);
  assert.equal(parseDate(tokenize('Friday'), 0, NOW).weak, false);
  assert.equal(parseDate(tokenize('chest'), 0, NOW), null);
});

test('local date arithmetic survives month, year and late-night edges', () => {
  const lateNight = new Date(2026, 11, 31, 23, 59, 59);
  assert.equal(d('kal', lateNight), '2027-01-01');
  assert.equal(d('Friday', lateNight), '2027-01-01');
  const justAfterMidnight = new Date(2026, 10, 28, 0, 0, 1);
  assert.equal(d('aaj', justAfterMidnight), '2026-11-28');
  assert.equal(toISODate(new Date(2026, 2, 29, 23, 30)), '2026-03-29');
  assert.equal(toISODate(fromISODate('2026-12-04')), '2026-12-04');
  assert.equal(fromISODate('nope'), null);
});

test('formatDateWords writes the date out', () => {
  assert.equal(formatDateWords('2026-12-04', 'en'), 'Friday, 4 December 2026');
  assert.equal(formatDateWords('2026-12-04', 'hi'), 'शुक्रवार, 4 दिसंबर 2026');
  assert.equal(formatDateWords('2026-12-04', 'en', { year: false }), 'Friday, 4 December');
  assert.equal(formatDateWords('', 'en'), '');
});

test('December: a day already passed this month means that day in January next year', () => {
  const DEC12 = new Date(2026, 11, 12, 11, 0);
  assert.equal(dayOfMonth(5, DEC12), '2027-01-05');
  assert.equal(dayOfMonth(25, DEC12), '2026-12-25');
  assert.equal(dayOfMonth(12, DEC12), '2026-12-12');
  assert.equal(d('delivery 5 tareekh', DEC12), '2027-01-05');
  const wrapDate = (t) => parseWrap(t, { garments: ['shirt'], qty: [1], now: DEC12 }).find((a) => a.type === 'delivery')?.date;
  assert.equal(wrapDate('ready by the 5th'), '2027-01-05');
  assert.equal(wrapDate('shirt 600 delivery 5 tareekh'), '2027-01-05');
  assert.equal(wrapDate('delivery 25th'), '2026-12-25');
  assert.equal(replay('shirt chest 40 delivery 5 tareekh', { now: DEC12 }).card.deliveryDate, '2027-01-05');
  assert.equal(replay('shirt chest 40 ready by the 5th', { now: DEC12 }).card.deliveryDate, '2027-01-05');
  assert.equal(d('25 tareekh', DEC12), '2026-12-25');
});

test('year edges: 31 December and 1 January', () => {
  const DEC31 = new Date(2026, 11, 31, 20, 0);
  assert.equal(dayOfMonth(31, DEC31), '2026-12-31');
  assert.equal(dayOfMonth(1, DEC31), '2027-01-01');
  assert.equal(dayOfMonth(30, DEC31), '2027-01-30');
  assert.equal(dayOfMonth(29, DEC31), '2027-01-29');
  // 31 is skipped by February: the next 31st after 31 Jan is 31 March.
  const JAN1 = new Date(2027, 0, 1, 9, 0);
  assert.equal(dayOfMonth(1, JAN1), '2027-01-01');
  assert.equal(dayOfMonth(31, JAN1), '2027-01-31');
  assert.equal(dayOfMonth(30, new Date(2027, 0, 31)), '2027-03-30');
  assert.equal(dayOfMonth(31, new Date(2026, 10, 30)), '2026-12-31');
});
