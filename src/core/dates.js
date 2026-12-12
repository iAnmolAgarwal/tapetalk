/**
 * Spoken delivery dates to ISO dates.
 *
 * "Friday", "shukravar", "शुक्रवार", "kal", "parson", "paanch din baad",
 * "in 5 days", "agle hafte", "12 tareekh", "12 December".
 *
 * All arithmetic is done on local calendar fields (year, month, day) and
 * dates are written from those fields, never through UTC, so a date cannot
 * slip by a day in a time zone east or west of Greenwich.
 */

import { makeToken, parseNumber, tokenize } from './numbers.js';

const keyOf = (w) => makeToken(w).key;
const keySet = (words) => new Set(words.map(keyOf));

function indexTable(groups) {
  const map = new Map();
  groups.forEach((words, index) => words.forEach((w) => map.set(keyOf(w), index)));
  return map;
}

// Index is Date#getDay(): 0 = Sunday.
const WEEKDAYS = indexTable([
  ['sunday', 'ravivar', 'raviwar', 'itvar', 'itwar', 'etvar', 'aitvar', 'aitwar', 'रविवार', 'इतवार', 'संडे'],
  ['monday', 'somvar', 'somwar', 'सोमवार', 'मंडे'],
  ['tuesday', 'mangalvar', 'mangalwar', 'mangal', 'मंगलवार', 'मंगल', 'ट्यूसडे'],
  ['wednesday', 'budhvar', 'budhwar', 'buddhvar', 'budh', 'बुधवार', 'बुध', 'वेडनेसडे', 'वेंसडे'],
  ['thursday', 'guruvar', 'guruwar', 'brihaspativar', 'brihaspatvar', 'brahaspativar', 'veervar', 'virvar',
    'गुरुवार', 'बृहस्पतिवार', 'वीरवार', 'थर्सडे'],
  ['friday', 'shukravar', 'shukrawar', 'sukravar', 'shukarvar', 'shukra', 'jumma', 'jumme', 'शुक्रवार', 'शुक्र', 'फ्राइडे'],
  ['saturday', 'shanivar', 'shaniwar', 'sanivar', 'shanichar', 'shani', 'शनिवार', 'शनि', 'सैटरडे'],
]);

const MONTHS = indexTable([
  ['january', 'jan', 'janvari', 'janwari', 'जनवरी'],
  ['february', 'feb', 'febuary', 'farvari', 'farwari', 'फरवरी'],
  ['march', 'मार्च'],
  ['april', 'apr', 'aprail', 'अप्रैल'],
  ['may', 'मई'],
  ['june', 'jun', 'joon', 'जून'],
  ['july', 'jul', 'julai', 'जुलाई'],
  ['august', 'aug', 'agast', 'अगस्त'],
  ['september', 'sept', 'sep', 'sitambar', 'sitamber', 'सितंबर'],
  ['october', 'oct', 'aktubar', 'aktoobar', 'अक्टूबर', 'अक्तूबर'],
  ['november', 'nov', 'navambar', 'navamber', 'नवंबर'],
  ['december', 'dec', 'disambar', 'disember', 'दिसंबर'],
]);

const TODAY = keySet(['today', 'aaj', 'आज']);
const TOMORROW = keySet(['tomorrow', 'tmrw', 'kal', 'कल']);
const DAY_AFTER = keySet(['parson', 'parso', 'parsoon', 'parsun', 'परसों', 'परसो']);
const WEEKDAY_LEAD = keySet(['next', 'this', 'is', 'coming', 'agle', 'agla', 'aane', 'अगले', 'अगला', 'इस']);
const NEXT = keySet(['next', 'agle', 'agla', 'अगले', 'अगला']);
const WEEK = keySet(['week', 'weeks', 'hafte', 'hafta', 'hafton', 'saptah', 'हफ्ते', 'हफ्ता', 'हफ़्ते', 'सप्ताह']);
const DAYS = keySet(['day', 'days', 'din', 'दिन']);
const AFTER_WORDS = keySet(['baad', 'bad', 'later', 'mein', 'me', 'main', 'mai', 'में', 'बाद', 'after']);
const BEFORE_WORDS = keySet(['in', 'after', 'within']);
const DAY_OF_MONTH = keySet(['tareekh', 'tarikh', 'tareek', 'tarik', 'तारीख', 'तारीख़', 'तारिख']);
const ORDINAL = keySet(['th', 'st', 'nd', 'rd', 'of']);
const DAY_AFTER_TOMORROW = ['day', 'after', 'tomorrow'].map(keyOf);

/** Midnight of the local calendar day of `d`. */
function startOfDay(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** Local calendar day `n` days after `d`. */
function addDays(d, n) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
}

/**
 * Write a Date as YYYY-MM-DD from its local calendar fields.
 * @param {Date} d
 * @returns {string}
 */
export function toISODate(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

/**
 * Read YYYY-MM-DD as a local Date at midnight.
 * @param {string} iso
 * @returns {Date|null}
 */
export function fromISODate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ''));
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
}

/** The next given weekday strictly after `now`. */
function nextWeekday(now, weekday) {
  const ahead = (weekday - now.getDay() + 7) % 7 || 7;
  return addDays(now, ahead);
}

/** A real calendar date or null (rejects 31 November). */
function makeDate(year, month, day) {
  const d = new Date(year, month, day);
  return d.getMonth() === month && d.getDate() === day ? d : null;
}

/**
 * The coming date that falls on day `day` of a month: this month when that
 * day has not passed yet, else the next month that has such a day.
 * @param {number} day 1-31
 * @param {Date} [now]
 * @returns {string|null} ISO date
 */
export function dayOfMonth(day, now = new Date()) {
  if (!Number.isInteger(day) || day < 1 || day > 31) return null;
  const today = startOfDay(now);
  for (let i = 0; i < 13; i += 1) {
    // Month 12 is next January: carry the year, so December still finds next month's days.
    const m = today.getMonth() + i;
    const d = makeDate(today.getFullYear() + Math.floor(m / 12), m % 12, day);
    if (d && d >= today) return toISODate(d);
  }
  return null;
}

function dayAndMonth(day, month, now) {
  if (!Number.isInteger(day)) return null;
  const today = startOfDay(now);
  for (let i = 0; i < 2; i += 1) {
    const d = makeDate(today.getFullYear() + i, month, day);
    if (d && d >= today) return toISODate(d);
  }
  return null;
}

const keyAt = (toks, i) => toks[i]?.key;

function wholeNumber(toks, i) {
  const n = parseNumber(toks, i);
  return n && Number.isInteger(n.value) ? n : null;
}

/** "5 din baad", "2 weeks", "in 5 days". */
function readSpan(toks, i, now, lead) {
  const n = wholeNumber(toks, i) ?? (WEEK.has(keyAt(toks, i)) ? { value: 1, next: i } : null);
  if (!n || n.value < 0 || n.value > 366) return null;
  let k = n.next;
  let days;
  if (DAYS.has(keyAt(toks, k))) days = n.value;
  else if (WEEK.has(keyAt(toks, k))) days = n.value * 7;
  else return null;
  k += 1;
  let marked = lead;
  if (keyAt(toks, k) === keyOf('ke') && AFTER_WORDS.has(keyAt(toks, k + 1))) k += 1;
  if (AFTER_WORDS.has(keyAt(toks, k))) {
    marked = true;
    k += 1;
  }
  return { date: toISODate(addDays(now, days)), next: k, weak: !marked };
}

/** "12 December", "12th of Dec", "12 tareekh". */
function readDayFirst(toks, i, now) {
  const n = wholeNumber(toks, i);
  if (!n || n.value < 1 || n.value > 31) return null;
  let k = n.next;
  while (ORDINAL.has(keyAt(toks, k))) k += 1;
  if (MONTHS.has(keyAt(toks, k))) {
    const date = dayAndMonth(n.value, MONTHS.get(keyAt(toks, k)), now);
    return date ? { date, next: k + 1, weak: false } : null;
  }
  if (DAY_OF_MONTH.has(keyAt(toks, k))) {
    const date = dayOfMonth(n.value, now);
    return date ? { date, next: k + 1, weak: false } : null;
  }
  return null;
}

/** "December 12". */
function readMonthFirst(toks, i, now) {
  if (!MONTHS.has(keyAt(toks, i))) return null;
  const n = wholeNumber(toks, i + 1);
  if (!n) return null;
  let k = n.next;
  while (ORDINAL.has(keyAt(toks, k)) && keyAt(toks, k) !== keyOf('of')) k += 1;
  const date = dayAndMonth(n.value, MONTHS.get(keyAt(toks, i)), now);
  return date ? { date, next: k, weak: false } : null;
}

function readWords(toks, i, now) {
  const key = keyAt(toks, i);
  if (DAY_AFTER_TOMORROW.every((k, n) => keyAt(toks, i + n) === k)) {
    return { date: toISODate(addDays(now, 2)), next: i + 3, weak: false };
  }
  if (TODAY.has(key)) return { date: toISODate(now), next: i + 1, weak: true };
  if (TOMORROW.has(key)) return { date: toISODate(addDays(now, 1)), next: i + 1, weak: true };
  if (DAY_AFTER.has(key)) return { date: toISODate(addDays(now, 2)), next: i + 1, weak: false };
  if (NEXT.has(key) && WEEK.has(keyAt(toks, i + 1))) {
    return { date: toISODate(addDays(now, 7)), next: i + 2, weak: false };
  }
  const lead = WEEKDAY_LEAD.has(key) && WEEKDAYS.has(keyAt(toks, i + 1)) ? 1 : 0;
  const day = WEEKDAYS.get(keyAt(toks, i + lead));
  if (day != null) return { date: toISODate(nextWeekday(now, day)), next: i + lead + 1, weak: false };
  return null;
}

/**
 * Read a date expression starting at tokens[start].
 * `weak` is true for words that are often not about delivery at all
 * ("aaj", "kal", a bare "5 din"); callers should only trust a weak date
 * after a word like "delivery" or before "tak".
 * @param {Array<import('./numbers.js').Token|string>} tokens
 * @param {number} [start=0]
 * @param {Date} [now=new Date()]
 * @returns {{ date: string, next: number, weak: boolean } | null}
 */
export function parseDate(tokens, start = 0, now = new Date()) {
  if (!tokens?.[start]) return null;
  // A date phrase is a handful of words: read only that window of a long text.
  const toks = tokens.slice(start, start + DATE_WINDOW).map((t) => (typeof t === 'string' ? makeToken(t) : t));
  const found = readDate(toks, now);
  return found && { ...found, next: found.next + start };
}

const DATE_WINDOW = 16;

function readDate(toks, now) {
  const start = 0;
  const today = startOfDay(now);
  const words = readWords(toks, start, today);
  if (words) return words;
  if (BEFORE_WORDS.has(keyAt(toks, start))) {
    const span = readSpan(toks, start + 1, today, true);
    if (span) return span;
  }
  return readDayFirst(toks, start, today) ?? readMonthFirst(toks, start, today) ?? readSpan(toks, start, today, false);
}

/**
 * Convenience: the first date found anywhere in a sentence.
 * @param {string} text
 * @param {Date} [now=new Date()]
 * @returns {string|null} ISO date
 */
export function parseDateText(text, now = new Date()) {
  const toks = tokenize(text);
  for (let i = 0; i < toks.length; i += 1) {
    const d = parseDate(toks, i, now);
    if (d) return d.date;
  }
  return null;
}

const DAY_NAMES = {
  en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  hi: ['रविवार', 'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार'],
};
const MONTH_NAMES = {
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  hi: ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'],
};

/**
 * Write an ISO date out in words: "Friday, 4 December 2026" or
 * "शुक्रवार, 4 दिसंबर 2026".
 * @param {string} iso
 * @param {'en'|'hi'} [lang='en']
 * @param {{ year?: boolean }} [opts]
 * @returns {string}
 */
export function formatDateWords(iso, lang = 'en', { year = true } = {}) {
  const d = fromISODate(iso);
  if (!d) return '';
  const l = lang === 'hi' ? 'hi' : 'en';
  const text = `${DAY_NAMES[l][d.getDay()]}, ${d.getDate()} ${MONTH_NAMES[l][d.getMonth()]}`;
  return year ? `${text} ${d.getFullYear()}` : text;
}
