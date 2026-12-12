/**
 * A spoken phone number to its digits.
 *
 * Used when a tailor says a phone number into the mic on a one-question screen
 * (Create my shop, Sign in, "Their phone number?"). Reads digit words in
 * English and Hindi (Devanagari or Latin letters), "oh" for zero, "double" and
 * "triple", tens words ("ninety eight"), and digit groups the recogniser has
 * already written as numerals ("98450 12345", "98 45 0 1 2 3 4 5"). Every other
 * word ("my number is", "mera number hai") is ignored. A leading +91, 91 or 0
 * is dropped when that leaves ten digits. Works on a part of a phrase too, so
 * the entry can fill while the tailor is still speaking. Pure.
 */

import { tokenize, makeToken, parseNumber, digitValue } from './numbers.js';

const keyOf = (w) => makeToken(w).key;

const REPEATS = new Map([
  ...['double', 'dubble', 'dabal', 'dabbal', 'डबल'].map((w) => [keyOf(w), 2]),
  ...['triple', 'tripple', 'tripal', 'tribal', 'ट्रिपल'].map((w) => [keyOf(w), 3]),
]);
const ZERO = new Set(['ज़ीरो', 'जीरो', 'ziro', 'jero', 'shoony', 'shunye'].map(keyOf));
const PLUS = new Set(['plus', 'प्लस'].map(keyOf));

/** One digit from a word, or null. "o"-words other than "o" and "oh" are not zero. */
function oneDigit(tok) {
  if (!tok) return null;
  if (ZERO.has(tok.key)) return 0;
  const d = digitValue(tok);
  if (d == null) return null;
  if (d === 0 && /^o/.test(tok.norm) && tok.norm !== 'o' && tok.norm !== 'oh') return null;
  return d;
}

/** The digits of the piece at i, and where the next piece starts; null for a word that is no digit. */
function piece(toks, i) {
  const tok = toks[i];
  if (/\d/.test(tok.norm)) return { digits: tok.norm.replace(/\D/g, ''), next: i + 1 };
  if (REPEATS.has(tok.key)) {
    const nx = toks[i + 1];
    const d = nx && (/^\d$/.test(nx.norm) ? Number(nx.norm) : oneDigit(nx));
    if (d != null) return { digits: String(d).repeat(REPEATS.get(tok.key)), next: i + 2 };
    return null;
  }
  const d = oneDigit(tok);
  if (d != null) return { digits: String(d), next: i + 1 };
  // "ninety eight", "athanve": a two-digit group said as one number
  const num = parseNumber(toks, i);
  if (num && Number.isInteger(num.value) && num.value >= 10 && num.value <= 99) {
    return { digits: String(num.value), next: num.next };
  }
  return null;
}

/**
 * Read a heard phrase as a phone number.
 * digits: up to ten digits found so far (a leading +91, 91 or 0 dropped when
 * that leaves ten; more than ten keeps the first ten).
 * done: ten digits are in and no more are expected. A run that starts with
 * 91 or 0 is not done until it is long enough to tell whether that was a
 * prefix, unless the prefix was said with "plus".
 * @param {string} text
 * @returns {{ digits: string, done: boolean }}
 */
export function readPhoneWords(text) {
  const toks = tokenize(String(text ?? '').replace(/\+/g, ' plus '));
  let raw = '';
  let plusAt = -1;
  for (let i = 0; i < toks.length;) {
    if (PLUS.has(toks[i].key)) { if (plusAt < 0) plusAt = raw.length; i += 1; continue; }
    const p = piece(toks, i);
    if (p) { raw += p.digits; i = p.next; } else i += 1;
  }
  let d = raw;
  let sure = true;
  if (plusAt >= 0 && raw.slice(plusAt, plusAt + 2) === '91') {
    d = raw.slice(0, plusAt) + raw.slice(plusAt + 2);
  } else if (raw.length === 12 && raw.startsWith('91')) d = raw.slice(2);
  else if (raw.length === 11 && raw.startsWith('0')) d = raw.slice(1);
  else if ((raw.startsWith('91') && raw.length < 12) || (raw.startsWith('0') && raw.length < 11)) sure = false;
  d = d.slice(0, 10);
  return { digits: d, done: d.length === 10 && sure };
}

/**
 * The digits of a spoken phone number: "nine eight four five zero one two
 * three four five", "mera number nau aath chaar paanch...", "+91 98450 12345".
 * @param {string} text
 * @returns {string} up to ten digits
 */
export function phoneDigits(text) {
  return readPhoneWords(text).digits;
}
