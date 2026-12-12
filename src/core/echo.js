/**
 * The echo guard.
 *
 * On a loudspeaker (or a leaky earphone) the microphone can hear the app's own
 * read-back. If that came back as speech it could undo a correction: the
 * tailor says "no, 41" while "chest forty" is still playing, and the echo
 * "chest 40" arrives after the correction. So an utterance whose whole meaning
 * equals a clip sequence played in the last few seconds is dropped. Anything
 * more, or anything different, is kept.
 *
 * "Meaning" is the words reduced to a comparable form: numbers as values
 * ("forty one", "41", "इकतालीस" are all 41), field and garment words as their
 * ids (chest, छाती, chhati), other words by their phonetic key, punctuation
 * and case gone. Pure; shared by the page and the tests.
 */

import { tokenize, parseNumber } from './numbers.js';
import { FIELDS, GARMENTS } from './garments.js';

/** How long after a clip ends its echo is still expected. */
export const ECHO_WINDOW_MS = 4000;

const LONGEST = 4;
/** Words a recogniser writes either way for the same sound (the Hindi clips use English loanwords). */
const SAME = new Map([['सेव', 'save'], ['saved', 'save'], ['एडवांस', 'advance'], ['बैलेंस', 'balance'], ['चेक', 'check']]
  .map(([a, b]) => [tokenize(a)[0]?.key ?? a, tokenize(b)[0]?.key ?? b]));
let names = null;

/** Field and garment words, by their tokens' keys joined with a space. */
function nameTable() {
  if (names) return names;
  names = new Map();
  const add = (words, id) => {
    for (const w of words) {
      const key = tokenize(w).map((t) => t.key).join(' ');
      if (key && !names.has(key)) names.set(key, id);
    }
  };
  for (const [id, f] of Object.entries(FIELDS)) add([f.label.en, f.label.hi, ...f.synonyms], `@${id}`);
  for (const [id, g] of Object.entries(GARMENTS)) add([g.label.en, g.label.hi, ...g.synonyms], `#${id}`);
  return names;
}

/**
 * The comparable meaning of a sentence: a list of terms.
 * @param {string} text
 * @returns {string[]}
 */
export function meaningOf(text) {
  // A point between digits is a decimal point; every other mark is dropped.
  const clean = String(text ?? '').replace(/(?<!\d)\.|\.(?!\d)/g, ' ').replace(/[,;:!?।'"()-]/g, ' ');
  const toks = tokenize(clean);
  const table = nameTable();
  const out = [];
  for (let i = 0; i < toks.length;) {
    let hit = null;
    for (let n = Math.min(LONGEST, toks.length - i); n >= 1 && !hit; n--) {
      const id = table.get(toks.slice(i, i + n).map((t) => t.key).join(' '));
      if (id) hit = { id, next: i + n };
    }
    if (hit) { out.push(hit.id); i = hit.next; continue; }
    const num = parseNumber(toks, i);
    if (num && num.next > i) { out.push(String(num.value)); i = num.next; continue; }
    if (toks[i].key) out.push(SAME.get(toks[i].key) ?? toks[i].key);
    i += 1;
  }
  return out;
}

/**
 * Whether a heard utterance is only the echo of a recent clip.
 *
 * @param {string} text what the recogniser committed
 * @param {{ text:string, start:number, end:number }[]} played clip sequences
 *   played, with their start and end times in ms (any clock, same as `now`)
 * @param {number} now
 * @param {{ windowMs?: number }} [opts]
 * @returns {boolean}
 */
export function isEcho(text, played, now, { windowMs = ECHO_WINDOW_MS } = {}) {
  const heard = meaningOf(text);
  if (!heard.length) return false;
  const key = heard.join(' ');
  return (played ?? []).some((p) => p && now >= p.start && now - p.end <= windowMs
    && meaningOf(p.text).join(' ') === key);
}

/** Played sequences still inside the window; older ones can be forgotten. */
export function recentPlays(played, now, { windowMs = ECHO_WINDOW_MS } = {}) {
  return (played ?? []).filter((p) => now - p.end <= windowMs);
}
