import { test } from 'node:test';
import assert from 'node:assert/strict';
import { phoneDigits, phoneShown } from '../../public/customer/phone.js';
import { readPhoneWords } from '../../src/core/phonewords.js';

test('customer sign-in phone: +91, 91 and 0 prefixes give the ten digits', () => {
  for (const raw of [
    '+91 55500 12345', '+9155500 12345', '+91-55500-12345', '+91 555-001-2345', ' + 91 5550012345',
    '9155500 12345', '91 55500 12345', '915550012345', '91-55500-12345',
    '055500 12345', '05550012345', '0091 55500 12345',
    '55500 12345', '5550012345', '55500-12345', '(555) 001 2345',
  ]) assert.equal(phoneDigits(raw), '5550012345', raw);
});

test('a number that itself starts with 91 or 9 is kept', () => {
  assert.equal(phoneDigits('91234 56789'), '9123456789');
  assert.equal(phoneDigits('9123456789'), '9123456789');
  assert.equal(phoneDigits('+91 91234 56789'), '9123456789');
  assert.equal(phoneDigits('919123456789'), '9123456789');
});

test('typing one digit at a time, with or without a prefix, ends on the ten digits', () => {
  for (const typed of ['+91 55500 12345', '9155500 12345', '05550012345', '5550012345']) {
    let field = '';
    for (const ch of typed) field = phoneShown(phoneDigits(field + ch));
    assert.equal(field, '55500 12345', typed);
  }
  // A full field ignores one more digit at the end.
  assert.equal(phoneShown(phoneDigits('55500 123456')), '55500 12345');
});

test('partial and empty input', () => {
  assert.equal(phoneDigits(''), '');
  assert.equal(phoneDigits(null), '');
  assert.equal(phoneDigits('+9'), '9');
  assert.equal(phoneDigits('+91'), '');
  assert.equal(phoneDigits('98450'), '98450');
  assert.equal(phoneShown('98450'), '98450');
  assert.equal(phoneShown('984501'), '98450 1');
});

test('the mic path: heard digits go through the same normaliser', () => {
  for (const said of ['plus nine one five five five zero zero one two three four five', '91 55500 12345', 'zero 55500 12345']) {
    assert.equal(phoneDigits(readPhoneWords(said).digits), '5550012345', said);
  }
});
