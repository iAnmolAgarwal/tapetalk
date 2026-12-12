/**
 * What the tailor says on the wrap-up screen, after measuring: prices, the advance, the
 * ready-by date and a note. English and Hindi (Devanagari or Latin letters).
 *
 *   "shirt six hundred"            -> price of the shirt line, 600 (per piece)
 *   "trousers 700, advance 500"    -> price of the trousers line, advance 500
 *   "500 advance"                  -> advance 500
 *   "ready by next Friday"         -> ready-by date
 *   "ready by the 18th"            -> the coming 18th
 *   "note slim fit double cuff"    -> a note, "Slim fit double cuff"
 *   "total 2000"                   -> the lines' prices, adding up to exactly 2000
 *   "advance 500 no 400"           -> advance 400 (a correction, as on the Measure screen)
 *   "shirt 600 undo"               -> nothing: undo takes back this breath, or else the last change
 *   "शर्ट छह सौ", "एडवांस पाँच सौ", "अगले शुक्रवार तक", "नोट स्लिम फ़िट"
 *
 * parseWrap() returns the card actions of card.js (price, advance, delivery, note, and the
 * undo command); the screen applies them like taps. A spoken total that no whole-rupee
 * prices can add up to (3 pieces, total 2000) comes back as { type: 'uneven', amount, pieces }
 * instead of prices, for the screen to say so; card.js ignores it. Numbers and dates come from numbers.js and dates.js, the
 * same readers the Measure screen uses. Pure: no I/O. The browser loads it too.
 */
import { tokenize, makeToken, parseAmount, parseNumber, isLoneOne } from './numbers.js';
import { parseDate, dayOfMonth } from './dates.js';
import { GARMENTS } from './garments.js';
import { COMMAND_WORDS, CORRECTION_WORDS } from './parse.js';

const keyOf = (w) => makeToken(w).key;
const keySet = (words) => new Set(words.map(keyOf));

const ADVANCE = keySet(['advance', 'advanced', 'advans', 'adwans', 'adwance', 'peshgi', 'jama', 'jamaa', 'एडवांस', 'एडवान्स', 'अग्रिम', 'पेशगी', 'ऐडवांस', 'जमा']);
const TOTAL = keySet(['total', 'totals', 'bill', 'kul', 'कुल', 'टोटल', 'बिल']);
const NOTE = keySet(['note', 'notes', 'नोट', 'likho', 'लिखो', 'लिखिए']);
const READY = keySet(['ready', 'delivery', 'deliver', 'due', 'tak', 'तक', 'taiyar', 'तैयार', 'डिलीवरी', 'dilivery']);
// Words that may sit between a garment (or "advance") and its amount.
const FILLER = keySet(['rupees', 'rupee', 'rs', 'is', 'of', 'at', 'for', 'the', 'price', 'rate', 'charge', 'stitching',
  'ka', 'ki', 'ke', 'ko', 'daam', 'dam', 'silai', 'rupaye', 'rupaiye', 'hai',
  'का', 'की', 'के', 'को', 'दाम', 'सिलाई', 'रुपये', 'रुपए', 'रूपये', 'है']);
const BY = keyOf('by');
const ORDINAL = keySet(['th', 'st', 'nd', 'rd']);
const PRICE = keySet(['price', 'rate', 'daam', 'दाम', 'charge']);

// One-word garment names, Latin and Devanagari, to the garment id.
const GARMENT_WORDS = new Map();
for (const [id, g] of Object.entries(GARMENTS)) {
  for (const s of [id, ...g.synonyms, g.label.en, g.label.hi]) {
    if (!/\s/.test(s)) GARMENT_WORDS.set(keyOf(s), id);
  }
}
GARMENT_WORDS.set(keyOf('trouser'), 'pant');

// The Measure screen's own words for "no, I mean" and "undo", as token-key phrases, longest first.
const phrases = (list) => list.map((p) => tokenize(p).map((t) => t.key)).filter((k) => k.length)
  .sort((a, b) => b.length - a.length);
const CORRECTION = phrases(CORRECTION_WORDS);
const UNDO = phrases(COMMAND_WORDS.undo);
function phraseAt(toks, i, list) {
  for (const p of list) if (p.every((k, n) => toks[i + n]?.key === k)) return p.length;
  return 0;
}

// zero: an amount of 0 counts ("advance zero"); a price of 0 does not.
function amountAt(toks, i, { zero = false } = {}) {
  let k = i;
  while (toks[k] && FILLER.has(toks[k].key)) k += 1;
  const a = parseAmount(toks, k);
  // "shirt, the one with blue": a lone "one" is talk, not a price of ₹1.
  if (a && isLoneOne(toks, k, a.next)) return null;
  return a && (a.value > 0 || (zero && a.value === 0)) ? a : null;
}

const gcd = (a, b) => (b ? gcd(b, a % b) : a);

/**
 * Whole-rupee prices per piece, one per line, so that Σ price × pieces is exactly `total`,
 * as even as can be (the odd rupees go to lines whose piece count takes them). Null when
 * no such prices exist: 3 pieces cannot make 2000, nor 2 + 2 pieces 2001.
 */
export function shareTotal(total, pieces) {
  const all = pieces.reduce((x, y) => x + y, 0);
  if (!Number.isInteger(total) || !all || total < all || total % pieces.reduce(gcd) !== 0) return null;
  for (let each = Math.floor(total / all); each >= 1 && each > Math.floor(total / all) - 50; each -= 1) {
    const left = total - each * all;
    // Make up `left` from piece counts: from[v] is the line that last added to reach v.
    const from = new Array(left + 1).fill(-1);
    from[0] = pieces.length;
    for (let v = 1; v <= left; v += 1) {
      for (let k = 0; k < pieces.length && from[v] < 0; k += 1) if (v >= pieces[k] && from[v - pieces[k]] >= 0) from[v] = k;
    }
    if (from[left] < 0) continue;
    const out = pieces.map(() => each);
    for (let v = left; v > 0; v -= pieces[from[v]]) out[from[v]] += 1;
    return out;
  }
  return null;
}

// Fitting words a tailor says as one piece: a note made of two of them reads "Slim fit, double cuff".
const PHRASES = ['slim fit', 'regular fit', 'loose fit', 'double cuff', 'single cuff', 'french cuff', 'half sleeve', 'full sleeve',
  'no pocket', 'two pockets', 'double pocket', 'button down', 'स्लिम फ़िट', 'स्लिम फिट', 'डबल कफ़', 'डबल कफ', 'हाफ़ बाजू', 'पूरी बाजू'];
function noteText(words) {
  const out = [];
  let buf = [];
  for (let i = 0; i < words.length; i += 1) {
    const two = `${words[i]} ${words[i + 1] ?? ''}`.toLowerCase();
    if (PHRASES.includes(two)) {
      if (buf.length) out.push(buf.join(' '));
      buf = [];
      out.push(`${words[i]} ${words[i + 1]}`);
      i += 1;
    } else buf.push(words[i]);
  }
  if (buf.length) out.push(buf.join(' '));
  return out.join(', ');
}

function capitalise(s) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

/**
 * @param {string} text one utterance (a final transcript)
 * @param {{ garments?: string[], qty?: number[], now?: Date }} [opts] garments: the card's lines in order;
 *   qty: pieces on each line, for sharing out a spoken total
 * @returns {{ type:string, [k:string]:unknown }[]} card actions; empty when nothing was understood
 */
export function parseWrap(text, { garments = [], qty = [], now = new Date() } = {}) {
  const raw = String(text ?? '').trim();
  if (!raw) return [];
  const words = raw.split(/\s+/);
  // "note ...": everything after the word is the note, as said.
  if (NOTE.has(keyOf(words[0].replace(/[.,:;।]+$/, '')))) {
    const rest = words.slice(1).join(' ').replace(/^[\s,:;.-]+|[\s.।]+$/g, '');
    return rest ? [{ type: 'note', text: capitalise(noteText(rest.split(/\s+/))) }] : [];
  }
  const toks = tokenize(raw);
  const done = []; // what came before an "undo" in this breath, then the undo itself
  let out = [];
  const readyWord = toks.some((t) => READY.has(t.key));
  let pendingAmount = null; // "500 advance": a number said before its word
  let lastMoney = null; // the last price, advance or total said, for "no, 700"
  // "total 2000": the whole bill as whole-rupee prices per piece that add up to it exactly.
  const total = (amount) => {
    const n = garments.map((_, k) => Math.max(1, Number(qty[k]) || 1));
    const each = shareTotal(amount, n);
    if (!each) { out.push({ type: 'uneven', amount, pieces: n.reduce((x, y) => x + y, 0) }); return; }
    each.forEach((p, k) => out.push({ type: 'price', index: k, amount: p }));
  };
  for (let i = 0; i < toks.length;) {
    const t = toks[i];
    // "undo": takes back what this breath already set; said first, the last change on the card.
    const u = phraseAt(toks, i, UNDO);
    if (u) {
      // card.js applyActions: an undo after this batch's own changes takes back just those.
      done.push(...lastOfEach(out), { type: 'command', name: 'undo' });
      out = [];
      lastMoney = null;
      pendingAmount = null;
      i += u;
      continue;
    }
    // "shirt 600 no 700", "advance 500 nahi 400": a bare amount after "no" corrects the last one.
    const c = phraseAt(toks, i, CORRECTION);
    if (c) {
      const a = lastMoney && amountAt(toks, i + c, { zero: lastMoney.type === 'advance' });
      if (a && !(lastMoney.type === 'total' && a.value < 10)) {
        if (lastMoney.type === 'total') total(a.value);
        else out.push({ ...lastMoney, amount: a.value });
        lastMoney = { ...lastMoney, amount: a.value };
        i = a.next;
        pendingAmount = null;
        continue;
      }
      i += c;
      continue;
    }
    if (ADVANCE.has(t.key)) {
      const a = amountAt(toks, i + 1, { zero: true });
      if (a) { lastMoney = { type: 'advance', amount: a.value }; out.push(lastMoney); i = a.next; pendingAmount = null; continue; }
      if (pendingAmount) { lastMoney = { type: 'advance', amount: pendingAmount.value }; out.push(lastMoney); pendingAmount = null; }
      i += 1;
      continue;
    }
    // "total 2000", "total would be 2,000": the whole bill, shared over the lines per piece.
    if (TOTAL.has(t.key) && garments.length) {
      // "1500 total": the amount was said first.
      let a = pendingAmount && { value: pendingAmount.value, next: i + 1 };
      for (let j = i + 1; j <= i + 4 && j < toks.length && !a; j += 1) {
        if (ADVANCE.has(toks[j].key) || GARMENT_WORDS.has(toks[j].key)) break;
        a = parseAmount(toks, j);
        if (a && a.value < 10) a = null;
      }
      if (a) {
        total(a.value);
        lastMoney = { type: 'total', amount: a.value };
        i = a.next;
        pendingAmount = null;
        continue;
      }
    }
    const g = GARMENT_WORDS.get(t.key);
    if (g) {
      const a = amountAt(toks, i + 1);
      const index = garments.indexOf(g);
      if (a) {
        if (index >= 0) { lastMoney = { type: 'price', index, amount: a.value }; out.push(lastMoney); }
        i = a.next;
        pendingAmount = null;
        continue;
      }
      i += 1;
      continue;
    }
    if (PRICE.has(t.key) && garments.length === 1) {
      const a = amountAt(toks, i + 1);
      if (a) { lastMoney = { type: 'price', index: 0, amount: a.value }; out.push(lastMoney); i = a.next; continue; }
    }
    const d = parseDate(toks, i, now);
    // A lone "kal" / "tomorrow" is the ready-by date when nothing follows it ("advance 400 tomorrow").
    if (d && (!d.weak || readyWord || d.next >= toks.length)) {
      out.push({ type: 'delivery', date: d.date });
      i = d.next;
      pendingAmount = null;
      continue;
    }
    // "ready by 18", "18 tak": a bare day of the month next to a ready word.
    if (readyWord) {
      const n = parseNumber(toks, i);
      const before = [toks[i - 1], toks[i - 2]].filter(Boolean).map((x) => x.key);
      const near = before.some((k) => READY.has(k) || k === BY) || READY.has(toks[n?.next ?? i]?.key)
        || (ORDINAL.has(toks[n?.next ?? i]?.key) && READY.has(toks[(n?.next ?? i) + 1]?.key));
      if (n && Number.isInteger(n.value) && n.value >= 1 && n.value <= 31 && near && !ADVANCE.has(toks[n.next]?.key)) {
        const date = dayOfMonth(n.value, now);
        if (date) { out.push({ type: 'delivery', date }); i = n.next; continue; }
      }
    }
    const a = parseAmount(toks, i);
    if (a && a.value >= 10) { pendingAmount = a; i = a.next; continue; }
    i += 1;
  }
  return [...done, ...lastOfEach(out)];
}

// The same thing said twice in one breath: the last one counts. Prices from a total that
// was then corrected to an uneven one are dropped with it.
function lastOfEach(acts) {
  const last = new Map();
  for (const act of acts) {
    if (act.type === 'uneven') for (const k of [...last.keys()]) if (k.startsWith('price:')) last.delete(k);
    if (act.type === 'price') last.delete('uneven');
    last.set(act.type === 'price' ? `price:${act.index}` : act.type, act);
  }
  return [...last.values()];
}
