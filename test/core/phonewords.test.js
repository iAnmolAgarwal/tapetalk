import { test } from 'node:test';
import assert from 'node:assert/strict';
import { phoneDigits, readPhoneWords } from '../../src/core/phonewords.js';

test('English digit words, oh and zero', () => {
  assert.equal(phoneDigits('nine eight four five zero one two three four five'), '9845012345');
  assert.equal(phoneDigits('nine eight four five oh one two three four five'), '9845012345');
  assert.equal(phoneDigits('Nine, eight, four, five, zero. One two three four five.'), '9845012345');
});

test('double and triple, in English and Hindi', () => {
  assert.equal(phoneDigits('nine eight double five triple nine one two three'), '9855999123');
  assert.equal(phoneDigits('double 9 8 4 5 0 1 2 3 4'), '9984501234');
  assert.equal(phoneDigits('nau aath dabal paanch tripal nau ek do teen'), '9855999123');
  assert.equal(phoneDigits('नौ आठ डबल पांच ट्रिपल नौ एक दो तीन'), '9855999123');
});

test('numerals the recogniser already wrote, and mixed forms', () => {
  assert.equal(phoneDigits('98450 12345'), '9845012345');
  assert.equal(phoneDigits('98 45 0 1 2 3 4 5'), '9845012345');
  assert.equal(phoneDigits('9845012345'), '9845012345');
  assert.equal(phoneDigits('98450 one two three four five'), '9845012345');
  assert.equal(phoneDigits('ninety eight four five zero 12345'), '9845012345');
  assert.equal(phoneDigits('98450-12345'), '9845012345');
  assert.equal(phoneDigits('९८४५० १२३४५'), '9845012345');
});

test('Hindi digit words in Devanagari', () => {
  assert.equal(phoneDigits('नौ आठ चार पांच शून्य एक दो तीन चार पाँच'), '9845012345');
  assert.equal(phoneDigits('सात छह छः छह सात आठ नौ ज़ीरो एक दो'), '7666789012');
  assert.equal(phoneDigits('मेरा नंबर है नौ आठ चार पांच जीरो एक दो तीन चार पांच'), '9845012345');
});

test('Hindi digit words in Latin letters, with spelling variants', () => {
  assert.equal(phoneDigits('nau aath char paanch shunya ek do teen chaar panch'), '9845012345');
  assert.equal(phoneDigits('saat chhe chah che saat aath nau zero ek do'), '7666789012');
  assert.equal(phoneDigits('mera number nau aath chaar paanch zero ek do teen char panch hai'), '9845012345');
});

test('filler words are ignored', () => {
  assert.equal(phoneDigits('my number is 98450 12345'), '9845012345');
  assert.equal(phoneDigits('my phone number is nine eight four five zero one two three four five'), '9845012345');
  assert.equal(phoneDigits('mera number'), '');
  assert.equal(phoneDigits('hello'), '');
  assert.equal(phoneDigits(''), '');
  assert.equal(phoneDigits(null), '');
});

test('a leading +91, 91 or 0 is dropped when that leaves ten digits', () => {
  assert.equal(phoneDigits('+91 98450 12345'), '9845012345');
  assert.equal(phoneDigits('plus nine one nine eight four five zero one two three four five'), '9845012345');
  assert.equal(phoneDigits('91 98450 12345'), '9845012345');
  assert.equal(phoneDigits('0 98450 12345'), '9845012345');
  assert.equal(phoneDigits('zero nine eight four five zero one two three four five'), '9845012345');
  // A real number that starts with 91 keeps it.
  assert.equal(phoneDigits('91234 56789'), '9123456789');
});

test('more than ten digits keeps the first ten', () => {
  assert.equal(phoneDigits('98450 12345 678'), '9845012345');
  assert.equal(phoneDigits('nine eight four five zero one two three four five six'), '9845012345');
});

test('digits found so far, for filling while the tailor speaks', () => {
  assert.deepEqual(readPhoneWords('nine eight four'), { digits: '984', done: false });
  assert.deepEqual(readPhoneWords('mera number nau aath'), { digits: '98', done: false });
  assert.deepEqual(readPhoneWords('98450'), { digits: '98450', done: false });
  assert.deepEqual(readPhoneWords('98450 12345'), { digits: '9845012345', done: true });
  assert.deepEqual(readPhoneWords('+91 98450 12345'), { digits: '9845012345', done: true });
});

test('a run that may still be a prefix is not done until it can tell', () => {
  // "91 98450 1234…" could be +91 and a number still being said.
  assert.equal(readPhoneWords('91 98450 1234').done, false);
  assert.equal(readPhoneWords('91234 56789').done, false);
  assert.equal(readPhoneWords('0 98450 1234').done, false);
  assert.deepEqual(readPhoneWords('91 98450 12345'), { digits: '9845012345', done: true });
  assert.deepEqual(readPhoneWords('0 98450 12345'), { digits: '9845012345', done: true });
});
