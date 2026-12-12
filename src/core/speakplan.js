/**
 * What the earphone says, as a list of pre-made clip names.
 *
 * Every read-back is put together from short recorded clips (one audio
 * sprite per language, made by tools/make-clips.mjs), never from the
 * browser's own voice. This file owns both halves of that contract:
 *  - clipCatalog(lang): every clip name and the words recorded for it;
 *  - speakValue / speakField / speakPhrase: a value or message as clip names.
 *
 * Clip names: n.<0..200> numbers, w.<word> (hundred, thousand, lakh, point),
 * fr.<fraction>, f.<field id>, g.<garment id>, p.<phrase>.
 * Pure: no I/O. The browser loads it too.
 */

import { FIELDS, GARMENTS } from './garments.js';
import { HINDI_WORDS } from './numbers.js';

/** Largest number recorded as one clip. Bigger ones are put together from parts. */
export const MAX_WHOLE_CLIP = 200;

const EN_ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten',
  'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const EN_TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

function englishUnder100(n) {
  if (n < 20) return EN_ONES[n];
  const t = EN_TENS[Math.floor(n / 10)];
  return n % 10 ? `${t} ${EN_ONES[n % 10]}` : t;
}

/** Words recorded for a whole number from 0 to 200 (Indian English: "one hundred and five"). */
function englishNumber(n) {
  if (n < 100) return englishUnder100(n);
  const h = Math.floor(n / 100);
  const rest = n % 100;
  return rest ? `${EN_ONES[h]} hundred and ${englishUnder100(rest)}` : `${EN_ONES[h]} hundred`;
}

function hindiNumber(n) {
  if (n < 100) return HINDI_WORDS[n];
  if (n === 100) return 'सौ';
  if (n === 200) return 'दो सौ';
  const h = Math.floor(n / 100);
  return `${h === 1 ? 'एक' : HINDI_WORDS[h]} सौ ${HINDI_WORDS[n % 100]}`;
}

/** Short phrases, by name. */
const PHRASES = {
  en: {
    saved: 'Saved.', sent: 'Sent.', check: 'check.', sayAgain: 'Say that again.',
    customerFound: 'Customer found.', newCustomer: 'New customer.', price: 'Price', advance: 'Advance',
    balance: 'Balance', dueToday: 'Due today.', dueTomorrow: 'Due tomorrow.', nothingDue: 'Nothing due.',
  },
  hi: {
    saved: 'सेव हो गया।', sent: 'भेज दिया।', check: 'देख लीजिए।', sayAgain: 'फिर से बोलिए।',
    customerFound: 'ग्राहक मिल गया।', newCustomer: 'नया ग्राहक।', price: 'दाम', advance: 'एडवांस',
    balance: 'बाकी', dueToday: 'आज देना है।', dueTomorrow: 'कल देना है।', nothingDue: 'कुछ देना बाकी नहीं।',
  },
};

/** Phrase names a caller may ask for. */
export const PHRASE_NAMES = Object.freeze(Object.keys(PHRASES.en));

const WORDS = {
  en: { hundred: 'hundred', thousand: 'thousand', lakh: 'lakh', point: 'point' },
  hi: { hundred: 'सौ', thousand: 'हज़ार', lakh: 'लाख', point: 'दशमलव' },
};

const FRACTIONS = {
  en: {
    half: 'and a half', quarter: 'and a quarter', threeQuarters: 'and three quarters',
    halfOnly: 'half', quarterOnly: 'a quarter', threeQuartersOnly: 'three quarters',
  },
  // saadhe 17 = 17.5, sava 17 = 17.25, paune 18 = 17.75; dedh 1.5, dhai 2.5; aadha, paav, paun alone.
  hi: { saadhe: 'साढ़े', sava: 'सवा', paune: 'पौने', dedh: 'डेढ़', dhai: 'ढाई', aadha: 'आधा', paav: 'पाव', paun: 'पौन' },
};

const langOf = (lang) => (String(lang ?? 'en').startsWith('hi') ? 'hi' : 'en');

/**
 * Every clip for a language: { name: words to record }.
 * @param {'en'|'hi'} lang
 * @returns {Object<string,string>}
 */
export function clipCatalog(lang) {
  const l = langOf(lang);
  const out = {};
  for (let n = 0; n <= MAX_WHOLE_CLIP; n++) out[`n.${n}`] = l === 'hi' ? hindiNumber(n) : englishNumber(n);
  for (const [k, v] of Object.entries(WORDS[l])) out[`w.${k}`] = v;
  for (const [k, v] of Object.entries(FRACTIONS[l])) out[`fr.${k}`] = v;
  for (const [id, f] of Object.entries(FIELDS)) out[`f.${id}`] = l === 'hi' ? f.label.hi : f.label.en.toLowerCase();
  for (const [id, g] of Object.entries(GARMENTS)) out[`g.${id}`] = l === 'hi' ? g.label.hi : g.label.en.toLowerCase();
  for (const [k, v] of Object.entries(PHRASES[l])) out[`p.${k}`] = v;
  return out;
}

/** A whole number of any size as clip names. */
function wholeClips(n, l) {
  if (n <= MAX_WHOLE_CLIP) return [`n.${n}`];
  if (l === 'hi' && n >= 100000) {
    const lakh = Math.floor(n / 100000);
    const rest = n % 100000;
    return [...wholeClips(lakh, l), 'w.lakh', ...(rest ? wholeClips(rest, l) : [])];
  }
  if (n >= 1000) {
    const th = Math.floor(n / 1000);
    const rest = n % 1000;
    return [...wholeClips(th, l), 'w.thousand', ...(rest ? wholeClips(rest, l) : [])];
  }
  const h = Math.floor(n / 100);
  const rest = n % 100;
  return [`n.${h}`, 'w.hundred', ...(rest ? [`n.${rest}`] : [])];
}

const round2 = (v) => Math.round(v * 100) / 100;

/** Digits after the point, each as its own number clip: 40.3 -> point three. */
function decimalClips(frac) {
  const digits = String(round2(frac)).replace(/^0\./, '').split('');
  return ['w.point', ...digits.map((d) => `n.${Number(d)}`)];
}

/**
 * A measurement or amount as clip names.
 * English: 17.5 -> seventeen, "and a half". Hindi: 17.5 -> saadhe, satrah;
 * 14.75 -> paune, pandrah; 1.5 -> dedh; 2.5 -> dhai.
 * Centimetres in English say "point five" rather than "and a half".
 * @param {number} value
 * @param {{ unit?: 'in'|'cm', lang?: string }} [opts]
 * @returns {string[]}
 */
export function speakValue(value, { unit = 'in', lang = 'en' } = {}) {
  if (!Number.isFinite(value)) return [];
  const l = langOf(lang);
  const v = round2(Math.abs(value));
  const whole = Math.floor(v + 1e-9);
  const frac = round2(v - whole);
  if (frac === 0) return wholeClips(whole, l);
  if (l === 'hi') {
    if (frac === 0.5) {
      if (whole === 0) return ['fr.aadha'];
      if (whole === 1) return ['fr.dedh'];
      if (whole === 2) return ['fr.dhai'];
      return ['fr.saadhe', ...wholeClips(whole, l)];
    }
    if (frac === 0.25) return whole === 0 ? ['fr.paav'] : ['fr.sava', ...wholeClips(whole, l)];
    if (frac === 0.75) return whole === 0 ? ['fr.paun'] : ['fr.paune', ...wholeClips(whole + 1, l)];
    return [...wholeClips(whole, l), ...decimalClips(frac)];
  }
  if (unit !== 'cm') {
    const named = { 0.5: 'half', 0.25: 'quarter', 0.75: 'threeQuarters' }[frac];
    if (named) return whole === 0 ? [`fr.${named}Only`] : [...wholeClips(whole, l), `fr.${named}`];
  }
  return [...wholeClips(whole, l), ...decimalClips(frac)];
}

/**
 * Field name then value: "chest", "forty one".
 * @param {string} field a FIELDS id
 * @param {number} value
 * @param {{ unit?: 'in'|'cm', lang?: string }} [opts]
 */
export function speakField(field, value, opts = {}) {
  return [...(FIELDS[field] ? [`f.${field}`] : []), ...speakValue(value, opts)];
}

/** A warning on save: "chest", "four hundred", "check". */
export function speakWarning(field, value, opts = {}) {
  return [...speakField(field, value, opts), 'p.check'];
}

/** A short phrase ('saved', 'sent', 'sayAgain', ...). */
export function speakPhrase(name) {
  return PHRASES.en[name] ? [`p.${name}`] : [];
}

/** A garment name. */
export function speakGarment(id) {
  return GARMENTS[id] ? [`g.${id}`] : [];
}

/** The words a list of clips says, for the "Heard back" caption. */
export function captionOf(names, lang = 'en') {
  const cat = clipCatalog(lang);
  return names.map((n) => cat[n] ?? '').filter(Boolean).join(' ')
    .replace(/[.।]\s+/g, ' ').replace(/\s+/g, ' ').trim();
}

/**
 * "Read sizes back" (My shop): stored on the phone as 'on' or 'off'; anything else, or nothing
 * yet, means on. When it is off nothing is queued for the earphone at all.
 */
export const readBackOn = (stored) => stored !== 'off';
/** The clips to queue for a read-back: all of them, or none while "Read sizes back" is off. */
export const clipsToSay = (names, on = true) => (on && Array.isArray(names) ? names : []);
