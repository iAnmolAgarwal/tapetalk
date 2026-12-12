import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stars, sortScore, shownRating, onTime, priceBand, percentile, istDate, onTimeLabel, shopStats } from '../../src/server/rank.js';

test('stars weigh fit 40%, on time 40%, experience 20%', () => {
  assert.equal(stars({ fit: 5, onTime: true, experience: 5 }), 5);
  assert.equal(stars({ fit: 1, onTime: false, experience: 1 }), 1);
  assert.equal(stars({ fit: 5, onTime: false, experience: 5 }), 0.4 * 5 + 0.4 * 1 + 0.2 * 5);
  assert.equal(stars({ fit: 3, onTime: true, experience: 4 }), 4);
  assert.throws(() => stars({ fit: 0, onTime: true, experience: 3 }));
  assert.throws(() => stars({ fit: 3, onTime: 'yes', experience: 3 }));
});

test('4.0 from 5 ratings sorts above 3.0 from 10', () => {
  assert.ok(sortScore(4 * 5, 5) > sortScore(3 * 10, 10));
});

test('one 5-star rating cannot pass forty good ratings', () => {
  assert.ok(sortScore(4.6 * 40, 40) > sortScore(5, 1));
  assert.equal(sortScore(0, 0), 4, 'a new tailor starts at 4.0');
});

test('shown rating is the plain average', () => {
  assert.equal(shownRating(9.2, 2), 4.6);
  assert.equal(shownRating(0, 0), null);
});

test('on time: ready (India date) on or before the promised date, and the customer did not say no', () => {
  assert.equal(onTime({ promisedDate: '2026-12-18', readyAt: '2026-12-18T12:00:00Z' }), true);
  // 20:00 UTC on the 18th is already the 19th in India.
  assert.equal(onTime({ promisedDate: '2026-12-18', readyAt: '2026-12-18T20:00:00Z' }), false);
  assert.equal(onTime({ promisedDate: '2026-12-18', readyAt: '2026-12-17T10:00:00Z', customerSaid: false }), false);
  assert.equal(onTime({ promisedDate: '2026-12-18', readyAt: '2026-12-17T10:00:00Z', customerSaid: true }), true);
  assert.equal(onTime({ promisedDate: null, readyAt: '2026-12-17T10:00:00Z' }), null, 'no promised date: left out');
  assert.equal(istDate('2026-12-18T19:00:00Z'), '2026-12-19');
});

test('price band needs 5 priced orders and rounds to ₹10', () => {
  assert.deepEqual(priceBand([400, 500, 600, 700]), { p25: null, p75: null, count: 4 });
  assert.deepEqual(priceBand([400, 500, 600, 700, 800, null]), { p25: 500, p75: 700, count: 5 });
  assert.equal(percentile([1, 2, 3, 4], 0.5), 2.5);
  assert.equal(priceBand([455, 455, 455, 455, 455]).p25, 460);
});

test('on time label: "9 of 10" below 20 orders, a percentage from 20', () => {
  assert.equal(onTimeLabel(9, 10), '9 of 10');
  assert.equal(onTimeLabel(18, 20), '90%');
  assert.equal(onTimeLabel(0, 0), null);
});

test('shopStats makes one row per garment plus all garments, counting only counted ratings', () => {
  const rows = [
    { garment: 'shirt', price: 500, on_time: 1, counted: 1, stars: 5, fit: 5, experience: 5 },
    { garment: 'shirt', price: 600, on_time: 0, counted: 0, stars: 2, fit: 2, experience: 2 },
    { garment: 'pant', price: null, on_time: null, counted: 0, stars: null, fit: null, experience: null },
  ];
  const s = Object.fromEntries(shopStats(rows).map((r) => [r.garment, r]));
  assert.deepEqual(Object.keys(s).sort(), ['', 'pant', 'shirt']);
  assert.equal(s[''].delivered, 3);
  assert.equal(s[''].onTime, 1);
  assert.equal(s[''].late, 1);
  assert.equal(s[''].ratingCount, 1);
  assert.equal(s.shirt.starsSum, 5);
  assert.equal(s.shirt.pricedCount, 2);
  assert.equal(s.pant.ratingCount, 0);
});
