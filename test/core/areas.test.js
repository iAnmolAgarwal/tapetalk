import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  AREAS, areaByKey, areaName, findArea, nearestArea, distanceM, formatDistance, DEFAULT_AREA_KEY, NEAR_M, CITY_M,
} from '../../src/core/areas.js';

test('about forty areas, A to Z, each with a key, a name and a position in Bengaluru', () => {
  assert.ok(AREAS.length >= 38 && AREAS.length <= 45, String(AREAS.length));
  const names = AREAS.map((a) => a.name);
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b, 'en')));
  assert.equal(new Set(AREAS.map((a) => a.key)).size, AREAS.length);
  for (const a of AREAS) {
    assert.match(a.key, /^[a-z0-9-]+$/);
    assert.ok(a.lat > 12.75 && a.lat < 13.2 && a.lng > 77.4 && a.lng < 77.85, a.name);
  }
  assert.ok(areaByKey(DEFAULT_AREA_KEY));
  assert.equal(NEAR_M, 10000);
  assert.equal(CITY_M, 25000);
});

test('Hindi names for the common areas; English when there is none', () => {
  assert.equal(areaName(areaByKey('indiranagar'), 'hi'), 'इंदिरानगर');
  assert.equal(areaName(areaByKey('koramangala'), 'en'), 'Koramangala');
  assert.equal(areaName({ key: 'x', name: 'Xtown', hi: null }, 'hi'), 'Xtown');
  assert.equal(areaName(null), '');
});

test('findArea forgives case, spaces, ordinals, the city and the pin code', () => {
  const cases = {
    'HAL 2nd Stage': 'hal-2nd-stage',
    'hal second stage': 'hal-2nd-stage',
    'HAL II Stage': 'hal-2nd-stage',
    'Indiranagar, Bengaluru': 'indiranagar',
    'indira nagar bangalore': 'indiranagar',
    '  KORAMANGALA  ': 'koramangala',
    'Koramangala 5th Block': 'koramangala',
    'JP Nagar 7th Phase': 'jp-nagar',
    'HSR Layout Sector 2, Bangalore 560102': 'hsr-layout',
    '100 Feet Road, Indiranagar': 'indiranagar',
    'Halasuru': 'ulsoor',
    'Yeshwantpur': 'yeshwanthpur',
    'इंदिरानगर': 'indiranagar',
    'इंदिरानगर, बेंगलुरु': 'indiranagar',
    'e city': 'electronic-city',
  };
  for (const [text, key] of Object.entries(cases)) assert.equal(findArea(text)?.key, key, text);
});

test('findArea gives null for text that names no table area', () => {
  for (const t of ['', '   ', null, undefined, 'Gandhi Bazaar', 'Mumbai', 'Hallimane', '12345']) assert.equal(findArea(t), null, String(t));
});

test('distanceM is the haversine distance in metres', () => {
  const a = { lat: 12.9719, lng: 77.6412 };
  assert.equal(distanceM(a, a), 0);
  // Indiranagar to Koramangala is about 4.3 km as the crow flies.
  const m = distanceM(a, areaByKey('koramangala'));
  assert.ok(m > 4000 && m < 4700, String(m));
  // One degree of latitude is about 111.2 km.
  const d = distanceM({ lat: 12, lng: 77 }, { lat: 13, lng: 77 });
  assert.ok(Math.abs(d - 111195) < 50, String(d));
  assert.equal(Math.round(distanceM(a, areaByKey('domlur'))), Math.round(distanceM(areaByKey('domlur'), a)));
});

test('nearestArea finds the closest area, and null outside Bengaluru', () => {
  assert.equal(nearestArea(12.9721, 77.6410).key, 'indiranagar');
  assert.equal(nearestArea(12.9352, 77.6245).key, 'koramangala');
  assert.equal(nearestArea(12.8452, 77.6602).key, 'electronic-city');
  assert.equal(nearestArea(19.0760, 72.8777), null, 'Mumbai');
  assert.equal(nearestArea(13.35, 77.6), null, 'about 28 km north of Yelahanka');
  assert.equal(nearestArea(NaN, 77.6), null);
  assert.equal(nearestArea('12.97', 77.6), null);
  assert.equal(nearestArea(null, null), null);
});

test('formatDistance: metres to the nearest 100 with a 200 m floor, then kilometres', () => {
  assert.equal(formatDistance(0), '200 m');
  assert.equal(formatDistance(120), '200 m');
  assert.equal(formatDistance(380), '400 m');
  assert.equal(formatDistance(449), '400 m');
  assert.equal(formatDistance(940), '900 m');
  assert.equal(formatDistance(960), '1.0 km');
  assert.equal(formatDistance(1234), '1.2 km');
  assert.equal(formatDistance(9940), '9.9 km');
  assert.equal(formatDistance(14600), '15 km');
  assert.equal(formatDistance(380, 'hi'), '400 मी');
  assert.equal(formatDistance(1234, 'hi'), '1.2 किमी');
  assert.equal(formatDistance(null), '');
  assert.equal(formatDistance(-5), '');
});
