/**
 * One spoken utterance -> a list of card actions.
 *
 * The vocabulary is closed (garment parts, numbers, a few commands), so a
 * word-by-word reader with a phrase lexicon is enough. Anything it does not
 * understand is returned in `leftover` instead of breaking the rest.
 */

import { FIELDS, GARMENTS, GARMENT_FAMILY, TRADE_NOTES, resolveField } from './garments.js';
import { tokenize, makeToken, parseNumber, parseAmount, digitValue, formatValue, isLoneOne } from './numbers.js';
import { MISHEARING_LOOKUP, NOT_AFTER_NUMBER, NUMBER_CONFUSIONS } from './mishear.js';
import { parseDate, dayOfMonth } from './dates.js';

// ---------------------------------------------------------------------------
// Lexicon
// ---------------------------------------------------------------------------

// Commands that act again when said again after a pause (see Reader.emit).
const REPEATABLE = new Set(['done', 'undo', 'readback', 'balance']);

const COMMANDS = {
  save: ['save', 'save it', 'save card', 'saved', 'सेव'],
  // This garment's sizes are all in (the Measure screen's Done button).
  done: ['done', "that's it", 'thats it', 'ho gaya', 'ho gya', 'hogaya', 'हो गया', 'होगया', 'हो गए', 'डन'],
  send: [
    'send', 'send it', 'bhejo', 'bhej do', 'bhejiye', 'whatsapp', 'whats app', 'whatsapp bhejo', 'whatsapp karo',
    'send on whatsapp', 'whatsapp par bhejo', 'whatsapp pe bhejo', 'भेजो', 'भेज दो', 'सेंड', 'व्हाट्सएप', 'व्हाट्सऐप',
    'वॉट्सऐप', 'वाट्सएप', 'व्हाट्सएप भेजो', 'व्हाट्सएप पर भेजो',
  ],
  new: [
    'new customer', 'naya customer', 'new card', 'naya card', 'next customer', 'agla customer', 'naya grahak',
    'agla grahak', 'new order', 'naya order', 'नया कस्टमर', 'नया ग्राहक', 'नया कार्ड', 'अगला ग्राहक', 'अगला कस्टमर',
  ],
  repeat: [
    'same as last time', 'same as last', 'same as before', 'same as previous', 'same as last order',
    'last time jaisa', 'last time wala', 'pichhli baar jaisa', 'pichhli baar jaise', 'pichhli baar wala',
    'pichhle baar jaisa', 'pichhli bar jaisa', 'pehle jaisa', 'pahle jaisa', 'pehle wala', 'purana naap',
    'same measurement', 'same measurements', 'repeat', 'repeat order', 'पिछली बार जैसा', 'पिछली बार जैसे',
    'पिछली बार वाला', 'पहले जैसा', 'पिछला वाला', 'रिपीट',
  ],
  undo: [
    'undo', 'go back', 'cancel that', 'cancel last', 'remove last', 'pichhla hatao', 'last wala hatao',
    'wapas lo', 'अनडू', 'पिछला हटाओ', 'वापस लो',
  ],
  readback: [
    'read back', 'readback', 'read it back', 'read out', 'read card', 'read', 'padh ke sunao', 'padhkar sunao',
    'padh kar sunao', 'sunao', 'suna do', 'पढ़ के सुनाओ', 'पढ़कर सुनाओ', 'पढ़ कर सुनाओ', 'सुनाओ', 'सुना दो', 'रीड बैक',
  ],
  clear: ['clear', 'clear all', 'saaf karo', 'mita do', 'sab hatao', 'reset', 'क्लियर', 'साफ करो', 'मिटा दो', 'सब हटाओ'],
  // The balance is never spoken in; it is worked out and read back on asking.
  balance: [
    'kitna baaki', 'kitna baki', 'kitne baaki', 'baaki kitna', 'baki kitna', 'kitna bacha', 'balance', 'balance kitna',
    'how much balance', 'what is the balance', 'कितना बाकी', 'कितने बाकी', 'बाकी कितना', 'कितना बचा', 'बैलेंस',
  ],
};

/** Spoken command phrases by command name, for biasing a recogniser towards them. */
export const COMMAND_WORDS = Object.freeze(COMMANDS);

const WORDS = {
  customer: [
    'customer', 'costumer', 'kustomer', 'grahak', 'graahak', 'client', 'phone', 'mobile', 'number',
    'phone number', 'mobile number', 'contact', 'ग्राहक', 'कस्टमर', 'फोन', 'मोबाइल', 'नंबर', 'फोन नंबर',
  ],
  name: ['naam', 'name', 'नाम', 'naam hai', 'name is'],
  delivery: [
    'delivery', 'deliver', 'dilivery', 'delivary', 'delivery date', 'ready by', 'ready on', 'due', 'due date',
    'date', 'डिलीवरी', 'डिलिवरी',
  ],
  note: ['note', 'notes', 'note karo', 'likho', 'likh lo', 'remark', 'नोट', 'लिखो'],
  // Money. A number is money only right after (or right before) one of these words.
  price: [
    'price', 'prise', 'rate', 'daam', 'silai', 'silaai', 'silayi', 'stitching', 'stitching charge', 'silai charge',
    'charge', 'charges', 'keemat', 'kimat', 'दाम', 'सिलाई', 'प्राइस', 'रेट', 'कीमत', 'चार्ज',
  ],
  advance: ['advance', 'advanced', 'adwance', 'advans', 'jama', 'jamaa', 'peshgi', 'जमा', 'एडवांस', 'एडवान्स', 'पेशगी'],
  rupee: ['rupees', 'rupee', 'rupaye', 'rupaiye', 'rupay', 'rupiya', 'rupiye', 'rs', 'inr', 'रुपये', 'रुपए', 'रुपया', 'रूपये'],
  // "Ravi ending 3210": the last four digits of the customer's phone.
  ending: ['ending', 'ending with', 'ends with', 'last digits', 'last four', 'last four digits', 'aakhri', 'akhri', 'आखिरी', 'एंडिंग'],
  correction: [
    'nahi', 'nahin', 'nai', 'no', 'not', 'galat', 'sorry', 'change', 'correction', 'actually', 'i mean',
    'matlab', 'नहीं', 'नही', 'गलत', 'सॉरी', 'मतलब', 'चेंज',
  ],
  filler: [
    'ka', 'ki', 'ke', 'ko', 'hai', 'he', 'hain', 'is', 'are', 'the', 'a', 'an', 'of', 'and', 'aur', 'ok', 'okay',
    'theek', 'thik', 'theek hai', 'thik hai', 'ji', 'haan', 'han', 'hmm', 'um', 'uh', 'please', 'plz', 'bhai',
    'bhaiya', 'ab', 'abhi', 'phir', 'fir', 'then', 'next', 'to', 'toh', 'so', 'se', 'mein', 'me', 'main', 'par',
    'pe', 'by', 'on', 'at', 'tak', 'wala', 'wali', 'wale', 'naap', 'nap', 'size', 'measurement', 'measure',
    'karo', 'kar', 'kar do', 'kar dijiye', 'kar lo', 'karna', 'kijiye', 'dijiye', 'rakho', 'hoga', 'chahiye',
    'it', 'its', 'this', 'that', 'ye', 'yeh', 'set', 'mera', 'meri', 'hamara', 'uska', 'unka', 'for', 'with',
    // Linking words between a field and its value: "hip will be 18", "length comes to 29", "kamar rahega 34".
    'will', 'will be', 'would be', 'should be', 'be', 'was', 'comes', 'comes to', 'equals', 'equal to',
    'rahega', 'rahegi', 'hogi', 'rakhna', 'rakh do', 'rakhiye', 'banega', 'aayega', 'hona',
    'का', 'की', 'के', 'को', 'है', 'हैं', 'और', 'ठीक', 'ठीक है', 'जी', 'हां', 'अब', 'फिर', 'तो', 'से', 'में', 'पे',
    'पर', 'तक', 'वाला', 'वाली', 'वाले', 'नाप', 'माप', 'साइज', 'करो', 'कर', 'कर दो', 'कर लो', 'कीजिए', 'दीजिए',
  ],
};

/** Words that take back what was just said ("chest 40 nahi 41"), for the wrap-up reader too. */
export const CORRECTION_WORDS = Object.freeze(WORDS.correction);

const UNITS = {
  in: ['inch', 'inches', 'inchi', 'ench', 'inchs', 'इंच'],
  cm: ['cm', 'cms', 'c m', 'centimeter', 'centimeters', 'centimetre', 'centimetres', 'sentimeter', 'सेंटीमीटर', 'सेमी'],
};

const ADJUST = {
  1: [
    'loose', 'looser', 'loosen', 'lose', 'loos', 'dheela', 'dhila', 'dheele', 'dheeli', 'dhilla', 'dhili',
    'more', 'zyada', 'jyada', 'jada', 'increase', 'badhao', 'badha', 'badha do', 'extra', 'plus', 'longer', 'lamba',
    'bigger', 'bada', 'ढीला', 'ढीली', 'ढीले', 'ज़्यादा', 'ज्यादा', 'बढ़ाओ', 'बढ़ा', 'बढ़ा दो', 'लंबा', 'बड़ा',
  ],
  [-1]: [
    'tight', 'tighter', 'tite', 'tait', 'kasa', 'kas', 'kam', 'less', 'lesser', 'decrease', 'ghatao', 'ghata',
    'ghata do', 'minus', 'shorter', 'short', 'chhota', 'smaller', 'टाइट', 'कसा', 'कम', 'घटाओ', 'घटा', 'घटा दो', 'छोटा',
  ],
};

function buildLexicon() {
  const byFirst = new Map();
  const add = (phrase, entry) => {
    const keys = tokenize(phrase).map((t) => t.key);
    if (!keys.length) return;
    const list = byFirst.get(keys[0]) ?? [];
    if (!list.some((e) => e.keys.join(' ') === keys.join(' '))) list.push({ keys, entry });
    byFirst.set(keys[0], list);
  };
  // Order matters only for identical phrases: the first one added wins.
  for (const f of Object.values(FIELDS)) f.synonyms.forEach((s) => add(s, { kind: 'field', id: f.id }));
  for (const g of Object.values(GARMENTS)) g.synonyms.forEach((s) => add(s, { kind: 'garment', id: g.id }));
  for (const [name, list] of Object.entries(COMMANDS)) list.forEach((s) => add(s, { kind: 'command', name }));
  for (const [unit, list] of Object.entries(UNITS)) list.forEach((s) => add(s, { kind: 'unit', unit }));
  for (const [sign, list] of Object.entries(ADJUST)) list.forEach((s) => add(s, { kind: 'adjust', sign: Number(sign) }));
  for (const [kind, list] of Object.entries(WORDS)) list.forEach((s) => add(s, { kind }));
  for (const [word, list] of Object.entries(TRADE_NOTES)) list.forEach((s) => add(s, { kind: 'trade', word }));
  for (const list of byFirst.values()) list.sort((a, b) => b.keys.length - a.keys.length);
  return byFirst;
}

const LEXICON = buildLexicon();

/** Longest lexicon phrase starting at i. */
function matchPhrase(toks, i) {
  const list = toks[i] && LEXICON.get(toks[i].key);
  if (!list) return null;
  for (const { keys, entry } of list) {
    if (keys.every((k, n) => toks[i + n]?.key === k)) return { entry, next: i + keys.length };
  }
  return null;
}

function kindAt(toks, i) {
  return matchPhrase(toks, i)?.entry.kind ?? null;
}

function skipKinds(toks, i, kinds) {
  let k = i;
  for (;;) {
    const m = matchPhrase(toks, k);
    if (!m || !kinds.includes(m.entry.kind)) return k;
    k = m.next;
  }
}

const skipFillers = (toks, i) => skipKinds(toks, i, ['filler']);

/**
 * Rewrite misheard field and number words, only where a field word is
 * expected: a misheard field word must be followed by a number, and a
 * misheard number word must follow a field word and end the value.
 */
function repairMishearings(toks) {
  const out = [];
  // A rewritten word keeps the place in the text of the word(s) it replaces.
  const respan = (tok, from, to) => (from.start === undefined ? tok : { ...tok, start: from.start, end: to.end, seg: from.seg });
  let afterField = false;
  // A misheard number word that closes the value: last word, or before a unit,
  // a field word or "and a half". Before a real number it is just a filler.
  const confusionEnds = (j) => {
    if (!NUMBER_CONFUSIONS[toks[j]?.norm]) return false;
    if (!toks[j + 1]) return true;
    const kind = kindAt(toks, j + 1);
    return kind === 'field' || kind === 'unit' || toks[j + 1].norm === 'and';
  };
  const numberAt = (j) => confusionEnds(j) || Boolean(parseNumber(toks, skipFillers(toks, j)));
  for (let i = 0; i < toks.length; i += 1) {
    const tok = toks[i];
    const lastIsNumber = out.length > 0 && Boolean(parseNumber(out, out.length - 1));
    const two = toks[i + 1] ? `${tok.norm} ${toks[i + 1].norm}` : null;
    const target = (two && MISHEARING_LOOKUP.get(two)) || MISHEARING_LOOKUP.get(tok.norm);
    const width = two && MISHEARING_LOOKUP.has(two) ? 2 : 1;
    if (target && !(lastIsNumber && NOT_AFTER_NUMBER.has(tok.norm)) && numberAt(i + width)) {
      out.push(respan(makeToken(target), tok, toks[i + width - 1]));
      i += width - 1;
      afterField = true;
      continue;
    }
    if (afterField && confusionEnds(i)) {
      out.push(respan(makeToken(NUMBER_CONFUSIONS[tok.norm]), tok, tok));
      afterField = false;
      continue;
    }
    const m = matchPhrase(toks, i);
    if (m?.entry.kind === 'field') {
      out.push(...toks.slice(i, m.next));
      i = m.next - 1;
      afterField = true;
      continue;
    }
    out.push(tok);
    afterField = false;
  }
  return out;
}

// ---------------------------------------------------------------------------
// Pieces of an utterance
// ---------------------------------------------------------------------------

/** Largest change in one go that reads as "loosen by", not as a new value. */
const MAX_DELTA = { in: 6, cm: 15 };

function unitAt(toks, i) {
  const m = matchPhrase(toks, i);
  if (m?.entry.kind === 'unit') return { unit: m.entry.unit, next: m.next };
  // A bare "in" only counts as inches right after a number: "40in".
  if (toks[i]?.norm === 'in' && !parseNumber(toks, i + 1)) return { unit: 'in', next: i + 1 };
  return null;
}

function adjustAt(toks, i) {
  const m = matchPhrase(toks, i);
  return m?.entry.kind === 'adjust' ? { sign: m.entry.sign, next: m.next } : null;
}

function isSmallDelta(value, unit) {
  return value > 0 && value <= MAX_DELTA[unit ?? 'in'];
}

/**
 * A value after a field name, or a relative change:
 * "40", "40 inch", "ek inch dheela", "loose by 1 inch", "plus 2".
 */
function readMeasurement(toks, i) {
  const j = skipKinds(toks, i, ['filler', 'correction']);
  const pre = adjustAt(toks, j);
  if (pre) {
    const num = parseNumber(toks, skipFillers(toks, pre.next));
    if (!num) return null;
    const unit = unitAt(toks, num.next);
    const end = unit ? unit.next : num.next;
    const sign = isSmallDelta(num.value, unit?.unit) ? pre.sign : 0;
    return { value: num.value, unit: unit?.unit ?? null, sign, next: end };
  }
  const num = parseNumber(toks, j);
  if (!num) return null;
  const unit = unitAt(toks, num.next);
  const end = unit ? unit.next : num.next;
  const post = adjustAt(toks, skipFillers(toks, end));
  // "waist 34 more" is a value plus a stray word; "waist 1 inch more" is a change.
  if (post && (unit || num.value <= 4) && isSmallDelta(num.value, unit?.unit)) {
    return { value: num.value, unit: unit?.unit ?? null, sign: post.sign, next: post.next };
  }
  return { value: num.value, unit: unit?.unit ?? null, sign: 0, next: end };
}

function normalisePhone(digits) {
  if (digits.length === 10) return digits;
  if (digits.length === 11 && digits[0] === '0') return digits.slice(1);
  if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
  return null;
}

const REPEATS = new Map([
  ...['double', 'dubble', 'dabal', 'डबल'].map((w) => [tokenize(w)[0].key, 2]),
  ...['triple', 'tripple', 'tribal', 'ट्रिपल'].map((w) => [tokenize(w)[0].key, 3]),
]);

/** One group of phone digits at i: "98765", "nine", "double nine", "ninety eight". */
function phonePiece(toks, i, allowTens) {
  const tok = toks[i];
  if (/^\d+$/.test(tok.norm)) return { digits: tok.norm, next: i + 1, long: tok.norm.length >= 3, word: false };
  if (REPEATS.has(tok.key)) {
    const d = toks[i + 1] && digitValue(toks[i + 1]);
    if (d != null) return { digits: String(d).repeat(REPEATS.get(tok.key)), next: i + 2, long: false, word: true };
  }
  const d = digitValue(tok);
  if (d != null && !(d === 0 && /^o/.test(tok.norm) && tok.norm !== 'o' && tok.norm !== 'oh')) {
    return { digits: String(d), next: i + 1, long: false, word: true };
  }
  if (allowTens) {
    const num = parseNumber(toks, i);
    if (num && Number.isInteger(num.value) && num.value >= 10 && num.value <= 99) {
      return { digits: String(num.value), next: num.next, long: false, word: true };
    }
  }
  return null;
}

/**
 * A ten-digit mobile number spoken in any grouping, with an optional +91 or 0.
 * Without a word like "customer" or "phone" before it, the run must look
 * like a phone number (a group of 3+ digits or 7+ spoken digits, starting
 * 6-9) so that a list of measurements is never mistaken for one.
 */
function readPhone(toks, i, inContext) {
  let digits = '';
  let k = i;
  let best = null;
  let long = false;
  let words = 0;
  while (k < toks.length) {
    const piece = phonePiece(toks, k, inContext);
    if (!piece || (digits + piece.digits).length > 12) break;
    digits += piece.digits;
    long ||= piece.long;
    if (piece.word) words += 1;
    k = piece.next;
    const phone = normalisePhone(digits);
    if (phone) best = { phone, next: k };
  }
  if (!best) return null;
  if (!inContext && !((long || words >= 7) && /^[6-9]/.test(best.phone))) return null;
  return best;
}

/** Four digits after "ending": "3210", "three two one zero", "32 10". */
function readEnding(toks, i) {
  let k = skipFillers(toks, i);
  let digits = '';
  while (k < toks.length && digits.length < 4) {
    const piece = phonePiece(toks, k, true);
    if (!piece || (digits + piece.digits).length > 4) break;
    digits += piece.digits;
    k = piece.next;
  }
  return digits.length === 4 ? { ending: digits, next: k } : null;
}

function isNameWord(toks, i) {
  const tok = toks[i];
  if (!tok || !/^([a-z]{2,}|[ऀ-ॿ]{2,})$/.test(tok.norm) || REPEATS.has(tok.key)) return false;
  if (matchPhrase(toks, i) || parseNumber(toks, i) || parseDate(toks, i)) return false;
  return true;
}

function nameCase(raw) {
  return raw === raw.toLowerCase() ? raw.charAt(0).toUpperCase() + raw.slice(1) : raw;
}

/** Up to four name words, skipping "naam", "is", "hai" before them. */
function readName(toks, i) {
  let k = skipKinds(toks, i, ['filler', 'name']);
  const words = [];
  while (words.length < 4 && isNameWord(toks, k)) {
    words.push(nameCase(toks[k].raw));
    k += 1;
  }
  return words.length ? { name: words.join(' '), next: k } : null;
}

function startsDigitRun(toks, i) {
  if (!toks[i]) return false;
  if (/^\d/.test(toks[i].norm) || digitValue(toks[i]) != null || REPEATS.has(toks[i].key)) return true;
  const num = parseNumber(toks, i);
  return Boolean(num && Number.isInteger(num.value));
}

// ---------------------------------------------------------------------------
// The reader
// ---------------------------------------------------------------------------

class Reader {
  constructor(input, { now, garment, filled, previous, filledBy }) {
    this.toks = repairMishearings(Array.isArray(input) ? input : tokenize(input));
    this.now = now;
    this.garment = GARMENTS[garment] ? garment : null;
    this.filled = new Set(filled ?? []);
    // Fields already filled on each garment of this visit, so a bare number after
    // "pant" goes to the pant's next empty row, not the shirt's.
    this.filledBy = new Map(Object.entries(filledBy ?? {}).map(([g, list]) => [g, new Set(list)]));
    this.previous = previous && typeof previous === 'object' ? previous : null;
    this.lastField = null;
    this.phoneContext = false;
    this.lastUnit = null;
    this.actions = [];
    this.leftover = [];
    // Where each action and each leftover word came from, as token indexes.
    this.ranges = [];
    this.leftoverAt = [];
    this.stepStart = 0;
  }

  emit(action) {
    const prev = this.actions[this.actions.length - 1];
    // "done done" in one breath is one command. Said again after a pause, a command
    // that is safe to repeat ("done", "undo", "read back") acts again; one-shot screen
    // moves (save, send, new) still count once.
    if (action.type === 'command' && prev?.type === 'command' && prev.name === action.name
      && (!REPEATABLE.has(action.name) || this.segAt(this.ranges[this.ranges.length - 1][0]) === this.segAt(this.stepStart))) return;
    this.actions.push(action);
    this.ranges.push([this.stepStart, this.stepStart + 1]);
  }

  segAt(k) {
    return this.toks[k]?.seg ?? 0;
  }

  left(k) {
    this.leftover.push(this.toks[k].raw);
    this.leftoverAt.push(k);
  }

  skip(from, to) {
    for (let k = from; k < to; k += 1) this.left(k);
  }

  emitUnit(unit) {
    if (!unit || unit === this.lastUnit) return;
    this.lastUnit = unit;
    this.emit({ type: 'unit', unit });
  }

  set(field, value, unit) {
    this.emitUnit(unit);
    this.emit({ type: 'set', field, value });
    this.filled.add(field);
    this.lastField = field;
  }

  adjust(field, delta, unit) {
    const action = { type: 'adjust', field, delta };
    if (unit) action.unit = unit;
    this.emit(action);
    this.lastField = field;
  }

  /** Next empty field of the garment, continuing after the last one heard. */
  nextEmptyField() {
    const fields = GARMENTS[this.garment]?.fields;
    if (!fields) return null;
    const from = fields.indexOf(this.lastField) + 1;
    for (let n = 0; n < fields.length; n += 1) {
      const f = fields[(from + n) % fields.length];
      if (!this.filled.has(f)) return f;
    }
    return null;
  }

  run() {
    let i = 0;
    while (i < this.toks.length) {
      const from = this.actions.length;
      this.stepStart = i;
      i = this.step(i);
      for (let n = from; n < this.actions.length; n += 1) this.ranges[n][1] = i;
    }
    return { actions: this.actions, leftover: this.leftover };
  }

  step(i) {
    const { toks } = this;
    const date = parseDate(toks, i, this.now);
    if (date && (!date.weak || kindAt(toks, date.next) === 'filler')) {
      this.emit({ type: 'delivery', date: date.date });
      return date.next;
    }
    const m = matchPhrase(toks, i);
    if (m) return this.onPhrase(m, i);
    const counted = this.countedGarment(i);
    if (counted) return counted;
    const money = this.amountThenWord(i);
    if (money) return money;
    if (startsDigitRun(toks, i)) {
      const phone = readPhone(toks, i, this.phoneContext);
      if (phone) return this.onPhone(phone);
    }
    if (parseNumber(toks, i)) return this.onBareNumber(i);
    const ending = this.nameThenEnding(i);
    if (ending) return ending;
    const named = this.nameThenPhone(i);
    if (named) return named;
    this.left(i);
    return i + 1;
  }

  /** "do shirt", "2 pants", "teen kurta": how many pieces of that garment. */
  countedGarment(i) {
    const num = parseNumber(this.toks, i);
    if (!num || !Number.isInteger(num.value) || num.value < 1 || num.value > 20) return null;
    const m = matchPhrase(this.toks, num.next);
    if (m?.entry.kind !== 'garment') return null;
    this.selectGarment(m.entry.id, num.value);
    return m.next;
  }

  /** "500 advance", "700 rupees silai": an amount said before its money word. */
  amountThenWord(i) {
    const amt = parseAmount(this.toks, i);
    if (!amt) return null;
    const k = skipKinds(this.toks, amt.next, ['rupee']);
    const m = matchPhrase(this.toks, k);
    if (m?.entry.kind !== 'advance' && m?.entry.kind !== 'price') return null;
    this.emit({ type: m.entry.kind, amount: amt.value });
    return m.next;
  }

  /** A garment word: select that item of the visit or add it (card.js decides which). */
  selectGarment(garment, qty) {
    const action = { type: 'garment', garment };
    if (qty) action.qty = qty;
    this.emit(action);
    if (this.garment && this.garment !== garment) {
      this.filledBy.set(this.garment, this.filled);
      // Another garment of the same family replaces this one, keeping what fits;
      // a garment of the other family is its own item with its own rows.
      if (GARMENT_FAMILY[garment] !== GARMENT_FAMILY[this.garment] || this.filledBy.has(garment)) {
        this.filled = new Set(this.filledBy.get(garment) ?? []);
      }
    }
    this.garment = garment;
    this.lastField = null;
  }

  /** "Ravi ending 3210": a name and the last four digits of the phone. */
  nameThenEnding(i) {
    const { toks } = this;
    const words = [];
    let k = i;
    while (words.length < 4 && isNameWord(toks, k)) {
      words.push(nameCase(toks[k].raw));
      k += 1;
    }
    if (!words.length || kindAt(toks, k) !== 'ending') return null;
    const end = readEnding(toks, matchPhrase(toks, k).next);
    if (!end) return null;
    this.emit({ type: 'customer', name: words.join(' '), ending: end.ending });
    return end.next;
  }

  /**
   * "Ramesh 98765 43210": a name and a phone number with no keyword, taken
   * only when that is the whole utterance so stray words are not made names.
   * In a running transcript (tokens marked with a segment number) the
   * utterance is the stretch of speech between two pauses.
   */
  nameThenPhone(i) {
    const { toks } = this;
    let first = 0;
    let last = toks.length;
    const seg = toks[i].seg;
    if (seg === undefined) {
      if (this.actions.length || this.leftover.length) return null;
    } else {
      first = i;
      while (first > 0 && toks[first - 1].seg === seg) first -= 1;
      last = i;
      while (last < toks.length && toks[last].seg === seg) last += 1;
    }
    if (skipFillers(toks, first) !== i) return null;
    const words = [];
    let k = i;
    while (words.length < 4 && k < last && isNameWord(toks, k)) {
      words.push(nameCase(toks[k].raw));
      k = skipKinds(toks, k + 1, ['filler', 'name']);
    }
    if (!words.length || k >= last || !startsDigitRun(toks, k)) return null;
    const phone = readPhone(toks, k, true);
    if (!phone || phone.next > last || skipFillers(toks, phone.next) < last) return null;
    this.emit({ type: 'customer', phone: phone.phone, name: words.join(' ') });
    return phone.next;
  }

  onPhrase({ entry, next }, i) {
    switch (entry.kind) {
      case 'filler': return next;
      case 'correction': return this.onCorrection(next);
      case 'field': return this.onField(entry.id, i, next);
      case 'garment':
        this.selectGarment(entry.id);
        return next;
      case 'price':
      case 'advance':
        return this.onMoney(entry.kind, i, next);
      case 'rupee': return next;
      case 'trade': return this.onTrade(entry.word, i, next);
      case 'command': return this.onCommand(entry.name, next);
      case 'customer': return this.onCustomer(next);
      case 'name': return this.onName(i, next);
      case 'delivery': return this.onDelivery(i, next);
      case 'note': return this.onNote(i, next);
      case 'unit':
        this.lastUnit = null;
        this.emitUnit(entry.unit);
        return next;
      default:
        this.skip(i, next);
        return next;
    }
  }

  onField(spokenId, i, next) {
    const field = resolveField(spokenId, this.garment);
    const m = readMeasurement(this.toks, next);
    if (!m) {
      this.skip(i, next);
      return next;
    }
    if (m.sign) {
      this.adjust(field, m.sign * m.value, m.unit);
      return m.next;
    }
    this.set(field, m.value, m.unit);
    return this.skipEcho(m.next, m.value);
  }

  /**
   * "chest 40 40": a tailor repeating the same number right away is
   * confirming it, not reading the next field.
   */
  skipEcho(i, value) {
    const j = skipFillers(this.toks, i);
    const again = parseNumber(this.toks, j);
    if (!again || again.value !== value) return i;
    const unit = unitAt(this.toks, again.next);
    const end = unit ? unit.next : again.next;
    return adjustAt(this.toks, skipFillers(this.toks, end)) ? i : end;
  }

  onBareNumber(i) {
    const m = readMeasurement(this.toks, i);
    if (m.sign) {
      if (this.lastField) this.adjust(this.lastField, m.sign * m.value, m.unit);
      else this.skip(i, m.next);
      return m.next;
    }
    const field = this.nextEmptyField();
    // A lone "a half" or "paav" is the tail of a value that was not joined to
    // its number, never a measurement of its own. A lone word "one" ("the blue
    // one", "this one is fine") is talk unless it follows another number
    // straight away, as in a run of sizes.
    const prevEnd = this.ranges.length ? this.ranges[this.ranges.length - 1][1] : -1;
    const inRun = this.actions[this.actions.length - 1]?.type === 'set' && prevEnd === i && this.segAt(i - 1) === this.segAt(i);
    if (!field || m.value < 1 || (isLoneOne(this.toks, i, m.next) && !inRun)) {
      this.skip(i, m.next);
      return m.next;
    }
    this.set(field, m.value, m.unit);
    return m.next;
  }

  /** "chest 40 nahi 41": a bare number after "no" corrects the last field. */
  onCorrection(next) {
    const j = skipKinds(this.toks, next, ['filler', 'correction']);
    if (!this.lastField || !parseNumber(this.toks, j)) return next;
    const m = readMeasurement(this.toks, j);
    if (!m || m.sign) return next;
    this.set(this.lastField, m.value, m.unit);
    return m.next;
  }

  /** "price 700", "shirt price 700", "daam saat sau", "advance 500", "jama 500". */
  onMoney(kind, i, next) {
    const j = skipKinds(this.toks, next, ['filler', 'rupee']);
    const amt = parseAmount(this.toks, j);
    if (!amt) {
      this.skip(i, next);
      return next;
    }
    this.emit({ type: kind, amount: amt.value });
    return skipKinds(this.toks, amt.next, ['rupee']);
  }

  /** "ghera 60", "chaak 8": a trade measurement with no row on the card, kept as a note. */
  onTrade(word, i, next) {
    const m = readMeasurement(this.toks, next);
    if (!m || m.sign) {
      this.skip(i, next);
      return next;
    }
    const unit = m.unit === 'cm' ? ' cm' : '';
    this.emit({ type: 'note', text: `${word} ${formatValue(m.value)}${unit}` });
    return m.next;
  }

  onCommand(name, next) {
    this.emit({ type: 'command', name });
    // "balance 800" is not taken as anything: the balance is worked out, and a bare
    // number is never money.
    if (name === 'balance') {
      const j = skipKinds(this.toks, next, ['filler', 'rupee']);
      const amt = parseAmount(this.toks, j);
      if (amt) {
        this.skip(next, amt.next);
        return amt.next;
      }
    }
    if (name === 'new') {
      this.garment = null;
      this.filled = new Set();
      this.filledBy.clear();
      this.lastField = null;
      this.phoneContext = true;
    }
    if (name === 'clear') {
      this.filled.clear();
      this.lastField = null;
    }
    // "same as last time" fills the card from the last order, so a bare
    // number after it goes to a field that order did not have.
    if (name === 'repeat' && this.previous) {
      this.garment ??= GARMENTS[this.previous.garment] ? this.previous.garment : null;
      for (const f of Object.keys(this.previous.measurements ?? {})) this.filled.add(f);
    }
    return next;
  }

  onPhone(phone) {
    this.phoneContext = false;
    const name = readName(this.toks, phone.next);
    this.emit(name ? { type: 'customer', phone: phone.phone, name: name.name } : { type: 'customer', phone: phone.phone });
    return name ? name.next : phone.next;
  }

  /** "customer 98765 43210 Ramesh", "customer Ramesh 98765 43210", "grahak ka naam Ramesh". */
  onCustomer(next) {
    this.phoneContext = true;
    let k = skipKinds(this.toks, next, ['filler', 'customer', 'name']);
    const before = [];
    while (before.length < 4 && isNameWord(this.toks, k)) {
      before.push(nameCase(this.toks[k].raw));
      k = skipKinds(this.toks, k + 1, ['filler', 'name']);
    }
    if (before.length && kindAt(this.toks, k) === 'ending') {
      const end = readEnding(this.toks, matchPhrase(this.toks, k).next);
      if (end) {
        this.phoneContext = false;
        this.emit({ type: 'customer', name: before.join(' '), ending: end.ending });
        return end.next;
      }
    }
    const phone = startsDigitRun(this.toks, k) ? readPhone(this.toks, k, true) : null;
    if (!phone) {
      if (before.length) this.emit({ type: 'customer', name: before.join(' ') });
      return before.length ? k : next;
    }
    this.phoneContext = false;
    const after = readName(this.toks, phone.next);
    const name = after?.name ?? (before.length ? before.join(' ') : null);
    this.emit(name ? { type: 'customer', phone: phone.phone, name } : { type: 'customer', phone: phone.phone });
    return after ? after.next : phone.next;
  }

  onName(i, next) {
    const name = readName(this.toks, next);
    if (!name) {
      this.skip(i, next);
      return next;
    }
    this.emit({ type: 'customer', name: name.name });
    return name.next;
  }

  onDelivery(i, next) {
    const j = skipFillers(this.toks, next);
    const date = parseDate(this.toks, j, this.now);
    if (date) {
      this.emit({ type: 'delivery', date: date.date });
      return date.next;
    }
    // "delivery 12": a bare day of the month.
    const num = parseNumber(this.toks, j);
    const day = num && Number.isInteger(num.value) ? dayOfMonth(num.value, this.now) : null;
    if (day) {
      this.emit({ type: 'delivery', date: day });
      return num.next;
    }
    // "kal tak delivery": the keyword came after its date.
    if (this.actions[this.actions.length - 1]?.type === 'delivery') return next;
    this.skip(i, next);
    return next;
  }

  /** Free text up to the next command, field-with-value, date or keyword. */
  onNote(i, next) {
    const { toks } = this;
    let k = skipFillers(toks, next);
    const start = k;
    while (k < toks.length && !this.endsNote(k)) k += 1;
    let end = k;
    while (end > start && kindAt(toks, end - 1) === 'filler') end -= 1;
    if (end === start) {
      this.skip(i, next);
      return next;
    }
    this.emit({ type: 'note', text: toks.slice(start, end).map((t) => t.raw).join(' ') });
    return k;
  }

  endsNote(k) {
    const m = matchPhrase(this.toks, k);
    if (m) {
      const { kind } = m.entry;
      if (['command', 'delivery', 'garment', 'customer', 'note', 'name', 'price', 'advance', 'ending'].includes(kind)) return true;
      if (kind === 'field' && readMeasurement(this.toks, m.next)) return true;
    }
    const date = parseDate(this.toks, k, this.now);
    return Boolean(date && !date.weak);
  }
}

/**
 * Read one utterance into card actions.
 *
 * A number with no field name before it fills the next empty field of the
 * selected garment, in card order, continuing after the last field heard in
 * this utterance ("chest 40 34" sets waist to 34 on a shirt). Pass `filled`
 * (the field ids already on the card) so earlier values are not overwritten.
 *
 * @param {string} text what the recogniser heard
 * @param {{ now?: Date, garment?: string|null, filled?: string[] }} [opts]
 * @returns {{ actions: object[], leftover: string[] }}
 */
export function parseUtterance(text, { now = new Date(), garment = null, filled = [], previous = null, filledBy = null } = {}) {
  return new Reader(text, { now, garment, filled, previous, filledBy }).run();
}

/**
 * Read tokens that carry their place in a longer text (see tokenizeWithOffsets)
 * and say where each piece came from. Same reading as parseUtterance.
 *
 * Actions are grouped into statements: the actions one phrase produced
 * ("chest 40", "customer 98765 43210 Ramesh", "save"), with the character
 * range of that phrase.
 *
 * @param {Array<{raw:string,norm:string,key:string,start:number,end:number,seg?:number}>} tokens
 * @param {{ now?: Date, garment?: string|null, filled?: string[], previous?: object|null }} [opts]
 * @returns {{ actions: object[], leftover: string[],
 *   statements: { start:number, end:number, actions:object[] }[],
 *   unread: { text:string, start:number, end:number }[] }}
 */
export function parseTokens(tokens, { now = new Date(), garment = null, filled = [], previous = null, filledBy = null } = {}) {
  const reader = new Reader(tokens, { now, garment, filled, previous, filledBy });
  const { actions, leftover } = reader.run();
  const { toks, ranges, leftoverAt } = reader;
  const statements = [];
  actions.forEach((action, n) => {
    const [from, to] = ranges[n];
    const start = toks[from].start;
    const end = toks[Math.max(from, to - 1)].end;
    const last = statements[statements.length - 1];
    if (last && last.from === from) last.actions.push(action);
    else statements.push({ from, start, end, actions: [action] });
  });
  return {
    actions,
    leftover,
    statements: statements.map(({ start, end, actions: list }) => ({ start, end, actions: list })),
    unread: leftoverAt.map((k) => ({ text: toks[k].raw, start: toks[k].start, end: toks[k].end })),
  };
}

/**
 * Pick the best of a recogniser's alternatives for one utterance: the one
 * whose reading leaves the fewest words unexplained. Ties go to the earlier
 * (higher ranked) candidate.
 *
 * @param {string[]} alternatives candidate transcripts, best first
 * @param {{ now?: Date, garment?: string|null, filled?: string[] }} [ctx] same options as parseUtterance
 * @returns {string|undefined}
 */
export function bestTranscript(alternatives, ctx = {}) {
  let best;
  let bestLeft = Infinity;
  for (const text of alternatives ?? []) {
    const left = parseUtterance(text, ctx).leftover.length;
    if (left < bestLeft) {
      best = text;
      bestLeft = left;
    }
  }
  return best;
}
