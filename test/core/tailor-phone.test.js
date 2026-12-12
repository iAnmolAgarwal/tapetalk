// The tailor app's phone fields (shop phone at sign up and sign in, the customer's phone on a
// new order and on wrap-up) keep the right ten digits when a +91 number is pasted or typed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { phoneTen, prettyPhone } from '../../public/tailor/ui.js';

test('+91, 91, 0091 and 0 prefixes, spaces and dashes give the ten digits', () => {
  for (const raw of ['+91 55500 12345', '+9155500 12345', '+91-55500-12345', '91 55500 12345', '915550012345',
    '0091 55500 12345', '055500 12345', '55500 12345', '5550012345', '55500-12345', ' 555 001 2345 ']) {
    assert.equal(phoneTen(raw), '5550012345', raw);
  }
  assert.equal(prettyPhone(phoneTen('+91 55500 12345')), '55500 12345');
});

test('a number that starts with 91 is kept; a leading 91 goes only with more than ten digits', () => {
  assert.equal(phoneTen('91234 56789'), '9123456789');
  assert.equal(phoneTen('+91 91234 56789'), '9123456789');
  assert.equal(phoneTen('91234 567890'), '9123456789', 'eleven digits: one typed too many, not a prefix');
});

test('partial and empty input', () => {
  assert.equal(phoneTen(''), '');
  assert.equal(phoneTen(null), '');
  assert.equal(phoneTen('98450'), '98450');
  assert.equal(phoneTen('+91'), '91');
});
